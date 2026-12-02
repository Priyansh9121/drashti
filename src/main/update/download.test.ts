import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdtempSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { RateGate } from '../rate-gate';
import { downloadFile, type DownloadOptions } from './download';

/*
 * An update's answer not read to its end is let go of, once, whatever stops the download (alpha.27 dlleak;
 * n4's stream sweep, LEAK #4). Otherwise its connection stays open, paused, until the server gives up on it.
 * Each answer here is made by the test, its body never ended (the server holds the rest), and counts how
 * often it is let go of.
 */

// The file a download writes, seen by the test (a disk that fails part way); otherwise as it is.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createWriteStream: vi.fn(fs.createWriteStream) };
});

const body = Buffer.alloc(10_000, 8);
const sha = (b: Buffer) => createHash('sha512').update(b).digest('base64');

/** An answer with these parts and more to come, and how many times its body was let go of. */
function answer(status: number, parts: Buffer[]) {
  const seen = { letGo: 0 };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(new Uint8Array(part));
    },
    cancel() {
      seen.letGo++;
    },
  });
  return { response: new Response(stream, { status }), seen };
}

function options(response: Response, over: Partial<DownloadOptions> = {}): DownloadOptions {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
  return {
    url: 'http://127.0.0.1:9/files/placeholder.zip',
    dest: join(dir, 'placeholder.zip'),
    size: body.length,
    sha512: sha(body),
    fetch: () => Promise.resolve(response),
    rate: new RateGate(100 * 1024 * 1024),
    gate: () => Promise.resolve(),
    cancelled: () => false,
    progress: () => undefined,
    ...over,
  };
}

describe('an update’s answer not read to its end (alpha.27 dlleak; stream sweep LEAK #4)', () => {
  it('is let go of when the server refused (its status), before any of it is read', async () => {
    const { response, seen } = answer(503, [body.subarray(0, 100)]);
    await expect(downloadFile(options(response))).rejects.toMatchObject({ code: 'http' });
    expect(seen.letGo).toBe(1);
  });

  it('is let go of when it is bigger than its release says, part way', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 6000), body.subarray(0, 6000)]);
    const o = options(response);
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'size' });
    expect(seen.letGo).toBe(1);
    // What was written stays, to carry on from (as before).
    expect(existsSync(`${o.dest}.part`)).toBe(true);
  });

  it('is let go of once when the download is stopped part way', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 1000), body.subarray(1000, 2000)]);
    // Asked before the answer (not yet), then after its first part (stopped).
    let asked = 0;
    const o = options(response, { cancelled: () => ++asked > 1 });
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'cancelled' });
    expect(seen.letGo).toBe(1);
  });

  it('is let go of once when the disk fails under it', async () => {
    const { response, seen } = answer(200, [body.subarray(0, 1000), body.subarray(1000, 2000)]);
    const disk = new Writable({
      highWaterMark: 1,
      write(_chunk, _encoding, done) {
        setImmediate(() => {
          done(Object.assign(new Error('placeholder words: the disk said no'), { code: 'ENOSPC' }));
        });
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    const o = options(response);
    await expect(downloadFile(o)).rejects.toMatchObject({ code: 'disk' });
    expect(seen.letGo).toBe(1);
    expect(existsSync(`${o.dest}.part`)).toBe(false);
  });
});
