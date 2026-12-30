import { randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import type {
  ComingMedia,
  ComingNote,
  ImportItemReport,
  ImportOptions,
} from '../../../shared/library/import';
import { COMING_DIR, ComingRepo, type NewComing } from '../../db/media/coming';
import type { Db } from '../../db/base/database';
import { readableName } from '../../library/media/readable-name';
import { stillPath } from '../../media/media-protocol';
import { isJpeg } from '../../media/pictures/stills';
import { MEDIA_ID_PATTERN, STILL_MAX_BYTES } from '../../../shared/video-and-sound/media';
import { extOf, mediaKindOf } from '../files/scan';
import { cloneFile } from '../media/copy-and-hash';
import { probeMedia } from '../media/probe';
import type { ComingFile } from '../work/protocol';

/*
 * A file brought in has its row at once and plays from where it lies, however large, while the import copies and reads
 * it behind (alpha.33, the owner: "how can we do it in an instant? doesnt matter the size?").
 *
 * - Its row is a media row like any other, with its own id from the first moment, no path and no sha256 (db/media/
 *   coming.ts). The media scheme serves its file from where it lies until the row has a path; the address stays the
 *   same, so what is up goes over to the library's copy between two reads.
 * - On a Mac's own disk a clone of it is made first, in no time and with no byte copied: from then on the file may be
 *   changed, moved or deleted.
 * - Only what its first bytes say is a picture, video or sound comes in so. Everything else comes in as it always did.
 * - Until its copy is in, it goes to no other computer: nodes and phones know a file by its sha256, and the media
 *   folder is all they may ask from. This computer's screens, LIVE, the sound and the stream play it at once.
 * - Its file gone before it was copied: the row says so, reads as missing, and comes in by itself once it is back.
 */

/** So many files given at once have rows ahead of their import; the rest come in as they always did. */
const MOST = 2000;
/** So many are looked at before their rows are written, and the next looked at. */
const PART = 40;
/** Node has four threads for every file Main reads, the hall’s film too: a file that OneDrive or iCloud must fetch holds one. */
const LOOKS_AT_ONCE = 2;
/** A picture says what it is in its first few bytes. */
const PICTURE_HEAD = 4096;
const LOOK_AGAIN_MS = 5000;
/** A smaller file is copied before a clone of it would be of use. */
const CLONED_BYTES = 16 * 1024 * 1024;

const AWAY = 'Its drive or file is gone, and it was not copied yet. Put it back: it comes in by itself.';
const NO_ROOM = 'The drive is full, so it is not copied yet. It plays from where it is: leave it there.';
const CHANGED = 'The file changed before it was copied. Import it again.';
const NOT_COPIED = 'It could not be copied. It plays from where it is: leave it there.';

interface Entry {
  id: string;
  source: string;
  bytes: number;
  /** The file as it was looked at: one with other times or another place on the disk is not served for it. */
  mtimeMs: number;
  /** A clone of it, in the media folder. */
  held: string | null;
  cloning: Promise<void> | null;
  run: string | null;
  /** Imports begun for it by itself, this time Drashti runs. */
  again: number;
  state: 'coming' | 'away' | 'no-room' | 'stuck';
  note: string | null;
  /** A page that played it stopped at it, and holds its last picture. */
  failed: boolean;
}

/** A file looked at: its row as the window has it, and what the library is given for a new one. */
interface Looked {
  row: ComingMedia | null;
  made?: NewComing & { mtimeMs: number };
}

export interface ComingFilesDeps {
  db: Db;
  mediaDir: string;
  /** Writes in the library's turn; refused once Drashti quits. */
  write(write: () => void): Promise<void>;
  /** An import of these files by itself, said to nobody. */
  importFiles(paths: string[], options: ImportOptions): void;
  /** Whether an import that has not begun yet was asked for with this very file. */
  waits?(path: string): boolean;
  freeBytes(): number;
  /** Whether a file is on the screens or heard now. */
  up(mediaId: string): boolean;
  /** The rows changed: the window reads the lists again. */
  changed(): void;
  /** What rows say of themselves changed. */
  said(all: ComingNote[]): void;
  /** Up now, and its file has gone: what the screens do. */
  goneWhileUp(mediaId: string): void;
  /** It can be read again after it could not; `failed`: a page that plays it had stopped at it. */
  readyAgain(mediaId: string, failed: boolean): void;
  log(line: string): void;
  /** Once the files deleted before this start are gone: one of them given again must not count on the copy that goes. */
  cleared?: Promise<unknown>;
}

const same = (s: Stats, e: Pick<Entry, 'bytes' | 'mtimeMs'>) =>
  s.isFile() && s.size === e.bytes && s.mtimeMs === e.mtimeMs;

/** Whether an import of these files comes to it: by its own place, or by Drashti's clone of it. */
const isGiven = (e: Entry, given: ReadonlySet<string>) =>
  given.has(e.source) || (e.held !== null && given.has(e.held));

export class ComingFiles {
  private readonly entries = new Map<string, Entry>();
  private readonly repo: ComingRepo;
  private readonly dir: string;
  private timer: NodeJS.Timeout | null = null;
  private looking: Promise<void> | null = null;
  private stopped = false;
  private cloneQueue: Promise<void> = Promise.resolve();
  /** Resolves once every run told of has been gone through. */
  settled: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ComingFilesDeps) {
    this.repo = new ComingRepo(deps.db);
    this.dir = join(deps.mediaDir, COMING_DIR);
  }

  /** What was on its way as Drashti quit, or stopped dead, goes on; what is gone reads as missing. */
  async start(): Promise<void> {
    const rows = this.repo.all();
    const names = await readdir(this.dir).catch(() => []);
    const wanted = new Set(rows.map((r) => r.id));
    for (const name of names)
      if (!wanted.has(name.split('.')[0] ?? ''))
        await rm(join(this.dir, name), { force: true }).catch(() => undefined);
    if (rows.length === 0) return;
    const gone: string[] = [];
    const deleted = rows.filter((r) => r.deleted).map((r) => r.id);
    if (deleted.length > 0) await this.write(() => this.repo.drop(deleted));
    for (const r of rows) {
      if (r.deleted) continue;
      // As take() gives rows, and nothing else: a restored library may name any file of this computer here.
      if (!MEDIA_ID_PATTERN.test(r.id) || !isAbsolute(r.source) || mediaKindOf(r.source) === null) {
        gone.push(r.id);
        continue;
      }
      const clone = names.find((n) => n.startsWith(`${r.id}.`) && !n.endsWith('.still'));
      const at = clone === undefined ? null : join(this.dir, clone);
      const held = at !== null && (await stat(at).catch(() => null))?.size === r.bytes ? at : null;
      const s = await stat(r.source).catch(() => null);
      if (!held && !(s?.isFile() && s.size === r.bytes)) {
        gone.push(r.id);
        continue;
      }
      this.entries.set(r.id, this.entry(r.id, r.source, r.bytes, s?.mtimeMs ?? 0, held));
    }
    if (gone.length > 0)
      await this.write(() => {
        for (const id of gone) this.repo.away(id, true);
      });
    this.deps.log(
      `Files on their way as Drashti ended: ${String(this.entries.size)} go on, ${String(gone.length)} gone`,
    );
    if (gone.length > 0) this.deps.changed();
    this.say();
    const goOn = [...this.entries.values()];
    await this.deps.cleared;
    this.bringIn(goOn.filter((e) => e.run === null && this.entries.get(e.id) === e));
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private entry(id: string, source: string, bytes: number, mtimeMs: number, held: string | null): Entry {
    return {
      id,
      source,
      bytes,
      mtimeMs,
      held,
      cloning: null,
      run: null,
      again: 0,
      state: 'coming',
      note: null,
      failed: false,
    };
  }

  private async write(write: () => void): Promise<boolean> {
    if (this.stopped) return false;
    try {
      await this.deps.write(write);
      return true;
    } catch {
      // The library is held by another, or Drashti quits: the import itself brings the file in, as it always did.
      return false;
    }
  }

  /**
   * Rows for these files, as far as they can have one now: `each` hears of them part by part, as soon as they are in
   * the library. A file with its row from an earlier import is given that one.
   */
  async take(paths: readonly string[], each?: (part: ComingMedia[]) => void): Promise<ComingMedia[]> {
    const out: ComingMedia[] = [];
    const asked = [
      ...new Set(paths.filter((p) => isAbsolute(p) && mediaKindOf(p) !== null).map((p) => resolve(p))),
    ];
    const on = new Map([...this.entries.values()].map((e) => [e.source, e]));
    for (let from = 0; from < Math.min(asked.length, MOST); from += PART) {
      const part = asked.slice(from, from + PART);
      const looked: Looked[] = [];
      const left = part.entries();
      // A few at a time: what a file's first bytes are read into is made on Main's own turn.
      const some = async () => {
        for (const [at, path] of left) {
          const e = on.get(path);
          looked[at] = (e && (await this.again(e))) ?? (await this.look(path));
        }
      };
      await Promise.all(Array.from({ length: LOOKS_AT_ONCE }, some));
      const fresh = looked.flatMap((l) => (l.made ? [l.made] : []));
      if (fresh.length > 0) {
        if (!(await this.write(() => this.repo.add(fresh)))) break;
        for (const r of fresh) {
          const e = this.entry(r.id, r.source, r.bytes, r.mtimeMs, null);
          this.entries.set(r.id, e);
          this.clone(e);
        }
      }
      const rows = looked.flatMap((l) => (l.row ? [l.row] : []));
      out.push(...rows);
      if (rows.length > 0) each?.(rows);
      if (fresh.length > 0) this.say();
    }
    if (out.length > 0) this.deps.changed();
    return out;
  }

  /** The row a file given again has; null where it is to have a new one. */
  private async again(e: Entry): Promise<Looked | null> {
    const row = this.view(e);
    // Its row was deleted meanwhile: given again, it is a new file. The one deleted goes on, for its Undo.
    if (!row) return null;
    // Its copy is in, though its import has others to bring in yet: the file there may be another by now.
    const now = this.repo.state(e.id);
    if (now.is === 'in') {
      await this.over(e, now.sha256);
      this.say();
      return null;
    }
    const s = await stat(e.source).catch(() => null);
    if (!s?.isFile() || (e.state !== 'away' && same(s, e))) return { row };
    await e.cloning;
    if (e.held) {
      // Saved again since its clone was made: that row goes on from the clone, and the file there now is a new one.
      e.source = e.held;
      // The imports that wait know the file by its own place: they bring in the new one.
      if (e.run === null) this.bringIn([e]);
      return null;
    }
    // An import that goes on may have read it as it was: that row is what it read.
    if (e.run !== null) return null;
    if (!(await this.write(() => this.repo.renew(e.id, s.size)))) return { row };
    // Its copy came in just before.
    if (this.repo.state(e.id).is === 'in') return null;
    Object.assign(e, { bytes: s.size, mtimeMs: s.mtimeMs, state: 'coming', note: null, again: 0 });
    this.say();
    return { row: { ...row, note: null } };
  }

  /** What its first bytes say it is; no row for anything the import should judge itself. */
  private async look(path: string): Promise<Looked> {
    const kind = mediaKindOf(path);
    const s = await stat(path).catch(() => null);
    // A .ts may be no video at all.
    if (!kind || !s?.isFile() || s.size === 0 || extOf(path) === 'ts') return { row: null };
    const name = readableName(this.deps.db, basename(path), kind);
    const row = { path, name, kind, unplayable: null, format: null, note: null };
    // Another put in its place may be older than it: the day it came there counts too.
    const known = this.repo.known(path, s.size, Math.max(s.mtimeMs, s.ctimeMs));
    if (known) return { row: { ...row, id: known, in: true } };
    const {
      kind: found,
      playable,
      format,
    } = await probeMedia(path, kind === 'image' ? PICTURE_HEAD : undefined);
    if (found === 'unknown' || (kind === 'image') !== (found === 'image')) return { row: null };
    const id = randomUUID();
    return {
      row: { ...row, id, unplayable: playable === false ? format : null, format },
      // Its kind by its name, as the import has it.
      made: { id, name, kind, source: path, bytes: s.size, playable, format, mtimeMs: s.mtimeMs },
    };
  }

  /** A clone where the disk makes one: no byte is copied, and the file may go from then on. One after the other. */
  private clone(e: Entry): void {
    if (process.platform !== 'darwin' || e.bytes < CLONED_BYTES) return;
    const make = async () => {
      if (this.stopped || !this.entries.has(e.id)) return;
      const at = join(this.dir, `${e.id}.${extOf(e.source)}`);
      try {
        await mkdir(this.dir, { recursive: true });
        const before = await stat(e.source);
        if (!same(before, e) || !(await cloneFile(e.source, at))) return;
        if ((await stat(at)).size !== e.bytes || !this.entries.has(e.id)) await rm(at, { force: true });
        else e.held = at;
      } catch {
        await rm(at, { force: true }).catch(() => undefined);
      }
    };
    this.cloneQueue = this.cloneQueue.then(make);
    e.cloning = this.cloneQueue;
  }

  /** The files on their way an import of `paths` will come to, for its process. */
  async forRun(runId: string, paths: readonly string[]): Promise<ComingFile[]> {
    const given = new Set(paths.map((p) => resolve(p)));
    const mine = [...this.entries.values()].filter((e) => isGiven(e, given));
    // Its clone is a moment's work, and the import reads that rather than a file that may go.
    for (const e of mine) await e.cloning;
    for (const e of mine) e.run = runId;
    return mine.map((e) => ({ id: e.id, path: e.source, held: e.held }));
  }

  /** Where the media scheme reads a file that is not in the library yet; null: nowhere now. */
  async fileOf(mediaId: string): Promise<{ path: string; size: number } | null> {
    const e = this.entries.get(mediaId);
    if (!e) return null;
    if (e.held) return { path: e.held, size: e.bytes };
    const s = await stat(e.source).catch(() => null);
    if (s && same(s, e)) return { path: e.source, size: e.bytes };
    await this.lost(e, s ? CHANGED : AWAY);
    return null;
  }

  /** Its file was up or asked for and could not be read: whether it had no copy of ours to go on with. */
  async lostNow(mediaId: string): Promise<boolean> {
    const e = this.entries.get(mediaId);
    if (!e || (await this.fileOf(mediaId)) !== null) return false;
    e.failed = true;
    return true;
  }

  private async lost(e: Entry, note: string): Promise<void> {
    if (e.state === 'away') return;
    e.state = 'away';
    e.note = note;
    if (this.deps.up(e.id)) this.deps.goneWhileUp(e.id);
    this.say();
    await this.write(() => this.repo.away(e.id, true));
    this.deps.changed();
    this.lookAgainLater();
  }

  // ---- stills ----------------------------------------------------------------------

  private stillAt(mediaId: string): string {
    return join(this.dir, `${mediaId}.still`);
  }

  /** The still of a video not in the library yet, if one was drawn. */
  async stillOf(mediaId: string): Promise<{ path: string; size: number } | null> {
    if (!this.entries.has(mediaId)) return null;
    const path = this.stillAt(mediaId);
    const s = await stat(path).catch(() => null);
    return s?.isFile() ? { path, size: s.size } : null;
  }

  async keepStill(mediaId: string, bytes: unknown): Promise<boolean> {
    if (!this.entries.has(mediaId) || !(bytes instanceof Uint8Array)) return false;
    if (bytes.length > STILL_MAX_BYTES || !isJpeg(bytes)) return false;
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(this.stillAt(mediaId), bytes);
      return true;
    } catch {
      return false;
    }
  }

  // ---- the import's word -------------------------------------------------------------

  /** Some of a run's files are in the library: they are its own from now on. */
  settle(runId: string, items: readonly ImportItemReport[], cancelled: boolean): Promise<void> {
    this.settled = this.settled.then(() => this.settleRun(runId, items, cancelled)).catch(() => undefined);
    return this.settled;
  }

  private async settleRun(
    runId: string,
    items: readonly ImportItemReport[],
    cancelled: boolean,
  ): Promise<void> {
    // Found by hand meanwhile (Find missing media…), one whose file was away is in too.
    for (const e of [...this.entries.values()])
      if (e.run === null && e.state === 'away') {
        const now = this.repo.state(e.id);
        if (now.is === 'in' || now.is === 'gone') await this.over(e, now.is === 'in' ? now.sha256 : null);
      }
    const mine = [...this.entries.values()].filter((e) => e.run === runId);
    if (mine.length === 0) return;
    const said = new Map(items.map((i) => [i.sourcePath, i]));
    const drop: Entry[] = [];
    const retry: Entry[] = [];
    const bad: [Entry, string][] = [];
    for (const e of mine) {
      e.run = null;
      const now = this.repo.state(e.id);
      if (now.is === 'in' || now.is === 'gone') {
        await this.over(e, now.is === 'in' ? now.sha256 : null);
        continue;
      }
      const item = said.get(e.source) ?? (e.held === null ? undefined : said.get(e.held));
      const code = item?.issues.at(0)?.code;
      const there = e.held !== null || (await this.fileOf(e.id)) !== null;
      if (!there) continue;
      if (cancelled && item === undefined) {
        // On the screens it stays: nothing up is ever taken away by an import.
        if (this.deps.up(e.id)) retry.push(e);
        else drop.push(e);
      } else if (code === 'no-space') {
        e.state = 'no-room';
        e.note = NO_ROOM;
      } else if (code !== undefined && ['not-a-picture', 'not-media', 'empty-file'].includes(code)) {
        e.state = 'stuck';
        e.note = item?.message ?? null;
        bad.push([e, 'a file Drashti cannot read']);
      } else if (e.again < 1) retry.push(e);
      else {
        e.state = 'stuck';
        e.note = NOT_COPIED;
      }
    }
    let dropped: Entry[] = [];
    if (bad.length + drop.length > 0)
      await this.write(() => {
        for (const [e, format] of bad) this.repo.unreadable(e.id, format);
        // One given again meanwhile keeps its row, for the import asked for then.
        dropped = drop.filter((e) => !this.deps.waits?.(e.source));
        this.repo.drop(dropped.map((e) => e.id));
      });
    for (const e of dropped) await this.over(e, null);
    if (dropped.length + bad.length > 0) this.deps.changed();
    this.say();
    // The import's process may have stopped at one of them: each by itself, so it takes no other with it again.
    if (items.length === 0) for (const e of retry) this.bringIn([e]);
    else this.bringIn(retry);
    this.lookAgainLater();
  }

  /** A run that ended with no report: cancelled, perhaps before it began, or its process stopped. */
  async unfinished(runId: string, paths: readonly string[], cancelled: boolean): Promise<void> {
    const given = new Set(paths.map((p) => resolve(p)));
    for (const e of this.entries.values()) if (e.run === null && isGiven(e, given)) e.run = runId;
    await this.settle(runId, [], cancelled);
  }

  /** It is in the library, or gone from it: nothing is served from here any more. */
  private async over(e: Entry, sha256: string | null): Promise<void> {
    this.entries.delete(e.id);
    const still = this.stillAt(e.id);
    if (sha256 !== null) {
      const at = join(this.deps.mediaDir, stillPath(sha256));
      if (!(await stat(at).catch(() => null))) {
        await mkdir(join(at, '..'), { recursive: true }).catch(() => undefined);
        await rename(still, at).catch(() => undefined);
      }
      if (e.state === 'away' || e.failed) this.deps.readyAgain(e.id, e.failed);
    }
    for (const file of [still, e.held]) if (file) await rm(file, { force: true }).catch(() => undefined);
  }

  private bringIn(some: readonly Entry[]): void {
    if (some.length === 0 || this.stopped) return;
    for (const e of some) {
      e.again++;
      e.state = 'coming';
      e.note = null;
    }
    this.say();
    void (async () => {
      const paths = await Promise.all(
        some.map(async (e) => {
          const s = await stat(e.source).catch(() => null);
          return e.held && !(s && same(s, e)) ? e.held : e.source;
        }),
      );
      this.deps.importFiles(paths, { automatic: true });
    })();
  }

  // ---- what waits for its drive, or for room --------------------------------------------

  private lookAgainLater(): void {
    if (this.stopped || this.timer) return;
    if (![...this.entries.values()].some((e) => e.state === 'away' || e.state === 'no-room')) return;
    this.timer = setInterval(() => void this.lookAgain(), LOOK_AGAIN_MS);
    this.timer.unref();
  }

  /**
   * Also asked by hand in tests. One look at a time: a drive that does not answer, or an import that writes, may hold one
   * for longer than until the next, and each then brought the same files in once more.
   */
  lookAgain(): Promise<void> {
    return (this.looking ??= this.lookForThem().finally(() => {
      this.looking = null;
    }));
  }

  private async lookForThem(): Promise<void> {
    const back: Entry[] = [];
    let free = this.deps.freeBytes() - 2 * 1024 ** 3;
    for (const e of this.entries.values()) {
      if (e.run !== null) continue;
      if (e.state === 'away') {
        const s = await stat(e.source).catch(() => null);
        if (s && same(s, e)) back.push(e);
      } else if (e.state === 'no-room' && free > e.bytes) {
        free -= e.bytes;
        back.push(e);
      }
    }
    if (back.length > 0) {
      const away = back.filter((e) => e.state === 'away');
      if (away.length > 0) {
        if (!(await this.write(() => away.forEach((e) => this.repo.away(e.id, false))))) return;
        this.deps.changed();
      }
      for (const e of away) e.again = 0;
      this.bringIn(back);
      for (const e of away) {
        this.deps.readyAgain(e.id, e.failed);
        e.failed = false;
      }
    }
    if ([...this.entries.values()].some((e) => e.state === 'away' || e.state === 'no-room')) return;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // ---- what the rows say -------------------------------------------------------------------

  private view(e: Entry): ComingMedia | null {
    const row = this.deps.db
      .prepare('SELECT name, kind, playable, format FROM media WHERE id = ? AND deleted_at IS NULL')
      .get(e.id) as (Pick<ComingMedia, 'name' | 'kind' | 'format'> & { playable: number | null }) | undefined;
    if (!row) return null;
    return {
      id: e.id,
      path: e.source,
      name: row.name,
      kind: row.kind,
      unplayable: row.playable === 0 ? (row.format ?? 'a kind of file Drashti cannot play') : null,
      format: row.format,
      note: e.note,
    };
  }

  views(): ComingNote[] {
    return [...this.entries.values()].map(({ id, note }) => ({ id, note }));
  }

  private say(): void {
    if (!this.stopped) this.deps.said(this.views());
  }
}
