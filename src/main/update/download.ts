import { createHash } from 'node:crypto';
import {
  constants,
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  statSync,
  type Stats,
} from 'node:fs';
import { open, rename, rm, type FileHandle } from 'node:fs/promises';
import { once } from 'node:events';
import type { RateGate } from '../rate-gate';

/*
 * Downloading an update (Session 14): by range, so a download cut off (or
 * paused while the stream is on air) carries on from where it stopped; at
 * the speed allowed; and checked against the release's SHA-512 before it is
 * kept. A file that fails the check is thrown away.
 */

export class DownloadStopped extends Error {
  constructor(
    readonly code: 'cancelled' | 'checksum' | 'disk' | 'http' | 'size',
    message: string,
  ) {
    super(message);
  }
}

export interface DownloadOptions {
  url: string;
  /** Where the checked file goes (a ".part" beside it while it downloads). */
  dest: string;
  size: number;
  /** Base64. */
  sha512: string;
  fetch: (url: string, init: { headers: Record<string, string> }) => Promise<Response>;
  rate: RateGate;
  /** Waits while the download must (the stream on air); resolves when it may go on. */
  gate(): Promise<void>;
  cancelled(): boolean;
  progress(done: number, total: number): void;
}

/** The SHA-512 of a file, in base64. */
export async function sha512Of(file: string): Promise<string> {
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 }))
    hash.update(chunk as Buffer);
  return hash.digest('base64');
}

/** What a person is told when the disk fails under a download: full (or a quota), or another write error. */
function diskWords(error: NodeJS.ErrnoException): string {
  return error.code === 'ENOSPC' || error.code === 'EDQUOT'
    ? 'The disk is full, so the update could not be saved. Free up some space, then download it again.'
    : 'The update could not be saved on this computer’s disk. Try the download again.';
}

/**
 * The ".part" to carry on from: a plain file with no other name, or null (sec27c SHOULD-4). Anything else put at its
 * name (a link to another file, a second name of one) is never carried on from: the download starts afresh.
 */
function resumable(part: string): Stats | null {
  const info = lstatSync(part, { throwIfNoEntry: false });
  return info?.isFile() && info.nlink === 1 ? info : null;
}

/** Not following a link at the end of the path, where the system can say so (not Windows: `resumed`'s check holds). */
const NO_FOLLOW = process.platform === 'win32' ? 0 : constants.O_NOFOLLOW;

/**
 * The ".part" opened for writing, never through a link (sec27c SHOULD-4). Started afresh, whatever is at its name goes
 * first (a link itself, never what it leads to) and a new file is made: 'wx' follows no link and fails if anything is
 * put there meanwhile. Carried on from, it must still be the plain file looked at (`resumed`) once open.
 */
async function openPart(part: string, resumed: Stats | null): Promise<FileHandle> {
  if (!resumed) {
    await rm(part, { force: true });
    return open(part, 'wx');
  }
  const file = await open(part, constants.O_WRONLY | constants.O_APPEND | NO_FOLLOW);
  const now = await file.stat();
  if (now.isFile() && now.nlink === 1 && now.ino === resumed.ino && now.dev === resumed.dev) return file;
  await file.close();
  throw new Error('The .part is not the file it was.');
}

/** Download `url` to `dest`, carrying on from a ".part" already there. */
export async function downloadFile(o: DownloadOptions): Promise<void> {
  const part = `${o.dest}.part`;
  // Already here and whole (an earlier run): only checked again.
  if (existsSync(o.dest) && statSync(o.dest).size === o.size && (await sha512Of(o.dest)) === o.sha512) return;
  let resumed = resumable(part);
  let have = resumed?.size ?? 0;
  // Bigger than the update: started afresh (the old one goes when the new one is made).
  if (have > o.size) {
    resumed = null;
    have = 0;
  }
  if (have < o.size) {
    await o.gate();
    if (o.cancelled()) throw new DownloadStopped('cancelled', 'The download was stopped.');
    const response = await o.fetch(o.url, { headers: have > 0 ? { Range: `bytes=${String(have)}-` } : {} });
    // An answer not read to its end is let go of, once, whatever stops the download: its status, its size, a
    // stop, the disk (alpha.27, the stream sweep's LEAK #4). Otherwise its connection stays open, paused,
    // until the server gives up on it. What to let go of: the body, then its reader once there is one.
    let unread: { cancel(): Promise<void> } | null = response.body;
    try {
      if (response.status === 200 && have > 0) {
        // The server sends it all again: start over.
        resumed = null;
        have = 0;
      } else if (response.status !== 200 && response.status !== 206)
        throw new DownloadStopped(
          'http',
          `The update could not be downloaded (the server said ${String(response.status)}).`,
        );
      if (!response.body)
        throw new DownloadStopped('http', 'The update could not be downloaded (no data came).');
      let file: FileHandle;
      try {
        file = await openPart(part, resumed);
      } catch (error) {
        throw new DownloadStopped('disk', diskWords(error as NodeJS.ErrnoException));
      }
      // Written only through the file opened (the stream closes it at its end).
      const out = createWriteStream(part, { fd: file });
      // The disk can fail at any time, while a read or the stream's gate waits too (alpha.27): heard for the
      // file's whole life, never thrown where nothing catches it, and its close (which comes with the error)
      // never waited for after it has passed.
      let failed: DownloadStopped | undefined;
      out.on('error', (error: NodeJS.ErrnoException) => {
        failed ??= new DownloadStopped('disk', diskWords(error));
      });
      /** Asked afresh each time (the disk fails whenever it does). */
      const diskFailed = (): DownloadStopped | undefined => failed;
      const closed = new Promise<void>((resolve) => {
        out.once('close', resolve);
      });
      let done = have;
      o.progress(done, o.size);
      const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
      unread = reader;
      try {
        for (;;) {
          const { value, done: ended } = await reader.read();
          if (ended) {
            unread = null;
            break;
          }
          if (diskFailed()) break;
          await o.gate();
          if (o.cancelled()) throw new DownloadStopped('cancelled', 'The download was stopped.');
          const wait = o.rate.take(value.length);
          if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
          done += value.length;
          if (done > o.size) throw new DownloadStopped('size', 'The update is bigger than its release says.');
          if (diskFailed()) break;
          // Room again, or the file's close after a failure (no drain comes then).
          if (!out.write(value)) await Promise.race([once(out, 'drain').catch(() => undefined), closed]);
          if (diskFailed()) break;
          o.progress(done, o.size);
        }
      } finally {
        out.end();
        await closed;
        // Its own close already, unless the stream never had it (then it goes now, before the .part may be removed).
        await file.close().catch(() => undefined);
      }
      const failure = diskFailed();
      if (failure) {
        // The part goes: on a full disk it is the space wanted back.
        await rm(part, { force: true }).catch(() => undefined);
        throw failure;
      }
      if (done !== o.size)
        throw new DownloadStopped('size', 'The download stopped short; it carries on next time.');
    } finally {
      await unread?.cancel().catch(() => undefined);
    }
  }
  if ((await sha512Of(part)) !== o.sha512) {
    await rm(part, { force: true });
    throw new DownloadStopped(
      'checksum',
      'The update did not match its release’s checksum, so it was thrown away.',
    );
  }
  await rename(part, o.dest);
}
