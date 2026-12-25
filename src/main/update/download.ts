import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  createReadStream,
  createWriteStream,
  existsSync,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
  rmSync,
  statSync,
  type BigIntStats,
} from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { once } from 'node:events';
import { driveFull, isFull } from '../plain-errors';
import type { RateGate } from '../app/rate-gate';
import { renameWhenLetGo } from '../files/state-file';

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

/** What a person is told when the update cannot be saved, and not for a full disk. */
const NOT_SAVED = 'The update could not be saved on this computer’s drive. Try the download again.';

/** What a person is told when the disk fails under a download: full (or a quota), or another write error. */
function diskWords(error: NodeJS.ErrnoException): string {
  return isFull(error)
    ? driveFull('then download it again', 'The update was not saved: this computer’s drive')
    : NOT_SAVED;
}

/**
 * The Updates folder's own real path, or null when it is not a folder of its own (D3; lead review NIT-A1): a link put
 * at its name (on Windows a junction too, which lstat names a link) is never written in, nor a folder that is gone.
 */
function folderAt(folder: string): string | null {
  try {
    return lstatSync(folder).isDirectory() ? realpathSync.native(folder) : null;
  } catch {
    return null;
  }
}

/**
 * The ".part" to carry on from: a plain file with no other name, or null (sec27c SHOULD-4). Anything else put at its
 * name (a link to another file, a second name of one) is never carried on from: the download starts afresh. Its
 * file id is kept whole (bigint; lead review NIT-A3): a large NTFS id loses its low bits as a number.
 */
function resumable(part: string): BigIntStats | null {
  const info = lstatSync(part, { bigint: true, throwIfNoEntry: false });
  return info?.isFile() && info.nlink === 1n ? info : null;
}

/**
 * Not following a link at the .part's own name where the system can say so, nor waiting on a pipe put there, which
 * would hold Main (lead review NIT-A2). Not Windows: there `resumed`'s check, once open, holds. A folder above it
 * swapped for a link is seen by the folder's check just before the open (D3, lead review NIT-A1), all but in the
 * instant between the two (sec27c §3's residual: no open relative to a folder held).
 */
const NO_FOLLOW = process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK;

/**
 * The ".part" opened for writing, never through a link at its own name (sec27c SHOULD-4). Started afresh, whatever is
 * at its name goes first (a link itself, never what it leads to) and a new file is made: 'wx' follows no link and
 * fails if anything is put there meanwhile. Carried on from, it must still be the plain file looked at (`resumed`)
 * once open. Synchronous, as createWriteStream's start was: nothing waits between the answer coming and its body
 * being read.
 */
function openPart(part: string, resumed: BigIntStats | null): number {
  if (!resumed) {
    rmSync(part, { force: true });
    return openSync(part, 'wx');
  }
  const fd = openSync(part, constants.O_WRONLY | constants.O_APPEND | NO_FOLLOW);
  let same = false;
  try {
    const now = fstatSync(fd, { bigint: true });
    same = now.isFile() && now.nlink === 1n && now.ino === resumed.ino && now.dev === resumed.dev;
  } finally {
    // Closed when it is not the file looked at, or cannot be checked at all.
    if (!same) closeSync(fd);
  }
  if (!same) throw new Error('The .part is not the file it was.');
  return fd;
}

/** Download `url` to `dest`, carrying on from a ".part" already there. */
export async function downloadFile(o: DownloadOptions): Promise<void> {
  const part = `${o.dest}.part`;
  // The Updates folder as it is now: a folder of its own, and the same folder when the .part is opened (D3).
  const folder = dirname(part);
  const was = folderAt(folder);
  if (was === null) throw new DownloadStopped('disk', NOT_SAVED);
  // Already here and whole (an earlier run): only checked again.
  if (existsSync(o.dest) && statSync(o.dest).size === o.size && (await sha512Of(o.dest)) === o.sha512) return;
  let resumed = resumable(part);
  let have = Number(resumed?.size ?? 0n);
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
      // Anything at the folder's name or above it changed while the stream held the download or the answer came:
      // nothing is opened, written or removed there.
      if (folderAt(folder) !== was) throw new DownloadStopped('disk', NOT_SAVED);
      let fd: number;
      try {
        fd = openPart(part, resumed);
      } catch (error) {
        // One carried on from that cannot be written to (read-only, another user's) or is not the file it was goes,
        // as after a disk failure, so the next download starts afresh rather than failing the same way (lead review
        // SHOULD-A1); so does one the fresh start could not remove (reviewer27 NIT-2). Its name only: never what a
        // link there leads to.
        await rm(part, { force: true }).catch(() => undefined);
        throw new DownloadStopped('disk', diskWords(error as NodeJS.ErrnoException));
      }
      // Written only through the file opened (the stream closes it at its end).
      const out = createWriteStream(part, { fd });
      // The disk can fail at any time, while a read or the stream's gate waits too (alpha.27): heard for the
      // file's whole life, never thrown where nothing catches it, and its close (which comes with the error)
      // never waited for after it has passed.
      let failed: DownloadStopped | undefined;
      out.on('error', (error: NodeJS.ErrnoException) => {
        failed ??= new DownloadStopped('disk', diskWords(error));
        // And what is not read yet is let go of now (robust27 R27-2): a read waiting for the server's next part
        // ends at once, as at the answer's end, not when the server sends more, which a stalled server never does
        // (the fetch's 10 s limit ends when its headers come). Never waited for, as the server may never answer
        // it; its refusal caught.
        void unread?.cancel().catch(() => undefined);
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
  // Still the folder it began in once the stream has closed (lead 15:02, dl NIT-1): the .part is hashed, removed and
  // renamed by its path, so a folder above it swapped for a link meanwhile would have that done in the folder the link
  // leads to. A swap while it is hashed is not seen.
  if (folderAt(folder) !== was) throw new DownloadStopped('disk', NOT_SAVED);
  if ((await sha512Of(part)) !== o.sha512) {
    await rm(part, { force: true });
    throw new DownloadStopped(
      'checksum',
      'The update did not match its release’s checksum, so it was thrown away.',
    );
  }
  await renameWhenLetGo(part, o.dest);
}
