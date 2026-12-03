import { createHash } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  linkSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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

// Removals, seen by the test (a link put back at a name the moment it is removed); otherwise as they are.
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof NodeFsPromises>();
  return { ...fs, rm: vi.fn(fs.rm) };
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

/*
 * The ".part" a download carries on from is only ever a plain file of its own (sec27c SHOULD-4). Whoever can put
 * something at its name (a link to another file, a second name of another file, a link to a file not there yet) must
 * not have the download cut short, append to or make the file it leads to: the checksum throws bad bytes away, but it
 * cannot undo a write made elsewhere. Each row's server has the whole update and answers a range as asked.
 */
describe('a download’s .part, never written through a link (sec27c SHOULD-4)', () => {
  /** What the server was asked for (a range, or all of it), and its answers: 206 for a range, else 200. */
  function server(asked: (string | undefined)[], before?: () => void): DownloadOptions['fetch'] {
    return (_url, init) => {
      before?.();
      const range = init.headers['Range'];
      asked.push(range);
      const from = range === undefined ? 0 : Number(/^bytes=(\d+)-$/u.exec(range)?.[1]);
      return Promise.resolve(
        new Response(new Uint8Array(body.subarray(from)), { status: range ? 206 : 200 }),
      );
    };
  }
  /** A file elsewhere, with bytes of its own, that the download must leave as it is. */
  function elsewhere(bytes: number): { file: string; was: Buffer } {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-dl-elsewhere-')), 'kept.bin');
    const was = Buffer.alloc(bytes, 7);
    writeFileSync(file, was);
    return { file, was };
  }
  /** How a download ended: "arrived", or its DownloadStopped code (so a row says first what happened elsewhere). */
  const ended = (download: Promise<void>): Promise<string> =>
    download.then(
      () => 'arrived',
      (error: unknown) => String((error as { code?: unknown }).code),
    );
  /** The file elsewhere still holds its own bytes. */
  function untouched(kept: { file: string; was: Buffer }): void {
    expect(readFileSync(kept.file).equals(kept.was), 'the file elsewhere is as it was').toBe(true);
  }
  /** The update arrived whole, as a plain file of its own. */
  function arrived(dest: string): void {
    expect(readFileSync(dest).equals(body)).toBe(true);
    expect(lstatSync(dest).isFile()).toBe(true);
    expect(lstatSync(dest).nlink).toBe(1);
  }

  it('carries on from a plain .part, as before (a control)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    writeFileSync(`${o.dest}.part`, body.subarray(0, 4000));
    await downloadFile(o);
    expect(asked).toEqual(['bytes=4000-']);
    arrived(o.dest);
  });

  it('starts afresh over a .part bigger than the update, as before (a control)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    writeFileSync(`${o.dest}.part`, Buffer.alloc(body.length + 500, 3));
    await downloadFile(o);
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never appends to the file a link at the .part leads to: the link goes, the download starts afresh', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(3000);
    symlinkSync(kept.file, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never cuts short the file a link at the .part leads to (bigger than the update)', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(body.length + 500);
    symlinkSync(kept.file, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    arrived(o.dest);
  });

  it('never makes the file a link at the .part names, when it is not there yet', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const nowhere = join(mkdtempSync(join(tmpdir(), 'drashti-dl-elsewhere-')), 'made.bin');
    symlinkSync(nowhere, `${o.dest}.part`, 'file');
    const outcome = await ended(downloadFile(o));
    expect(existsSync(nowhere), 'no file was made elsewhere').toBe(false);
    expect(outcome).toBe('arrived');
    arrived(o.dest);
  });

  it('never appends to another file through a second name of it (a hard link) at the .part', async () => {
    const asked: (string | undefined)[] = [];
    const o = options(new Response(null), { fetch: server(asked) });
    const kept = elsewhere(3000);
    linkSync(kept.file, `${o.dest}.part`);
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('arrived');
    expect(asked).toEqual([undefined]);
    arrived(o.dest);
  });

  it('never writes through a link put in the .part’s place while the answer comes: the disk fails it', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const o = options(new Response(null), {
      fetch: server(asked, () => {
        rmSync(part);
        symlinkSync(kept.file, part, 'file');
      }),
    });
    part = `${o.dest}.part`;
    writeFileSync(part, body.subarray(0, 4000));
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('disk');
    expect(asked).toEqual(['bytes=4000-']);
  });

  it('never appends through a second name of another file put in the .part’s place while the answer comes', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const o = options(new Response(null), {
      fetch: server(asked, () => {
        rmSync(part);
        linkSync(kept.file, part);
      }),
    });
    part = `${o.dest}.part`;
    writeFileSync(part, body.subarray(0, 4000));
    const outcome = await ended(downloadFile(o));
    untouched(kept);
    expect(outcome).toBe('disk');
    expect(asked).toEqual(['bytes=4000-']);
  });

  it('never writes through a link put at the .part’s name again as soon as it goes: the disk fails it', async () => {
    const asked: (string | undefined)[] = [];
    const kept = elsewhere(3000);
    let part = '';
    const linkAgain = () => {
      symlinkSync(kept.file, part, 'file');
    };
    // Whoever put it there puts it back at once: when the answer comes, and after the .part is removed.
    vi.mocked(rm).mockImplementation(async (path, options) => {
      await vi.importActual<typeof NodeFsPromises>('node:fs/promises').then((fs) => fs.rm(path, options));
      if (path === part) linkAgain();
    });
    try {
      const o = options(new Response(null), { fetch: server(asked, linkAgain) });
      part = `${o.dest}.part`;
      const outcome = await ended(downloadFile(o));
      untouched(kept);
      expect(outcome).toBe('disk');
    } finally {
      vi.mocked(rm).mockReset();
    }
  });
});
