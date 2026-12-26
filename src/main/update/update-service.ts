import { checkedUpdateFetch, type UpdateFetch } from './checked-fetch';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { z } from 'zod';
import type { UpdateFile, UpdateManifest, UpdateResult, UpdateView } from '../../shared/help/updates';
import {
  compareVersions,
  fileUrlAllowed,
  MANIFEST_MAX_BYTES,
  manifestUrl,
  updateManifestSchema,
} from '../../shared/help/updates';
import { RateGate } from '../app/rate-gate';
import { removeSync, throughLock, writePrivateState } from '../files/state-file';
import { downloadFile, DownloadStopped, sha512Of } from './download';
import { FILE_CHANGED, type Installer } from './installer';

/*
 * Updates as the main process (or a node) runs them (shared/help/updates.ts).
 * Nothing happens by itself but a look once a day, when an admin allowed
 * it: an admin checks, downloads (at a limited speed, waiting while the
 * stream is on air or recording) and says to install when Drashti quits.
 * The installer starts only then, and Drashti never starts itself again.
 * Files live in Updates/ in the data folder; pending.json says what to
 * install at the next quit, so a crash in between keeps the admin's say-so.
 */

const PENDING = 'pending.json';
const DAY_MS = 24 * 3600 * 1000;
const pendingSchema = z.object({
  version: z.string(),
  file: z.string(),
  sha512: z.string(),
  /** A node matching its Main's version (Session 30): only then is an older one installed. */
  matchMain: z.boolean().optional(),
  /** A signed Mac was given it at a start, and no quit has come since (alpha.31). */
  given: z.literal(true).optional(),
  /** Why the last quit did not install it (no room on the drive): said in the update window at the next start (alpha.31). */
  why: z.string().optional(),
});
type Pending = z.infer<typeof pendingSchema>;
const NOT_SAVED =
  'This could not be saved on this computer’s drive. Free up some space, then choose it again.';
const NOT_TURNED_OFF =
  'This could not be turned off just now: the update still installs when Drashti quits. Try again in a moment.';
const SHA512 = /^[A-Za-z0-9+/]{86}==$/u;

/** A file's size, time and identity, as checked: one changed since is refused at quit. */
interface Checked {
  file: string;
  size: number;
  mtimeMs: number;
  ino: number;
}

/** The same file as checked: its size, time and identity unchanged. */
const sameAs = (a: Checked | null, b: Checked | null): boolean =>
  a !== null &&
  b !== null &&
  a.file === b.file &&
  a.size === b.size &&
  a.mtimeMs === b.mtimeMs &&
  a.ino === b.ino;

const checkedNow = (file: string): Checked | null => {
  try {
    const s = statSync(file);
    return { file, size: s.size, mtimeMs: s.mtimeMs, ino: s.ino };
  } catch {
    return null;
  }
};

/** The answer's body as text, refused past `max` bytes (Session 30: a manifest is small). */
async function textUpTo(response: Response, max: number): Promise<string | null> {
  const told = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(told) && told > max) return null;
  const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      // Given up unread. A connection that failed meanwhile fails the giving up too: caught here (QA24-CRASH-1; it was
      // left to fail uncaught in the main process). The check says the answer was refused.
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export interface UpdateDeps {
  current: string;
  platform: string;
  arch: string;
  /** Where releases are (UPDATE_BASE; the tests' own server in tests). */
  base: string;
  /** The Updates folder in the data folder. */
  dir: string;
  fetch: UpdateFetch;
  installer: Installer;
  /** The stream is on air or recording: downloads wait. */
  onAir(): boolean;
  /** Whether an admin allowed a look once a day, and keeping that (null on a node: never). */
  autoCheck: { get(): boolean; set(on: boolean): void } | null;
  now(): number;
  changed(view: UpdateView): void;
  log(level: 'info' | 'warn', message: string): void;
  /** The download speed (4 MB/s unless a test says). */
  bytesPerSecond?: number;
  /** A packaged Drashti: an update's files come from GitHub only (Session 30). */
  packaged: boolean;
}

export class UpdateService {
  private phase: UpdateView['phase'] = 'idle';
  private manifest: UpdateManifest | null = null;
  private progress: { done: number; total: number } | null = null;
  private waitingFor: string | null = null;
  private message: string | null = null;
  private checkedAt: number | null = null;
  private installOnQuit = false;
  /** A signed Mac has taken the update: it installs when Drashti quits, whatever is said after. */
  private taken = false;
  /** The say-so a signed Mac was given at this start. */
  private given: Pending | null = null;
  private downloaded: string | null = null;
  private cancelled = false;
  private networkAbort = new AbortController();
  private holdThisQuit = false;
  private dailyTimer: NodeJS.Timeout | null = null;
  private lastSent = '';
  /** The file to install, as it was when last checked against its SHA-512. */
  private checked: Checked | null = null;
  /** The SHA-512 its release names (base64), given to the installer at quit to check it once more, last (D5). */
  private checkedSha512: string | null = null;
  /** The manifest came from asking for one version (a node matching Main). */
  private askedFor: string | null = null;

  constructor(private readonly deps: UpdateDeps) {
    mkdirSync(deps.dir, { recursive: true });
    const pending = this.readPending();
    if (pending) this.takePending(pending);
    this.clearInstalled(pending?.file ?? null);
    this.scheduleDaily();
  }

  /** On a node (no daily look of its own). */
  private get node(): boolean {
    return this.deps.autoCheck === null;
  }

  /**
   * An admin's say-so from before a restart (or a crash) still stands (Session 30): for a newer version
   * only (an older one only on a node matching its Main), for a file in Updates/ with its SHA-512 that
   * still matches it. The file is checked again in the background (a big installer takes a moment); until
   * then nothing is installed, and a quit meanwhile leaves the say-so for the next one.
   */
  private takePending(p: Pending): void {
    const drop = (why: string | null) => {
      if (why) this.deps.log('warn', `Updates: the update waiting to install was not taken (${why})`);
      this.forget();
      this.phase = 'idle';
    };
    const file = resolve(p.file);
    const rel = relative(resolve(this.deps.dir), file);
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || !existsSync(file)) {
      drop('its file is not in the Updates folder');
      return;
    }
    const order = compareVersions(p.version, this.deps.current);
    if (order === 0) {
      // Installed: done with.
      drop(null);
      return;
    }
    if (order < 0 && !(this.node && p.matchMain === true)) {
      drop(`${p.version} is older than this Drashti`);
      return;
    }
    if (!SHA512.test(p.sha512)) {
      drop('no checksum');
      return;
    }
    const read = async () => {
      if ((await sha512Of(file)) !== p.sha512) {
        drop('its file changed after it was checked');
        rmSync(file, { force: true });
        this.changed();
        return;
      }
      // A signed Mac is given it again: one that crashed as it took it has nothing to install at the quit (alpha.31).
      const mac = this.deps.platform === 'darwin';
      const ready = mac ? await this.giveAgain(p, file) : { ok: true as const };
      if (!ready.ok) {
        drop(ready.cause ?? 'this Mac would not take it');
        this.message = ready.message;
      } else if (p.why !== undefined) {
        // Said at this start only: by the next there may be room.
        this.message = p.why;
        this.waitWith(undefined);
      }
      this.taken = mac && ready.ok;
      this.checked = checkedNow(file);
      this.checkedSha512 = p.sha512;
      this.installOnQuit = ready.ok;
      this.downloaded = file;
      this.askedFor = p.matchMain ? p.version : null;
      this.phase = 'ready';
      this.manifest = {
        app: 'drashti',
        version: p.version,
        releasedAt: '',
        notes: '',
        source: '',
        files: [],
      };
      this.changed();
    };
    // Until it is ready no other is looked for: that one would have been offered, then this one again.
    this.phase = 'checking';
    void read().catch(() => {
      drop('its file cannot be read');
      this.changed();
    });
  }

  /** Once: a Mac that stopped again before a quit would be given it, and stop, at every start. */
  private async giveAgain(p: Pending, file: string): ReturnType<Installer['prepare']> {
    if (p.given)
      return {
        ok: false,
        cause: 'Drashti stopped before it quit, after this Mac was given it at a start',
        message:
          'Drashti stopped after this Mac was given the update, so it is not given again by itself. To try once more, turn this on again.',
      };
    try {
      this.keep({ ...p, given: true });
    } catch {
      return { ok: false, cause: 'its say-so could not be saved', message: NOT_SAVED };
    }
    this.given = p;
    const ready = await this.deps.installer.prepare(file, p.version);
    if (!ready.ok) this.given = null;
    return ready;
  }

  private keep(p: Pending): void {
    writeFileSync(join(this.deps.dir, PENDING), `${JSON.stringify(p)}\n`);
  }

  /**
   * The downloads of this version and of older ones go, whole or part way (alpha.31): each update left its own in the
   * data folder for good, some hundred MB at a time. Never the one that waits to install, nor a file named otherwise.
   */
  private clearInstalled(waiting: string | null): void {
    const gone = (run: () => void) => {
      try {
        run();
      } catch {
        this.deps.log('warn', 'Updates: the download of an installed update could not be removed');
      }
    };
    gone(() => {
      for (const entry of readdirSync(this.deps.dir, { withFileTypes: true })) {
        const version = /^(\d+\.\d+\.\d+(?:-[\da-z.]+)?)-Drashti-/iu.exec(entry.name)?.[1];
        const file = join(this.deps.dir, entry.name);
        if (
          !entry.isFile() ||
          version === undefined ||
          (waiting !== null && resolve(waiting) === resolve(file))
        )
          continue;
        // Each by itself: Windows may still hold the installer that has just started Drashti.
        if (compareVersions(version, this.deps.current) <= 0)
          gone(() => {
            rmSync(file, { force: true });
          });
      }
    });
  }

  private readPending(): Pending | null {
    try {
      return pendingSchema.parse(JSON.parse(readFileSync(join(this.deps.dir, PENDING), 'utf8')));
    } catch {
      return null;
    }
  }

  view(): UpdateView {
    const m = this.manifest;
    const file = m ? this.fileFor(m) : null;
    return {
      current: this.deps.current,
      phase: this.phase,
      offer: m
        ? { version: m.version, notes: m.notes, size: file?.size ?? 0, releasedAt: m.releasedAt }
        : null,
      progress: this.phase === 'downloading' || this.phase === 'waiting' ? this.progress : null,
      waitingFor: this.phase === 'waiting' ? this.waitingFor : null,
      installOnQuit: this.installOnQuit,
      install: this.deps.installer.mode,
      message: this.message,
      checkedAt: this.checkedAt,
      autoCheck: this.deps.autoCheck?.get() ?? false,
    };
  }

  private changed(): void {
    const view = this.view();
    const sent = JSON.stringify(view);
    if (sent === this.lastSent) return;
    this.lastSent = sent;
    this.deps.changed(view);
  }

  private fileFor(m: UpdateManifest): UpdateFile | null {
    const kind = this.deps.platform === 'win32' ? 'nsis' : 'zip';
    return (
      m.files.find(
        (f) => f.platform === this.deps.platform && f.arch === this.deps.arch && f.kind === kind,
      ) ?? null
    );
  }

  private fetch(url: string, init: { headers: Record<string, string> }): Promise<Response> {
    return checkedUpdateFetch(this.deps.fetch, url, {
      ...init,
      packaged: this.deps.packaged,
      base: this.deps.base,
      signal: this.networkAbort.signal,
    });
  }

  private busy(): boolean {
    return this.phase === 'checking' || this.phase === 'downloading' || this.phase === 'waiting';
  }

  /** Look for a newer release (an admin's Check now, or once a day). With `version`, that one (a node matching Main). */
  async check(version: string | null = null): Promise<UpdateResult> {
    if (this.busy()) return { ok: false, message: 'Drashti is already looking at an update.' };
    if (this.installOnQuit && version === null)
      return { ok: false, message: 'An update is waiting to install when Drashti quits.' };
    this.networkAbort = new AbortController();
    this.phase = 'checking';
    this.message = null;
    this.changed();
    try {
      const response = await this.fetch(manifestUrl(this.deps.base, version), { headers: {} });
      if (response.status === 404) {
        this.phase = version === null ? 'up-to-date' : 'error';
        this.manifest = null;
        this.message =
          version === null
            ? 'No release has been published yet.'
            : `Drashti ${version} is not published as a release.`;
        return this.answer();
      }
      if (!response.ok) throw new Error(`the server said ${String(response.status)}`);
      const text = await textUpTo(response, MANIFEST_MAX_BYTES);
      if (text === null) throw new Error('its manifest is larger than 64 KB');
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('its release notes cannot be read');
      }
      const parsed = updateManifestSchema.safeParse(json);
      if (!parsed.success) throw new Error('its release notes cannot be read');
      const m = parsed.data;
      // A node asking for Main's version takes that version only.
      if (version !== null && m.version !== version)
        throw new Error(`asked for ${version}, the release says ${m.version}`);
      // A packaged Drashti takes its files from GitHub only.
      if (m.files.some((f) => !fileUrlAllowed(f.url, this.deps.packaged)))
        throw new Error('its files are not where releases are');
      this.checkedAt = this.deps.now();
      if (version === null && compareVersions(m.version, this.deps.current) <= 0) {
        this.phase = 'up-to-date';
        this.manifest = null;
        this.deps.log('info', `Updates: up to date (${this.deps.current})`);
        return this.answer();
      }
      if (!this.fileFor(m)) {
        this.phase = 'error';
        this.manifest = null;
        this.message = `Drashti ${m.version} has no installer for this computer (${this.deps.platform} ${this.deps.arch}).`;
        return this.answer();
      }
      this.manifest = m;
      this.askedFor = version;
      this.phase = 'available';
      this.deps.log('info', `Updates: ${m.version} is available (this is ${this.deps.current})`);
      return this.answer();
    } catch (error) {
      this.phase = 'error';
      this.manifest = null;
      this.message =
        'Could not look for updates. Check that this computer is on the internet, then choose Check now again.';
      this.deps.log(
        'warn',
        `Updates: could not look for updates (${error instanceof Error ? error.message : 'no answer'})`,
      );
      return this.answer();
    }
  }

  private answer(): UpdateResult {
    this.changed();
    return { ok: true, view: this.view() };
  }

  /** Download the update offered (an admin), waiting while the stream is on air or recording. */
  download(): UpdateResult {
    const m = this.manifest;
    const file = m ? this.fileFor(m) : null;
    if (!m || !file || this.phase !== 'available')
      return {
        ok: false,
        message: this.phase === 'ready' ? 'It is downloaded already.' : 'Look for an update first.',
      };
    // A release's file names never change (build/downloads.json), so the version goes in the name here:
    // a download stopped part-way carries on only into the same version.
    const dest = join(this.deps.dir, `${m.version}-${file.name}`.replace(/[^\w.-]/gu, '_'));
    this.phase = 'downloading';
    this.cancelled = false;
    this.networkAbort = new AbortController();
    this.progress = { done: 0, total: file.size };
    this.message = null;
    this.changed();
    this.deps.log('info', `Updates: downloading ${m.version}`);
    const rate = new RateGate(this.deps.bytesPerSecond ?? 4 * 1024 * 1024);
    void downloadFile({
      url: file.url,
      dest,
      size: file.size,
      sha512: file.sha512,
      fetch: (url, init) => this.fetch(url, init),
      rate,
      gate: () => this.gate(),
      cancelled: () => this.cancelled,
      progress: (done, total) => {
        this.progress = { done, total };
        this.changed();
      },
    }).then(
      () => {
        this.downloaded = dest;
        this.phase = 'ready';
        this.progress = null;
        this.deps.log('info', `Updates: ${m.version} downloaded and checked`);
        this.changed();
      },
      (error: unknown) => {
        this.phase = this.cancelled ? 'available' : 'error';
        this.progress = null;
        this.message = error instanceof DownloadStopped ? error.message : 'The download stopped; try again.';
        this.deps.log(
          'warn',
          `Updates: the download stopped (${error instanceof DownloadStopped ? error.code : 'error'})`,
        );
        this.changed();
      },
    );
    return { ok: true, view: this.view() };
  }

  /** Never while the stream is on air or recording: wait, then go on. */
  private async gate(): Promise<void> {
    while (this.deps.onAir() && !this.cancelled) {
      if (this.phase !== 'waiting') {
        this.phase = 'waiting';
        this.waitingFor = 'the stream is on air or recording';
        this.deps.log('info', 'Updates: the download waits while the stream is on air or recording');
        this.changed();
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (this.phase === 'waiting') {
      this.phase = 'downloading';
      this.waitingFor = null;
      this.changed();
    }
  }

  /** Stop a download (what came so far is kept, and it carries on next time). */
  cancel(): UpdateResult {
    this.cancelled = true;
    this.networkAbort.abort();
    return { ok: true, view: this.view() };
  }

  /** Install when Drashti quits (an admin says so), or not after all. */
  async setInstallOnQuit(on: boolean): Promise<UpdateResult> {
    const m = this.manifest;
    const file = this.downloaded;
    if (on && (!m || !file || this.phase !== 'ready'))
      return { ok: false, message: 'Download the update first.' };
    if (this.taken) {
      this.message = on
        ? null
        : 'This Mac has taken the update already: it installs when Drashti quits, and can no longer be stopped.';
      return this.answer();
    }
    if (!on) {
      try {
        this.unkeep();
      } catch {
        // Windows held the note longer than it is waited for: with it there, a later quit would install.
        this.message = NOT_TURNED_OFF;
        this.deps.log('warn', 'Updates: still installing at quit: its note could not be removed');
        return this.answer();
      }
      this.installOnQuit = false;
      this.message = null;
      this.deps.log('info', 'Updates: not installing at quit after all');
      return this.answer();
    }
    if (!m || !file) return { ok: false, message: 'Download the update first.' };
    // One kept from before a restart has no release beside it, only its own checksum (alpha.31: it was refused as changed).
    const want = m.files.length > 0 ? this.fileFor(m)?.sha512 : (this.checkedSha512 ?? undefined);
    // Checked again now, as the say-so is given: at quit, only that it is still the same file.
    if (want === undefined || (await sha512Of(file).catch(() => '')) !== want) {
      this.message = FILE_CHANGED;
      this.deps.log('warn', 'Updates: the update was not taken (its file changed after it was checked)');
      return this.answer();
    }
    // Kept before the update is handed over: a signed Mac installs what it was given, kept or not.
    const note = join(this.deps.dir, PENDING);
    try {
      this.keep({
        version: m.version,
        file,
        sha512: want,
        ...(this.node && this.askedFor === m.version ? { matchMain: true } : {}),
      });
    } catch {
      // A full disk: said, and nothing installs at quit while the switch shows it off, nor what was kept before.
      this.installOnQuit = false;
      this.forget();
      this.message = NOT_SAVED;
      this.deps.log('warn', 'Updates: the update was not taken (its say-so could not be saved)');
      return this.answer();
    }
    const ready = await this.deps.installer.prepare(file, m.version);
    if (!ready.ok) {
      this.installOnQuit = false;
      this.forget();
      this.message = ready.message;
      if (ready.cause) this.deps.log('warn', `Updates: the update was not taken (${ready.cause})`);
      return this.answer();
    }
    this.taken = this.deps.platform === 'darwin';
    // Switched off again while it was got ready (Windows reads a signature for some seconds).
    if (!this.taken && !existsSync(note)) return this.answer();
    this.message = null;
    this.checked = checkedNow(file);
    this.checkedSha512 = want;
    this.installOnQuit = true;
    this.deps.log('info', `Updates: ${m.version} installs when Drashti quits`);
    return this.answer();
  }

  /** The say-so goes: also one that may only be read, or that Windows holds for a moment. */
  private unkeep(): void {
    throughLock(() => {
      removeSync(join(this.deps.dir, PENDING));
    });
  }

  /** The say-so goes, if it can be taken away (a disk that fails may refuse that too). */
  private forget(): void {
    try {
      this.unkeep();
    } catch {
      this.deps.log('warn', 'Updates: the note of an update to install could not be removed');
    }
  }

  /** The downloaded file, once it is checked (to show it, to install by hand). */
  downloadedFile(): string | null {
    return this.phase === 'ready' ? this.downloaded : null;
  }

  /** A quit that restarts Drashti at once (a restore, a switch to a node): the update waits for the next. */
  holdForNextQuit(): void {
    this.holdThisQuit = true;
  }

  /** Drashti is quitting: install, if an admin said so. */
  quit(): void {
    this.networkAbort.abort();
    if (this.dailyTimer) clearTimeout(this.dailyTimer);
    this.dailyTimer = null;
    // A quit while the Mac is still given it, or one that starts Drashti again at once, is no stop: it may be given again.
    if (this.given && (this.holdThisQuit || !this.installOnQuit))
      try {
        this.keep(this.given);
      } catch {
        this.deps.log('warn', 'Updates: the note of an update to install could not be saved');
      }
    if (!this.installOnQuit || !this.downloaded || this.checkedSha512 === null || this.holdThisQuit) return;
    if (this.deps.installer.mode !== 'at-quit') return;
    // The file as it was when it was checked (a look at its size, time and identity: quitting stays quick).
    if (!sameAs(checkedNow(this.downloaded), this.checked)) {
      this.deps.log('warn', 'Updates: not installed: its file changed after it was checked');
      this.forget();
      return;
    }
    this.deps.log('info', 'Updates: installing as Drashti quits');
    // The installer checks the bytes once more, last, against the release's SHA-512 (D5). On a slow computer the quit's
    // deadline can end Drashti meanwhile (quit-deadline.ts): the say-so goes only afterwards, so the next quit does it.
    const ran = this.deps.installer.atQuit(this.downloaded, this.checkedSha512);
    if (!ran.ok && ran.waits) this.waitWith(ran.message);
    else this.forget();
    if (!ran.ok) this.deps.log('warn', `Updates: not installed: ${ran.message}`);
  }

  /**
   * The say-so stays for the next quit, with why (or without, once that is said). Written beside and moved: on a full
   * drive the one there stays whole.
   */
  private waitWith(why: string | undefined): void {
    const pending = this.readPending();
    if (!pending) return;
    try {
      writePrivateState(join(this.deps.dir, PENDING), JSON.stringify({ ...pending, why }));
    } catch {
      this.deps.log('warn', 'Updates: the note of an update to install could not be saved');
    }
  }

  /** An admin allows a look once a day (never a download), or not. */
  setAutoCheck(on: boolean): UpdateResult {
    if (!this.deps.autoCheck) return { ok: false, message: 'A node does not look for updates by itself.' };
    this.deps.autoCheck.set(on);
    this.scheduleDaily();
    return this.answer();
  }

  private scheduleDaily(): void {
    if (this.dailyTimer) clearTimeout(this.dailyTimer);
    this.dailyTimer = null;
    if (!this.deps.autoCheck?.get()) return;
    // A clock set back since then (alpha.31) is no time gone by: past 24 days, a timer that long runs at once, on and on.
    const since = this.checkedAt === null ? DAY_MS : Math.max(0, this.deps.now() - this.checkedAt);
    this.dailyTimer = setTimeout(
      () => {
        this.dailyTimer = null;
        // Not on air, and not while busy: a look only.
        if (!this.deps.onAir() && !this.busy() && !this.installOnQuit) void this.check();
        this.scheduleDaily();
      },
      Math.max(60_000, DAY_MS - since),
    );
    this.dailyTimer.unref();
  }
}
