import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { SaidError } from '../../plain-errors';

/** Said of a file that is no longer the one that was looked at. */
export const FILE_CHANGED = 'The file changed while it was being copied: import it again.';

/** A complete file digest, with bounded buffers and optional cancellation between reads. */
export async function sha256File(
  path: string,
  signal?: AbortSignal,
): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024, signal })) {
    const buf = chunk as Buffer;
    hash.update(buf);
    bytes += buf.length;
  }
  return { sha256: hash.digest('hex'), bytes };
}

/**
 * Hash the exact bytes being copied, with backpressure: a large file is read only once. The destination is a
 * caller-owned, unpublished part-file. An existing file is never overwritten or removed; a failed copy removes
 * only the part-file this call opened exclusively, after closing it (also on Windows).
 */
export async function copyAndHash(
  source: string,
  partial: string,
  options: { signal?: AbortSignal; maxBytes: number },
): Promise<{ sha256: string; bytes: number }> {
  options.signal?.throwIfAborted();
  const output = await open(partial, 'wx', 0o600);
  const hash = createHash('sha256');
  let bytes = 0;
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (bytes + chunk.length > options.maxBytes) {
        done(new SaidError(FILE_CHANGED));
        return;
      }
      hash.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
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
