import { randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  type BigIntStats,
} from 'node:fs';
import { lstat, mkdir, realpath, rm, statfs, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, sep } from 'node:path';
import { cutText } from '../../shared/words/text';
import { formatBytes } from '../../shared/words/format';
import {
  aboveTheSetting,
  checkLink,
  choiceBytes,
  DEFAULT_LINK_MAX_HEIGHT,
  heightLabel,
  isLinkHeight,
  LINK_KEEP_FREE_BYTES,
  linkKind,
  type LinkHeight,
  type LinkDownloadOptions,
  type LinkCaptionPreferences,
  type LinkKind,
  type LinkResult,
  type LinkShape,
  type LinkView,
  MAX_ZIP_BYTES,
  MAX_ZIP_FILES,
  NOT_TAKEN_REASON,
  qualityChoice,
  savedKind,
  sideOf,
  takenKind,
  waitingKind,
  type YouTubeChoice,
} from '../../shared/library/links';
import { fileProblem } from '../plain-errors';
import { publishNamedFile, downloadName, safeName } from './names';
import {
  PublicationFailure,
  PublicationSpaceFailure,
  type PublicationOptions,
  type PublishedDownload,
} from './link-publication';
import type { FromWorker, ToWorker, WorkerRoute } from './protocol';
import { choiceWords } from './youtube';
import { captionSuffix, saveCaptions } from './caption-files';
import type { YtDlpLaunch } from './youtube-run';
import { killTree } from './youtube-tools';
import { markFromInternet } from './zone';
import type { FolderFile } from '../playlists/folder-playlist';
import { kindRank, partsInFolderOrder } from '../../shared/playlists/folder-order';

/*
 * Import from a Link, the main process's side (Session 25b). One link at a
 * time: look at it, download it (in its own low-priority process) into the
 * folder the admin chose, unpack a folder's zip, then import the PowerPoint
 * files and MP4 videos through the normal import. Drashti never moves or
 * deletes what it saved.
 *
 * - Closing the dialog never stops a download: the status bar shows it.
 * - It waits while the stream is on air or recording, asking nothing of
 *   Dropbox meanwhile, and carries on afterwards. So does looking at a
 *   YouTube link, which runs yt-dlp, Deno and YouTube's code (since
 *   1.0.0-alpha.3); looking at a Dropbox link asks for a few headers only,
 *   and never waits.
 * - A stopped or failed download leaves nothing under a real name: it is
 *   written under a hidden name first, and those are listed in a small file
 *   so a crash's leftovers are cleared at the next start.
 * - The log keeps the kind, the sizes and the outcome only: never the link,
 *   a title, a file name or the folder.
 */

/** The parts of a download process the service uses (tests pass one that runs in-process). */
export interface LinkWorker {
  post(message: ToWorker): void;
  onMessage(listener: (message: FromWorker) => void): void;
  onExit(listener: (code: number) => void): void;
  kill(): void;
}

export interface LinkServiceDeps {
  spawn(): LinkWorker;
  /** The stream is on air or recording. */
  onAir(): boolean;
  freeBytes(dir: string): number;
  /** Tests can supply space without depending on the disk running them. */
  freeBytesAsync?(dir: string): Promise<number>;
  /** "Drashti downloads" in Movies (Mac) or Videos (Windows). */
  defaultFolder: string;
  lastFolder: { get(): string | null; set(dir: string): void };
  captionPreferences?: { get(): LinkCaptionPreferences; set(value: LinkCaptionPreferences): void };
  /** The system's folder picker, starting at `current`; null when cancelled. */
  pickFolder(current: string, target?: 'downloads' | 'captions'): Promise<string | null>;
  /** The normal import of these files. An optional height cap queues video copies in the library. */
  importFiles(
    paths: string[],
    maxVideoHeight?: number,
  ): Promise<{ ok: true; runId: string } | { ok: false; message: string }>;
  changed(view: LinkView): void;
  log(level: 'info' | 'warn', message: string): void;
  /** The file listing part-files and work folders, to clear after a crash. */
  record: string;
  /** Drashti's own folder for copies made for an import (emptied at each start and after each import). */
  workDir: string;
  /** The admin's highest video quality (Session 25c), kept with the library's settings. */
  maxHeight: { get(): LinkHeight; set(height: LinkHeight): void };
  /** The playlist the last download went into (Session 54, F1), kept with the library's settings. */
  lastPlaylist?: { get(): string | null; set(id: string): void };
  /**
   * Make a video taller than `maxHeight` a copy that tall in `outDir` (Drashti's own conversion: it waits
   * while the stream is on air or recording); `copy` null: it is that tall or less already. Reports why
   * it waits, or how far it has got.
   */
  fitVideo?(
    path: string,
    outDir: string,
    maxHeight: number,
    report: (waitingFor: string | null, fraction: number | null) => void,
  ): Promise<{ ok: true; copy: string | null } | { ok: false; message: string }>;
  /**
   * YouTube (Session 25c): how yt-dlp is started, with its home, temporary folder and Deno's cache in
   * `work` (a Drashti work folder, emptied afterwards); or why it cannot be.
   */
  youtubeLaunch?(work: string): { ok: true; launch: YtDlpLaunch } | { ok: false; message: string };
  /**
   * yt-dlp's process as it starts and ends (Session 31, ROB-3: ../system/leftovers.ts): one left running
   * by a crash is stopped at the next start, with its process group on a Mac.
   */
  children?: { started(pid: number, group: boolean): void; ended(pid: number): void };
  /** Tests only: where requests go instead, and the guard. */
  route: WorkerRoute;
  /** How often to look at the stream while downloading (ms). */
  pollMs?: number;
  /**
   * A Dropbox folder's own playlist (Session 26c), when its import ended: in the folder's order, at the top
   * of the list. Its id and name, or null when nothing came in.
   */
  folderPlaylist?(input: {
    name: string;
    runId: string;
    files: FolderFile[];
  }): { id: string; name: string } | null;
  /** Its PDFs and pictures, imported by the one button: each at the end of its folder's part. How many. */
  addToFolderPlaylist?(input: { playlistId: string; runId: string; files: FolderFile[] }): number;
  /** Marks a saved file as from the internet before it takes its name (X07: zone.ts; tests: a spy). */
  markFromInternet?(file: string): Promise<unknown>;
}

interface FolderAuthority {
  folder: string;
  physical: string;
  identity: BigIntStats;
}
type DownloadFolder = ({ ok: true; fallback: boolean } & FolderAuthority) | { ok: false; message: string };

type PreparedDownload = Extract<DownloadFolder, { ok: true }> & { free: number };

const WAITING_FOR = 'the stream is on air or recording';
const LOOK_WAITS = 'Links: looking at a YouTube link waits while the stream is on air or recording';
const ACTIVE = new Set<LinkView['phase']>(['waiting', 'downloading', 'unpacking', 'converting', 'importing']);
/** Only these are ever cleared at a start (never anything else a record might name). */
const OURS = /^\.drashti-(download-[0-9a-f-]+\.part|unpacking-.+|youtube-[0-9a-f-]+)$/u;
/**
 * What a start could not remove yet, held by programs stopped a moment before (Windows), is tried again this
 * often, for a minute; after that the next start removes it.
 */
const HELD_RETRY_MS = 500;
const HELD_TRIES = 120;

/** Removes it now: null, or why it cannot be removed yet (programs stopped a moment ago hold it, on Windows). */
function removeNow(path: string): string | null {
  try {
    rmSync(path, { recursive: true, force: true });
    return null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? 'an error';
  }
}

/** The names in a folder (none when it cannot be read). */
function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

const KIND_WORD: Record<LinkKind, string> = { dropbox: 'Dropbox', youtube: 'YouTube' };

/** A Dropbox file a link saves at all (X07, C): of a kind it takes in or keeps waiting, by its name as written. */
const savesFile = (name: string) => savedKind(safeName(name, ''));

const RETRYABLE = new Set([
  'busy',
  'crashed',
  'http',
  'live',
  'name',
  'network',
  'not-a-robot',
  'processing',
  'redirects',
  'short',
  'space',
  'start',
  'upcoming',
]);

export class LinkService {
  private state: LinkView;
  private automatic: { audio: boolean; intoOpenPlaylist: boolean; options: LinkDownloadOptions } | null =
    null;
  private draftFolder: string | null = null;
  private draftCaptionsFolder: string | null = null;
  private explicitCaptionsFolder = false;
  private checked: { url: string; shape: LinkShape } | null = null;
  private worker: LinkWorker | null = null;
  private job: 'look' | 'download' | 'unpack' | null = null;
  private part: string | null = null;
  private readonly temps = new Set<string>();
  private readonly tempOwners = new Map<string, { parent: FolderAuthority; directory?: BigIntStats }>();
  private downloadFolder: FolderAuthority | null = null;
  /**
   * Part-files whose Windows mark is in flight (partclose): a stop or a close keeps them in the record until the mark
   * has settled, as the mark's stream can make a file removed meanwhile anew (NTFS); after a quit, the next start
   * removes it.
   */
  private readonly marking = new Set<string>();
  /**
   * How many times links were closed (partclose): a quit, or the access stop, after which Drashti runs on with this
   * same service. A download being saved when it happened keeps nothing; one started after it is saved as before.
   */
  private closes = 0;
  private timer: NodeJS.Timeout | null = null;
  private held = false;
  private downloadedBytes = 0;
  /** Import runs from a link: where to show their files (the last few). */
  private readonly byRun = new Map<string, string>();
  /** YouTube: yt-dlp's process while it runs (stopped with all it started at a stop or a quit). */
  private toolPid: number | null = null;
  /** YouTube: the Drashti work folder of a look or download (its home, temporary folder, Deno's cache). */
  private toolsWork: string | null = null;

  constructor(private readonly deps: LinkServiceDeps) {
    // A start never fails on what programs stopped a moment ago still hold (Windows): removed once it can be.
    this.clearLeftovers();
    this.clearWorkDir();
    this.state = {
      phase: 'idle',
      kind: null,
      link: null,
      look: null,
      folder: deps.lastFolder.get() ?? deps.defaultFolder,
      downloadCaptions: deps.captionPreferences?.get().enabled ?? true,
      captionsFolder:
        deps.captionPreferences?.get().folder ??
        join(deps.lastFolder.get() ?? deps.defaultFolder, 'Captions'),
      captions: null,
      progress: null,
      waitingFor: null,
      message: null,
      saved: null,
      notTaken: [],
      fitted: [],
      runId: null,
      playlist: null,
      waiting: [],
      waitingAdded: null,
      maxHeight: deps.maxHeight.get(),
      choice: null,
      lastPlaylist: deps.lastPlaylist?.get() ?? null,
    };
  }

  view(): LinkView {
    return {
      ...this.state,
      maxHeight: this.maxHeight,
      notTaken: [...this.state.notTaken],
      fitted: [...this.state.fitted],
    };
  }

  /** A link import is looking, downloading, unpacking, converting, importing or waiting. */
  get busy(): boolean {
    return ACTIVE.has(this.state.phase) || (this.automatic !== null && this.state.phase === 'looking');
  }

  private get maxHeight(): LinkHeight {
    return this.automatic ? DEFAULT_LINK_MAX_HEIGHT : this.state.maxHeight;
  }

  private set(change: Partial<LinkView>): void {
    this.state = { ...this.state, ...change };
    this.deps.changed(this.view());
  }

  private answer(): LinkResult {
    return { ok: true, view: this.view() };
  }

  private refuse(message: string): LinkResult {
    return { ok: false, message, view: this.view() };
  }

  // ---- the record of part-files ------------------------------------------------

  private saveRecord(): void {
    try {
      writeFileSync(this.deps.record, JSON.stringify([...this.temps]));
    } catch {
      // Only a crash's leftovers depend on it.
    }
  }

  /**
   * A crash's or a quit's part-files and work folders, from the record (at a start). One still held by programs
   * stopped a moment ago (Windows) stays in the record, so it is never lost, and is removed once it can be.
   */
  private clearLeftovers(): void {
    let listed: unknown;
    try {
      listed = JSON.parse(readFileSync(this.deps.record, 'utf8'));
    } catch {
      return;
    }
    if (Array.isArray(listed))
      for (const path of listed) {
        if (typeof path !== 'string' || !OURS.test(basename(path))) continue;
        const why = removeNow(path);
        if (why === null) continue;
        this.deps.log(
          'warn',
          `Links: a download’s leftover could not be removed yet (${why}): it is removed once nothing holds it`,
        );
        this.temps.add(path);
        this.removeSoon(path, true);
      }
    if (this.temps.size > 0) this.saveRecord();
    else removeNow(this.deps.record);
  }

  /**
   * Drashti's own work folder, emptied at a start. What programs stopped a moment ago still hold in it (Windows)
   * is removed once it can be: only what was there at this start, never a work folder made since.
   */
  private clearWorkDir(): void {
    const why = removeNow(this.deps.workDir);
    if (why === null) return;
    this.deps.log(
      'warn',
      `Links: the work folder could not be emptied yet (${why}): it is emptied once nothing holds it`,
    );
    for (const name of namesIn(this.deps.workDir)) this.removeSoon(join(this.deps.workDir, name), false);
  }

  /**
   * Removed in the background once nothing holds it (what a start could not remove yet). A recorded one is tried
   * only while it is still in the record (a stop or a quit may remove it first), and leaves the record once gone.
   */
  private removeSoon(path: string, recorded: boolean, tries = 1): void {
    setTimeout(() => {
      if (recorded && !this.temps.has(path)) return;
      void rm(path, { recursive: true, force: true }).then(
        () => {
          this.deps.log('info', 'Links: what was held at the start is removed');
          if (recorded && this.temps.delete(path)) this.saveRecord();
        },
        () => {
          if (tries < HELD_TRIES) this.removeSoon(path, recorded, tries + 1);
          else
            this.deps.log(
              'warn',
              'Links: something held at the start is still held: the next start removes it',
            );
        },
      );
    }, HELD_RETRY_MS).unref();
  }

  private physicalFolderCurrent(owner: FolderAuthority): boolean {
    try {
      const now = lstatSync(owner.physical, { bigint: true });
      return now.isDirectory() && now.dev === owner.identity.dev && now.ino === owner.identity.ino;
    } catch {
      return false;
    }
  }

  private folderCurrent(owner: FolderAuthority): boolean {
    try {
      return realpathSync(owner.folder) === owner.physical && this.physicalFolderCurrent(owner);
    } catch {
      return false;
    }
  }

  private async folderCurrentAsync(owner: FolderAuthority): Promise<boolean> {
    try {
      if ((await realpath(owner.folder)) !== owner.physical) return false;
      const now = await lstat(owner.physical, { bigint: true });
      return now.isDirectory() && now.dev === owner.identity.dev && now.ino === owner.identity.ino;
    } catch {
      return false;
    }
  }

  private remember(path: string, parent = this.downloadFolder): void {
    this.temps.add(path);
    if (parent?.physical === dirname(path)) {
      const current = lstatSync(path, { bigint: true, throwIfNoEntry: false });
      this.tempOwners.set(path, { parent, ...(current?.isDirectory() ? { directory: current } : {}) });
    }
    this.saveRecord();
  }

  private removableTemp(path: string): boolean {
    const owner = this.tempOwners.get(path);
    if (!owner) return true; // Existing persisted leftovers retain their original startup policy.
    let ours = this.physicalFolderCurrent(owner.parent);
    if (ours && owner.directory) {
      try {
        const now = lstatSync(path, { bigint: true, throwIfNoEntry: false });
        ours =
          now === undefined ||
          (now.isDirectory() && now.dev === owner.directory.dev && now.ino === owner.directory.ino);
      } catch {
        ours = false;
      }
    }
    if (!ours) {
      // Withdraw known-lost runtime authority, including from the unchanged string-only record.
      this.temps.delete(path);
      this.tempOwners.delete(path);
    }
    return ours;
  }

  private async removableTempAsync(path: string): Promise<boolean> {
    const owner = this.tempOwners.get(path);
    if (!owner) return true;
    let ours: boolean;
    try {
      const parent = await lstat(owner.parent.physical, { bigint: true });
      ours =
        parent.isDirectory() &&
        parent.dev === owner.parent.identity.dev &&
        parent.ino === owner.parent.identity.ino;
      if (ours && owner.directory) {
        try {
          const now = await lstat(path, { bigint: true });
          ours = now.isDirectory() && now.dev === owner.directory.dev && now.ino === owner.directory.ino;
        } catch (error) {
          ours = (error as NodeJS.ErrnoException).code === 'ENOENT';
        }
      }
    } catch {
      ours = false;
    }
    if (!ours) {
      this.temps.delete(path);
      this.tempOwners.delete(path);
    }
    return ours;
  }

  /** Remove the part-file and work folders (what was saved under a real name stays). */
  private async clearTemps(): Promise<void> {
    const part = this.part;
    const paths = new Set([...this.temps, ...this.unpacking()]);
    for (const path of paths) this.temps.add(path);
    this.saveRecord();
    for (const path of paths) {
      if (!(await this.removableTempAsync(path))) continue;
      try {
        await rm(path, { recursive: true, force: true });
        // Its mark still in flight can make it anew (NTFS): the record keeps it until the mark has settled (partclose).
        if (!this.marking.has(path)) {
          this.temps.delete(path);
          this.tempOwners.delete(path);
        }
      } catch {
        // Keep it in the record for the next start (Windows may still hold the file).
      }
    }
    if (this.part === part) this.part = null;
    this.saveRecord();
  }

  /**
   * Work folders in the folder being saved to: one made the moment before a stop or a quit is not in
   * the record yet. Known by their name only, so nothing else is ever touched.
   */
  private unpacking(): string[] {
    if (this.part === null && this.temps.size === 0) return [];
    try {
      const folder = this.downloadFolder;
      if (!folder || !this.physicalFolderCurrent(folder)) return [];
      return readdirSync(folder.physical)
        .filter((name) => name.startsWith('.drashti-unpacking-'))
        .map((name) => join(folder.physical, name));
    } catch {
      return [];
    }
  }

  // ---- the download process ----------------------------------------------------

  private startWorker(job: 'look' | 'download'): LinkWorker {
    this.endWorker();
    const worker = this.deps.spawn();
    this.worker = worker;
    this.job = job;
    worker.onMessage((m) => {
      if (this.worker === worker) this.heard(m);
    });
    worker.onExit((code) => {
      if (this.worker !== worker) return;
      this.worker = null;
      const job = this.job;
      this.job = null;
      if (job === null) return;
      this.deps.log('warn', `Links: the download process stopped unexpectedly (code ${String(code)})`);
      void this.failed('The download stopped unexpectedly. Try again.', 'crashed');
    });
    return worker;
  }

  private endWorker(): void {
    const worker = this.worker;
    this.worker = null;
    this.job = null;
    this.stopWatching();
    // yt-dlp, and the Deno and FFmpeg it started, stop with the download process.
    if (this.toolPid !== null) {
      killTree(this.toolPid);
      this.deps.children?.ended(this.toolPid);
    }
    this.toolPid = null;
    if (worker) {
      worker.post({ type: 'stop' });
      worker.kill();
    }
    this.clearToolsWork();
  }

  /** The work folder yt-dlp and Deno ran in: emptied once they have stopped. */
  private clearToolsWork(): void {
    const work = this.toolsWork;
    this.toolsWork = null;
    if (!work) return;
    try {
      rmSync(work, { recursive: true, force: true });
    } catch {
      // Still held by the programs the moment after they were stopped (Windows): again once they have
      // gone, and the next start clears the work folder anyway.
      void rm(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined);
    }
  }

  /** A new work folder for yt-dlp and Deno, and how to start yt-dlp with it. */
  private youtubeRun(): { ok: true; launch: YtDlpLaunch; cwd: string } | { ok: false; message: string } {
    if (!this.deps.youtubeLaunch)
      return { ok: false, message: 'YouTube downloads are not available in this Drashti.' };
    this.clearToolsWork();
    const work = join(this.deps.workDir, `youtube-${randomUUID()}`);
    for (const dir of ['home', 'temp', 'deno']) mkdirSync(join(work, dir), { recursive: true });
    const launch = this.deps.youtubeLaunch(work);
    if (!launch.ok) {
      rmSync(work, { recursive: true, force: true });
      return launch;
    }
    // The caller keeps it as this.toolsWork once its download process has started.
    return { ok: true, launch: launch.launch, cwd: work };
  }

  private heard(m: FromWorker): void {
    switch (m.type) {
      case 'looked':
        this.looked(m);
        return;
      case 'progress': {
        this.downloadedBytes = m.done;
        // YouTube's total is the estimate taken when it started (yt-dlp knows each part's only).
        const progress = { done: m.done, total: m.total ?? this.state.progress?.total ?? null };
        if (this.state.phase === 'downloading') this.set({ progress });
        else this.state = { ...this.state, progress };
        return;
      }
      case 'downloaded':
        void this.downloaded(m);
        return;
      case 'work-folder':
        this.remember(m.path);
        return;
      case 'unpacked':
        void this.unpacked(m);
        return;
      case 'tool':
        if (this.toolPid !== null && this.toolPid !== m.pid) this.deps.children?.ended(this.toolPid);
        this.toolPid = m.pid;
        // On a Mac it leads a process group of its own (youtube-run.ts), stopped together.
        if (m.pid !== null) this.deps.children?.started(m.pid, process.platform !== 'win32');
        return;
      case 'yt-looked':
        this.ytLooked(m);
        return;
      case 'yt-downloaded':
        void this.ytDownloaded(m);
        return;
      case 'failed':
        if (this.job === 'look' && !this.automatic) {
          this.endWorker();
          this.deps.log('info', `Links: a ${this.kindWord()} link could not be looked at (${m.code})`);
          this.set({ phase: 'idle', look: null, waitingFor: null, message: m.message });
          return;
        }
        // An unpack says which of its rules stopped it (Session 26a: "unpack" alone left no clue).
        void this.failed(
          m.message,
          m.rule === 'stopped' ? 'stopped' : m.rule ? `${m.code}: ${m.rule}` : m.code,
        );
        return;
    }
  }

  private kindWord(): string {
    return this.state.kind ? KIND_WORD[this.state.kind] : 'link';
  }

  // ---- looking -------------------------------------------------------------------

  /**
   * Check a pasted link for the kind chosen, and ask Dropbox (or yt-dlp, for YouTube) what it holds. YouTube's
   * look waits while the stream is on air or recording, as a download does.
   */
  look(kind: LinkKind, text: string): LinkResult {
    return this.beginLook(kind, text, null);
  }

  /** The operator pasted a link. Look it up and start with the download defaults. */
  start(text: string, audio: boolean, intoOpenPlaylist: boolean, options: unknown = {}): LinkResult {
    if (this.busy) return this.refuse('A download is going on. Wait for it to finish, or stop it first.');
    const kind = linkKind(text);
    if (kind === null) return this.refuse('Paste a share link from YouTube or Dropbox.');
    if (typeof options !== 'object' || options === null)
      return this.refuse('Choose a name for the download.');
    const values = options as { name?: unknown; captions?: unknown; quality?: unknown };
    if (values.name !== undefined && (typeof values.name !== 'string' || values.name.length > 2000))
      return this.refuse('Use a shorter name for the download.');
    if (values.captions !== undefined && typeof values.captions !== 'boolean')
      return this.refuse('Choose whether to download captions.');
    // The window's Quality (alpha.24): a height or an MP3's bitrate, a whole number; checked against the video below.
    const quality = values.quality;
    if (
      quality !== undefined &&
      quality !== null &&
      !(typeof quality === 'number' && Number.isInteger(quality) && quality >= 0 && quality <= 100_000)
    )
      return this.refuse('Choose a quality for the download.');
    const check = checkLink(kind, text);
    if (!check.ok) return this.refuse(check.message);
    const automatic = {
      audio,
      intoOpenPlaylist,
      options: {
        name: values.name,
        captions: values.captions,
        ...(typeof quality === 'number' ? { quality } : {}),
      },
    };
    // The window already checked this link: keep that result, or its queued check while on air.
    if (this.checked?.url === check.url && ['looking', 'looked'].includes(this.state.phase)) {
      // A quality the checked video does not offer is refused at once, the window still open.
      const video = this.state.look?.video;
      const picked = video ? qualityChoice(video, audio, automatic.options.quality) : null;
      if (picked && !picked.ok && automatic.options.quality !== undefined) return this.refuse(picked.message);
      this.automatic = automatic;
      if (this.state.look) {
        this.set({ phase: 'looking' });
        void this.downloadAutomatically();
      }
      return this.answer();
    }
    return this.beginLook(kind, text, automatic);
  }

  private beginLook(kind: LinkKind, text: string, automatic: LinkService['automatic']): LinkResult {
    if (this.busy) return this.refuse('A download is going on. Wait for it to finish, or stop it first.');
    const check = checkLink(kind, text);
    if (!check.ok && automatic) return this.refuse(check.message);
    this.automatic = automatic;
    if (!check.ok) {
      this.endWorker();
      this.checked = null;
      this.set({
        phase: 'idle',
        kind,
        link: null,
        look: null,
        waitingFor: null,
        message: check.message,
        saved: null,
        notTaken: [],
        fitted: [],
        runId: null,
        playlist: null,
        waiting: [],
        waitingAdded: null,
      });
      return this.refuse(check.message);
    }
    // YouTube: yt-dlp asks for the video's details (in the download process, at low priority).
    const run = kind === 'youtube' ? this.youtubeRun() : null;
    if (run && !run.ok) {
      this.endWorker();
      this.checked = null;
      this.set({
        phase: 'idle',
        kind,
        link: null,
        look: null,
        waitingFor: null,
        message: run.message,
        saved: null,
        runId: null,
      });
      return this.refuse(run.message);
    }
    this.checked = { url: check.url, shape: check.shape };
    this.held = this.deps.onAir();
    this.set({
      phase: 'looking',
      retryable: false,
      folder: this.draftFolder ?? this.deps.lastFolder.get() ?? this.deps.defaultFolder,
      folderFallback: false,
      captions: null,
      folderFiles: [],
      kind,
      link: check.url,
      look: null,
      progress: null,
      waitingFor: this.held ? WAITING_FOR : null,
      message: null,
      saved: null,
      notTaken: [],
      fitted: [],
      runId: null,
      playlist: null,
      waiting: [],
      waitingAdded: null,
      choice: null,
      suggestedName: undefined,
    });
    const worker = this.startWorker('look');
    worker.post({ type: 'hold', on: this.held });
    if (run?.ok) {
      this.toolsWork = run.cwd;
      if (this.held) this.deps.log('info', LOOK_WAITS);
      worker.post({ type: 'yt-look', link: check.url, launch: run.launch, cwd: run.cwd });
    } else worker.post({ type: 'look', link: check.url, route: this.deps.route });
    this.watch();
    return this.answer();
  }

  private ytLooked(m: Extract<FromWorker, { type: 'yt-looked' }>): void {
    this.endWorker();
    if (!this.checked || this.state.phase !== 'looking') return;
    // The best it offers, named as its Quality names it (an upright 1080 × 1920: "up to 1080p", hunt S3-2).
    const best = m.details.heights[0];
    this.deps.log(
      'info',
      `Links: looked at a YouTube video link (${best === undefined ? 'sound only' : `up to ${heightLabel(sideOf(best))}`})`,
    );
    this.set({
      phase: this.automatic ? 'looking' : 'looked',
      look: { shape: 'video', name: m.details.title, size: null, video: m.details },
      suggestedName: downloadName(undefined, m.details.title, '.mp4').replace(/\.mp4$/u, ''),
      waitingFor: null,
      message: null,
    });
    void this.downloadAutomatically();
  }

  private looked(m: Extract<FromWorker, { type: 'looked' }>): void {
    this.endWorker();
    const checked = this.checked;
    if (!checked || this.state.phase !== 'looking') return;
    let fromUrl = new URL(checked.url).pathname.split('/').pop() ?? '';
    try {
      fromUrl = decodeURIComponent(fromUrl);
    } catch {
      // Keep the encoded file name if Dropbox's link has an invalid escape.
    }
    let name = m.name ?? fromUrl;
    if (checked.shape === 'folder') name = name.replace(/\.zip$/iu, '');
    const look = { shape: checked.shape, name, size: checked.shape === 'folder' ? null : m.size };
    this.deps.log(
      'info',
      `Links: looked at a ${this.kindWord()} ${checked.shape} link${look.size !== null ? ` (${formatBytes(look.size)})` : ''}`,
    );
    const extension = checked.shape === 'file' ? extname(name) : '';
    const suggestedName = downloadName(undefined, name, extension);
    this.set({
      phase: this.automatic ? 'looking' : 'looked',
      look,
      waitingFor: null,
      message: null,
      suggestedName: cutText(suggestedName, suggestedName.length - extension.length),
    });
    void this.downloadAutomatically();
  }

  private async downloadAutomatically(): Promise<void> {
    const automatic = this.automatic;
    if (!automatic) return;
    const video = this.state.look?.video;
    // The Quality chosen in the window (alpha.24), else the best up to 1080p (the best sound): in words when not offered.
    const picked = video ? qualityChoice(video, automatic.audio, automatic.options.quality) : null;
    if (picked && !picked.ok) {
      this.set({ phase: 'failed', message: picked.message });
      return;
    }
    const choice = picked?.ok ? picked.choice : null;
    // X07 (C): a Dropbox file of a kind a link does not save is never fetched.
    if (!video && this.checked?.shape === 'file' && !savesFile(this.state.look?.name ?? '')) {
      await this.failed(NOT_TAKEN_REASON, 'kind');
      return;
    }
    const stillChecking = () => this.automatic === automatic && this.state.phase === 'looking';
    try {
      const ready = await this.folderForPaste();
      if (!stillChecking()) return;
      if (!ready.ok) {
        this.set({ phase: 'failed', message: ready.message, retryable: true });
        return;
      }
      const free = await (this.deps.freeBytesAsync?.(ready.physical) ??
        statfs(ready.physical).then((space) => space.bavail * space.bsize));
      if (!stillChecking()) return;
      const result = this.startDownload(choice, { ...ready, free });
      if (!result.ok) this.set({ phase: 'failed', message: result.message, retryable: true });
    } catch {
      if (this.automatic !== automatic || this.state.phase === 'stopped') return;
      if (stillChecking()) {
        this.set({
          phase: 'failed',
          message: 'Drashti couldn’t start the download. Try again.',
          retryable: true,
        });
      } else {
        await this.failed('Drashti couldn’t start the download. Try again.', 'start');
      }
    }
  }

  /** Start again with a new link (what was saved stays where it is). */
  reset(): LinkResult {
    if (this.busy) return this.refuse('A download is going on. Wait for it to finish, or stop it first.');
    this.endWorker();
    this.checked = null;
    this.automatic = null;
    this.draftFolder = null;
    this.draftCaptionsFolder = null;
    this.set({
      phase: 'idle',
      folder: this.deps.lastFolder.get() ?? this.deps.defaultFolder,
      suggestedName: undefined,
      downloadCaptions: this.deps.captionPreferences?.get().enabled ?? true,
      captionsFolder:
        this.deps.captionPreferences?.get().folder ??
        join(this.deps.lastFolder.get() ?? this.deps.defaultFolder, 'Captions'),
      captions: null,
      link: null,
      look: null,
      progress: null,
      waitingFor: null,
      message: null,
      saved: null,
      notTaken: [],
      fitted: [],
      runId: null,
      playlist: null,
      waiting: [],
      waitingAdded: null,
      choice: null,
    });
    return this.answer();
  }

  // ---- the highest video quality (an admin's) ------------------------------------

  /** Set the highest video quality, for YouTube and Dropbox (Session 25c). */
  setMaxHeight(height: unknown): LinkResult {
    if (!isLinkHeight(height)) return this.refuse('Choose 1080p, 1440p, 2160p (4K) or 4320p (8K).');
    if (this.busy) return this.refuse('Change it once the download going on has finished.');
    if (height !== this.state.maxHeight) {
      this.deps.maxHeight.set(height);
      this.deps.log('info', `Links: the highest video quality is now ${heightLabel(height)}`);
      this.set({ maxHeight: height });
    }
    return this.answer();
  }

  // ---- the playlist a download goes into (every person's) -------------------------

  /**
   * The playlist a download's import went into (Session 54, F1): the dialog offers it first the next time. The
   * window adds what the import made, so it says which playlist that was; only an id is kept.
   */
  setPlaylist(id: unknown): LinkResult {
    if (typeof id !== 'string' || id === '' || id.length > 200) return this.refuse('That is not a playlist.');
    if (id !== this.state.lastPlaylist) {
      this.deps.lastPlaylist?.set(id);
      this.set({ lastPlaylist: id });
    }
    return this.answer();
  }

  // ---- where to save -------------------------------------------------------------

  async pickFolder(target: unknown = 'downloads'): Promise<LinkResult> {
    if (this.busy) return this.refuse('Choose where to save before the download starts.');
    if (target !== 'downloads' && target !== 'captions')
      return this.refuse('Choose a downloads or captions folder.');
    const picked = await this.deps.pickFolder(
      target === 'captions' ? (this.state.captionsFolder ?? this.state.folder) : this.state.folder,
      target,
    );
    if (picked && target === 'captions') {
      this.draftCaptionsFolder = picked;
      this.set({ captionsFolder: picked });
    } else if (picked) {
      this.draftFolder = picked;
      this.set({
        folder: picked,
        ...(!this.draftCaptionsFolder && !this.deps.captionPreferences?.get().folder
          ? { captionsFolder: join(picked, 'Captions') }
          : {}),
      });
    }
    return this.answer();
  }

  private rememberFolder(): void {
    if (this.draftFolder !== null) this.deps.lastFolder.set(this.draftFolder);
    this.draftFolder = null;
  }

  // ---- downloading ---------------------------------------------------------------

  /** Check an existing folder with a real, exclusive write, without recreating a disconnected path. */
  private async checkWritableFolder(folder: string): Promise<FolderAuthority> {
    const physical = await realpath(folder);
    const identity = await lstat(physical, { bigint: true });
    if (!identity.isDirectory()) throw new Error('No downloads folder');
    const owner = { folder, physical, identity };
    const probe = join(physical, `.drashti-download-${randomUUID()}.part`);
    await writeFile(probe, '', { flag: 'wx' });
    try {
      await rm(probe);
    } catch {
      // Windows can hold a newly written file briefly. Keep the probe for cleanup.
      this.remember(probe, owner);
    }
    return owner;
  }

  private async folderForPaste(): Promise<DownloadFolder> {
    const current = this.state.folder;
    const usual = this.deps.defaultFolder;
    try {
      if (current === usual) {
        await mkdir(usual, { recursive: true });
        return { ok: true, ...(await this.checkWritableFolder(usual)), fallback: false };
      }
      try {
        return { ok: true, ...(await this.checkWritableFolder(current)), fallback: false };
      } catch {
        await mkdir(usual, { recursive: true });
        return { ok: true, ...(await this.checkWritableFolder(usual)), fallback: true };
      }
    } catch (error) {
      return this.folderProblem(error, 'own');
    }
  }

  private folderForManualDownload(): DownloadFolder {
    const folder = this.state.folder;
    try {
      mkdirSync(folder, { recursive: true });
      const physical = realpathSync(folder),
        identity = lstatSync(physical, { bigint: true });
      if (!identity.isDirectory()) throw new Error('No downloads folder');
      return { ok: true, folder, physical, identity, fallback: false };
    } catch (error) {
      return this.folderProblem(error, 'write');
    }
  }

  private folderProblem(error: unknown, where: 'own' | 'write'): Extract<DownloadFolder, { ok: false }> {
    this.deps.log(
      'warn',
      `Links: the folder to save in could not be made (${String((error as NodeJS.ErrnoException).code)})`,
    );
    return { ok: false, message: `Drashti could not save there. ${fileProblem(error, where)}` };
  }

  download(choice?: unknown): LinkResult {
    if (this.busy) return this.refuse('A download is going on already.');
    if (this.state.phase !== 'looked') return this.refuse('Paste a link first.');
    return this.startDownload(choice);
  }

  private startDownload(choice: unknown, prepared?: PreparedDownload): LinkResult {
    const checked = this.checked;
    const look = this.state.look;
    if (!checked || !look) return this.refuse('Paste a link first.');
    if (look.video) return this.youtubeDownload(checked.url, look.video, choice, prepared);
    // X07 (C): a Dropbox file of a kind a link does not save is never fetched.
    if (checked.shape === 'file' && !savesFile(look.name)) return this.refuse(NOT_TAKEN_REASON);
    const ready = prepared ?? this.folderForManualDownload();
    if (!ready.ok) return this.refuse(ready.message);
    const { folder, fallback } = ready;
    const free = prepared?.free ?? this.deps.freeBytes(ready.physical);
    if (this.automatic && free - (look.size ?? 0) < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        'This download would leave less than 2 GB free for the show. Free up space, then try again.',
      );
    if (look.size !== null && free - look.size < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        `Saving it (${formatBytes(look.size)}) would leave less than 2 GB free on that drive, which Drashti keeps free for the show. Free up some space, or choose another folder.`,
      );
    if (free < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        'That drive has less than 2 GB free, which Drashti keeps free for the show. Free up some space, or choose another folder.',
      );
    if (!this.folderCurrent(ready))
      return this.refuse('The downloads folder changed. Choose it again before downloading.');
    this.downloadFolder = ready;
    this.rememberFolder();
    this.part = join(ready.physical, `.drashti-download-${randomUUID()}.part`);
    this.remember(this.part);
    this.downloadedBytes = 0;
    this.held = this.deps.onAir();
    this.set({
      phase: this.held ? 'waiting' : 'downloading',
      folder,
      folderFallback: fallback,
      waitingFor: this.held ? WAITING_FOR : null,
      progress: { done: 0, total: look.size },
      message: null,
      saved: null,
      notTaken: [],
      fitted: [],
      runId: null,
      playlist: null,
      waiting: [],
      waitingAdded: null,
    });
    this.deps.log('info', `Links: a ${this.kindWord()} ${checked.shape} download starts`);
    if (this.held) this.deps.log('info', 'Links: the download waits while the stream is on air or recording');
    const worker = this.startWorker('download');
    worker.post({ type: 'hold', on: this.held });
    worker.post({
      type: 'download',
      link: checked.url,
      part: this.part,
      keepFree: LINK_KEEP_FREE_BYTES,
      maxBytes: MAX_ZIP_BYTES,
      route: this.deps.route,
    });
    this.watch();
    return this.answer();
  }

  /** Is this a choice of the qualities the video offers, within the setting? */
  private youtubeChoice(
    video: NonNullable<NonNullable<LinkView['look']>['video']>,
    raw: unknown,
  ): { ok: true; choice: YouTubeChoice; bytes: number | null } | { ok: false; message: string } {
    const c = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<YouTubeChoice>;
    if (c.type === 'mp3') {
      // The best sound, or the bitrate chosen under Quality (alpha.24).
      const sound = qualityChoice(video, true, c.kbps);
      return sound.ok ? { ok: true, choice: sound.choice, bytes: choiceBytes(video, sound.choice) } : sound;
    }
    if (c.type !== 'mp4') return { ok: false, message: 'Choose MP4 (the video) or MP3 (its sound only).' };
    const offered = video.heights.find((h) => h.height === c.height);
    if (!offered) return { ok: false, message: 'Choose one of the qualities this video offers.' };
    // A pasted link's Quality may be above 1080p (alpha.24: the operator chose it); the old setting caps the rest, by
    // the short side of the picture (hunt S3-2: an upright 1080 × 1920 is 1080p).
    if (!this.automatic && sideOf(offered) > this.maxHeight)
      return { ok: false, message: aboveTheSetting(this.maxHeight) };
    return {
      ok: true,
      choice: { type: 'mp4', height: offered.height },
      bytes: offered.bytes,
    };
  }

  /** YouTube: yt-dlp downloads into a hidden folder in the folder chosen (Session 25c). */
  private youtubeDownload(
    link: string,
    video: NonNullable<NonNullable<LinkView['look']>['video']>,
    raw: unknown,
    prepared?: PreparedDownload,
  ): LinkResult {
    const picked = this.youtubeChoice(video, raw);
    if (!picked.ok) return this.refuse(picked.message);
    const ready = prepared ?? this.folderForManualDownload();
    if (!ready.ok) return this.refuse(ready.message);
    const { folder, fallback } = ready;
    const free = prepared?.free ?? this.deps.freeBytes(ready.physical);
    if (this.automatic && free - (picked.bytes ?? 0) < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        'This download would leave less than 2 GB free for the show. Free up space, then try again.',
      );
    if (picked.bytes !== null && free - picked.bytes < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        `Saving it (about ${formatBytes(picked.bytes)}) would leave less than 2 GB free on that drive, which Drashti keeps free for the show. Free up some space, choose another folder, or a lower quality.`,
      );
    if (free < LINK_KEEP_FREE_BYTES)
      return this.refuse(
        'That drive has less than 2 GB free, which Drashti keeps free for the show. Free up some space, or choose another folder.',
      );
    const run = this.youtubeRun();
    if (!run.ok) return this.refuse(run.message);
    if (!this.folderCurrent(ready))
      return this.refuse('The downloads folder changed. Choose it again before downloading.');
    this.downloadFolder = ready;
    this.rememberFolder();
    const downloadCaptions = this.automatic?.options.captions ?? this.state.downloadCaptions ?? true;
    const captionsFolder = this.draftCaptionsFolder ?? this.deps.captionPreferences?.get().folder ?? null;
    this.explicitCaptionsFolder = captionsFolder !== null;
    this.deps.captionPreferences?.set({ enabled: downloadCaptions, folder: captionsFolder });
    this.draftCaptionsFolder = null;
    this.set({ downloadCaptions, captionsFolder: captionsFolder ?? join(folder, 'Captions') });
    // yt-dlp's part-files and its finished file stay under a hidden name until Drashti names the file.
    this.part = join(ready.physical, `.drashti-youtube-${randomUUID()}`);
    try {
      mkdirSync(this.part);
    } catch {
      this.part = null;
      try {
        rmSync(run.cwd, { recursive: true, force: true });
      } catch {
        /* Cleared at the next start. */
      }
      return this.refuse(
        'Drashti couldn’t make a place for the download. Check the downloads folder and try again.',
      );
    }
    this.remember(this.part);
    this.downloadedBytes = 0;
    this.held = this.deps.onAir();
    const choice: YouTubeChoice = { ...picked.choice };
    this.set({
      phase: this.held ? 'waiting' : 'downloading',
      folder,
      folderFallback: fallback,
      waitingFor: this.held ? WAITING_FOR : null,
      progress: { done: 0, total: picked.bytes },
      message: null,
      saved: null,
      notTaken: [],
      fitted: [],
      runId: null,
      playlist: null,
      waiting: [],
      waitingAdded: null,
      choice,
    });
    this.deps.log(
      'info',
      `Links: a YouTube video download starts (${choiceWords(choice, video)}${picked.bytes !== null ? `, about ${formatBytes(picked.bytes)}` : ''})`,
    );
    if (this.held) this.deps.log('info', 'Links: the download waits while the stream is on air or recording');
    const worker = this.startWorker('download');
    // startWorker cleared the work folder the look used: this download has its own.
    this.toolsWork = run.cwd;
    worker.post({ type: 'hold', on: this.held });
    worker.post({
      type: 'yt-download',
      link,
      launch: run.launch,
      cwd: run.cwd,
      workDir: this.part,
      choice,
      keepFree: LINK_KEEP_FREE_BYTES,
      captions: downloadCaptions ? (video.captions ?? []) : [],
    });
    this.watch();
    return this.answer();
  }

  /** YouTube: downloaded. The file takes the video's title as a safe name, never over a file there. */
  private async ytDownloaded(m: Extract<FromWorker, { type: 'yt-downloaded' }>): Promise<void> {
    const work = this.part;
    const look = this.state.look;
    if (!work || !look) return;
    this.beginSaving();
    const closes = this.closes;
    const folder = this.state.folder;
    const ext = m.file.toLowerCase().endsWith('.mp3') ? 'mp3' : 'mp4';
    const workspaceOwner = this.tempOwners.get(work);
    const basePublication = this.publicationOptions(closes);
    const publication = {
      ...basePublication,
      authority: async () => {
        const directory = workspaceOwner?.directory;
        if (!directory || (await basePublication.authority?.()) !== true) return false;
        try {
          const now = await lstat(work, { bigint: true });
          return now.isDirectory() && now.dev === directory.dev && now.ino === directory.ino;
        } catch {
          return false;
        }
      },
    };
    let published: PublishedDownload | undefined;
    const clearWork = async () => {
      await this.dropPart(work, true);
      if (this.part === work) this.part = null;
      this.saveRecord();
    };
    try {
      const tracks = this.state.downloadCaptions ? (look.video?.captions ?? []) : [];
      // Mark before selecting any public destination. No empty reservation survives this await.
      if (!(await publication.authority())) throw new Error('The download workspace changed.');
      await this.mark(m.file);
      // Links closed meanwhile (partclose), as for a file link's: the video takes no name and nothing is imported or
      // said. The name claimed for it goes; its work folder went with the close.
      if (this.closes !== closes) {
        await clearWork();
        this.closedMidSave();
        return;
      }
      if (!(await publication.authority())) throw new Error('The download workspace changed.');
      published = await publishNamedFile(
        m.file,
        folder,
        downloadName(this.automatic?.options.name, look.name, `.${ext}`),
        tracks.map(captionSuffix),
        publication,
      );
      const target = published.path;
      if (this.closes !== closes) {
        await clearWork();
        this.closedPublished(folder, [target]);
        return;
      }
      if (tracks.length && look.video && this.checked) {
        const matches = (a: (typeof tracks)[number], b: (typeof tracks)[number]) =>
          a.language === b.language && a.source === b.source && a.kind === b.kind;
        const received = (m.captions ?? []).filter((caption) =>
          tracks.some((track) => matches(track, caption)),
        );
        const failed = tracks.filter((track) => !received.some((caption) => matches(track, caption)));
        const learning = this.state.captionsFolder ?? join(folder, 'Captions');
        const captions = await saveCaptions({
          media: target,
          tracks: received,
          failed,
          video: look.video,
          link: this.checked.url,
          learning: { folder: learning, create: !this.explicitCaptionsFolder },
          freeBytes: (path) =>
            this.deps.freeBytesAsync?.(path) ?? statfs(path).then((space) => space.bavail * space.bsize),
          mark: (file) => this.mark(file),
          publication,
        }).catch(() => ({
          files: [],
          failed: tracks.map(
            (track) => `${track.language}${track.kind === 'automatic' ? ' (automatic)' : ''}`,
          ),
          learningSkipped: true,
          learningFolder: null,
        }));
        if (this.closes === closes) this.set({ captions });
      }
      await clearWork();
      if (this.closes !== closes) {
        this.closedPublished(folder, [target]);
        return;
      }
      if (!(await published.current()))
        throw new PublicationFailure(target, new Error('The download changed before import.'));
      if (this.closes !== closes) {
        this.closedPublished(folder, [target]);
        return;
      }
      await this.saved(folder, [target], m.bytes, [], closes, new Map([[target, published.canonical]]));
    } catch (error) {
      if (this.closes !== closes) {
        await clearWork();
        if (published) this.closedPublished(folder, [published.path]);
        else if (error instanceof PublicationFailure) this.closedPublished(folder, [error.retained], true);
        else this.closedMidSave();
        return;
      }
      this.deps.log(
        'warn',
        `Links: the download could not be given its name (${String((error as NodeJS.ErrnoException).code)})`,
      );
      await this.failed(
        error instanceof PublicationFailure || error instanceof PublicationSpaceFailure
          ? error.message
          : `The download could not be saved. ${fileProblem(error, 'write')}`,
        'name',
      );
    }
  }

  /**
   * While looking at a YouTube link, downloading or unpacking: hold whenever the stream is on air or
   * recording.
   */
  private watch(): void {
    this.stopWatching();
    this.timer = setInterval(() => {
      const on = this.deps.onAir();
      if (on === this.held || !this.worker) return;
      this.held = on;
      this.worker.post({ type: 'hold', on });
      if (this.job === 'look') {
        // Still looking: only the words change.
        this.deps.log(
          'info',
          on
            ? this.state.kind === 'youtube'
              ? LOOK_WAITS
              : 'Links: looking at a Dropbox link waits while the stream is on air or recording'
            : `Links: looking at the ${this.kindWord()} link carries on`,
        );
        this.set({ waitingFor: on ? WAITING_FOR : null });
      } else if (on) {
        this.deps.log('info', 'Links: the download waits while the stream is on air or recording');
        this.set({ phase: 'waiting', waitingFor: WAITING_FOR });
      } else {
        this.deps.log('info', 'Links: the download carries on');
        this.set({ phase: this.job === 'unpack' ? 'unpacking' : 'downloading', waitingFor: null });
      }
    }, this.deps.pollMs ?? 1000);
    this.timer.unref();
  }

  private stopWatching(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async downloaded(m: Extract<FromWorker, { type: 'downloaded' }>): Promise<void> {
    const checked = this.checked;
    const part = this.part;
    const look = this.state.look;
    if (!checked || !part || !look) return;
    const folder = this.state.folder;
    if (checked.shape === 'folder') {
      // Windows' mark of a file from the internet on the zip too, before it is unpacked (U19), as on a file link's
      // before it takes its name; the unpack marks each file it makes (unzip.ts). Stopped meanwhile (a folder can be
      // until it is unpacked): nothing more of it, and its zip goes again, as the mark's stream can make it anew.
      await this.mark(part);
      const unpacks = this.worker;
      if (this.part !== part || unpacks === null) {
        await this.dropPart(part);
        return;
      }
      if (!this.downloadFolder || !this.folderCurrent(this.downloadFolder)) {
        await this.failed('The downloads folder changed. Choose it again before downloading.', 'name');
        return;
      }
      // The zip is unpacked by the download process too (it waits while on air, as the download does).
      this.job = 'unpack';
      this.set({ phase: this.held ? 'waiting' : 'unpacking' });
      this.worker?.post({
        type: 'unpack',
        zip: part,
        parent: this.downloadFolder.physical,
        name:
          this.automatic?.options.name === undefined
            ? look.name
            : downloadName(this.automatic.options.name, look.name, ''),
        keepFree: LINK_KEEP_FREE_BYTES,
        maxFiles: MAX_ZIP_FILES,
        maxBytes: MAX_ZIP_BYTES,
      });
      return;
    }
    const original = safeName(m.name ?? look.name, 'Dropbox download');
    // X07 (C): the name it came with may be of a kind a link does not save; then nothing of it is kept.
    if (!savedKind(original)) {
      await this.failed(NOT_TAKEN_REASON, 'kind');
      return;
    }
    this.beginSaving();
    const closes = this.closes;
    let published: PublishedDownload | undefined;
    try {
      await this.mark(part);
      // Links closed meanwhile (a quit, or the access stop; partclose): nothing takes the download's name and nothing
      // is imported or said. The name claimed for it goes, and the .part, which the mark can have made anew.
      if (this.closes !== closes) {
        await this.dropPart(part);
        this.closedMidSave();
        return;
      }
      published = await publishNamedFile(
        part,
        folder,
        downloadName(this.automatic?.options.name, original, extname(original)),
        [],
        this.publicationOptions(closes),
      );
      const target = published.path;
      this.temps.delete(part);
      this.tempOwners.delete(part);
      this.part = null;
      this.saveRecord();
      if (this.closes !== closes) {
        this.closedPublished(folder, [target]);
        return;
      }
      if (!(await published.current()))
        throw new PublicationFailure(target, new Error('The download changed before import.'));
      if (this.closes !== closes) {
        this.closedPublished(folder, [target]);
        return;
      }
      await this.saved(folder, [target], m.bytes, [], closes, new Map([[target, published.canonical]]));
    } catch (error) {
      if (this.closes !== closes) {
        await this.dropPart(part);
        if (published) this.closedPublished(folder, [published.path]);
        else if (error instanceof PublicationFailure) this.closedPublished(folder, [error.retained], true);
        else this.closedMidSave();
        return;
      }
      this.deps.log(
        'warn',
        `Links: the download could not be given its name (${String((error as NodeJS.ErrnoException).code)})`,
      );
      await this.failed(
        error instanceof PublicationFailure || error instanceof PublicationSpaceFailure
          ? error.message
          : `The download could not be saved. ${fileProblem(error, 'write')}`,
        'name',
      );
    }
  }

  private async unpacked(m: Extract<FromWorker, { type: 'unpacked' }>): Promise<void> {
    this.beginSaving();
    const closes = this.closes;
    this.temps.delete(m.folder);
    await this.clearTemps();
    const accepted = this.downloadFolder;
    const folder = accepted ? join(accepted.folder, relative(accepted.physical, m.folder)) : m.folder;
    const files = m.files.map((file) => join(folder, relative(m.folder, file)));
    await this.saved(
      folder,
      files,
      this.downloadedBytes,
      m.left,
      closes,
      new Map(files.map((file, index) => [file, m.files[index] ?? file])),
    );
  }

  /** Windows' mark of a file from the internet (X07, B; zone.ts), before the file takes its name: never fails a save. */
  private async mark(file: string): Promise<void> {
    this.marking.add(file);
    try {
      await (this.deps.markFromInternet ?? markFromInternet)(file).catch(() => undefined);
    } finally {
      this.marking.delete(file);
    }
  }

  private publicationOptions(closes: number): PublicationOptions {
    const folder = this.downloadFolder;
    return {
      active: () => this.closes === closes,
      authority: () => (folder === null ? Promise.resolve(false) : this.folderCurrentAsync(folder)),
      onAir: () => this.deps.onAir(),
      waiting: (on) => {
        if (this.closes === closes) this.set({ waitingFor: on ? WAITING_FOR : null });
      },
      freeBytes: (folder) =>
        this.deps.freeBytesAsync?.(folder) ?? statfs(folder).then((space) => space.bavail * space.bsize),
      markCopy: (file) => this.mark(file),
    };
  }

  /** A service close does not remove complete public files or claim uncertain partials were discarded. */
  private closedPublished(folder: string, paths: string[], uncertain = false, importStarted = false): void {
    this.set({
      phase: 'stopped',
      waitingFor: null,
      progress: null,
      runId: null,
      retryable: false,
      saved: { folder, files: paths.map((file) => relative(folder, file).split(sep).join('/')) },
      message: uncertain
        ? 'Stopped. A file may remain in the downloads folder. Check it before trying again.'
        : importStarted
          ? 'Stopped. The completed download was saved. Its import had already started.'
          : 'Stopped. The completed download was saved; nothing new was imported.',
      notTaken: [],
      waiting: [],
      waitingAdded: null,
    });
  }

  /**
   * Links closed while a download was being saved (partclose, reviewer27 SHOULD-1): it ended and nothing of it was
   * kept, so Links says so as after a Stop, rather than staying 'importing' with Stop refused until a quit.
   */
  private closedMidSave(): void {
    this.set({
      phase: 'stopped',
      waitingFor: null,
      progress: null,
      message: 'Stopped. Nothing was kept.',
      retryable: false,
    });
  }

  /**
   * A part-file kept no more once its mark has settled (a stop or a close meanwhile): removed again, as the mark can
   * have made it anew, and only then out of the record (partclose). One that cannot be removed yet stays in it.
   */
  private async dropPart(part: string, recursive = false): Promise<void> {
    if (!(await this.removableTempAsync(part))) {
      this.saveRecord();
      return;
    }
    try {
      await rm(part, { force: true, recursive });
    } catch {
      return;
    }
    if (!this.temps.delete(part)) return;
    this.tempOwners.delete(part);
    this.saveRecord();
    if (this.temps.size === 0) removeNow(this.deps.record);
  }

  /** The worker finished the download. Take Stop away before naming or cleaning up its files. */
  private beginSaving(): void {
    this.set({ phase: 'importing', waitingFor: null, progress: null });
    this.endWorker();
  }

  /** Saved under real names: list them, then import what is taken. `left`: what a folder's unpack left out (X07). */
  private async saved(
    folder: string,
    paths: string[],
    bytes: number,
    left: string[] = [],
    startedAt = this.closes,
    importPaths?: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (this.closes !== startedAt) {
      this.closedPublished(folder, paths);
      return;
    }
    const inFolder = (p: string) => relative(folder, p).split(sep).join('/');
    const files = paths.map(inFolder);
    // From YouTube: the one file Drashti named (its MP4 or MP3). From Dropbox: its PowerPoints, MP4s and sounds.
    const youtube = this.state.kind === 'youtube';
    const automatic = this.automatic;
    const isFolder = !youtube && this.checked?.shape === 'folder';
    const takes = (p: string) => takenKind(p) !== null || (automatic !== null && waitingKind(p));
    const taken = youtube ? paths : paths.filter(takes);
    // The manual workflow still lets the caller add PDFs and pictures later.
    const waiting =
      isFolder && !automatic
        ? partsInFolderOrder(
            files.filter((f) => takenKind(f) === null && waitingKind(f)),
            (f) => f,
            kindRank,
          ).flatMap((part) => part.entries)
        : [];
    const notTaken = youtube
      ? []
      : files
          .filter((f) => !takes(f) && !waiting.includes(f))
          .map((name) => ({
            name,
            reason: automatic
              ? 'This file type cannot be imported from a link. Find the saved file and use Import… with a supported format.'
              : NOT_TAKEN_REASON,
          }))
          // X07 (C): what the unpack left out was never saved, so it is said as not imported, in either workflow.
          .concat(left.map((name) => ({ name, reason: NOT_TAKEN_REASON })));
    this.deps.log(
      'info',
      `Links: a ${this.kindWord()} download was saved (${String(files.length)} ${files.length === 1 ? 'file' : 'files'}, ${formatBytes(bytes)}); ${String(taken.length)} to import, ${String(notTaken.length)} not taken`,
    );
    this.set({
      phase: 'importing',
      waitingFor: null,
      progress: null,
      saved: { folder, files },
      notTaken,
      waiting,
      waitingAdded: null,
    });
    // The manual workflow fits over-height videos before importing. Pasted links import their saved
    // files right away, then let the library make smaller copies when the show allows it.
    const maxHeight = this.maxHeight;
    const most = heightLabel(maxHeight);
    const work = join(this.deps.workDir, randomUUID());
    // Links closed while a video is made smaller (quit, or the access stop, whose 'conversions' stop ends FFmpeg):
    // nothing is imported or listed, the smaller copies go, and the saved files stay where they are (closeconvert).
    const closes = startedAt;
    const prepared: string[] = [];
    const fitted: string[] = [];
    // What the import is given, and where each one is in the folder (a 1080p copy is its original's).
    const given: FolderFile[] = [];
    for (const path of taken) {
      const actual = importPaths?.get(path) ?? path;
      if (automatic || takenKind(path) !== 'video' || !this.deps.fitVideo) {
        prepared.push(actual);
        given.push({ path: actual, relative: inFolder(path) });
        continue;
      }
      this.set({ phase: 'converting', waitingFor: null, progress: null });
      const fit = await this.deps.fitVideo(
        actual,
        join(work, String(prepared.length)),
        maxHeight,
        (waitingFor, fraction) => {
          this.set({
            waitingFor,
            progress: fraction === null ? null : { done: Math.round(fraction * 100), total: 100 },
          });
        },
      );
      if (this.closes !== closes) {
        await rm(work, { recursive: true, force: true }).catch(() => undefined);
        // As every other reset leaves it: the stopped save's PDFs and pictures are not left to add (NIT-1).
        this.set({
          phase: 'stopped',
          waitingFor: null,
          progress: null,
          message: null,
          retryable: false,
          notTaken: [],
          saved: null,
          waiting: [],
          waitingAdded: null,
        });
        return;
      }
      if (!fit.ok) {
        this.deps.log(
          'warn',
          `Links: a video above ${most} could not be made ${most}, so it was not imported`,
        );
        notTaken.push({
          name: inFolder(path),
          reason: `It is above ${most}, and Drashti could not make it ${most} (${fit.message.replace(/\.$/u, '')}), so it was not imported: make it ${most} or smaller in another program, then import it again.`,
        });
        continue;
      }
      if (fit.copy) fitted.push(inFolder(path));
      prepared.push(fit.copy ?? path);
      given.push({ path: fit.copy ?? path, relative: inFolder(path) });
    }
    this.set({ phase: 'importing', waitingFor: null, progress: null, notTaken, fitted });
    if (prepared.length === 0) {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
      this.set({
        phase: 'done',
        message: automatic
          ? null
          : taken.length === 0
            ? waiting.length > 0
              ? 'Saved. It has no PowerPoint file (.pptx) or MP4 video; its PDFs and pictures wait for Add the PDFs and pictures.'
              : 'Saved. Nothing in it is a PowerPoint file (.pptx), an MP4 video or a sound, so nothing was imported.'
            : 'Saved, but nothing in it could be imported: see Not taken.',
      });
      return;
    }
    if (this.closes !== closes) {
      await rm(work, { recursive: true, force: true }).catch(() => undefined);
      this.closedPublished(folder, paths);
      return;
    }
    const result = await this.deps.importFiles(prepared, automatic && !youtube ? maxHeight : undefined);
    // Temporary copies from the manual workflow are already in the library.
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
    if (this.closes !== closes) {
      this.closedPublished(folder, paths, false, true);
      return;
    }
    if (result.ok) {
      this.deps.log('info', 'Links: the saved files went to the import');
      const shown = paths[0] ?? folder;
      this.byRun.set(result.runId, shown);
      for (const old of [...this.byRun.keys()].slice(0, Math.max(0, this.byRun.size - 20)))
        this.byRun.delete(old);
      // Without an open playlist, keep a Dropbox folder's structure in a new playlist.
      const playlist =
        isFolder && !automatic?.intoOpenPlaylist && !automatic?.audio
          ? this.makeFolderPlaylist(result.runId, given, automatic !== null)
          : null;
      if (playlist)
        this.deps.log('info', `Links: a Dropbox folder became a playlist of ${String(given.length)} file(s)`);
      this.set({
        phase: 'done',
        runId: result.runId,
        playlist,
        folderFiles: isFolder && automatic?.intoOpenPlaylist ? given : [],
      });
    } else {
      this.deps.log('warn', 'Links: the saved files could not be imported');
      this.set({ phase: 'failed', message: `Saved, but not imported: ${result.message}` });
    }
  }

  private makeFolderPlaylist(runId: string, files: FolderFile[], automatic: boolean) {
    const name = this.state.look?.name ?? 'Dropbox folder';
    if (!automatic || !this.deps.addToFolderPlaylist)
      return this.deps.folderPlaylist?.({ name, runId, files }) ?? null;
    // Keep the order of decks and videos in each folder's part, with its PDFs and pictures at the end.
    const primary = files.filter((f) => !waitingKind(f.relative));
    const playlist = this.deps.folderPlaylist?.({ name, runId, files: primary });
    if (!playlist) return this.deps.folderPlaylist?.({ name, runId, files }) ?? null;
    const extras = files.filter((f) => waitingKind(f.relative));
    if (extras.length > 0) this.deps.addToFolderPlaylist({ playlistId: playlist.id, runId, files: extras });
    return playlist;
  }

  /**
   * Add the PDFs and pictures (Session 26c): a folder's waiting files, imported, then each at the end of its
   * folder's part of the folder's playlist (made now if the folder had nothing else).
   */
  async addWaiting(): Promise<LinkResult> {
    const saved = this.state.saved;
    const waiting = this.state.waiting;
    if (!saved || waiting.length === 0 || this.busy) return this.refuse('Nothing is waiting to be added.');
    this.set({ phase: 'importing', waitingFor: null, progress: null, message: null });
    const files = waiting.map((relativePath) => ({
      path: join(saved.folder, ...relativePath.split('/')),
      relative: relativePath,
    }));
    const result = await this.deps.importFiles(files.map((f) => f.path));
    if (!result.ok) {
      this.deps.log('warn', 'Links: a folder’s PDFs and pictures could not be imported');
      this.set({ phase: 'done', message: `Not added: ${result.message}` });
      return this.answer();
    }
    const playlistId = this.state.playlist?.id ?? null;
    let added = 0;
    let playlist = this.state.playlist;
    if (playlistId && this.deps.addToFolderPlaylist)
      added = this.deps.addToFolderPlaylist({ playlistId, runId: result.runId, files });
    else if (!playlistId && this.deps.folderPlaylist) {
      playlist = this.deps.folderPlaylist({
        name: this.state.look?.name ?? 'Dropbox folder',
        runId: result.runId,
        files,
      });
      added = playlist ? files.length : 0;
    }
    this.deps.log(
      'info',
      `Links: added a folder’s PDFs and pictures (${String(added)} of ${String(files.length)})`,
    );
    this.byRun.set(result.runId, files[0]?.path ?? saved.folder);
    this.set({ phase: 'done', runId: result.runId, playlist, waiting: [], waitingAdded: added });
    return this.answer();
  }

  private async failed(message: string, code: string): Promise<void> {
    const stopped = code === 'stopped';
    this.endWorker();
    await this.clearTemps();
    this.deps.log(stopped ? 'info' : 'warn', `Links: a ${this.kindWord()} download stopped (${code})`);
    this.set({
      phase: stopped ? 'stopped' : 'failed',
      waitingFor: null,
      progress: null,
      message,
      retryable: RETRYABLE.has(code),
    });
  }

  /** Stop the download (or unpacking): nothing of it is kept. */
  stop(): LinkResult {
    if (this.state.phase === 'looking') {
      this.endWorker();
      this.set({ phase: this.automatic ? 'stopped' : 'idle', waitingFor: null, message: null });
      return this.answer();
    }
    if (this.state.phase === 'importing' || this.state.phase === 'converting')
      return this.refuse('The download is finishing and its import will carry on.');
    if (!this.busy) return this.answer();
    this.endWorker();
    this.deps.log('info', `Links: a ${this.kindWord()} download was stopped`);
    this.set({ phase: 'stopped', waitingFor: null, progress: null, message: 'Stopped. Nothing was kept.' });
    void this.clearTemps();
    return this.answer();
  }

  /**
   * Where the files were saved (the first of them, to show in Finder or Explorer): for an import run's
   * report, or the download in the dialog.
   */
  savedPath(runId: string | null): string | null {
    if (runId !== null) return this.byRun.get(runId) ?? null;
    const saved = this.state.saved;
    if (!saved) return null;
    const first = saved.files[0];
    return first ? join(saved.folder, ...first.split('/')) : saved.folder;
  }

  /** Drashti is quitting: stop, and remove every part-file now. */
  close(): void {
    this.closes += 1;
    const automatic = this.automatic;
    this.automatic = null;
    this.endWorker();
    for (const path of this.unpacking()) this.temps.add(path);
    for (const path of this.temps) {
      if (!this.removableTemp(path)) continue;
      try {
        rmSync(path, { recursive: true, force: true });
      } catch {
        // Still open (Windows): the record clears it at the next start.
        continue;
      }
      // Its mark still in flight can make it anew (NTFS): the record keeps it until the mark has settled (partclose).
      if (!this.marking.has(path)) {
        this.temps.delete(path);
        this.tempOwners.delete(path);
      }
    }
    this.saveRecord();
    if (this.temps.size === 0) removeNow(this.deps.record);
    // Its part-file is no longer the download's, as after Stop's clearTemps: a mark still in flight then drops it,
    // never handing it to a later link's process (closeview NIT-1).
    this.part = null;
    // The download process ended here is never heard from again: leave Links as Stop would, so it neither shows the
    // download going on nor refuses every new link for good (the access stop keeps this service; closeview). A save
    // under way (converting, importing) ends by itself (partclose's closed-meanwhile returns).
    const phase = this.state.phase;
    if (phase === 'looking')
      this.set({ phase: automatic ? 'stopped' : 'idle', waitingFor: null, message: null });
    else if (phase === 'waiting' || phase === 'downloading' || phase === 'unpacking') this.closedMidSave();
  }
}
