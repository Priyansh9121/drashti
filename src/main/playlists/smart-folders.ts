import type { FSWatcher } from 'node:fs';
import { watch } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, relative as pathInside, sep } from 'node:path';
import type {
  AutomaticImportNotice,
  ComingMedia,
  ImportItemReport,
  ImportOptions,
  ImportRunStatus,
} from '../../shared/library/import';
import { NO_COUNTS } from '../../shared/library/import';
import { LINK_KEEP_FREE_BYTES } from '../../shared/library/links';
import type { NewItem, SmartFromDrop, SmartPlaylistView } from '../../shared/playlists/playlists';
import { kindRank, partsInFolderOrder } from '../../shared/playlists/folder-order';
import { SMART_COMING_MAX, SMART_MAX_FILES } from '../../shared/playlists/playlists';
import type { Db } from '../db/base/database';
import type { PlaylistRepo } from '../db/playlists/playlists';
import { folderEntries } from '../files/folder-entries';
import { extOf, formatOf } from '../import/files/scan';
import { type FolderImport, ImportStops, type Taken } from '../import/files/import-stops';
import type { RunFollower } from '../import/work/import-service';
import type { CutSeen } from '../import/files/whole-file';
import { UNFINISHED_MS, wholeNow } from '../import/files/whole-file';
import { addToFolderParts, freeName, madeFrom, type FolderFile } from './folder-playlist';
import { playlistIds } from './playlist-log';

/*
 * A smart playlist follows a folder on the computer (Session 26c; PLAN §7):
 * what Drashti imports as media or pictures there (videos, pictures,
 * sounds, PowerPoint, Keynote and PDF decks), in its subfolders too, joins
 * the playlist by itself, in the folder's order (shared/playlists/folder-order.ts),
 * with a header before each subfolder's part.
 *
 * - Drashti looks at the folder while it runs: file-system events where they
 *   work, and a light scan every 10 s. Starting, it catches up on what
 *   changed while it was closed.
 * - A new file waits until its size has held still for 3 s, then is
 *   imported (the same rules as a file dropped on Drashti) and joins at the
 *   end of its folder's part, so items moved by hand stay put. One whose own
 *   structure says it is still being copied (an MP4 with its movie box not
 *   there yet, import/files/whole-file.ts; Q60-31) waits on, however long its copy
 *   stalls, and the playlist's line names it; unchanged for 2 minutes, the
 *   line says its copy may have stopped, or it is damaged.
 * - A file the import's process stops at each time (alpha.31) is left where it lies, and said once
 *   (import/files/import-stops.ts).
 * - A file that is gone shows as missing (its item stays); one button takes
 *   the missing out. A file whose size or time changed is imported again:
 *   when its bytes differ, it replaces its item in place.
 * - A file an import never came to (cancelled, the stick pulled out, no room
 *   on the drive; alpha.31) is no file that will not import: it joins later,
 *   by itself, once its reason is over (Followed.later).
 * - What the operator took out of the playlist, or deleted from the library,
 *   stays out (alpha.15): its file is never imported again by itself, however
 *   it changes; Undo brings it back.
 * - A folder that is gone (a USB stick taken out) is said so; the playlist
 *   keeps its items, and carries on when the folder is back.
 * - Nothing it does touches what is on the screens: the screens keep what
 *   they show until it is taken down.
 * - At most SMART_MAX_FILES files: past that it says so, and adds or marks
 *   nothing until some go.
 */

export interface SmartFolderDeps {
  db: Db;
  playlists: PlaylistRepo;
  /** The turn to write what the operator asked for (db/base/write-lock.ts); null or left out: at once. */
  turn?(): Promise<void> | null;
  /**
   * Writes what files came in while their import goes on: the import gives way, and nothing here stands still for the
   * library's lock. Refused once `allowed` says no. Left out: at once.
   */
  write?(allowed: () => boolean, write: () => void): Promise<void>;
  /** The normal import. Resolves when it has ended. */
  importFiles(paths: string[], options: ImportOptions, follow?: RunFollower): Promise<FolderImport>;
  /** Rows at once for the files an import is about to bring in (import/instant/coming-media.ts). */
  rowsAtOnce?(paths: readonly string[]): Promise<ComingMedia[]>;
  /** Resolves once what became of the last import's rows is written. */
  rowsSettled?(): Promise<void>;
  /** An import comes in a moment (files that settle). */
  importSoon?(): void;
  /** What a run that still goes says of the files it is through with, from this place on. */
  cameSoFar?(runId: string, from: number): ImportItemReport[];
  /** What an import run did, file by file. */
  report(runId: string): { status: ImportRunStatus; items: ImportItemReport[] } | null;
  /** What is free on the drive the library's files are on (bytes). */
  freeBytes(): number;
  importNotice(notice: AutomaticImportNotice): void;
  /** A smart playlist's items changed: the window, the engine and the remote hear of it. */
  changed(playlistId: string): void;
  /** How the following goes changed (for the window). */
  views(views: SmartPlaylistView[]): void;
  log(level: 'info' | 'warn', message: string): void;
  now(): number;
  /** How often to scan (10 s; tests set it shorter). */
  scanMs: number;
  /** How long a new or changed file's size must hold still (3 s; tests set it shorter). */
  settleMs: number;
  /** Watching a folder and its subfolders for changes; null where it cannot (the scan still runs). */
  watch?(dir: string, changed: () => void): (() => void) | null;
  /** The most files a smart playlist follows (SMART_MAX_FILES; tests set fewer). */
  maxFiles?: number;
  /** Run `run` after `delayMs`, and a way to cancel it (setTimeout when left out; tests look by hand). */
  schedule?: (delayMs: number, run: () => void) => () => void;
  /** The stream is on air or recording: files that held still wait to be imported (Session 28). */
  onAir?: () => boolean;
}

/** A file's size and time, as seen. */
export interface Found {
  size: number;
  mtimeMs: number;
}

/** A new or changed file waiting for its size to hold still. */
export interface Seen extends Found {
  /** When it was first seen at this size and time. */
  since: number;
}

/**
 * Whether a new or changed file has held still: its size and time the same for `settleMs` (a big video
 * still being copied is never taken half-way). Otherwise it is noted in `pending` at its size and time now.
 * The drop folder (Session 28) waits by the same rule.
 */
export function heldStill(
  pending: Map<string, Seen>,
  file: string,
  found: Found,
  now: number,
  settleMs: number,
): boolean {
  const seen = pending.get(file);
  if (seen?.size !== found.size || seen.mtimeMs !== found.mtimeMs) {
    pending.set(file, { size: found.size, mtimeMs: found.mtimeMs, since: now });
    return false;
  }
  return now - seen.since >= settleMs;
}

/** A file the playlist follows, as remembered (smart_files). */
interface Row {
  relative: string;
  size: number;
  mtime_ms: number;
  item_id: string | null;
  state: 'ok' | 'missing' | 'removed' | 'failed';
}

interface Followed {
  folder: string;
  /** New or changed files waiting for their size to hold still, by path inside the folder. */
  pending: Map<string, Seen>;
  /** Files found not whole, by path inside the folder: not read again until they change (import/files/whole-file.ts). */
  cut: Map<string, CutSeen>;
  stops: ImportStops;
  /**
   * Files an import never came to, by path inside the folder: brought in again once `room` bytes are free. Null: the
   * import was cancelled, and does not begin again by itself until the file changes, the folder comes back or Drashti
   * starts again.
   */
  later: Map<string, Found & { room: number | null }>;
  view: SmartPlaylistView;
  /** Files on their way that will be rows, by path inside the folder (SmartPlaylistView.coming). */
  coming: Set<string>;
  /** The look going, if one is. */
  running: Promise<void> | null;
  /** One more look, asked for while one was going: it runs after it, and those who asked wait for it. */
  again: Promise<void> | null;
  /** A look again soon (a file event, or a file settling), and how to cancel it. */
  soon: (() => void) | null;
  stopWatching: (() => void) | null;
}

/** Folders operating systems leave, never followed. */
const SKIPPED_DIRS = new Set(['__macosx', '$recycle.bin', 'system volume information', '.trashes']);

/** A followed file remembered as imported: its size and time, and its row (or 'failed', 'missing', 'removed'). */
const SAVE_SMART_FILE = `INSERT INTO smart_files (playlist_id, relative, size, mtime_ms, item_id, state) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (playlist_id, relative) DO UPDATE SET size = excluded.size, mtime_ms = excluded.mtime_ms,
         item_id = excluded.item_id, state = excluded.state`;

/** Whether `path` (a real path) is `root` (a real path) or inside it. */
const within = (root: string, path: string) =>
  path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/** A Keynote deck saved as a package, a folder: what is in all its files, and when the last of them changed. */
async function packageAt(dir: string): Promise<Found> {
  const all: Found = { size: 0, mtimeMs: 0 };
  for (const e of await folderEntries(dir).catch(() => [])) {
    const full = join(dir, e.name);
    const s = e.isDirectory() ? await packageAt(full) : await stat(full).catch(() => null);
    if (s) {
      all.size += s.size;
      all.mtimeMs = Math.max(all.mtimeMs, s.mtimeMs);
    }
  }
  return all;
}

/**
 * The files in a folder and its subfolders that a smart playlist takes, by "/"-separated path inside it;
 * null when the folder is not there, or will not open. `tooMany` when there are more than `max`; `unread`, the files
 * and folders in it that would not open (macOS keeping Drashti out, a stick pulled out just now): not gone. A Keynote deck saved as a
 * package is one of them, never the pictures inside it, as for the import (scan.ts).
 */
export async function filesIn(
  folder: string,
  max: number,
): Promise<{ files: Map<string, Found>; tooMany: boolean; unread: string[] } | null> {
  const top = await stat(folder).catch(() => null);
  if (!top?.isDirectory()) return null;
  const files = new Map<string, Found>();
  const unread: string[] = [];
  let tooMany = false;
  const walk = async (dir: string, prefix: string): Promise<void> => {
    const entries = await folderEntries(dir).catch(() => null);
    if (!entries) {
      unread.push(prefix);
      return;
    }
    for (const e of entries) {
      if (tooMany) return;
      if (e.name.startsWith('.')) continue;
      const full = join(dir, e.name);
      const relative = prefix === '' ? e.name : `${prefix}/${e.name}`;
      const deck = e.isDirectory() && extOf(e.name) === 'key';
      if (e.isDirectory() && !deck) {
        if (!SKIPPED_DIRS.has(e.name.toLowerCase())) await walk(full, relative);
        continue;
      }
      const format = deck || e.isFile() ? formatOf(e.name) : 'unknown';
      if (format !== 'media' && format !== 'pictures') continue;
      const s = await (deck ? packageAt(full) : stat(full).catch(() => null));
      if (!s) {
        unread.push(relative);
        continue;
      }
      if (files.size >= max) {
        tooMany = true;
        return;
      }
      files.set(relative, { size: s.size, mtimeMs: Math.round(s.mtimeMs) });
    }
  };
  await walk(folder, '');
  return unread[0] === '' ? null : { files, tooMany, unread };
}

/**
 * What a folder dropped on Drashti holds (Session 56): something a smart playlist follows (a video, picture, sound,
 * deck or PDF, in it or its folders: 'follows'), only what Drashti imports otherwise (lyrics, the other program's
 * files: 'imports'), or nothing Drashti takes ('nothing', an empty folder too). Hidden files and the folders operating
 * systems leave are passed over, as filesIn does; it stops at the first file a smart playlist follows.
 */
export async function folderHolds(folder: string): Promise<'follows' | 'imports' | 'nothing'> {
  const entries = await folderEntries(folder).catch(() => []);
  let holds: 'imports' | 'nothing' = 'nothing';
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) {
      if (SKIPPED_DIRS.has(e.name.toLowerCase())) continue;
      if (extOf(e.name) === 'key') return 'follows';
      const inside = await folderHolds(join(folder, e.name));
      if (inside === 'follows') return 'follows';
      if (inside === 'imports') holds = 'imports';
      continue;
    }
    const format = e.isFile() ? formatOf(e.name) : 'unknown';
    if (format === 'media' || format === 'pictures') return 'follows';
    if (format !== 'unknown') holds = 'imports';
  }
  return holds;
}

/** The folder a smart playlist's settings name, or null. */
export function folderOfSettings(json: string | null): string | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as { folder?: unknown };
    return typeof v.folder === 'string' && v.folder !== '' ? v.folder : null;
  } catch {
    return null;
  }
}

/** By path inside the folder, in the folder's own order. */
const inFolderOrder = (relatives: Iterable<string>): string[] =>
  partsInFolderOrder([...relatives], (r) => r, kindRank).flatMap((part) => part.entries);

const NONE_COMING = { coming: [], now: null };

/**
 * A file that has lain unchanged this long is hardly being copied (what copies it gives it its own time at the end): its
 * size need hold still for LAIN_STILL_MS only (alpha.33), as a server's clock may be behind this computer's.
 */
const LAIN_MS = 60_000;
const LAIN_STILL_MS = 500;

const many = (n: number) => n.toLocaleString('en');

export class SmartFolders {
  private readonly followed = new Map<string, Followed>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly max: number;

  constructor(private readonly deps: SmartFolderDeps) {
    this.max = deps.maxFiles ?? SMART_MAX_FILES;
  }

  /**
   * Follow every smart playlist. Drashti starting, it catches up on what changed while it was closed:
   * resolves after that first look.
   */
  start(): Promise<void> {
    for (const r of this.smartPlaylists()) this.follow(r.id, r.folder);
    this.timer = setInterval(() => {
      void this.scanAll();
    }, this.deps.scanMs);
    this.timer.unref();
    return this.scanAll();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const f of this.followed.values()) this.unfollow(f);
    this.followed.clear();
  }

  /** A new smart playlist following `folder`, named after it, at the top of the list; it fills itself. */
  async create(folder: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
    const found = await filesIn(folder, this.max);
    if (!found) return { ok: false, message: 'That folder is not there any more.' };
    if (found.tooMany)
      return {
        ok: false,
        message: `That folder holds more than ${many(this.max)} videos, pictures, sounds and decks, and a smart playlist follows at most ${many(this.max)}. Choose a smaller folder.`,
      };
    await this.deps.turn?.();
    const id = this.deps.playlists.createSmart(freeName(this.deps.playlists, basename(folder)), folder);
    this.deps.log(
      'info',
      `Smart playlists: one made by the operator, following a folder of ${String(found.files.size)} file(s): ${playlistIds([id])}`,
    );
    this.follow(id, folder);
    this.deps.changed(id);
    this.deps.views(this.views());
    // The first look only notes the files (none has held still yet): quick, even for a large folder.
    await this.scan(id);
    return { ok: true, id };
  }

  /**
   * Files and folders dropped on Drashti (Session 56, the owner's words of 11 Nov 2026, item 5: "A folder dragged in is
   * added straight away, with no questions … it becomes a smart playlist that follows that folder"): each folder, at
   * once, a new smart playlist following it, named after it (create), nothing asked. The rest are given back, in the
   * order dropped, for the drop's own place as before: files, a Keynote deck saved as a package, and a folder holding
   * only what a smart playlist never takes but Drashti imports (lyrics, the other program's files), which the import
   * brings into the library as it always did.
   */
  async fromDrop(paths: readonly string[]): Promise<SmartFromDrop> {
    const out: SmartFromDrop = { made: [], files: [], problems: [] };
    for (const path of paths) {
      const found = await stat(path).catch(() => null);
      if (!found?.isDirectory() || formatOf(path) !== 'unknown' || (await folderHolds(path)) === 'imports') {
        out.files.push(path);
        continue;
      }
      const made = await this.create(path);
      if (made.ok) out.made.push(made.id);
      else out.problems.push(made.message);
    }
    return out;
  }

  /**
   * combine27: where a video combined from this smart playlist is saved in its folder: beside the file of the last
   * chosen row still in it (`nearItemId`) when that row is one of the folder's files, else in the followed folder itself.
   * Null, so no copy and a log line, when the playlist follows no folder, the folder is gone, one more file would take
   * it past the most a smart playlist follows, or the place is not inside the followed folder: Main never trusts a stored
   * place (the lead's condition a).
   */
  async combineFolder(playlistId: string, nearItemId: string | null): Promise<string | null> {
    const f = this.followed.get(playlistId);
    if (!f) return null;
    const found = await filesIn(f.folder, this.max - 1);
    const root = await realpath(f.folder).catch(() => null);
    if (!found || found.tooMany || root === null) {
      this.deps.log(
        'info',
        'Smart playlists: a combined video was not saved into its followed folder (gone or full)',
      );
      return null;
    }
    const near =
      nearItemId === null
        ? undefined
        : (this.deps.db
            .prepare(
              "SELECT relative FROM smart_files WHERE playlist_id = ? AND item_id = ? AND state = 'ok'",
            )
            .get(playlistId, nearItemId) as { relative: string } | undefined);
    // That file's folder gone meanwhile: the followed folder itself.
    const dir = near
      ? ((await realpath(dirname(join(f.folder, ...near.relative.split('/')))).catch(() => null)) ?? root)
      : root;
    if (!within(root, dir)) {
      this.deps.log(
        'info',
        'Smart playlists: a combined video was not saved: its place is outside the followed folder',
      );
      return null;
    }
    return dir;
  }

  /**
   * combine27: a combined video's file saved into the followed folder, remembered as the file of its new row with its
   * own size and time, as the follower remembers what it imported: it never imports it again. False for a file that is
   * not inside the folder, or a playlist that follows none.
   */
  async kept(playlistId: string, file: string, itemId: string): Promise<boolean> {
    const f = this.followed.get(playlistId);
    if (!f) return false;
    const root = await realpath(f.folder).catch(() => null);
    const real = await realpath(file).catch(() => null);
    if (root === null || real === null || real === root || !within(root, real)) return false;
    const s = await stat(real).catch(() => null);
    if (!s?.isFile()) return false;
    this.deps.db
      .prepare(SAVE_SMART_FILE)
      .run(
        playlistId,
        pathInside(root, real).split(sep).join('/'),
        s.size,
        Math.round(s.mtimeMs),
        itemId,
        'ok',
      );
    return true;
  }

  /** How each smart playlist's following goes, for the window. */
  views(): SmartPlaylistView[] {
    return [...this.followed.values()].map((f) => f.view);
  }

  /**
   * Take out the items whose files are gone (the one button), as removing items does: Undo brings them back
   * (itemsRestored). A file of the same name later is a new one. The items taken out.
   */
  removeMissing(playlistId: string): string[] {
    const ids = (
      this.deps.db
        .prepare(
          "SELECT item_id FROM smart_files WHERE playlist_id = ? AND state = 'missing' AND item_id IS NOT NULL",
        )
        .all(playlistId) as { item_id: string }[]
    ).map((r) => r.item_id);
    const removed = this.deps.db.transaction(() => {
      const out = this.deps.playlists.removeItems(ids);
      this.deps.db
        .prepare("UPDATE smart_files SET state = 'removed' WHERE playlist_id = ? AND state = 'missing'")
        .run(playlistId);
      return out;
    })();
    const f = this.followed.get(playlistId);
    if (f) this.setView(f, { missing: 0 });
    if (removed.length > 0) this.deps.changed(playlistId);
    return removed;
  }

  /** Items brought back (Undo): those taken out as missing are missing again, until their files are back. */
  itemsRestored(itemIds: readonly string[]): void {
    const back = this.deps.db.prepare(
      "UPDATE smart_files SET state = 'missing' WHERE item_id = ? AND state = 'removed' RETURNING playlist_id",
    );
    const playlists = new Set<string>();
    for (const id of itemIds)
      for (const r of back.all(id) as { playlist_id: string }[]) playlists.add(r.playlist_id);
    for (const id of playlists) {
      const f = this.followed.get(id);
      if (f) this.setView(f, { missing: this.missingCount(id) });
      void this.scan(id);
    }
  }

  /** Playlists were deleted or brought back: stop or start following them. Resolves after a first look. */
  async refresh(): Promise<void> {
    const now = this.smartPlaylists();
    const ids = new Set(now.map((r) => r.id));
    for (const [id, f] of this.followed)
      if (!ids.has(id)) {
        this.unfollow(f);
        this.followed.delete(id);
      }
    const back = now.filter((r) => !this.followed.has(r.id));
    for (const r of back) this.follow(r.id, r.folder);
    this.deps.views(this.views());
    for (const r of back) await this.scan(r.id);
  }

  /**
   * Look at a playlist's folder: what is new and settled is imported, what is gone is marked. Asked while
   * a look is going, it looks once more after it (however many ask meanwhile), and resolves after that.
   */
  scan(playlistId: string): Promise<void> {
    const f = this.followed.get(playlistId);
    if (!f || this.stopped) return Promise.resolve();
    if (f.running) {
      f.again ??= f.running.then(() => {
        f.again = null;
        return this.scan(playlistId);
      });
      return f.again;
    }
    const look = async () => {
      try {
        await this.scanOnce(playlistId, f);
      } catch (error) {
        this.deps.log(
          'warn',
          `Smart playlists: a followed folder could not be read (${(error as Error).name})`,
        );
      } finally {
        f.running = null;
      }
      // Files waiting to settle: look again once they could have (unless it was stopped or deleted meanwhile).
      if (f.pending.size > 0 && this.followed.get(playlistId) === f)
        this.soon(playlistId, f, this.deps.settleMs);
    };
    f.running = look();
    return f.running;
  }

  private smartPlaylists(): { id: string; folder: string }[] {
    const rows = this.deps.db
      .prepare("SELECT id, settings FROM playlists WHERE kind = 'smart' AND deleted_at IS NULL")
      .all() as { id: string; settings: string | null }[];
    return rows.flatMap((r) => {
      const folder = folderOfSettings(r.settings);
      return folder ? [{ id: r.id, folder }] : [];
    });
  }

  private follow(playlistId: string, folder: string): void {
    const f: Followed = {
      folder,
      pending: new Map(),
      cut: new Map(),
      stops: new ImportStops((notice) => this.deps.importNotice(notice)),
      later: new Map(),
      coming: new Set(),
      running: null,
      again: null,
      soon: null,
      stopWatching: null,
      view: {
        playlistId,
        folder,
        state: 'following',
        adding: 0,
        coming: [],
        now: null,
        copying: [],
        stalled: [],
        missing: this.missingCount(playlistId),
      },
    };
    this.followed.set(playlistId, f);
    this.watchFolder(playlistId, f);
  }

  private unfollow(f: Followed): void {
    f.stopWatching?.();
    f.stopWatching = null;
    f.soon?.();
    f.soon = null;
  }

  /** File-system events (where they work) bring the next look sooner. */
  private watchFolder(playlistId: string, f: Followed): void {
    f.stopWatching?.();
    f.stopWatching =
      this.deps.watch?.(f.folder, () => {
        this.soon(playlistId, f, 300);
      }) ?? null;
  }

  private soon(playlistId: string, f: Followed, ms: number): void {
    if (f.soon) return;
    const run = () => {
      f.soon = null;
      void this.scan(playlistId);
    };
    const schedule =
      this.deps.schedule ??
      ((delayMs: number, then: () => void) => {
        const t = setTimeout(then, delayMs);
        t.unref();
        return () => {
          clearTimeout(t);
        };
      });
    f.soon = schedule(ms, run);
  }

  private setView(f: Followed, change: Partial<SmartPlaylistView>): void {
    const next = { ...f.view, ...change };
    if (JSON.stringify(next) === JSON.stringify(f.view)) return;
    f.view = next;
    this.deps.views(this.views());
  }

  private async scanAll(): Promise<void> {
    for (const id of [...this.followed.keys()]) await this.scan(id);
  }

  private rows(playlistId: string): Map<string, Row> {
    const rows = this.deps.db
      .prepare('SELECT relative, size, mtime_ms, item_id, state FROM smart_files WHERE playlist_id = ?')
      .all(playlistId) as Row[];
    return new Map(rows.map((r) => [r.relative, r]));
  }

  private missingCount(playlistId: string): number {
    return (
      this.deps.db
        .prepare("SELECT COUNT(*) AS n FROM smart_files WHERE playlist_id = ? AND state = 'missing'")
        .get(playlistId) as { n: number }
    ).n;
  }

  /**
   * Whether the operator took a file's item out: the row taken out of the playlist (Remove from playlist, its folder
   * removed, its media deleted), what it shows deleted from the library (a deck's card stays, marked), or gone for
   * good since (purged 30 days after it was deleted).
   */
  private takenOut(itemId: string): boolean {
    const row = this.deps.db
      .prepare(
        `SELECT i.deleted_at IS NOT NULL OR p.deleted_at IS NOT NULL OR m.deleted_at IS NOT NULL AS out
           FROM playlist_items i
           LEFT JOIN presentations p ON p.id = i.presentation_id
           LEFT JOIN media m ON m.id = i.media_id
          WHERE i.id = ?`,
      )
      .get(itemId) as { out: number } | undefined;
    return row === undefined || row.out === 1;
  }

  private setState(playlistId: string, relative: string, state: Row['state']): void {
    this.deps.db
      .prepare('UPDATE smart_files SET state = ? WHERE playlist_id = ? AND relative = ?')
      .run(state, playlistId, relative);
  }

  private async scanOnce(playlistId: string, f: Followed): Promise<void> {
    const found = await filesIn(f.folder, this.max);
    if (!found) {
      // Not there (a USB stick taken out): keep everything as it is, and look again later.
      if (f.view.state !== 'folder-gone')
        this.deps.log('info', 'Smart playlists: a followed folder is not there');
      f.pending.clear();
      f.cut.clear();
      f.stops.clear();
      f.later.clear();
      this.setView(f, { state: 'folder-gone', adding: 0, ...NONE_COMING, copying: [], stalled: [] });
      return;
    }
    if (f.view.state === 'folder-gone') {
      this.deps.log('info', 'Smart playlists: a followed folder is back');
      // A folder taken away and back is a new folder to the system: watch it again.
      this.watchFolder(playlistId, f);
    }
    if (found.tooMany) {
      // Which files are past the limit is anyone's guess: add and mark nothing until some go.
      f.pending.clear();
      f.cut.clear();
      f.stops.clear();
      this.setView(f, { state: 'too-many', adding: 0, ...NONE_COMING, copying: [], stalled: [] });
      return;
    }
    const rows = this.rows(playlistId);
    const now = this.deps.now();
    let marked = false;
    const unread = (relative: string) =>
      found.unread.some((at) => relative === at || relative.startsWith(`${at}/`));
    // Gone: marked missing; the item stays until the button takes it out.
    for (const r of rows.values())
      if (r.state === 'ok' && !found.files.has(r.relative) && !unread(r.relative)) {
        this.setState(playlistId, r.relative, 'missing');
        marked = true;
      }
    const seenBefore = new Set(f.pending.keys());
    const ready: string[] = [];
    const stalled: string[] = [];
    let lain = false;
    const lainStill = Math.min(LAIN_STILL_MS, this.deps.settleMs);
    for (const [relative, s] of found.files) {
      // Its missing item was taken out: back, it is a new file.
      const r = rows.get(relative)?.state === 'removed' ? undefined : rows.get(relative);
      if (r?.size === s.size && r.mtime_ms === s.mtimeMs) {
        // As it was imported. Back again after it was gone: no longer missing.
        if (r.state === 'missing') {
          this.setState(playlistId, relative, 'ok');
          marked = true;
        }
        f.pending.delete(relative);
        continue;
      }
      // Taken out of the playlist, or deleted from the library, by the operator (alpha.15, the owner's "deleted things
      // come back after a restart"): never imported again by itself, however its file changes (a cloud folder fetching
      // it again gives it a new time). Undo brings it back, and the next look then takes the file as it is now.
      if (r?.item_id && this.takenOut(r.item_id)) {
        f.pending.delete(relative);
        continue;
      }
      const later = f.later.get(relative);
      if (
        later?.size === s.size &&
        later.mtimeMs === s.mtimeMs &&
        (later.room === null || this.deps.freeBytes() < later.room)
      ) {
        f.pending.delete(relative);
        continue;
      }
      // Not whole and unchanged for 2 minutes (Q60-31): its copy stopped, or it is damaged. Never taken by itself, and
      // not waited on either: the light scans look at it again, and it is judged again once it changes.
      const cut = f.cut.get(relative);
      if (cut?.size === s.size && cut.mtimeMs === s.mtimeMs && now - cut.since >= UNFINISHED_MS) {
        f.pending.delete(relative);
        stalled.push(relative);
        continue;
      }
      if (f.stops.leaves(relative, s)) continue;
      // New, or changed: ready once its size has held still for the settle time, seen so before if it has lain there.
      const seen = f.pending.get(relative);
      if (seen?.size !== s.size || seen.mtimeMs !== s.mtimeMs)
        if (now - s.mtimeMs >= LAIN_MS) {
          f.pending.set(relative, { ...s, since: now - this.deps.settleMs + lainStill });
          lain = true;
          continue;
        }
      if (heldStill(f.pending, relative, s, now, this.deps.settleMs)) ready.push(relative);
    }
    for (const relative of f.pending.keys()) if (!found.files.has(relative)) f.pending.delete(relative);
    f.stops.keep(found.files);
    for (const seen of [f.cut, f.later])
      for (const relative of seen.keys()) if (!found.files.has(relative)) seen.delete(relative);
    // Held still, but its own structure says it is still being copied (Q60-31: a copy that stalled): it waits on, as
    // one whose size has not held still, never taken half-written; the playlist's line names it.
    const copying: string[] = [];
    const whole: string[] = [];
    for (const relative of ready) {
      const s = found.files.get(relative);
      if (!s) continue;
      const { wholeness, stalledMs } = await wholeNow(
        f.cut,
        relative,
        join(f.folder, ...relative.split('/')),
        s,
        now,
      );
      if (wholeness !== 'cut') whole.push(relative);
      else if (stalledMs < UNFINISHED_MS) copying.push(relative);
      else {
        f.pending.delete(relative);
        stalled.push(relative);
      }
    }
    f.coming = new Set([...f.pending.keys()].filter((relative) => !this.known(rows.get(relative))));
    // On air or recording (Session 28): what held still waits, and is looked at again after the settle time.
    const waiting = whole.length > 0 && (this.deps.onAir?.() ?? false);
    this.setView(f, {
      state: waiting ? 'waiting' : 'following',
      adding: f.pending.size,
      ...this.onTheirWay(f),
      copying,
      stalled,
      missing: this.missingCount(playlistId),
    });
    if (marked) this.deps.changed(playlistId);
    // For a file first seen now: one that grows for hours (a recording in the folder) had a process made ready every two
    // minutes, all evening.
    if (!waiting && [...f.pending.keys()].some((relative) => !seenBefore.has(relative)))
      this.deps.importSoon?.();
    // Noted in this look, and brought in by the next: whoever made the playlist waits for no import.
    if (lain) this.soon(playlistId, f, lainStill);
    if (whole.length === 0 || waiting) return;
    const waited = new Map(f.later);
    const wentOn = await f.stops.take(
      inFolderOrder(whole),
      found.files,
      (part) => this.importReady(playlistId, f, part, found.files, rows),
      () => this.followed.get(playlistId) === f && !(this.deps.onAir?.() ?? false),
    );
    if (wentOn) return;
    // Cancelled: what has not come in does not begin again by itself either, tried before the Cancel or not.
    const saved = this.rows(playlistId);
    for (const relative of whole) {
      const s = found.files.get(relative);
      f.pending.delete(relative);
      if (!s || f.stops.leaves(relative, s)) continue;
      const row = saved.get(relative);
      const came = row?.state !== 'removed' && row?.size === s.size && row.mtime_ms === s.mtimeMs;
      // Put off by this very import (no room): it keeps its reason.
      const putOff = f.later.get(relative) !== waited.get(relative);
      if (!came && !putOff) f.later.set(relative, { ...s, room: null });
    }
  }

  /** A file with an item already is replaced in place; any other joins as a new row. */
  private known(row: Row | undefined): boolean {
    return row !== undefined && row.item_id !== null && row.state !== 'removed';
  }

  /** The rows to come, as the window shows them; `now`, the one being brought in. */
  private onTheirWay(f: Followed, now: string | null = null): Pick<SmartPlaylistView, 'coming' | 'now'> {
    return { coming: inFolderOrder(f.coming).slice(0, SMART_COMING_MAX), now };
  }

  private async importReady(
    playlistId: string,
    f: Followed,
    ready: readonly string[],
    files: ReadonlyMap<string, Found>,
    rows: ReadonlyMap<string, Row>,
  ): Promise<Taken> {
    // The import stopped at one of them, and the others are taken again: not those that joined before it did.
    const now = this.rows(playlistId);
    const inAlready = (relative: string) => {
      const [row, s] = [now.get(relative), files.get(relative)];
      return row?.state === 'ok' && row.size === s?.size && row.mtime_ms === s.mtimeMs;
    };
    const given: FolderFile[] = ready
      .filter((relative) => !inAlready(relative))
      .map((relative) => ({ path: join(f.folder, ...relative.split('/')), relative }));
    if (given.length === 0) return 'taken';
    /** Those in the playlist already, as the import went on, and how far its report has been read. */
    const joined = await this.joinAtOnce(playlistId, f, given, files, rows);
    const early = [...joined];
    let read = 0;
    let again = 0;
    let late: NodeJS.Timeout | null = null;
    let joining: Promise<void> | null = null;
    let more = false;
    let over = false;
    const joinSoFar = async (runId: string) => {
      let [from, seen] = [0, 0];
      let came: FolderFile[] = [];
      try {
        await this.write(playlistId, f, () => {
          from = performance.now();
          const items = this.deps.cameSoFar?.(runId, read) ?? [];
          seen = items.length;
          const made = madeFrom(items, given);
          came = given.filter((g) => made.has(g.relative) && !joined.has(g.relative));
          if (came.length > 0) this.join(playlistId, items, came, files, rows);
        });
      } catch {
        // The library is held by another, or the playlist is gone: they join with the rest at the import's end.
        return;
      }
      read += seen;
      if (came.length === 0) return;
      for (const g of came) {
        joined.add(g.relative);
        f.pending.delete(g.relative);
        f.coming.delete(g.relative);
      }
      // The list first: the window lets go of the row on its way once it has read the one that is in.
      this.deps.changed(playlistId);
      this.setView(f, { adding: f.pending.size, ...this.onTheirWay(f, f.view.now) });
      // Thousands of small files: the playlist is read and told of a small part of the time only.
      again = performance.now() + Math.max(500, 10 * (performance.now() - from));
    };
    const joinSoon = (runId: string) => {
      if (over || late) return;
      if (joining) {
        more = true;
        return;
      }
      late = setTimeout(
        () => {
          late = null;
          joining = joinSoFar(runId).finally(() => {
            joining = null;
            if (more) joinSoon(runId);
            more = false;
          });
        },
        Math.max(0, again - performance.now()),
      );
    };
    const follow: RunFollower = {
      at: (file) => {
        const now = given.find((g) => !joined.has(g.relative) && basename(g.path) === file);
        if (now && f.coming.has(now.relative)) this.setView(f, this.onTheirWay(f, now.relative));
      },
      came: joinSoon,
    };
    // A changed file replaces what it was in the library: the folder is the playlist's own.
    const result = await this.deps
      .importFiles(
        given.map((g) => g.path),
        { onConflict: 'replace', automatic: true },
        follow,
      )
      .finally(async () => {
        over = true;
        if (late) clearTimeout(late);
        await joining;
      });
    const rest = given.filter((g) => !joined.has(g.relative));
    await this.deps.rowsSettled?.();
    this.forgetDropped(playlistId, early);
    if (!result.ok && result.ended === 'cancelled') return result.ended;
    if (!result.ok) {
      this.deps.log('warn', 'Smart playlists: files from a followed folder could not be imported');
      // Stopped at one of them: those it was through with are in, and are not tried again with the rest.
      for (const g of rest) f.pending.delete(g.relative);
      this.setView(f, { adding: f.pending.size, ...this.onTheirWay(f) });
      return result.ended ?? 'taken';
    }
    for (const g of given) {
      f.pending.delete(g.relative);
      f.coming.delete(g.relative);
    }
    const { status, items } = this.deps.report(result.runId) ?? { status: 'done', items: [] };
    const made = madeFrom(items, rest);
    const later = await this.notCameTo(rest, made, items, status === 'cancelled');
    // The playlist was deleted meanwhile: nothing to add them to.
    if (this.followed.get(playlistId) !== f) return 'taken';
    for (const g of given) {
      const room = later.get(g.relative);
      const s = files.get(g.relative);
      if (room === undefined || !s) f.later.delete(g.relative);
      else f.later.set(g.relative, { ...s, room });
    }
    const last = rest.filter((g) => !later.has(g.relative));
    if (last.length > 0)
      await this.write(playlistId, f, () => {
        this.join(playlistId, items, last, files, rows);
      });
    const fresh = given.filter((g) => !this.known(rows.get(g.relative))).length;
    this.deps.log(
      'info',
      `Smart playlists: ${String(fresh)} new and ${String(given.length - fresh)} changed file(s) from a followed folder`,
    );
    this.deps.changed(playlistId);
    this.setView(f, {
      adding: f.pending.size,
      ...this.onTheirWay(f),
      missing: this.missingCount(playlistId),
    });
    this.deps.importNotice({ runId: result.runId });
    return status === 'cancelled' ? status : 'taken';
  }

  /**
   * The videos, pictures and sounds join at once, each playing from where it lies while its import goes on; the rest as
   * they come in.
   */
  private async joinAtOnce(
    playlistId: string,
    f: Followed,
    given: readonly FolderFile[],
    files: ReadonlyMap<string, Found>,
    rows: ReadonlyMap<string, Row>,
  ): Promise<Set<string>> {
    const at = new Map((await this.deps.rowsAtOnce?.(given.map((g) => g.path)))?.map((c) => [c.path, c]));
    const came = given.filter((g) => at.has(g.path));
    if (came.length === 0) return new Set();
    const items = came.flatMap((g): ImportItemReport[] => {
      const c = at.get(g.path);
      return c
        ? [
            {
              id: c.id,
              sourcePath: g.path,
              format: 'media',
              outcome: 'imported',
              name: c.name,
              target: { kind: 'media', id: c.id },
              counts: NO_COUNTS,
              message: null,
              issues: [],
            },
          ]
        : [];
    });
    try {
      await this.write(playlistId, f, () => {
        this.join(playlistId, items, came, files, rows);
      });
    } catch {
      // They join as they come in.
      return new Set();
    }
    for (const g of came) {
      f.pending.delete(g.relative);
      f.coming.delete(g.relative);
    }
    this.deps.changed(playlistId);
    this.setView(f, { adding: f.pending.size, ...this.onTheirWay(f) });
    return new Set(came.map((g) => g.relative));
  }

  /** Rows that went again with a cancelled import: their files are ones it never came to, not taken out by hand. */
  private forgetDropped(playlistId: string, early: readonly string[]): void {
    const forget = this.deps.db.prepare(
      `DELETE FROM smart_files WHERE playlist_id = ? AND relative = ?
          AND NOT EXISTS (SELECT 1 FROM playlist_items i WHERE i.id = smart_files.item_id)`,
    );
    this.deps.db.transaction(() => {
      for (const relative of early) forget.run(playlistId, relative);
    })();
  }

  /** Writes all of it or nothing, in its turn, while the playlist is there. */
  private write(playlistId: string, f: Followed, write: () => void): Promise<void> {
    const allowed = () => !this.stopped && this.followed.get(playlistId) === f;
    if (this.deps.write) return this.deps.write(allowed, write);
    return new Promise((resolve) => {
      if (!allowed()) throw new Error('The playlist is gone.');
      this.deps.db.transaction(write).immediate();
      resolve();
    });
  }

  /** What an import made of these files, into the playlist, each file remembered with its item. */
  private join(
    playlistId: string,
    items: readonly ImportItemReport[],
    came: readonly FolderFile[],
    files: ReadonlyMap<string, Found>,
    rows: ReadonlyMap<string, Row>,
  ): void {
    const made = madeFrom(items, came);
    // Files with an item already (changed, or back changed) are replaced in place; the rest join.
    const fresh = came.filter((g) => !this.known(rows.get(g.relative)));
    const changed = came.filter((g) => this.known(rows.get(g.relative)));
    const had = new Set(this.deps.playlists.itemsOf(playlistId).map((i) => i.id));
    addToFolderParts(this.deps.playlists, playlistId, items, fresh);
    // Each file remembers its item: the new items, matched by what they point at.
    const added = this.deps.playlists.itemsOf(playlistId).filter((i) => !had.has(i.id));
    const itemFor = (m: NewItem | undefined): string | null => {
      if (!m) return null;
      const at = added.findIndex(
        (i) =>
          (m.kind === 'presentation' && i.kind === 'presentation' && i.presentationId === m.presentationId) ||
          (m.kind === 'media' && i.kind === 'media' && i.mediaId === m.mediaId),
      );
      if (at < 0) return null;
      const [hit] = added.splice(at, 1);
      return hit?.id ?? null;
    };
    const save = this.deps.db.prepare(SAVE_SMART_FILE);
    this.deps.db.transaction(() => {
      for (const g of fresh) {
        const s = files.get(g.relative);
        const itemId = itemFor(made.get(g.relative));
        save.run(playlistId, g.relative, s?.size ?? 0, s?.mtimeMs ?? 0, itemId, itemId ? 'ok' : 'failed');
      }
      // A changed file: its item now points at what the file became (a replaced deck keeps its own id).
      for (const g of changed) {
        const s = files.get(g.relative);
        const itemId = rows.get(g.relative)?.item_id ?? null;
        const m = made.get(g.relative);
        if (itemId && m) this.deps.playlists.retarget(itemId, m);
        save.run(playlistId, g.relative, s?.size ?? 0, s?.mtimeMs ?? 0, itemId, 'ok');
      }
    })();
  }

  /**
   * The files an import made nothing of for no fault of theirs (alpha.31), remembered before as files that will not
   * import, and so never looked at again: it was cancelled, the file is gone (its drive taken out), or there was no
   * room. Each with its `room` (Followed.later).
   */
  private async notCameTo(
    given: readonly FolderFile[],
    made: ReadonlyMap<string, NewItem>,
    items: readonly ImportItemReport[],
    cancelled: boolean,
  ): Promise<Map<string, number | null>> {
    const out = new Map<string, number | null>();
    const free = this.deps.freeBytes();
    for (const g of given) {
      if (made.has(g.relative)) continue;
      const fixes = items.find((i) => i.sourcePath === g.path)?.issues.map((issue) => issue.fix) ?? [];
      const fix = fixes.find((x) => x?.kind === 'free-space');
      const needs = fix?.kind === 'free-space' ? free + fix.neededBytes : LINK_KEEP_FREE_BYTES;
      if (cancelled) out.set(g.relative, null);
      else if (free < needs) out.set(g.relative, needs);
      else if (!(await stat(g.path).catch(() => null))) out.set(g.relative, 0);
    }
    return out;
  }
}

/**
 * Watching with Node's fs.watch: a folder and its subfolders, on macOS and Windows. `failed` hears when
 * watching stops with an error (the drop folder then looks again and watches again: Session 28).
 */
export function nodeWatch(dir: string, changed: () => void, failed?: () => void): (() => void) | null {
  let watcher: FSWatcher;
  try {
    watcher = watch(dir, { recursive: true, persistent: false }, () => {
      changed();
    });
  } catch {
    return null;
  }
  // A folder taken away ends its watch; the scan carries on.
  watcher.on('error', () => {
    watcher.close();
    failed?.();
  });
  return () => {
    watcher.close();
  };
}
