import { preparationLaunch, PRIORITY_FAILURE_EXIT } from '../lighter-copies/preparation-launch';
import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { DisplayCandidate, DisplayResult } from '../../media/pictures/display-copies';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { constants, getPriority, setPriority } from 'node:os';
import { basename, dirname, extname, join, relative } from 'node:path';
import { z } from 'zod';
import type { ConversionJob, ConvertResult } from '../../../shared/video-and-sound/convert';
import { isHevc } from '../../../shared/video-and-sound/convert';
import { formatBytes } from '../../../shared/words/format';
import type { ImportIssue } from '../../../shared/library/import';
import type { Db } from '../../db/base/database';
import { renameThroughLock, throughLockLater } from '../../files/state-file';
import { CONVERTING_DIR, MediaStore, sha256File } from '../../import/media/media-store';
import { libraryInput } from '../../media/playing/ffmpeg-input';
import { alphaTold } from '../../media/playing/ffmpeg-words';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { ProgressReader } from '../../stream/worker/progress';
import { letGo } from '../../system/let-go';
import { errorLine, fileProblem, noRoomTo } from '../../plain-errors';
import { makeFresh } from '../../library/media/fresh-media';
import {
  chooseTarget,
  convertArgs,
  type ConvertTarget,
  type MediaInfo,
  parseFfmpegInfo,
  TARGET_EXT,
  TARGET_FORMAT,
} from './plan';
import { fileEncoder, SOFTWARE } from '../making/file-encoder';
import {
  makePieces,
  manyThreads,
  NO_CHIP,
  type Piece,
  type PieceJob,
  type PiecesDone,
  piecesRoom,
} from '../making/pieces';
import { removeAtQuit } from '../lighter-copies/quit-removal';
import { PROBE_MS, readInfo } from './read-info';
import { copyFinder, mayBeUsed, moveBack, moveMedia, type Moved, presentationsMoved } from './relink';
import { Reread, type RereadDeps } from './reread';
import { freeFileName } from '../trim/trim';
import { type Listed, Written } from '../making/written';

/*
 * Converting media Drashti cannot play (PLAN.md 4.4), one file at a time,
 * in the background, with FFmpeg at the lowest priority. A conversion waits
 * while the show is on, the stream is on air or a recording is running.
 * One already going stops and starts again afterwards, and none starts or
 * carries on with less than 2 GB free. The original is never changed or deleted: the converted file
 * goes into the media folder as a media item of its own, and everything
 * that used the original is moved to it (src/main/convert/plan/relink.ts), kept
 * so Undo can move it back. What is on the screens is left alone: it keeps
 * playing the original until it is taken down.
 *
 * Session 50: what an import finds Drashti's player cannot play (a video or a
 * sound: import/media/media-store.ts reads each with FFmpeg) is converted by itself,
 * in the same queue, a moment after the import ends (convertImported).
 *
 * Session 51: the conversions not finished are kept with the library as they
 * change, so those waiting or going on when Drashti quits (or stops) wait
 * again at its next start, and start by themselves once the stream's own
 * start is known (resumeWaiting).
 */

export const KEEP_FREE_BYTES = 2 * 1024 ** 3;

/** What joining and proving count for beside the pieces, in their work: at least this, and this much for each second. */
const JOIN_LEAST = 900;
const JOIN_WORK = 1.5;
/** How much of what each second counts for is the join; the proof is all but the last tenth of the rest. */
const JOIN_TOLD = 0.6;
const PROOF_TOLD = 0.9;
/** How many of a combine's videos are read at once with nothing up (each a moment: its header, and some packets). */
const READS_AT_ONCE = 4;
/** The longest a video chip may take over the test picture (file-encoder.ts). */
const TRY_MS = 15_000;

// Reading what a file holds is its own module (Session 50: the import worker reads every video and sound).
export { PROBE_MS, readInfo };

/**
 * How long a conversion an import found waits before it starts (Session 50): what the import's own next steps
 * add (Audio's playlist, a folder playlist's items) points at the file by then, and so is moved to the copy.
 */
export const AFTER_IMPORT_MS = 2000;

/**
 * How long after the stream's own start is known the conversions kept from the last run wait before they start
 * (Session 51): the screens and the stream settle first.
 */
export const AFTER_START_MS = 10_000;

/** An import report's lines, as convertImported reads them. */
export interface ImportedLines {
  items: readonly { issues: readonly ImportIssue[] }[];
}

/**
 * How long a conversion or a Save as MP4 may take, each time it is tried: four times the file's length, and 5 minutes
 * more (a file whose length is not known gets the 5 minutes). Longer, it goes on only while it gets further (overTime).
 */
export const workMsFor = (lengthMs: number | null): number => 4 * (lengthMs ?? 0) + 5 * 60_000;

/** Past that, how long FFmpeg may stand still: an old computer on one core is slow, not stuck, while it gets on. */
const STILL_MS = 5 * 60_000;

/** Told how far FFmpeg has got; once its time is up, `stuck` when it gets no further. */
function overTime(limitMs: number, stuck: () => void): { got(ms: number): void; end(): void } {
  const far = { ms: 0, looked: 0 };
  const look = (): void => {
    if (far.ms <= far.looked) {
      stuck();
      return;
    }
    far.looked = far.ms;
    timer = setTimeout(look, Math.min(limitMs, STILL_MS));
  };
  let timer = setTimeout(look, limitMs);
  return {
    got: (ms) => {
      far.ms = Math.max(far.ms, ms);
    },
    end: () => {
      clearTimeout(timer);
    },
  };
}

/** A time limit said plainly: "30 seconds", "1 second", "13 minutes". */
function spoken(ms: number): string {
  if (ms < 60_000) {
    const s = Math.max(1, Math.round(ms / 1000));
    return `${String(s)} second${s === 1 ? '' : 's'}`;
  }
  const m = Math.round(ms / 60_000);
  return `${String(m)} minute${m === 1 ? '' : 's'}`;
}

export interface ConvertDeps {
  /** A new still remains unready until its display rendition exists. */
  prepareDisplay?(candidate: DisplayCandidate, signal?: AbortSignal): Promise<DisplayResult>;
  db: Db;
  mediaDir: string;
  ffmpegPath(): string | null;
  /** Native-platform priority path; injectable for OS policy assays. */
  preparationPlatform?: NodeJS.Platform;
  /** Why jobs must wait for the stream or a recording, or null. */
  busy(): string | null;
  /** Background conversions also wait while there is something live; `butMusic`, an audio playlist's music left out. */
  showBusy?(butMusic?: boolean): boolean;
  /**
   * Why a save the operator asked for waits (alpha.22, shared/library/save-waits.ts: the stream on air, a recording, a video or
   * a sound playing), in the operator's words, or null: a still, a picture or the Wallpaper up never holds it; busy()
   * holds it as well. Left out (tests): such a save waits as waitForShow does.
   */
  saveBusy?(): string | null;
  /**
   * Work nobody asked for goes on one core now: somebody is at the computer, or it is held back (alpha.32: an iMac's
   * preparing of videos had its processor held at 76 %, and the whole window lagged). A save that was asked for does not.
   */
  gently?(): boolean;
  freeBytes(dir: string): number;
  /** The jobs changed: the operator window is told. */
  changed(jobs: ConversionJob[]): void;
  /** A conversion was made or undone: these presentations' slides are read again; the lists reload. */
  libraryChanged(presentations: string[]): void;
  log(level: 'info' | 'warn', message: string): void;
  /**
   * Tests: shorter time limits than PROBE_MS and workMsFor, and waits after an import and after the start than
   * AFTER_IMPORT_MS and AFTER_START_MS.
   */
  limits?: {
    probeMs?: number;
    workMs?(lengthMs: number | null): number;
    afterImportMs?: number;
    afterStartMs?: number;
  };
  /**
   * The conversions not finished, by media item in order, kept with the library (Session 51): what was kept when
   * Drashti last stopped, and keeping it as it changes.
   */
  kept?: { load(): unknown; save(pending: KeptConversion[]): void };
  /**
   * Each FFmpeg started, and its end (Session 31, ROB-3: ../system/leftovers.ts), so one left running by a
   * crash is stopped at the next start, with the part-file it was writing.
   */
  children?: {
    started(pid: number | undefined, partFile?: string): void;
    ended(pid: number | undefined): void;
  };
  /**
   * The idle sweep (alpha.20, "Plays anything", convert/plan/reread.ts): every video and sound FFmpeg never read is read
   * once at idle moments, from AFTER_START_MS after resumeWaiting, and converted by itself when it cannot play. Off when
   * left out (tests that judge files by their headers alone keep them so); tests may give FFmpeg's reading and pace.
   */
  reread?: boolean | { read?: RereadDeps['read']; everyMs?: number };
}

interface MediaRow {
  id: string;
  kind: 'image' | 'video' | 'audio';
  name: string;
  path: string;
  source_path: string | null;
  playable: number | null;
  format: string | null;
  /** 1: deleted from the library (Session 26a), perhaps while its conversion waited. */
  deleted: number;
}

const idSchema = z.string().min(1).max(100);
const idsSchema = z.array(idSchema).min(1).max(10_000);
const maxHeightSchema = z.number().int().min(2).max(1080);
/** Earlier versions kept just the media id. A linked video's job also needs its height cap. */
const keptSchema = z
  .array(z.union([idSchema, z.object({ mediaId: idSchema, maxHeight: maxHeightSchema })]))
  .max(10_000);
type KeptConversion = z.infer<typeof keptSchema>[number];
const movedSchema = z.object({
  cues: z.array(z.string()),
  items: z.array(z.string()),
  kirtans: z.array(z.string()),
  elements: z.array(z.string()),
  props: z.array(z.string()),
  themes: z.array(z.string()),
  // Audio playlists' tracks (Session 14), kept so Undo moves them back too.
  tracks: z.array(z.string()).optional(),
  // A deck's slides whose own videos and sounds moved (Session 54, C2).
  decks: z.array(z.string()).optional(),
  // Wallpapers' pictures (QA24-WALLBLACK-1), as "wallpaper id:place".
  wallpapers: z.array(z.string()).optional(),
  stageLayouts: z.array(z.string()).optional(),
});

const KIND_OF: Record<ConvertTarget, MediaRow['kind']> = {
  mp4: 'video',
  'webm-alpha': 'video',
  jpeg: 'image',
  png: 'image',
  m4a: 'audio',
};

/** What the operator is told when reading a file took too long. */
const probeTooLong = (ms: number) =>
  `FFmpeg took longer than ${spoken(ms)} to read this file, so it was stopped. The file may be damaged: try opening it in another program.`;

const gb = (bytes: number) => `${(Math.floor((Math.max(0, bytes) * 10) / 1024 ** 3) / 10).toFixed(1)} GB`;

/** Remove a part-file; one still open (Windows) is left for the next start to clear. */
function removeQuietly(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true });
  } catch {
    // Cleared at the next start.
  }
}

/**
 * Why a conversion stopped: cancelled, Drashti quitting, the show or stream started, the disk ran out of
 * space, or it took longer than its time limit (Session 31).
 */
type Stop = 'cancel' | 'quit' | 'wait' | 'space' | 'time';

interface Running {
  preparing?: AbortController;
  job: ConversionJob;
  child: ChildProcess | null;
  tmp: string | null;
  stop: Stop | null;
  /** The time limit this attempt had (ms), once it started. */
  limitMs: number;
  /** It has every core, and nobody asked for it: `back` once somebody came, so it begins again on one. */
  alone?: { back: boolean };
}

/** Making a file no taller than a height (Session 25b): a downloaded video above 1080p, before its import. */
export interface FitOptions {
  maxHeight: number;
  /** How far it has got (0 to 1), when it can be told. */
  progress?(fraction: number): void;
  /** Why it waits, or null when it goes on. */
  waiting?(note: string | null): void;
}

/** The copy made (null: it was no taller already), or why none could be (`stopped`: someone stopped it). */
export type FitResult =
  | { ok: true; copy: string | null }
  /** `about`: which of the files read it is about (0 the source, then `alsoRead`'s). */
  | { ok: false; message: string; stopped?: boolean; about?: number };

/**
 * Saving a video's part as an MP4 of its own (Session 26e): FFmpeg copying its streams into a part-file,
 * named as it should be only once whole, run as converting is (one at a time, the lowest priority, waiting
 * while on air or recording, keeping 2 GB free).
 */
export interface CopyOptions {
  /** The actual stream this copy must contain; existing video preparation retains its default. */
  mediaKind?: 'video' | 'audio';
  /** Only the managed audio Trim path needs an audio suffix; never an arbitrary path. */
  temporaryExtension?: 'm4a';
  /** FFmpeg's arguments, writing to `tmp`. */
  args(tmp: string): string[];
  /** How long the part saved lasts, for its progress. */
  lengthMs: number;
  /** Wait while show layers are up, including when a show starts during the copy. */
  waitForShow?: boolean;
  /** With waitForShow: an audio playlist's music alone does not hold it (alpha.31: the waveform of the song that plays). */
  besideMusic?: boolean;
  /**
   * A save the operator asked for (alpha.22: Trim on a row, Edit Video's Save, Export clip…): it waits only while
   * deps.saveBusy says why (what plays, the stream, a recording), stopping as that starts; waitForShow is then left out.
   */
  waitForPlaying?: boolean;
  /** Record a managed Trim copy before it can appear at its final path. */
  beforePublish?(temporary: string, destination: string): void;
  /** Idle analysis: probe in this same worker, never alongside another conversion. */
  inspect?:
    | ((info: MediaInfo, read: ReadWords) => void)
    | ((info: MediaInfo, read: ReadWords) => false | string | undefined);
  /**
   * Combine videos… (alpha.22): more files read in this same worker, one after the other after the source, before
   * `inspect`, which is given each one's information and FFmpeg's words (in this order) with the source's.
   */
  alsoRead?: readonly string[];
  /** FFmpeg's arguments to read each file with (`at`: which), when `inspect` needs its packets listed (combine-plan.ts). */
  readArgs?(file: string, at: number): string[];
  /**
   * Combine videos…, and a part kept of a video (alpha.31): made in pieces, side by side, in this folder (pieces.ts),
   * which `args` then joins. A show that starts stops them all at once; those already made stay for when it goes on.
   * The folder goes with the job, however that ends. No pieces in the list: `args` makes the whole of it, as any other.
   */
  pieces?: {
    folder: string;
    done: PiecesDone;
    list(): readonly Piece[];
    /** How much there is to do, and how much of it is done, before each `progress`: what its time left is told by. */
    work?(work: number, done: number): void;
    /** All of them are there, in order: `args` joins them next. Off Main's own time: a slide may be up. */
    made(pieces: readonly Piece[]): Promise<void>;
    /** What the joined file, as `args` had it written, is proved by; `off`: the videos it goes wrong at already. */
    proof(tmp: string): { off: readonly number[] } | { seams: readonly Piece[] };
    /** It went wrong at these videos: whether `list` has another way to make them (never the same one twice). */
    again(off: readonly number[]): boolean;
    /** What to tell the operator when a piece of these videos (none: the joined file) cannot be made; null: ask `list`. */
    failed(from: readonly number[]): string | null;
  };
  /** Validate an encoded video in this worker before it receives a public filename. */
  validate?: ((info: MediaInfo) => void) | ((info: MediaInfo) => string);
  /** User-requested files go before speculative copies when the worker next becomes free; songs' shapes go last. */
  background?: boolean;
  /** Hash/copy/register in this same worker. Activity aborts this work before publication. */
  preparePublish?(temporary: string, signal: AbortSignal): Promise<void>;
  /** Bounded consumers only; called afresh after args() resets each attempt's reducers. */
  stdout?(chunk: Buffer): void;
  /** At most so many bytes of it are taken a second: FFmpeg waits with the rest, and reads its file no faster either. */
  stdoutPerSecond?: number;
  /** Materialize a reduced artifact, after close drained all FFmpeg output. */
  finish?(temporary: string): void;
  /** Refuse preparation when below-normal priority cannot be verified. */
  strictPriority?: boolean;
  /** Bounded artifacts reserve their actual upper bound, rather than a whole source-sized video. */
  estimatedBytes?: number;
  kind?: 'analysis' | 'proxy' | 'clip';
  progress?(fraction: number): void;
  waiting?(note: string | null): void;
}

/** What the idle worker read: FFmpeg's words about the source, and about each of `alsoRead`'s files. */
export interface ReadWords {
  words: string;
  /** What `readArgs` lists of its packets (none without). */
  packets: Listed;
  more: { info: MediaInfo; words: string; packets: Listed }[];
}

/**
 * What a job waits for beside the stream and a recording. True: anything up; 'but music': anything but an audio playlist's
 * music (CopyOptions.besideMusic); 'playing': only what saveBusy says (CopyOptions.waitForPlaying).
 */
type WaitsFor = boolean | 'playing' | 'but music';

interface FileJob {
  id: string;
  waitForShow: WaitsFor;
  source: string;
  dest: string;
  info: MediaInfo;
  options: FitOptions;
  /** A part saved: its FFmpeg arguments and length. */
  copy: CopyOptions | null;
  note: string | null;
  resolve(result: FitResult): void;
}

interface RunningFile {
  preparation?: AbortController;
  job: FileJob;
  /** Every FFmpeg going for it: the reads, the pieces side by side, or the one that writes it. */
  children: Set<ChildProcess>;
  tmp: string;
  stop: Stop | null;
  limitMs: number;
  /** Something went up beside an FFmpeg that has all the threads: it begins again on one. */
  showUp: (() => void) | null;
  /** It was stopped for another file (givesWay), not for a show, the stream or a recording. */
  madeWay?: boolean;
  /** FFmpeg has made it all: what is left takes seconds, and gives way to no other file. */
  made?: true;
}
/** Who goes first: what somebody asked for (0), what Drashti makes ready by itself (1), and last a song's shape (2). */
const turnOf = ({ copy }: FileJob): 0 | 1 | 2 => (copy?.besideMusic ? 2 : copy?.background ? 1 : 0);

/** How one FFmpeg of a file being made ended. */
interface FfmpegEnd {
  code: number | null;
  said: string;
  /** It could not be given the lowest priority, or what it wrote could not be taken. */
  priorityFailed: boolean;
  outputFailed: boolean;
}

/** FFmpeg's arguments for a preparation's header and index read of `file` (it prints what the file holds and stops). */
export function preparationInfoArgs(file: string): string[] {
  return ['-hide_banner', '-nostdin', '-threads', '1', ...libraryInput('video'), '-i', file];
}

/** Stop everything going for a file: at once where its priority is strict (a show starts), else asked to end first. */
function endAll(running: RunningFile): void {
  for (const child of running.children)
    if (running.job.copy?.strictPriority) child.kill('SIGKILL');
    else letGo(child);
}

export class ConvertService {
  private jobs: ConversionJob[] = [];
  private running: Running | null = null;
  /** Files waiting to be made no taller than a height (after the library's own jobs), and the one going. */
  private files: FileJob[] = [];
  private runningFile: RunningFile | null = null;
  /**
   * Conversions an import found, by job, and when each may start (Session 50); those kept from the last run wait
   * for resumeWaiting (Session 51).
   */
  private readonly heldUntil = new Map<string, number>();
  private readonly timer: NodeJS.Timeout;
  /** The conversions not finished as last kept (Session 51), to keep them again only when they change. */
  private keptNow = '';
  /** Quitting: what changes from now on is not kept (what was waiting or going on starts again next time). */
  private closed = false;
  /** Once idle after the start (Session 51 review): what still uses a converted original moves to its copy. */
  private followAtStart = false;
  /** The idle sweep (alpha.20), when it is on, and from when (once the start is over: resumeWaiting). */
  private readonly reread: Reread | null;
  private sweepFrom = Number.POSITIVE_INFINITY;

  /** How long reading what a file holds may take (tests give less). */
  private probeMs(): number {
    return this.deps.limits?.probeMs ?? PROBE_MS;
  }

  /** How long converting or saving a file of this length may take, each time it is tried. */
  private workMs(lengthMs: number | null): number {
    return (this.deps.limits?.workMs ?? workMsFor)(lengthMs);
  }

  constructor(private readonly deps: ConvertDeps) {
    const sweep = deps.reread;
    this.reread = sweep
      ? new Reread(
          {
            db: deps.db,
            mediaDir: deps.mediaDir,
            ffmpegPath: () => deps.ffmpegPath(),
            ...(typeof sweep === 'object' && sweep.read ? { read: sweep.read } : {}),
            convert: (id) => {
              this.convertRead(id);
            },
            log: (message) => {
              deps.log('info', message);
            },
          },
          typeof sweep === 'object' ? sweep.everyMs : undefined,
        )
      : null;
    // Part-files left by a conversion that was going when Drashti stopped.
    removeQuietly(join(deps.mediaDir, CONVERTING_DIR));
    // Every second: start the next file, or make the one going wait (the show, the stream, the disk).
    this.timer = setInterval(() => {
      this.watch();
    }, 1000);
    this.timer.unref();
    // Those not finished when Drashti last stopped (Session 51): waiting again, held until resumeWaiting.
    const kept = keptSchema.safeParse(deps.kept?.load());
    if (kept.success && kept.data.length > 0) {
      this.keptNow = JSON.stringify(kept.data);
      const ids = kept.data.map((job) => (typeof job === 'string' ? job : job.mediaId));
      const heights = new Map(
        kept.data.flatMap((job) => (typeof job === 'string' ? [] : [[job.mediaId, job.maxHeight] as const])),
      );
      this.enqueue(ids, Number.POSITIVE_INFINITY, heights);
    }
  }

  /**
   * The conversions waiting when Drashti last stopped start again by themselves, a moment from now (Session 51):
   * called once the stream's own start is known (index.ts: once the operator window has opened, after the stream
   * may have gone on air again by itself).
   */
  resumeWaiting(): void {
    const at = Date.now() + (this.deps.limits?.afterStartMs ?? AFTER_START_MS);
    let resumed = 0;
    for (const [id, until] of this.heldUntil)
      if (until === Number.POSITIVE_INFINITY) {
        this.heldUntil.set(id, at);
        resumed++;
      }
    if (resumed > 0)
      this.deps.log(
        'info',
        resumed === 1
          ? '1 conversion waiting when Drashti last stopped starts again by itself'
          : `${String(resumed)} conversions waiting when Drashti last stopped start again by themselves`,
      );
    // And, once off air, what was added on a converted original before Session 51 moves to its copy.
    this.followAtStart = true;
    // The idle sweep (alpha.20) from the same moment on.
    this.sweepFrom = at;
  }

  /**
   * What still uses an original whose conversion stands, its copy in the library, moves to the copy (Session 51
   * review: added by hand before Session 51, it had landed on the original), kept with the conversion for its Undo.
   */
  private followStanding(): void {
    const standing = this.deps.db
      .prepare(
        `SELECT mc.id, mc.original_id, mc.converted_id, mc.moved FROM media_conversions mc
           JOIN media c ON c.id = mc.converted_id
          WHERE mc.undone_at IS NULL AND c.deleted_at IS NULL ORDER BY mc.created_at DESC, mc.rowid DESC`,
      )
      .all() as { id: string; original_id: string; converted_id: string; moved: string }[];
    const used = mayBeUsed(
      this.deps.db,
      standing.map((done) => done.original_id),
    );
    const followed = new Set<string>();
    for (const done of standing) {
      // The newest conversion of each original, as copyFinder takes it.
      if (followed.has(done.original_id)) continue;
      followed.add(done.original_id);
      if (!used.has(done.original_id)) continue;
      // What moves to a copy converted itself since moves on with it.
      used.add(done.converted_id);
      this.followCopy(
        done.original_id,
        done,
        'What still used a file converted before now uses its copy (added on the original before Session 51)',
      );
    }
  }

  /** Something is being converted, or saved for a person, now: never what Drashti makes ready by itself. */
  get atWork(): boolean {
    return (
      this.running !== null ||
      [this.runningFile?.job, ...this.files].some((job) => job !== undefined && turnOf(job) === 0)
    );
  }

  list(): ConversionJob[] {
    return this.jobs.map((j) => ({ ...j }));
  }

  private changed(): void {
    // Finished and cancelled jobs are kept a while for the window to see, then let go.
    if (this.jobs.length > 200)
      this.jobs = this.jobs.filter((j) => j.state === 'waiting' || j.state === 'converting');
    this.keep();
    this.deps.changed(this.list());
  }

  /** Keep the conversions not finished, in order, for the next start (Session 51), when they have changed. */
  private keep(): void {
    if (this.closed) return;
    const pending: KeptConversion[] = this.jobs
      .filter((j) => j.state === 'waiting' || j.state === 'converting')
      .map((j) => (j.maxHeight === undefined ? j.mediaId : { mediaId: j.mediaId, maxHeight: j.maxHeight }));
    const now = JSON.stringify(pending);
    if (now === this.keptNow) return;
    this.keptNow = now;
    this.deps.kept?.save(pending);
  }

  private row(id: string): MediaRow | null {
    return (
      (this.deps.db
        .prepare(
          'SELECT id, kind, name, path, source_path, playable, format, deleted_at IS NOT NULL AS deleted FROM media WHERE id = ?',
        )
        .get(id) as MediaRow | undefined) ?? null
    );
  }

  /** Convert these media items (each once, in turn). */
  convert(rawIds: unknown): ConvertResult {
    return this.enqueue(rawIds, null).result;
  }

  /**
   * A video this computer cannot draw (Session 60, x36: a window found it plays as sound only, shared/screens/no-picture.ts;
   * the owner's "Yes, A"): marked as not playing here, so nothing puts it up again as it is (it says Converting…), and
   * converted by itself once the show and the stream are idle, as an import's are (Session 51's HEVC where it cannot
   * play); everything that uses it then uses its copy. Whether a conversion of it is now waiting or under way.
   */
  convertUndrawable(id: string): boolean {
    const row = this.row(id);
    if (!row || row.deleted || row.kind !== 'video') return false;
    if (row.playable !== 0) {
      this.deps.db.prepare('UPDATE media SET playable = 0 WHERE id = ?').run(id);
      this.deps.libraryChanged([]);
    }
    if (this.deps.ffmpegPath()) this.enqueue([id], Date.now());
    return this.jobs.some((j) => j.mediaId === id && (j.state === 'waiting' || j.state === 'converting'));
  }

  /**
   * A file the idle sweep read and found Drashti's player cannot play (alpha.20), marked so: converted by itself a
   * moment later, as an import's are, once the show and the stream are idle; the windows read the library again.
   */
  private convertRead(id: string): void {
    this.deps.libraryChanged([]);
    if (this.deps.ffmpegPath())
      this.enqueue([id], Date.now() + (this.deps.limits?.afterImportMs ?? AFTER_IMPORT_MS));
  }

  /**
   * Queue conversions an import identified, including smaller copies for tall linked videos. Each starts
   * a moment after the import (AFTER_IMPORT_MS), one at a time, once the show and stream are idle.
   * Returns the number of new jobs.
   */
  convertImported(report: ImportedLines | null): number {
    const ids = new Set<string>();
    const heights = new Map<string, number>();
    for (const item of report?.items ?? [])
      for (const { code, fix } of item.issues) {
        if (code !== 'converting-media' || fix?.kind !== 'convert-media') continue;
        ids.add(fix.mediaId);
        const height = maxHeightSchema.safeParse(fix.maxHeight);
        if (height.success)
          heights.set(fix.mediaId, Math.min(heights.get(fix.mediaId) ?? height.data, height.data));
      }
    if (ids.size === 0) return 0;
    const at = Date.now() + (this.deps.limits?.afterImportMs ?? AFTER_IMPORT_MS);
    const { added } = this.enqueue([...ids], at, heights);
    if (added > 0)
      this.deps.log(
        'info',
        `Queued ${String(added)} imported file${added === 1 ? '' : 's'} for background conversion`,
      );
    return added;
  }

  /**
   * Add jobs for these media items; how many were added. `heldUntil`: Drashti found them by itself (an import, or
   * the last run's, Session 51), and each waits until then; null: the operator asked.
   */
  private enqueue(
    rawIds: unknown,
    heldUntil: number | null,
    heights?: ReadonlyMap<string, number>,
  ): { result: ConvertResult; added: number } {
    const byItself = heldUntil !== null;
    const ids = idsSchema.safeParse(rawIds);
    if (!ids.success) return { result: { ok: false, message: 'Choose the files to convert.' }, added: 0 };
    if (!byItself && !this.deps.ffmpegPath())
      return {
        result: {
          ok: false,
          message: 'Drashti’s copy of FFmpeg is missing, so it cannot convert. Install Drashti again.',
        },
        added: 0,
      };
    let added = 0;
    let going = 0;
    let capChanged = false;
    const findCopy = heights?.size ? copyFinder(this.deps.db) : null;
    for (const requestedId of new Set(ids.data)) {
      const maxHeight = heights?.get(requestedId);
      const id = maxHeight === undefined ? requestedId : (findCopy?.(requestedId) ?? requestedId);
      const row = this.row(id);
      if (!row || row.deleted) continue;
      if (maxHeight === undefined && row.playable !== 0 && !isHevc(row.format)) continue;
      if (maxHeight !== undefined && row.kind !== 'video') continue;
      const pending = this.jobs.find(
        (j) => j.mediaId === id && (j.state === 'waiting' || j.state === 'converting'),
      );
      if (pending) {
        if (maxHeight !== undefined && (pending.maxHeight ?? Infinity) > maxHeight) {
          pending.maxHeight = maxHeight;
          capChanged = true;
          const running = this.running;
          if (running?.job === pending && !running.stop) {
            running.stop = 'wait';
            if (running.child) letGo(running.child);
            running.preparing?.abort();
          }
        }
        going++;
        continue;
      }
      // Converted already (and not undone): everything uses the copy. What uses the original since (an import made
      // it again: a folder playlist looking again, the same file dropped again, Session 50) is moved to the copy too.
      // A copy deleted from the library since (Session 51) stands for nothing: the original is converted again.
      const done = this.deps.db
        .prepare(
          `SELECT mc.id, mc.converted_id, mc.moved FROM media_conversions mc JOIN media c ON c.id = mc.converted_id
            WHERE mc.original_id = ? AND mc.undone_at IS NULL AND c.deleted_at IS NULL
            ORDER BY mc.created_at DESC, mc.rowid DESC LIMIT 1`,
        )
        .get(id) as { id: string; converted_id: string; moved: string } | undefined;
      if (done) {
        this.followCopy(id, done);
        continue;
      }
      const job: ConversionJob = {
        id: randomUUID(),
        mediaId: id,
        name: row.name,
        state: 'waiting',
        progress: null,
        note: null,
        message: null,
        convertedId: null,
        convertedName: null,
        conversionId: null,
        ...(byItself ? { byItself: true } : {}),
        ...(maxHeight === undefined ? {} : { maxHeight }),
      };
      this.jobs.push(job);
      if (heldUntil !== null) this.heldUntil.set(job.id, heldUntil);
      added++;
    }
    // Asked again for files being converted (Session 50: an import may have started them): they are.
    if (added === 0 && going === 0)
      return {
        result: {
          ok: false,
          message: 'Those files play as they are, or are converted already, or being converted.',
        },
        added,
      };
    if (added > 0 || capChanged) {
      this.changed();
      this.watch();
    }
    return { result: { ok: true, jobs: this.list() }, added };
  }

  /** Try an automatic conversion again without turning it into a manual conversion. */
  retryImported(rawId: unknown): ConvertResult {
    const job = this.jobs.find(
      (job) =>
        job.id === rawId &&
        (job.byItself === true || job.maxHeight !== undefined) &&
        job.state === 'failed' &&
        job.retryable,
    );
    if (!job) return { ok: false, message: 'This conversion is no longer available to retry.' };
    const heights = job.maxHeight === undefined ? undefined : new Map([[job.mediaId, job.maxHeight]]);
    return this.enqueue([job.mediaId], Date.now(), heights).result;
  }

  /** Stop only the background sizing of a linked video. Its imported original stays. */
  cancelLinkConversion(rawId: unknown): ConvertResult {
    const job = this.jobs.find(
      (job) =>
        job.id === rawId &&
        job.maxHeight !== undefined &&
        (job.state === 'waiting' || job.state === 'converting'),
    );
    return job ? this.cancel(job.id) : { ok: false, message: 'This link conversion is no longer running.' };
  }

  /** Cancel one job (or, with null, every one not finished). */
  cancel(rawId: unknown): ConvertResult {
    const id = rawId === null ? null : z.string().max(100).safeParse(rawId);
    for (const job of this.jobs) {
      if (job.state !== 'waiting' && job.state !== 'converting') continue;
      if (id !== null && (!id.success || job.id !== id.data)) continue;
      if (this.running?.job === job) {
        this.running.stop = 'cancel';
        if (this.running.child) letGo(this.running.child);
        this.running.preparing?.abort();
      } else job.state = 'cancelled';
      this.heldUntil.delete(job.id);
    }
    this.changed();
    return { ok: true, jobs: this.list() };
  }

  /**
   * What uses an original converted already is moved to its copy (Session 50, section 9's review), and added to what
   * the conversion's Undo moves back.
   */
  private followCopy(
    originalId: string,
    done: { id: string; converted_id: string; moved: string },
    said = 'A file converted already was used again: what uses it now uses its copy',
  ): void {
    const db = this.deps.db;
    // Moved and kept for Undo in one: refused between the two, no Undo would move them back.
    const moved = db.transaction(() => {
      const more = moveMedia(db, originalId, done.converted_id);
      const lists = Object.values(more) as (string[] | undefined)[];
      if (lists.every((ids) => !ids || ids.length === 0)) return null;
      let was: Moved;
      try {
        was = movedSchema.parse(JSON.parse(done.moved));
      } catch {
        was = { cues: [], items: [], kirtans: [], elements: [], props: [], themes: [] };
      }
      const merged: Moved = {
        cues: [...was.cues, ...more.cues],
        items: [...was.items, ...more.items],
        kirtans: [...was.kirtans, ...more.kirtans],
        elements: [...was.elements, ...more.elements],
        props: [...was.props, ...more.props],
        themes: [...was.themes, ...more.themes],
        tracks: [...(was.tracks ?? []), ...(more.tracks ?? [])],
        // Kept for Undo as the first move kept them (they were left out here before).
        decks: [...(was.decks ?? []), ...(more.decks ?? [])],
        wallpapers: [...(was.wallpapers ?? []), ...(more.wallpapers ?? [])],
        stageLayouts: [...(was.stageLayouts ?? []), ...(more.stageLayouts ?? [])],
      };
      db.prepare('UPDATE media_conversions SET moved = ? WHERE id = ?').run(JSON.stringify(merged), done.id);
      return more;
    })();
    if (!moved) return;
    this.deps.log('info', said);
    this.deps.libraryChanged(presentationsMoved(db, moved));
  }

  /** Undo a conversion: everything that was moved to the copy goes back to the original. */
  undo(rawId: unknown): { ok: true } | { ok: false; message: string } {
    const id = z.string().max(100).safeParse(rawId);
    if (!id.success) return { ok: false, message: 'That conversion is not known.' };
    const row = this.deps.db
      .prepare('SELECT original_id, converted_id, moved, undone_at FROM media_conversions WHERE id = ?')
      .get(id.data) as
      { original_id: string; converted_id: string; moved: string; undone_at: string | null } | undefined;
    if (!row) return { ok: false, message: 'That conversion is not known.' };
    if (row.undone_at !== null) return { ok: false, message: 'That conversion was already undone.' };
    let moved: Moved;
    try {
      moved = movedSchema.parse(JSON.parse(row.moved));
    } catch {
      return { ok: false, message: 'That conversion cannot be undone.' };
    }
    const { db } = this.deps;
    db.transaction(() => {
      moveBack(db, moved, row.original_id, row.converted_id);
      db.prepare(
        "UPDATE media_conversions SET undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
      ).run(id.data);
    })();
    this.deps.log('info', 'A conversion was undone: the original is used again');
    this.deps.libraryChanged(presentationsMoved(db, moved));
    return { ok: true };
  }

  private waitFor(waitForShow: WaitsFor): string | null {
    // A save the operator asked for (alpha.22): only what plays, the stream or a recording holds it. Whatever the stream
    // check (busy) says holds it too, so a reason busy gains is never skipped (the save-trim review's SHOULD-5); the
    // save's own words when both say why.
    if (waitForShow === 'playing' && this.deps.saveBusy) {
      const stream = this.deps.busy();
      return stream === null ? this.deps.saveBusy() : (this.deps.saveBusy() ?? stream);
    }
    return (
      this.deps.busy() ??
      (waitForShow && this.deps.showBusy?.(waitForShow === 'but music')
        ? 'Waits while the show is on, then carries on by itself.'
        : null)
    );
  }

  /** Stop an attempt as soon as the show, stream or recording starts. */
  activityChanged(): void {
    const { running } = this;
    if (running && this.pauseForActivity(running, true) === null) {
      // No child: FFmpeg has made it all, and the last seconds of it are never thrown away.
      if (running.child && running.job.byItself && this.saveReady()) {
        running.stop = 'wait';
        letGo(running.child);
      } else if (running.alone && this.deps.gently?.()) {
        running.alone.back = true;
        if (running.child) letGo(running.child);
      }
    }
    const file = this.runningFile;
    if (file && this.pauseForActivity(file, file.job.waitForShow) === null && this.onOne(file.job))
      file.showUp?.();
  }

  /** Whether a file is made on one thread: something is up, or it is work nobody waits for and `gently` says so. */
  private onOne(job: FileJob): boolean {
    return (
      this.deps.showBusy?.() === true || (job.waitForShow !== 'playing' && this.deps.gently?.() === true)
    );
  }

  /** The library's next conversion: one an import found waits its moment after the import (Session 50). */
  private readyJob(): ConversionJob | undefined {
    const now = Date.now();
    return this.jobs.find((j) => j.state === 'waiting' && (this.heldUntil.get(j.id) ?? 0) <= now);
  }

  /** Whether a save somebody asked for (Trim on a row, Save as MP4…, Edit Video's Save, Export clip…) may go now. */
  private saveReady(): boolean {
    return this.files.some(
      ({ waitForShow: waits }) => (waits === 'playing' || !waits) && this.waitFor(waits) === null,
    );
  }

  /**
   * A song's shape is read slowly, minutes for a long recording: it gives way at once to whatever else may go now, and
   * begins again after it. Each is asked as watch and nextFile ask it, so what stopped the song is what goes. A video's
   * lighter copy, hours on one core, gives way only to a save somebody asked for (alpha.33).
   */
  private givesWay(job: FileJob): boolean {
    if (turnOf(job) === 1) return this.saveReady();
    return (
      turnOf(job) === 2 &&
      ((this.waitFor(true) === null && this.readyJob() !== undefined) ||
        this.files.some((file) => turnOf(file) < 2 && this.waitFor(file.waitForShow) === null))
    );
  }

  private pauseForActivity(running: Running | RunningFile, waitForShow: WaitsFor): Stop | null {
    if (running.stop) return running.stop;
    const held = this.waitFor(waitForShow) !== null;
    const madeWay = !held && 'children' in running && !running.made && this.givesWay(running.job);
    if (held || madeWay) {
      if ('children' in running) running.madeWay = madeWay;
      running.stop = 'wait';
      if ('preparing' in running) running.preparing?.abort();
      if ('preparation' in running) running.preparation?.abort();
      if ('children' in running) endAll(running);
      else if (running.child) letGo(running.child);
    }
    return running.stop;
  }

  private watch(): void {
    if (this.closed) return;
    const busy = this.waitFor(true);
    if (this.followAtStart && !busy) {
      this.followAtStart = false;
      this.followStanding();
    }
    this.activityChanged();
    const file = this.runningFile;
    if (file) {
      if (
        file.children.size > 0 &&
        !file.stop &&
        [file.job.dest, file.job.copy?.pieces?.folder ?? file.job.dest].some((made) =>
          this.fills(dirname(made)),
        )
      ) {
        file.stop = 'space';
        endAll(file);
      }
      return;
    }
    const running = this.running;
    if (running) {
      if (running.child && !running.stop && this.fills(this.deps.mediaDir)) {
        running.stop = 'space';
        letGo(running.child);
      }
      return;
    }
    const next = this.jobs.find((j) => j.state === 'waiting');
    // The timer looks again for one that still waits its moment.
    const ready = this.readyJob();
    if (!next || busy || ((!ready || ready.byItself) && this.saveReady())) {
      if (next && next.note !== busy) {
        for (const j of this.jobs) if (j.state === 'waiting') j.note = busy;
        this.changed();
      }
      this.nextFile();
      // Nothing to convert, nothing up, off air: one file FFmpeg never read, now and then (alpha.20).
      const now = Date.now();
      if (!next && !busy && !this.runningFile && now >= this.sweepFrom) void this.reread?.step(now);
      return;
    }
    if (!ready) return;
    this.heldUntil.delete(ready.id);
    void this.run(ready).catch((error: unknown) => {
      this.lost(ready, error);
    });
  }

  /** Whether the drive has less than 2 GB free. One pulled out says nothing here: FFmpeg's own writing fails then. */
  private fills(dir: string): boolean {
    try {
      return this.deps.freeBytes(dir) < KEEP_FREE_BYTES;
    } catch {
      return false;
    }
  }

  /** Whatever breaks as a file is converted ends that one, in plain words and in the log: the next goes on. */
  private lost(job: ConversionJob, error: unknown): void {
    this.deps.log('warn', `A conversion broke: ${errorLine(error)}`);
    const { running } = this;
    if (running?.job === job) {
      if (running.child) letGo(running.child);
      if (running.tmp) removeQuietly(running.tmp);
      this.running = null;
    }
    job.state = 'failed';
    job.retryable = true;
    job.progress = null;
    job.message = `Drashti could not convert this file. ${fileProblem(error, 'own')}`;
    this.changed();
    this.watch();
  }

  /** Convert one file; false when it failed. */
  private async run(job: ConversionJob): Promise<boolean> {
    const ffmpeg = this.deps.ffmpegPath();
    const row = this.row(job.mediaId);
    const fail = (message: string, retryable = false): false => {
      job.state = 'failed';
      job.message = message;
      job.retryable = retryable;
      job.progress = null;
      this.running = null;
      this.deps.log('warn', `Conversion failed: ${message}`);
      this.changed();
      this.watch();
      return false;
    };
    if (!ffmpeg) return fail('Drashti’s copy of FFmpeg is missing. Install Drashti again.', false);
    if (!row) return fail('That file is no longer in the library.', false);
    // Deleted from the library while it waited (Session 51 review): let go, never converted.
    if (row.deleted === 1) {
      job.state = 'cancelled';
      job.progress = null;
      this.deps.log('info', 'A file deleted from the library while its conversion waited is not converted');
      this.changed();
      this.watch();
      return false;
    }
    const source = join(this.deps.mediaDir, row.path);
    if (!existsSync(source)) return fail('The file is missing from Drashti’s media folder.', false);
    const size = statSync(source).size;
    const free = this.deps.freeBytes(this.deps.mediaDir);
    if (free - size < KEEP_FREE_BYTES)
      return fail(
        `Only ${gb(free)} is free on the drive, and Drashti keeps 2 GB free. Free up some space, then convert again.`,
        true,
      );
    const running: Running = { job, child: null, tmp: null, stop: null, limitMs: 0 };
    this.running = running;
    job.state = 'converting';
    job.note = null;
    job.message = null;
    job.progress = 0;
    this.changed();

    let probePid: number | undefined;
    const info = await readInfo(ffmpeg, source, {
      timeoutMs: this.probeMs(),
      onSpawn: (probe) => {
        running.child = probe;
        probePid = probe.pid;
        this.deps.children?.started(probe.pid);
      },
    });
    this.deps.children?.ended(probePid);
    running.child = null;
    this.pauseForActivity(running, true);
    if (running.stop) return this.stopped(running, running.stop);
    if (info.timedOut) return fail(probeTooLong(this.probeMs()));
    const { maxHeight } = job;
    if (maxHeight !== undefined) {
      const video = info.video;
      if (!video || video.still)
        return fail('FFmpeg could not find a video to make smaller. Check the downloaded file.');
      if (video.height <= maxHeight && row.playable === 1) {
        // A copy made since the import can already fit. Keep using it.
        job.state = 'done';
        job.progress = 1;
        this.running = null;
        this.changed();
        this.watch();
        return true;
      }
    }
    const target = chooseTarget(row.kind, info);
    if (!target) return fail('FFmpeg could not read anything in this file to convert.', false);
    const work = join(this.deps.mediaDir, CONVERTING_DIR);
    mkdirSync(work, { recursive: true });
    const tmp = join(work, `${job.id}.${TARGET_EXT[target]}`);
    running.tmp = tmp;
    const args = convertArgs(target, source, tmp, info, { maxHeight });
    // One an import found, or kept from the last run, goes on one core while somebody is there (onOne's for files).
    const one = job.byItself === true && this.deps.gently?.() === true;
    if (job.byItself && !one) running.alone = { back: false };
    const child = spawn(ffmpeg, one ? args : manyThreads(args), { windowsHide: true, env: ffmpegEnv() });
    running.child = child;
    this.deps.children?.started(child.pid, tmp);
    running.limitMs = this.workMs(info.durationMs);
    const limit = overTime(running.limitMs, () => {
      running.stop ??= 'time';
      child.kill('SIGKILL');
    });
    try {
      if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      // Not allowed here: it runs at normal priority.
    }
    const lines: string[] = [];
    const reader = new ProgressReader(
      (p) => {
        limit.got(p.outTimeMs ?? 0);
        if (info.durationMs && p.outTimeMs !== null) {
          job.progress = Math.max(0, Math.min(1, p.outTimeMs / info.durationMs));
          this.changed();
        }
      },
      (line) => {
        lines.push(line);
        if (lines.length > 10) lines.shift();
      },
    );
    child.stderr.on('data', (d: Buffer) => {
      reader.push(d);
    });
    const code = await new Promise<number | null>((resolve) => {
      child.on('error', () => {
        resolve(-1);
      });
      // Once it has exited and all it wrote has been read: at its exit alone, a busy computer may not have read its
      // last words yet, the reason a failure gives (a21, after x58).
      child.on('close', resolve);
    });
    limit.end();
    this.deps.children?.ended(child.pid);
    running.child = null;
    const stopped =
      this.pauseForActivity(running, true) ?? (code !== 0 && running.alone?.back ? 'wait' : null);
    if (code !== 0 || stopped) {
      removeQuietly(tmp);
      if (stopped) return this.stopped(running, stopped);
      return fail(
        `FFmpeg could not convert it${lines.length > 0 ? ` (${lines.at(-1) ?? ''})` : ''}. Check the original in another player and import a fresh copy if needed.`,
      );
    }
    try {
      const digest = await sha256File(tmp);
      const stopped = this.pauseForActivity(running, true);
      if (stopped) {
        removeQuietly(tmp);
        return this.stopped(running, stopped);
      }
      if ((target === 'jpeg' || target === 'png') && this.deps.prepareDisplay) {
        const controller = new AbortController();
        running.preparing = controller;
        try {
          const prepared = await this.deps.prepareDisplay(
            { path: relative(this.deps.mediaDir, tmp), sha256: digest.sha256 },
            controller.signal,
          );
          if (!prepared.ok) throw new Error(prepared.message);
        } finally {
          delete running.preparing;
        }
        const paused = this.pauseForActivity(running, true);
        if (paused) {
          removeQuietly(tmp);
          return this.stopped(running, paused);
        }
      }
      this.store(job, row, target, tmp, digest);
      return true;
    } catch (error) {
      removeQuietly(tmp);
      const stopped = this.pauseForActivity(running, true);
      if (stopped) return this.stopped(running, stopped);
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
      return fail(
        `The converted file could not be kept. ${fileProblem(error, 'own')}`,
        code === 'ENOSPC' || code === 'EBUSY',
      );
    }
  }

  /** The file was stopped before it finished. Put interrupted work back in the queue. */
  private stopped(running: Running, stop: Stop): false {
    const job = running.job;
    this.running = null;
    job.progress = null;
    if (stop === 'cancel' || stop === 'quit') job.state = 'cancelled';
    else if (stop === 'wait') {
      job.state = 'waiting';
      job.note = this.waitFor(true);
      if (job.note !== null)
        this.deps.log('info', 'A conversion paused for the show or stream: it starts again afterwards');
    } else if (stop === 'time') {
      job.state = 'failed';
      job.retryable = true;
      job.message = `Stopped: converting it took longer than ${spoken(running.limitMs)} (four times its length, and 5 minutes more), so FFmpeg may be stuck. Convert it again; if it stops again, the file may be damaged.`;
      this.deps.log('warn', 'A conversion took longer than its time limit and was stopped');
    } else {
      job.state = 'failed';
      job.retryable = true;
      job.message = `Stopped: the drive has less than 2 GB free (${gb(this.deps.freeBytes(this.deps.mediaDir))}). Free up some space, then convert again.`;
      this.deps.log('warn', 'A conversion stopped: less than 2 GB free');
    }
    this.changed();
    // The timer starts it again once the show and stream are idle.
    if (stop !== 'wait') this.watch();
    return false;
  }

  /** Keep the converted file in the media folder, and move everything over to it. */
  private store(
    job: ConversionJob,
    row: MediaRow,
    target: ConvertTarget,
    tmp: string,
    { sha256, bytes }: Awaited<ReturnType<typeof sha256File>>,
  ): void {
    const ext = TARGET_EXT[target];
    const rel = MediaStore.storedPath(sha256, ext);
    const dest = join(this.deps.mediaDir, rel);
    mkdirSync(join(dest, '..'), { recursive: true });
    if (existsSync(dest)) removeQuietly(tmp);
    // Windows: something may be reading the new file for a moment (a virus scanner). The same turn as the last look.
    else renameThroughLock(tmp, dest);
    const db = this.deps.db;
    const base = basename(row.name, extname(row.name));
    const size = job.maxHeight === undefined ? '' : ` (${String(job.maxHeight)}p)`;
    const name = `${base}${size}.${ext}`;
    const existing = db.prepare('SELECT id, name, deleted_at FROM media WHERE sha256 = ?').get(sha256) as
      { id: string; name: string; deleted_at: string | null } | undefined;
    const convertedId = existing?.id ?? randomUUID();
    const conversionId = randomUUID();
    // The original's start and end points and markers, and whether it came from the drop folder (Session 50): the
    // copy keeps them, so everything relinked to it plays as it did (the copy's timing is the original's).
    const kept = db.prepare('SELECT markers, dropped_at FROM media WHERE id = ?').get(row.id) as
      { markers: string | null; dropped_at: string | null } | undefined;
    const moved = db.transaction(() => {
      // The same bytes deleted from the library before (Session 26a): back, with its file.
      if (existing)
        db.prepare(
          "UPDATE media SET deleted_at = NULL, path = ?, missing = 0 WHERE id = ? AND (deleted_at IS NOT NULL OR path = '')",
        ).run(rel, existing.id);
      // As a new copy (alpha.33): with nothing that was set on the one deleted.
      if (existing && existing.deleted_at !== null)
        makeFresh(db, existing.id, { name, kind: 'media', path: row.source_path, ref: null });
      if (existing && kept?.markers)
        db.prepare('UPDATE media SET markers = ? WHERE id = ? AND markers IS NULL').run(
          kept.markers,
          existing.id,
        );
      if (!existing)
        db.prepare(
          `INSERT INTO media (id, kind, name, path, sha256, bytes, playable, format, converted_from, source_kind, source_path,
             markers, dropped_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, 'media', ?, ?, ?)`,
        ).run(
          convertedId,
          KIND_OF[target],
          name,
          rel,
          sha256,
          bytes,
          TARGET_FORMAT[target],
          row.id,
          row.source_path,
          kept?.markers ?? null,
          kept?.dropped_at ?? null,
        );
      const m = moveMedia(db, row.id, convertedId);
      // Converted again (its copy deleted since, Session 51 review): the conversions before stand no more, so this
      // one's Undo puts the original back (the same bytes bring the deleted copy back, under one of them).
      db.prepare(
        "UPDATE media_conversions SET undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE original_id = ? AND undone_at IS NULL",
      ).run(row.id);
      db.prepare(
        'INSERT INTO media_conversions (id, original_id, converted_id, moved) VALUES (?, ?, ?, ?)',
      ).run(conversionId, row.id, convertedId, JSON.stringify(m));
      return m;
    })();
    job.state = 'done';
    job.progress = 1;
    job.convertedId = convertedId;
    job.convertedName = existing?.name ?? name;
    job.conversionId = conversionId;
    this.running = null;
    this.deps.log('info', `Converted a ${KIND_OF[target]} (${TARGET_FORMAT[target]})`);
    this.deps.libraryChanged(presentationsMoved(db, moved));
    this.changed();
    this.watch();
  }

  // ---- making a file no taller than a height (Session 25b) -----------------------------

  /**
   * Make a video taller than `maxHeight` that tall, as a copy in `outDir` with the same name (H.264 and
   * AAC in MP4), one file at a time with the library's own conversions. The conversion waits while the
   * show, stream or recording is on. The original is never changed. A video no taller already needs no copy.
   */
  async fitHeight(source: string, outDir: string, options: FitOptions): Promise<FitResult> {
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg)
      return {
        ok: false,
        message:
          'Drashti’s copy of FFmpeg is missing, so it cannot make the video smaller. Install Drashti again.',
      };
    const info = await readInfo(ffmpeg, source, { timeoutMs: this.probeMs() });
    if (info.timedOut) return { ok: false, message: probeTooLong(this.probeMs()) };
    if (!info.video || info.video.still)
      return {
        ok: false,
        message:
          'FFmpeg could not find a video in it to make smaller: check that it plays as a video, then import it again.',
      };
    if (info.video.height <= options.maxHeight) return { ok: true, copy: null };
    const dest = join(outDir, basename(source, extname(source)) + '.mp4');
    return new Promise((resolve) => {
      this.files.push({
        id: randomUUID(),
        waitForShow: true,
        source,
        dest,
        info,
        options,
        copy: null,
        note: null,
        resolve,
      });
      this.watch();
    });
  }

  /**
   * Save a video's part as `dest` (Session 26e), copying its streams by `copy.args`: queued with the
   * library's conversions. Its id (to stop it), and how it ended: the file saved (never over one already
   * there: a free name next to it then), or why not.
   */
  saveCopy(
    source: string,
    dest: string,
    info: MediaInfo,
    copy: CopyOptions,
  ): { id: string; done: Promise<FitResult> } {
    const id = randomUUID();
    const options: FitOptions = {
      maxHeight: 0,
      progress: (fraction) => {
        copy.progress?.(fraction);
      },
      waiting: (note) => {
        copy.waiting?.(note);
      },
    };
    const done = new Promise<FitResult>((resolve) => {
      this.files.push({
        id,
        waitForShow:
          copy.waitForPlaying === true
            ? 'playing'
            : copy.waitForShow === true && (copy.besideMusic === true ? 'but music' : true),
        source,
        dest,
        info,
        options,
        copy,
        note: null,
        resolve,
      });
      this.watch();
    });
    const { pieces } = copy;
    if (!pieces) return { id, done };
    return {
      id,
      done: done.finally(() => {
        removeQuietly(pieces.folder);
      }),
    };
  }

  /** Stop a part being saved (or waiting to be): nothing is left of it. False when there is none such. */
  cancelFile(id: string): boolean {
    const waiting = this.files.findIndex((f) => f.id === id);
    if (waiting >= 0) {
      const [job] = this.files.splice(waiting, 1);
      job?.resolve({ ok: false, message: 'Stopped.', stopped: true });
      return true;
    }
    const running = this.runningFile;
    if (running?.job.id !== id) return false;
    running.stop = 'cancel';
    running.preparation?.abort();
    endAll(running);
    return true;
  }

  /** Start the first file eligible under its show and stream gates. */
  private nextFile(): void {
    let ready = -1;
    let turn = 3;
    for (const [at, job] of this.files.entries()) {
      const note = this.waitFor(job.waitForShow);
      if (note === null) {
        if (turnOf(job) < turn) [ready, turn] = [at, turnOf(job)];
      } else if (note !== job.note) {
        job.note = note;
        job.options.waiting?.(note);
      }
    }
    if (ready < 0) return;
    const [job] = this.files.splice(ready, 1);
    if (job)
      void this.runFile(job).catch((error: unknown) => {
        this.broke(job, error);
      });
  }

  /** Whatever breaks as a file is prepared ends that one, in plain words and in the log: the next goes on. */
  private broke(job: FileJob, error: unknown): void {
    this.deps.log('warn', `A file could not be prepared: ${errorLine(error)}`);
    const running = this.runningFile;
    if (running?.job === job) {
      // The other files it was reading go no further.
      running.stop ??= 'cancel';
      endAll(running);
      removeQuietly(running.tmp);
      this.runningFile = null;
    }
    job.resolve({
      ok: false,
      message: 'Drashti could not prepare this file. Check it and the choices, then try again.',
    });
    this.watch();
  }

  /** Reserve the estimated output size, with 50% headroom for a part with a higher bitrate. */
  trimSpaceProblem(
    source: string,
    out: string,
    durationMs: number | null,
    lengthMs: number,
    estimatedBytes?: number,
  ): string | null {
    const fraction = durationMs !== null && durationMs > 0 ? Math.min(1, (lengthMs / durationMs) * 1.5) : 1;
    return this.fileSpaceProblem(source, out, fraction, 'save it', estimatedBytes);
  }

  private fileSpaceProblem(
    source: string,
    out: string,
    fraction: number,
    action: 'save it' | 'import it',
    estimatedBytes?: number,
  ): string | null {
    const size = statSync(source, { throwIfNoEntry: false })?.size ?? 0;
    const estimate = estimatedBytes ?? Math.ceil(size * fraction);
    const free = this.deps.freeBytes(out);
    const needsSpace = free - estimate < KEEP_FREE_BYTES;
    if (!needsSpace) return null;
    const advice = `Free up some space, then ${action} again.`;
    return action === 'save it'
      ? `This cut needs about ${formatBytes(estimate)}, and only ${gb(free)} is free on this drive (Drashti keeps 2 GB free). ${advice}`
      : `Only ${gb(free)} is free on this drive, and Drashti keeps 2 GB free. ${advice}`;
  }

  /** Header/index reads stay in the same idle worker and wait for all stderr before parsing. */
  private preparationInfo(
    ffmpeg: string,
    file: string,
    running: RunningFile,
    args = preparationInfoArgs(file),
  ): Promise<{
    info: MediaInfo;
    priorityFailed: boolean;
    timedOut: boolean;
    words: string;
    packets: Listed;
  }> {
    return new Promise((resolve) => {
      const launched = this.preparationProcess(ffmpeg, args, true);
      const child = launched.child;
      running.children.add(child);
      this.deps.children?.started(child.pid, running.tmp);
      let priorityFailed = launched.priorityFailed;
      const reading = { text: '', timedOut: false, done: false };
      const written = new Written();
      const timer = setTimeout(() => {
        reading.timedOut = true;
        child.kill('SIGKILL');
      }, this.probeMs());
      this.pauseForActivity(running, running.job.waitForShow);
      child.stdout.on('data', (chunk: Buffer) => {
        written.push(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        if (reading.text.length < 512 * 1024) reading.text += chunk.toString();
      });
      const finish = (code: number | null = null) => {
        if (launched.guarded && code === PRIORITY_FAILURE_EXIT) priorityFailed = true;
        if (reading.done) return;
        reading.done = true;
        clearTimeout(timer);
        this.deps.children?.ended(child.pid);
        running.children.delete(child);
        const info = parseFfmpegInfo(reading.text);
        if (info.video && /^vp[89]$/u.test(info.video.codec) && alphaTold(reading.text))
          info.video.pixFmt = 'yuva420p';
        const { timedOut, text: words } = reading;
        resolve({ info, priorityFailed, timedOut, words, packets: written.streams });
      };
      child.once('error', () => {
        priorityFailed = true;
        finish();
      });
      child.once('close', finish);
    });
  }

  private preparationProcess(
    ffmpeg: string,
    args: string[],
    strict: boolean,
  ): {
    child: ChildProcessWithoutNullStreams;
    priorityFailed: boolean;
    guarded: boolean;
  } {
    const launch = strict
      ? preparationLaunch(ffmpeg, args, this.deps.preparationPlatform)
      : { file: ffmpeg, args, guarded: false };
    const child = spawn(launch.file, launch.args, { windowsHide: true, env: ffmpegEnv() });
    return {
      child,
      guarded: launch.guarded,
      priorityFailed: strict && !launch.guarded && !this.lowerPriority(child),
    };
  }

  /** Run FFmpeg for the file going, writing to `part` (`limitMs` at most): its end once all it wrote is read. */
  private ffmpegFor(
    running: RunningFile,
    ffmpeg: string,
    args: string[],
    part: string,
    limitMs: number,
    told: (ms: number) => void,
    takes?: (chunk: Buffer) => void,
  ): { stop: () => void; ended: Promise<FfmpegEnd> } {
    const { copy, waitForShow } = running.job;
    const { child, guarded, priorityFailed } = this.preparationProcess(
      ffmpeg,
      args,
      copy?.strictPriority === true,
    );
    const end: FfmpegEnd = { code: null, said: '', priorityFailed, outputFailed: false };
    running.children.add(child);
    this.deps.children?.started(child.pid, part);
    const limit = overTime(limitMs, () => {
      running.stop ??= 'time';
      running.limitMs = limitMs;
      endAll(running);
      child.kill('SIGKILL');
    });
    if (!copy?.strictPriority) {
      try {
        if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_LOW);
      } catch {
        /* Existing conversions may keep their priority. */
      }
    }
    if (takes)
      child.stdout.on('data', (chunk: Buffer) => {
        if (running.stop || end.priorityFailed || end.outputFailed) return;
        try {
          takes(chunk);
        } catch {
          end.outputFailed = true;
          letGo(child);
          return;
        }
        if (copy?.stdoutPerSecond === undefined) return;
        child.stdout.pause();
        setTimeout(() => child.stdout.resume(), (chunk.length / copy.stdoutPerSecond) * 1000);
      });
    this.pauseForActivity(running, waitForShow);
    const reader = new ProgressReader(
      ({ outTimeMs }) => {
        if (outTimeMs === null) return;
        limit.got(outTimeMs);
        told(outTimeMs);
      },
      // What FFmpeg says when it fails (a stream an MP4 cannot hold, say), for the log's reason.
      (line) => {
        if (end.said.length < 2000 && !NO_CHIP.test(line)) end.said += `${line}\n`;
      },
    );
    child.stderr.on('data', (d: Buffer) => {
      reader.push(d);
    });
    const ended = new Promise<number | null>((resolve) => {
      child.on('error', () => {
        resolve(-1);
      });
      child.on('close', resolve);
    }).then((code) => {
      limit.end();
      if (guarded && code === PRIORITY_FAILURE_EXIT) end.priorityFailed = true;
      this.deps.children?.ended(child.pid);
      running.children.delete(child);
      return Object.assign(end, { code });
    });
    return {
      stop: () => child.kill('SIGKILL'),
      ended,
    };
  }

  /**
   * A file made by one FFmpeg: on all the threads it has use for while nothing is up, on one (as its command is
   * written) beside a slide or a picture, or where it is to go gently (onOne). One going up while it runs begins it again on one, so the show never shares
   * the processor with more; what is given up is short, made so many times as fast.
   */
  private async wholeFor(
    running: RunningFile,
    ffmpeg: string,
    args: () => string[],
    told: (ms: number) => void,
    takes?: (chunk: Buffer) => void,
  ): Promise<FfmpegEnd> {
    const { tmp, limitMs } = running;
    if (!this.onOne(running.job)) {
      const { stop, ended } = this.ffmpegFor(running, ffmpeg, manyThreads(args()), tmp, limitMs, told, takes);
      const show = { up: false };
      running.showUp = () => {
        show.up = true;
        stop();
      };
      const end = await ended;
      running.showUp = null;
      if (!show.up || end.code === 0 || running.stop || end.priorityFailed || end.outputFailed) return end;
    }
    return this.ffmpegFor(running, ffmpeg, args(), tmp, limitMs, told, takes).ended;
  }

  /**
   * A file made in pieces (CopyOptions.pieces): the pieces side by side, joined, and the joined file proved. One that
   * does not pass is made again another way, by itself: the operator only waits longer.
   */
  private async piecesFor(
    running: RunningFile,
    ffmpeg: string,
    copy: CopyOptions,
    wanted: NonNullable<CopyOptions['pieces']>,
    whole: () => Promise<FfmpegEnd>,
  ): Promise<FfmpegEnd & { message?: string }> {
    const end: FfmpegEnd = { code: -1, said: '', priorityFailed: false, outputFailed: false };
    const { folder, done } = wanted;
    const { tmp, job } = running;
    const unwritten = { ...end, message: 'Drashti could not write in its own folder: ask the admin.' };
    try {
      mkdirSync(folder, { recursive: true });
    } catch {
      return unwritten;
    }
    const stopping = () => end.priorityFailed || this.pauseForActivity(running, job.waitForShow) !== null;
    const up = () => this.deps.showBusy?.() === true;
    /** The encoder this computer uses: asked only when there is something to encode, and never beside a show. */
    const encoder = () =>
      fileEncoder(ffmpeg, async (args) => {
        if (stopping() || up()) return null;
        const { stop, ended } = this.ffmpegFor(running, ffmpeg, args, tmp, TRY_MS, () => undefined);
        running.showUp = stop;
        // A chip that is slow over it is no use, though it gets on.
        const slow = setTimeout(stop, TRY_MS);
        const tried = await ended;
        clearTimeout(slow);
        running.showUp = null;
        if (running.stop === 'time') running.stop = null;
        return stopping() || (tried.code !== 0 && up()) ? null : tried.code === 0;
      });
    const room = (by: string) => piecesRoom(by, up());
    const look = (again: () => void) => {
      running.showUp = again;
    };
    const run: PieceJob['run'] = (args, part, lengthS, told) => {
      const written = new Written();
      const { stop, ended } = this.ffmpegFor(
        ...([running, ffmpeg, args, part, this.workMs(lengthS * 1000)] as const),
        (ms) => {
          told(ms / 1000);
        },
        (chunk) => {
          written.push(chunk);
        },
      );
      return {
        stop,
        ended: ended.then(({ code, said, priorityFailed }) => {
          end.priorityFailed ||= priorityFailed;
          return { code, said, written };
        }),
      };
    };
    for (;;) {
      const list = wanted.list();
      if (list.length === 0) return whole();
      // The sound's pieces last as long as the picture's: its length, twice.
      const lasts = list.reduce((sum, { lengthS }) => sum + lengthS, 0) / 2;
      const tell = (soFar: number, work: number) => {
        const all = work + JOIN_LEAST + lasts * JOIN_WORK;
        wanted.work?.(all, soFar);
        job.options.progress?.(soFar / all);
      };
      const toJoin = lasts * JOIN_WORK * JOIN_TOLD;
      const toProve = (JOIN_LEAST + lasts * JOIN_WORK - toJoin) * PROOF_TOLD;
      let pieces = 0;
      const by = done.slow || list.every(({ oneThread }) => oneThread) ? SOFTWARE : await encoder();
      const made = await makePieces(list, {
        ...{ folder, done, run, stopping, look },
        room: () => room(by),
        progress: (soFar, work) => {
          pieces = work;
          tell(soFar, work);
        },
      });
      if (!made.pieces) {
        const message = made.failed ? wanted.failed(made.failed.from) : undefined;
        if (message === null) continue;
        return { ...end, message };
      }
      try {
        await wanted.made(made.pieces);
      } catch {
        return unwritten;
      }
      if (stopping()) return end;
      const joined = await this.ffmpegFor(
        ...([running, ffmpeg, copy.args(tmp), tmp, running.limitMs] as const),
        (ms) => {
          tell(pieces + toJoin * Math.min(1, ms / 1000 / lasts), pieces);
        },
        copy.stdout?.bind(copy),
      ).ended;
      if (stopping() || joined.priorityFailed || joined.outputFailed) return joined;
      const proof = joined.code === 0 ? wanted.proof(tmp) : { off: [] };
      let off = 'off' in proof ? proof.off : [];
      if ('seams' in proof) {
        const proved = await makePieces(proof.seams, {
          ...{ folder, run, stopping, look },
          // Of this very file: what an earlier one passed says nothing of it.
          done: { moments: new Map(), damaged: new Set(), slow: false },
          room: () => room(SOFTWARE),
          progress: (soFar, work) => {
            tell(pieces + toJoin + (toProve * soFar) / work, pieces);
          },
        });
        if (proved.pieces) return joined;
        if (stopping()) return end;
        off = proved.failed?.piece.from ?? [];
      }
      if (!wanted.again(off)) return { ...end, said: joined.said, message: wanted.failed([]) ?? undefined };
      this.deps.log(
        'warn',
        'A video made in pieces did not pass its check: it is made again with less of it copied',
      );
    }
  }

  private lowerPriority(child: ChildProcess): boolean {
    try {
      if (child.pid === undefined) return false;
      setPriority(child.pid, constants.priority.PRIORITY_LOW);
      if (getPriority(child.pid) >= constants.priority.PRIORITY_BELOW_NORMAL) return true;
    } catch {
      /* Refused or the process ended before its priority was verified. */
    }
    letGo(child);
    return false;
  }

  private async runFile(job: FileJob): Promise<void> {
    const ffmpeg = this.deps.ffmpegPath();
    const height = String(job.options.maxHeight);
    const saving = job.copy !== null;
    const what =
      job.copy?.kind === 'analysis'
        ? 'analyzed'
        : job.copy?.kind === 'proxy'
          ? 'made into a lighter playing copy'
          : saving
            ? job.copy?.mediaKind === 'audio'
              ? 'saved as M4A'
              : 'saved as an MP4'
            : `made ${height}p`;
    const done = (result: FitResult) => {
      this.runningFile = null;
      job.resolve(result);
      this.watch();
    };
    if (!ffmpeg) {
      done({ ok: false, message: 'Drashti’s copy of FFmpeg is missing. Install Drashti again.' });
      return;
    }
    if (job.note !== null) {
      job.note = null;
      job.options.waiting?.(null);
    }
    const out = dirname(job.dest);
    try {
      mkdirSync(out, { recursive: true });
    } catch {
      done({ ok: false, message: 'Drashti could not write in its own folder: ask the admin.' });
      return;
    }
    const space =
      job.copy?.estimatedBytes !== undefined
        ? this.deps.freeBytes(out) - job.copy.estimatedBytes < KEEP_FREE_BYTES
          ? `${noRoomTo(`prepare this ${job.copy.mediaKind === 'audio' ? 'audio' : 'video'}`, KEEP_FREE_BYTES)} Free some space, then try again.`
          : null
        : job.copy
          ? this.trimSpaceProblem(job.source, out, job.info.durationMs, job.copy.lengthMs)
          : this.fileSpaceProblem(job.source, out, 1, 'import it');
    if (space) {
      done({ ok: false, message: space });
      return;
    }
    const tmp = join(out, `.${job.id}.${job.copy?.temporaryExtension ?? 'mp4'}`);
    let lengthMs = job.copy ? job.copy.lengthMs : job.info.durationMs;
    const running: RunningFile = {
      ...{ job, tmp, stop: null, limitMs: this.workMs(lengthMs) },
      children: new Set(),
      showUp: null,
    };
    this.runningFile = running;
    job.options.progress?.(0);
    if (job.copy?.inspect) {
      // The source, and Combine videos…'s other files (alpha.22), a few side by side: each a moment the show can pause.
      const files = [job.source, ...(job.copy.alsoRead ?? [])];
      const reads: Awaited<ReturnType<ConvertService['preparationInfo']>>[] = [];
      const queue = files.entries();
      await Promise.all(
        files.slice(0, this.deps.showBusy?.() ? 1 : READS_AT_ONCE).map(async () => {
          for (const [at, file] of queue) {
            if (running.stop) return;
            reads[at] = await this.preparationInfo(ffmpeg, file, running, job.copy?.readArgs?.(file, at));
          }
        }),
      );
      const stopped = this.pauseForActivity(running, job.waitForShow);
      if (stopped === 'wait') {
        this.runningFile = null;
        this.files.unshift(job);
        this.watch();
        return;
      }
      const audio = job.copy.mediaKind === 'audio';
      const about = files.findIndex((_file, at) => {
        const read = reads[at];
        return (
          !read ||
          read.priorityFailed ||
          read.timedOut ||
          (audio
            ? !read.info.audio || (read.info.video !== null && !read.info.video.still)
            : !read.info.video)
        );
      });
      const [probe, ...more] = reads;
      if (stopped || about >= 0 || !probe) {
        done({
          ok: false,
          message: reads.some((read) => read.priorityFailed)
            ? 'Drashti could not lower the preparation priority. Check this computer’s permissions, then try again.'
            : stopped
              ? 'Stopped.'
              : audio
                ? 'Drashti could not read this audio. Check the file, then try again.'
                : 'Drashti could not read this video. Check the file, then try again.',
          ...(stopped ? { stopped: true } : { about }),
        });
        return;
      }
      const { info } = probe;
      const issue = job.copy.inspect(info, { words: probe.words, packets: probe.packets, more });
      if (issue === false) {
        done({ ok: true, copy: null });
        return;
      }
      if (typeof issue === 'string') {
        done({ ok: false, message: issue });
        return;
      }
      // Combine videos… (alpha.22): its length as planned once every file was read (all of them together).
      if (job.copy.alsoRead && job.copy.lengthMs > (lengthMs ?? 0)) {
        lengthMs = job.copy.lengthMs;
        running.limitMs = this.workMs(lengthMs);
      }
      if (!lengthMs && info.durationMs) {
        lengthMs = info.durationMs;
        running.limitMs = this.workMs(lengthMs);
      }
    }
    const args = () =>
      job.copy
        ? job.copy.args(tmp)
        : convertArgs('mp4', job.source, tmp, job.info, { maxHeight: job.options.maxHeight });
    const whole = () =>
      this.wholeFor(
        ...([running, ffmpeg, args] as const),
        (ms) => {
          if (lengthMs) job.options.progress?.(Math.max(0, Math.min(1, ms / lengthMs)));
        },
        job.copy?.stdout?.bind(job.copy),
      );
    const end: FfmpegEnd & { message?: string } = job.copy?.pieces
      ? await this.piecesFor(running, ffmpeg, job.copy, job.copy.pieces, whole)
      : await whole();
    const { code, said, priorityFailed, outputFailed } = end;
    const stop = this.pauseForActivity(running, job.waitForShow);
    if (code !== 0 || stop || priorityFailed || outputFailed) {
      removeQuietly(tmp);
      if (stop === 'wait') {
        // It starts again from the beginning once it is safe.
        this.runningFile = null;
        this.files.unshift(job);
        this.deps.log(
          'info',
          running.madeWay
            ? `A song being ${what} made way for another file: it starts again afterwards`
            : `A ${job.copy?.besideMusic ? 'song' : 'video'} waiting to be ${what} paused for the show or stream: it starts again afterwards`,
        );
        this.watch();
        return;
      }
      if (stop === 'quit') {
        done({ ok: false, message: 'Stopped: Drashti is quitting.', stopped: true });
        return;
      }
      if (stop === 'cancel') {
        this.deps.log('info', `A video being ${what} was stopped`);
        done({ ok: false, message: 'Stopped.', stopped: true });
        return;
      }
      if (stop === 'time') {
        this.deps.log('warn', `A video being ${what} took longer than its time limit and was stopped`);
        done({
          ok: false,
          message: `Stopped: ${saving ? 'saving it' : `making it ${height}p`} took longer than ${spoken(running.limitMs)} (four times its length, and 5 minutes more), so FFmpeg may be stuck. Try again; if it stops again, the file may be damaged.`,
        });
        return;
      }
      if (priorityFailed || outputFailed) {
        done({
          ok: false,
          message: priorityFailed
            ? 'Drashti could not lower the preparation priority. Check this computer’s permissions, then try again.'
            : 'Drashti could not read the preparation output. Check the video, then try again.',
        });
        return;
      }
      // A stream an MP4 cannot hold (the check before is by the first picture and sound only).
      const unheld = /not currently supported in container|Could not find tag for codec/u.test(said);
      this.deps.log(
        'warn',
        `A video could not be ${what} (${stop === 'space' ? 'less than 2 GB free' : unheld ? 'a stream an MP4 cannot hold' : 'FFmpeg failed'})`,
      );
      done({
        ok: false,
        message:
          stop === 'space'
            ? `Stopped: this drive has less than 2 GB free. Free up some space, then ${saving ? 'save it' : 'import it'} again.`
            : (end.message ??
              (unheld
                ? 'One of its streams is of a kind an MP4 cannot hold, so it cannot be saved as an MP4 without converting it.'
                : job.copy?.kind
                  ? 'Drashti could not prepare this video. Check its file and choices, then try again.'
                  : saving
                    ? job.copy?.mediaKind === 'audio'
                      ? 'FFmpeg could not save it as M4A.'
                      : 'FFmpeg could not save it as an MP4.'
                    : `FFmpeg could not make it ${height}p.`)),
      });
      return;
    }
    running.made = true;
    if (job.copy?.validate) {
      const probe = await this.preparationInfo(ffmpeg, tmp, running);
      const stopped = this.pauseForActivity(running, job.waitForShow);
      if (
        stopped ||
        probe.priorityFailed ||
        probe.timedOut ||
        (job.copy.mediaKind === 'audio' ? !probe.info.audio || probe.info.video !== null : !probe.info.video)
      ) {
        removeQuietly(tmp);
        if (stopped === 'wait') {
          this.runningFile = null;
          this.files.unshift(job);
          this.watch();
          return;
        }
        done({
          ok: false,
          message: stopped
            ? 'Stopped.'
            : job.copy.mediaKind === 'audio'
              ? 'The prepared audio could not be checked. Check its file and this computer’s permissions, then try again.'
              : 'The prepared video could not be checked. Check its file and this computer’s permissions, then try again.',
          ...(stopped ? { stopped: true } : {}),
        });
        return;
      }
      try {
        const issue = job.copy.validate(probe.info);
        if (issue) {
          removeQuietly(tmp);
          done({ ok: false, message: issue });
          return;
        }
      } catch {
        removeQuietly(tmp);
        done({
          ok: false,
          message:
            job.copy.mediaKind === 'audio'
              ? 'The prepared audio did not pass its checks. Check the source and choices, then try again.'
              : 'The prepared video did not pass its checks. Check the source and choices, then try again.',
        });
        return;
      }
    }
    if (job.copy?.preparePublish) {
      const controller = new AbortController();
      running.preparation = controller;
      let failed = false;
      try {
        await job.copy.preparePublish(tmp, controller.signal);
      } catch {
        failed = true;
      }
      delete running.preparation;
      const stopped = this.pauseForActivity(running, job.waitForShow);
      if (failed || stopped || controller.signal.aborted) {
        removeQuietly(tmp);
        if (stopped === 'wait') {
          this.runningFile = null;
          this.files.unshift(job);
          this.watch();
          return;
        }
        done({
          ok: false,
          message: stopped
            ? 'Stopped.'
            : 'Drashti could not keep the prepared copy. Check the drive’s free space and the video, then try again.',
          ...(stopped ? { stopped: true } : {}),
        });
        return;
      }
    }
    // Never over a file already there: one that came since it was named gets a free name beside it.
    const dest = saving
      ? join(dirname(job.dest), freeFileName(dirname(job.dest), basename(job.dest)))
      : job.dest;
    try {
      // Publish a show-gated copy in the same turn as the last activity check.
      job.copy?.finish?.(tmp);
      job.copy?.beforePublish?.(tmp, dest);
      // Windows: something may be reading the new file for a moment (a virus scanner).
      if (job.waitForShow) renameThroughLock(tmp, dest);
      else await throughLockLater(() => rename(tmp, dest));
    } catch {
      removeQuietly(tmp);
      done({
        ok: false,
        message:
          job.copy?.kind === 'analysis'
            ? 'Drashti could not keep this video analysis. Check its source and the drive’s free space, then try again.'
            : saving
              ? 'Drashti could not save it there: choose another folder.'
              : 'Drashti could not keep the smaller copy: ask the admin.',
      });
      return;
    }
    this.deps.log(
      'info',
      job.copy?.kind === 'analysis'
        ? 'A video analysis artifact was prepared'
        : job.copy?.kind === 'proxy'
          ? 'A lighter video playing copy was prepared'
          : saving
            ? 'A video’s part was saved as an MP4'
            : `A video was made ${height}p for its import`,
    );
    job.options.progress?.(1);
    done({ ok: true, copy: dest });
  }

  /**
   * Stop (Drashti is quitting): a conversion going is let go of, its part-file removed. What was waiting or going
   * on stays kept, to start again at the next start (Session 51).
   */
  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    for (const f of this.files.splice(0)) f.resolve({ ok: false, message: 'Stopped: Drashti is quitting.' });
    const file = this.runningFile;
    if (file) {
      file.stop = 'quit';
      file.preparation?.abort();
      // Each child here is let go (robust27 R27-1): asked to end, and killed 3 s later if it has not gone; as
      // Drashti quits, at once (index.ts's stops, 'children let go').
      endAll(file);
      // Its part-file, once Windows has let it go with its FFmpeg (quit-removal.ts): never left beside the file chosen.
      // The pieces it was made of go with their folder, in the same wait.
      removeAtQuit([file.tmp, ...(file.job.copy?.pieces ? [file.job.copy.pieces.folder] : [])]);
    }
    const running = this.running;
    if (running) {
      running.stop = 'quit';
      if (running.child) letGo(running.child);
      running.preparing?.abort();
      if (running.tmp) removeAtQuit(running.tmp);
    }
  }
}
