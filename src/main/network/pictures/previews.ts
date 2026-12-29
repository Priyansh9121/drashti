import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { throughLockLater } from '../../files/state-file';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { letGo } from '../../system/let-go';
import { libraryInput } from '../../media/playing/ffmpeg-input';

/*
 * Small pictures of media for the remote's thumbnails, so a phone on slow
 * Wi-Fi never downloads a full picture or a video: a picture becomes a
 * 320-pixel JPEG and a video one still frame, made once by the bundled
 * FFmpeg (one at a time, at the lowest priority) and kept for next time.
 * The phone asks for them only when a thumbnail is on its screen.
 */

export const PREVIEW_WIDTH = 320;
/** Most a preview may be (FFmpeg's quality setting keeps them far smaller). */
export const PREVIEW_MAX_BYTES = 400 * 1024;
const QUEUE_MAX = 30;
const TIMEOUT_MS = 15_000;

export interface PreviewSource {
  /** The media file, inside Drashti's media folder (the main process checked it). */
  path: string;
  kind: 'image' | 'video';
}

export class PreviewMaker {
  private queue: (() => Promise<void>)[] = [];
  private running = false;
  private readonly pending = new Map<string, Promise<string | null>>();

  constructor(
    private readonly dir: string,
    private readonly ffmpeg: string | null,
    private readonly letGoChild: typeof letGo = letGo,
  ) {}

  /** The preview's file (made now if need be), or null when it cannot be made. */
  get(mediaId: string, source: PreviewSource): Promise<string | null> {
    const file = join(this.dir, `${mediaId}-${PREVIEW_WIDTH}.jpg`);
    if (existsSync(file)) return Promise.resolve(file);
    const already = this.pending.get(mediaId);
    if (already) return already;
    if (!this.ffmpeg || this.queue.length >= QUEUE_MAX) return Promise.resolve(null);
    const made = new Promise<string | null>((resolve) => {
      this.queue.push(async () => {
        // A preview that cannot be made at all (its folder refused: EACCES, ENOSPC, a cache folder that is not
        // there; FFmpeg refused before it starts) is unavailable: its request ends and lets go of its place, and the
        // queue goes on to the next (robust27 R27-5). Left to fail, the request waited for ever and the queue stopped.
        try {
          resolve(await this.make(source, file));
        } catch {
          resolve(null);
        }
      });
      // Started, not waited for: should it ever fail, it is caught here (robust27 R27-5), never left to fail uncaught
      // and end the network worker, every phone with it. Each job settles its own request; the next request drains
      // whatever is left.
      void this.drain().catch(() => undefined);
    }).finally(() => this.pending.delete(mediaId));
    this.pending.set(mediaId, made);
    return made;
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let job = this.queue.shift(); job; job = this.queue.shift()) await job();
    } finally {
      this.running = false;
    }
  }

  private make(source: PreviewSource, file: string): Promise<string | null> {
    const ffmpeg = this.ffmpeg;
    if (!ffmpeg) return Promise.resolve(null);
    mkdirSync(this.dir, { recursive: true });
    const tmp = `${file}.part.jpg`;
    const scale = `scale=${PREVIEW_WIDTH}:-2`;
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      // Only files may be opened (Session 31), read only as a picture or a video (security NET-12).
      ...libraryInput(source.kind),
      // A video's frame from a moment in, past any fade from black.
      ...(source.kind === 'video' ? ['-ss', '0.5'] : []),
      '-i',
      source.path,
      '-frames:v',
      '1',
      '-vf',
      scale,
      '-q:v',
      '6',
      tmp,
    ];
    return new Promise((resolve) => {
      const child = spawn(ffmpeg, args, { windowsHide: true, stdio: 'ignore', env: ffmpegEnv() });
      try {
        if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_LOW);
      } catch {
        // Not allowed here: it runs at normal priority.
      }
      // Too long: let go (asked to end, then killed 3 s later if it has not gone: robust27 R27-1), so its exit
      // settles this whatever it was stuck in.
      const timer = setTimeout(() => {
        this.letGoChild(child);
      }, TIMEOUT_MS);
      child.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        void this.kept(code === 0, tmp, file).then(resolve);
      });
    });
  }

  /** What FFmpeg made, in its place, or null. Never fails: that would end the network worker, every phone with it. */
  private async kept(made: boolean, tmp: string, file: string): Promise<string | null> {
    try {
      if (made && (await stat(tmp)).size <= PREVIEW_MAX_BYTES) {
        await throughLockLater(() => rename(tmp, file));
        return file;
      }
    } catch {
      // No preview.
    }
    // Still held (Windows): written over the next time it is asked for.
    await rm(tmp, { force: true }).catch(() => undefined);
    return null;
  }
}
