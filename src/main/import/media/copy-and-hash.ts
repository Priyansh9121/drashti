import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { constants, createReadStream } from 'node:fs';
import { chmod, copyFile, open, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { SaidError } from '../../plain-errors';

const run = promisify(execFile);

/** Said of a file that is no longer the one that was looked at. */
export const FILE_CHANGED = 'The file changed while it was being copied: import it again.';

/** A complete file digest, with bounded buffers and optional cancellation between reads. */
export async function sha256File(
  path: string,
  signal?: AbortSignal,
  /** Hears after each piece how many bytes have been read, and in how many ms. */
  told?: (bytes: number, ms: number) => void,
): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash('sha256');
  const from = performance.now();
  let bytes = 0;
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024, signal })) {
    const buf = chunk as Buffer;
    hash.update(buf);
    bytes += buf.length;
    told?.(bytes, performance.now() - from);
  }
  return { sha256: hash.digest('hex'), bytes };
}

/** So much of a copied file is a piece its reader may be asked to wait after. */
const PACE_BYTES = 8 * 1024 * 1024;

/** What a disk or a computer that makes no clones says. */
export const cloneUnavailable = (error: unknown): boolean =>
  error instanceof Error &&
  'code' in error &&
  ['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL'].includes(String(error.code));

/**
 * `source` at `partial` with no byte copied, where the disk can; false, and nothing there, where it cannot. Node clones
 * nothing on a Mac (ENOSYS), so its own cp does (alpha.33).
 */
export async function cloneFile(source: string, partial: string, signal?: AbortSignal): Promise<boolean> {
  try {
    await copyFile(source, partial, constants.COPYFILE_FICLONE_FORCE | constants.COPYFILE_EXCL);
    return true;
  } catch (error) {
    if (!cloneUnavailable(error)) throw error;
    if (process.platform === 'darwin' && (error as NodeJS.ErrnoException).code === 'ENOSYS')
      return cloneOnMac(source, partial, signal);
    await rm(partial, { force: true });
    return false;
  }
}

async function cloneOnMac(source: string, partial: string, signal?: AbortSignal): Promise<boolean> {
  try {
    // To another disk cp would copy it whole.
    if ((await stat(source)).dev !== (await stat(dirname(partial))).dev) return false;
    await run('/bin/cp', ['-c', source, partial], { signal });
    // The clone of a file locked in Finder is locked too: nothing could move it, nor take it away.
    await run('/usr/bin/chflags', ['nouchg,nouappnd', partial]);
    await chmod(partial, 0o600);
    return true;
  } catch {
    // The plain copy after it says what is wrong with the file, if anything is.
    await rm(partial, { force: true });
    signal?.throwIfAborted();
    return false;
  }
}

/**
 * Hash the exact bytes being copied, with backpressure: a large file is read only once. The destination is a
 * caller-owned, unpublished part-file. An existing file is never overwritten or removed; a failed copy removes
 * only the part-file this call opened exclusively, after closing it (also on Windows).
 */
export async function copyAndHash(
  source: string,
  partial: string,
  options: { signal?: AbortSignal; maxBytes: number; pace?: (tookMs: number) => Promise<void> },
): Promise<{ sha256: string; bytes: number }> {
  options.signal?.throwIfAborted();
  const output = await open(partial, 'wx', 0o600);
  const hash = createHash('sha256');
  let bytes = 0;
  const { pace } = options;
  let paced = 0;
  let from = performance.now();
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (bytes + chunk.length > options.maxBytes) {
        done(new SaidError(FILE_CHANGED));
        return;
      }
      hash.update(chunk);
      bytes += chunk.length;
      if (!pace || bytes - paced < PACE_BYTES) {
        done(null, chunk);
        return;
      }
      paced = bytes;
      void pace(performance.now() - from).then(() => {
        from = performance.now();
        done(null, chunk);
      }, done);
    },
  });
  try {
    await pipeline(
      createReadStream(source, { highWaterMark: 1024 * 1024 }),
      hashing,
      output.createWriteStream(),
      { signal: options.signal },
    );
    options.signal?.throwIfAborted();
    return { sha256: hash.digest('hex'), bytes };
  } catch (error) {
    await output.close().catch(() => undefined);
    await rm(partial, { force: true }).catch(() => undefined);
    throw error;
  } finally {
    await output.close().catch(() => undefined);
  }
}
