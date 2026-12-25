import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type {
  KeyframeResult,
  SaveJob,
  SaveRequest,
  SaveResult,
  TrimMediaKind,
} from '../../../shared/video-and-sound/trim';
import type { CopyOptions, FitResult } from '../plan/convert-service';
import type { MediaInfo } from '../plan/plan';
import { freeFileName, keyframeArgs, mp4Problem, readKeyframes, savedFileName, trimArgs } from './trim';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { errorLine } from '../../plain-errors';
import { letGo } from '../../system/let-go';
import { audioTrimArgs, audioTrimEstimatedBytes } from './trim-copy';

/*
 * Save as MP4… (Session 26e): a video's part between its start and end, as
 * a file of its own where the operator chooses, copied as it is from the
 * keyframe at or before the start (main/convert/trim/trim.ts), run by the
 * conversions (convert-service.ts saveCopy), and Also add it to the library
 * when ticked. The jobs are for the status bar and the dialog.
 */

export interface TrimSavesDeps {
  /** A video Drashti has, there to play: its file and its name; null otherwise. */
  video(mediaId: string): { path: string; name: string } | null;
  /** Authoritative library kind; separate from the retained video-only keyframe API. */
  media?(
    mediaId: string,
  ):
    | Promise<{ kind: TrimMediaKind; path: string; name: string } | null>
    | { kind: TrimMediaKind; path: string; name: string }
    | null;
  /** Main's synchronous, authoritative audio ownership check in the publication turn. */
  audioCurrent?(mediaId: string, path: string): boolean;
  ffmpegPath(): string | null;
  readInfo(file: string): Promise<MediaInfo>;
  /** Where to save it: a save dialog with this name to begin with (null: closed). */
  pickDest(defaultName: string, kind?: TrimMediaKind): Promise<string | null>;
  saveCopy(
    source: string,
    dest: string,
    info: MediaInfo,
    copy: CopyOptions,
  ): { id: string; done: Promise<FitResult> };
  cancelFile(id: string): boolean;
  /** The normal import of the saved file (Also add it to the library). */
  importFile(path: string): Promise<boolean>;
  changed(jobs: SaveJob[]): void;
  log(level: 'info' | 'warn', message: string): void;
  /** Tests only: read no faster than it plays, so a save is still going when a test quits. */
  readRate?: boolean;
}

/** How many ended saves the list keeps. */
const KEEP = 10;
/** The longest a keyframe listing may take. */
const LISTING_MS = 15_000;

const MISSING_FFMPEG = 'Drashti’s copy of FFmpeg is missing. Install Drashti again.';
/** No clean frame (a keyframe) was found near the start asked for. */
const CLEAN_FRAMES =
  'FFmpeg could not find where its clean frames are: choose a start a few seconds earlier or later, then try again.';

function audioIdentity(file: string): string | null {
  try {
    const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    return stat?.isFile() && realpathSync.native(file) === file
      ? [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
      : null;
  } catch {
    return null;
  }
}

/** The keyframe at or before `atMs` in `file`, by FFmpeg listing keyframes from there and stopped at the first. */
export function keyframeOf(ffmpeg: string, file: string, atMs: number): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(ffmpeg, keyframeArgs(file, atMs), { windowsHide: true, env: ffmpegEnv() });
    let text = '';
    let settled = false;
    const end = (key: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Let go: asked to end, then killed 3 s later if it has not gone (robust27 R27-1).
      letGo(child);
      resolve(key);
    };
    const timer = setTimeout(() => {
      end(null);
    }, LISTING_MS);
    child.stderr.on('data', (d: Buffer) => {
      text += d.toString();
      const [first] = readKeyframes(text).keys;
      // The first keyframe listed is where a copy from there begins.
      if (first !== undefined) end(Math.max(0, Math.min(first, atMs)));
    });
    child.on('error', () => {
      end(null);
    });
    // Once it has exited and all it wrote has been read: at its exit alone, a busy computer may have read none of the
    // listing (a21, after x58), and Trim would say it found no clean frame.
    child.on('close', () => {
      end(readKeyframes(text).keys[0] ?? null);
    });
  });
}

export class TrimSaves {
  private jobs: SaveJob[] = [];

  constructor(private readonly deps: TrimSavesDeps) {}

  list(): SaveJob[] {
    return this.jobs.map((j) => ({ ...j }));
  }

  /** Where a part saved from `startMs` would begin: the keyframe at or before it. */
  async keyframe(mediaId: string, startMs: number): Promise<KeyframeResult> {
    const video = this.deps.video(mediaId);
    if (!video) return { ok: false, message: 'That video is not in the library to play.' };
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg) return { ok: false, message: MISSING_FFMPEG };
    if (startMs <= 0) return { ok: true, atMs: 0 };
    const at = await keyframeOf(ffmpeg, video.path, startMs);
    return at === null ? { ok: false, message: CLEAN_FRAMES } : { ok: true, atMs: at };
  }

  /** Save the part (the operator chooses where): it goes on in the background. */
  async save(request: SaveRequest): Promise<SaveResult> {
    const legacy = this.deps.media ? null : this.deps.video(request.mediaId);
    const video = this.deps.media
      ? await this.deps.media(request.mediaId)
      : legacy
        ? { ...legacy, kind: 'video' as const }
        : null;
    if (!video)
      return {
        ok: false,
        message:
          request.kind === 'audio'
            ? 'That audio is not in the library to play.'
            : 'That video is not in the library to play.',
      };
    if (request.kind !== undefined && request.kind !== video.kind)
      return { ok: false, message: 'That media item changed. Open Trim again.' };
    const audio = video.kind === 'audio';
    const acceptedIdentity = audio ? audioIdentity(video.path) : null;
    const audioUnchanged = () =>
      acceptedIdentity !== null &&
      audioIdentity(video.path) === acceptedIdentity &&
      (this.deps.audioCurrent?.(request.mediaId, video.path) ?? true);
    if (audio && !audioUnchanged())
      return { ok: false, message: 'That audio file changed. Open Trim again.' };
    const ffmpeg = this.deps.ffmpegPath();
    if (!ffmpeg) return { ok: false, message: MISSING_FFMPEG };
    const info = await this.deps.readInfo(video.path);
    const problem = audio
      ? !info.audio || (info.video !== null && !info.video.still)
        ? 'FFmpeg found no audio file in it to save.'
        : null
      : mp4Problem(info);
    if (problem) return { ok: false, message: problem };
    const startMs = request.startMs ?? 0;
    const endMs = request.endMs ?? info.durationMs;
    if (
      endMs === null ||
      endMs <= startMs ||
      (audio && info.durationMs !== null && endMs > info.durationMs + 10)
    )
      return { ok: false, message: 'Its end must come after its start.' };
    const from = audio ? startMs : startMs > 0 ? await keyframeOf(ffmpeg, video.path, startMs) : 0;
    if (from === null) return { ok: false, message: CLEAN_FRAMES };
    const defaultName = savedFileName(video.name, endMs - startMs);
    const chosen = audio
      ? await this.deps.pickDest(defaultName.replace(/\.mp4$/u, '.m4a'), 'audio')
      : await this.deps.pickDest(defaultName);
    if (chosen === null) return { ok: true, job: null };
    if (audio && !audioUnchanged())
      return { ok: false, message: 'That audio file changed. Open Trim again.' };
    // Never over a file already there (even one the save dialog offered to replace).
    const dest = join(dirname(chosen), freeFileName(dirname(chosen), basename(chosen)));
    const job: SaveJob = {
      id: '',
      mediaId: request.mediaId,
      name: basename(dest),
      state: 'waiting',
      progress: null,
      note: null,
      message: null,
      path: null,
      added: false,
    };
    const update = (change: Partial<SaveJob>) => {
      Object.assign(job, change);
      this.deps.changed(this.list());
    };
    // Ended saves kept to show (the last few), then this one.
    const going = (j: SaveJob) => j.state === 'waiting' || j.state === 'saving';
    this.jobs = [...this.jobs.filter(going), ...this.jobs.filter((j) => !going(j)).slice(-KEEP), job];
    // It can start at once (nothing else going): the job is in the list before it says anything.
    const audioId = audio ? randomUUID() : '';
    const copy: CopyOptions = {
      args: (tmp) =>
        audio
          ? audioTrimArgs(
              { kind: 'audio', path: video.path, name: video.name, info, startMs: from, endMs },
              tmp,
              audioId,
            )
          : trimArgs(video.path, tmp, from, endMs, this.deps.readRate === true),
      ...(audio
        ? {
            mediaKind: 'audio' as const,
            temporaryExtension: 'm4a' as const,
            estimatedBytes: audioTrimEstimatedBytes(endMs - from),
            waitForPlaying: true,
            strictPriority: true,
            preparePublish: async (_temporary: string, signal: AbortSignal) => {
              if (signal.aborted) throw new Error('The audio save stopped.');
              const current = await this.deps.media?.(request.mediaId);
              signal.throwIfAborted();
              if (current?.kind !== 'audio' || current.path !== video.path || !audioUnchanged())
                throw new Error('The original audio changed before the copy was published.');
            },
            beforePublish: () => {
              if (!audioUnchanged())
                throw new Error('The original audio changed before the copy was published.');
            },
            validate: (made: MediaInfo) => {
              if (!made.audio || made.video || !made.durationMs)
                throw new Error('The trimmed copy has no audio.');
            },
          }
        : {}),
      lengthMs: endMs - from,
      progress: (fraction) => {
        update({ state: 'saving', progress: fraction, note: null });
      },
      waiting: (note) => {
        update({ state: 'waiting', note });
      },
    };
    let queued: ReturnType<TrimSavesDeps['saveCopy']>;
    try {
      queued = this.deps.saveCopy(video.path, dest, info, copy);
    } catch (error) {
      this.deps.log('warn', `A part could not be saved: ${errorLine(error)}`);
      const message = 'This part could not be saved. Save it again.';
      update({ id: randomUUID(), state: 'failed', note: null, message });
      return { ok: false, message };
    }
    job.id = queued.id;
    this.deps.changed(this.list());
    this.deps.log(
      'info',
      audio ? 'An audio part is being saved as M4A' : 'A video’s part is being saved as an MP4',
    );
    void queued.done.then(async (result) => {
      if (!result.ok) {
        update({ state: result.stopped ? 'stopped' : 'failed', message: result.message, progress: null });
        return;
      }
      const path = result.copy ?? dest;
      update({ state: 'done', path, name: basename(path), progress: 1, note: null });
      if (request.addToLibrary) update({ added: await this.deps.importFile(path) });
    });
    return { ok: true, job: { ...job } };
  }

  /** Stop a save going (or waiting): nothing of it is left. */
  stop(jobId: string): boolean {
    return this.deps.cancelFile(jobId);
  }
}
