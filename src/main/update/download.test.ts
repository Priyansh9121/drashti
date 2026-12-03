import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdtempSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { rm } from 'node:fs/promises';
import type * as NodeFsPromises from 'node:fs/promises';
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

/*
 * A disk that fails while the server's next part is awaited (robust27 R27-2): the download stops at once, with the
 * disk's words, and lets the answer go, rather than waiting for a part a stalled server never sends (the fetch's
 * own 10 s limit ends when the answer's headers come). Its letting go is never waited for, and a refusal of it is
 * never left uncaught. Each row's first part is taken at once (below the stream's mark, so no wait for room), and
 * its write fails only once the next read waits. What happened is read before the server is let end its answer, so
 * a download still waiting fails by what it shows, not by a time limit; the part's removal is the test's (no disk).
 */
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof NodeFsPromises>();
  return { ...fs, rm: vi.fn(fs.rm) };
});

describe('a disk that fails while the server’s next part is awaited (robust27 R27-2)', () => {
  it.each([
    ['lets go at once', () => undefined],
    ['never says it has let go', () => new Promise<void>(() => undefined)],
    ['refuses to let go', () => Promise.reject(new Error('placeholder words: the server would not let go'))],
  ])('stops at once with the disk’s words and lets the answer go (the server %s)', async (_how, letGo) => {
    let server!: ReadableStreamDefaultController<Uint8Array>;
    let letGoes = 0;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          server = controller;
          controller.enqueue(new Uint8Array(body.subarray(0, 1000)));
        },
        cancel() {
          letGoes++;
          return letGo();
        },
      }),
    );
    let fail!: (error: Error) => void;
    const disk = new Writable({
      highWaterMark: 64 * 1024,
      write(_chunk, _encoding, done) {
        fail = done;
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    vi.mocked(rm).mockClear().mockResolvedValueOnce(undefined);
    const uncaught: unknown[] = [];
    const hear = (reason: unknown) => {
      uncaught.push(reason);
    };
    process.on('unhandledRejection', hear);
    try {
      const o = options(response);
      let outcome = 'downloading';
      const settled = downloadFile(o).then(
        () => {
          outcome = 'arrived';
        },
        (error: unknown) => {
          outcome = String((error as { code?: unknown }).code);
        },
      );
      const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
      await turn();
      // The first part is written; the next read waits for the server.
      expect(fail).toBeTypeOf('function');
      fail(Object.assign(new Error('placeholder words: the disk said no'), { code: 'ENOSPC' }));
      await turn();
      await turn();
      const before = {
        outcome,
        letGoes,
        partRemoved: vi.mocked(rm).mock.calls.some(([path]) => path === `${o.dest}.part`),
        uncaught: uncaught.length,
      };
      // The server's end, so a download still waiting (as before robust27 R27-2) settles too.
      if (letGoes === 0) server.close();
      await settled;
      expect(before).toEqual({ outcome: 'disk', letGoes: 1, partRemoved: true, uncaught: 0 });
    } finally {
      process.off('unhandledRejection', hear);
    }
  });
});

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
