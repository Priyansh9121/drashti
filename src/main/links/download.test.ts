import { createWriteStream, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchToFile, lookAt, type FetchOptions } from './download';
import { type Get, LinkError, nodeGet, type Reply } from './http';

/* A local server stands in for Dropbox (PLAN §6): made-up links, placeholder bytes. */

// The part-file a download writes, seen by the test (a disk that fails part way); otherwise as it is.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createWriteStream: vi.fn(fs.createWriteStream) };
});

let server: Server | null = null;
let requests: { range: string | undefined }[] = [];

async function stand(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<string> {
  requests = [];
  server = createServer((req, res) => {
    requests.push({ range: req.headers.range });
    handler(req, res);
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

afterEach(async () => {
  const s = server;
  server = null;
  if (s) {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
});

const FILE_LINK = 'https://www.dropbox.com/scl/fi/abc123placeholder/clip.mp4?rlkey=placeholderkey&dl=1';
const FOLDER_LINK = 'https://www.dropbox.com/scl/fo/abc123placeholder/def456?rlkey=placeholderkey&dl=1';
const BYTES = Buffer.from('placeholder video bytes '.repeat(20_000));

/** Serves BYTES as clip.mp4, by range when asked. */
function fileServer(options: { ranges?: boolean; slowAfter?: number } = {}) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const range = /^bytes=(\d+)-$/u.exec(req.headers.range ?? '');
    const headers = { 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="clip.mp4"' };
    if (range && options.ranges !== false) {
      const from = Number(range[1]);
      res.writeHead(206, {
        ...headers,
        'Content-Length': String(BYTES.length - from),
        'Content-Range': `bytes ${String(from)}-${String(BYTES.length - 1)}/${String(BYTES.length)}`,
      });
      res.end(BYTES.subarray(from));
      return;
    }
    res.writeHead(200, { ...headers, 'Content-Length': String(BYTES.length) });
    res.end(BYTES);
  };
}

function options(origin: string, part: string, over: Partial<FetchOptions> = {}): FetchOptions {
  return {
    testOrigin: origin,
    guard: true,
    signal: new AbortController().signal,
    part,
    held: () => false,
    freeBytes: () => 100 * 1024 ** 3,
    keepFree: 2 * 1024 ** 3,
    maxBytes: 100 * 1024 ** 3,
    progress: () => undefined,
    ...over,
  };
}

describe('looking at a link before downloading', () => {
  it('reads the file’s name and size from what Dropbox sends', async () => {
    const origin = await stand(fileServer());
    const look = await lookAt(FILE_LINK, nodeGet, {
      testOrigin: origin,
      guard: true,
      signal: new AbortController().signal,
    });
    expect(look).toEqual({ name: 'clip.mp4', size: BYTES.length, zip: false });
  });

  it('sees a folder’s zip (no size yet)', async () => {
    const origin = await stand((_req, res) => {
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="Placeholder folder.zip"',
      });
      res.write('PK');
      setTimeout(() => res.end(), 50);
    });
    const look = await lookAt(FOLDER_LINK, nodeGet, {
      testOrigin: origin,
      guard: true,
      signal: new AbortController().signal,
    });
    expect(look).toEqual({ name: 'Placeholder folder.zip', size: null, zip: true });
  });

  it('refuses a web page in place of the file', async () => {
    const origin = await stand((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html>placeholder</html>');
    });
    await expect(
      lookAt(FILE_LINK, nodeGet, { testOrigin: origin, guard: true, signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: 'page' });
  });
});

describe('downloading to a part-file', () => {
  it('writes every byte, with progress', async () => {
    const origin = await stand(fileServer());
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    const part = join(dir, '.drashti-x.part');
    const seen: number[] = [];
    const got = await fetchToFile(
      FILE_LINK,
      nodeGet,
      options(origin, part, { progress: (d) => seen.push(d) }),
    );
    expect(got).toEqual({ name: 'clip.mp4', bytes: BYTES.length, zip: false });
    expect(readFileSync(part).equals(BYTES)).toBe(true);
    expect(seen.at(-1)).toBe(BYTES.length);
  });

  it('stops while held (the stream on air) and carries on from where it was, by range', async () => {
    const origin = await stand(fileServer());
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    const part = join(dir, '.drashti-x.part');
    // Some bytes are here from before the hold.
    writeFileSync(part, BYTES.subarray(0, 1000));
    let held = true;
    setTimeout(() => (held = false), 300);
    const got = await fetchToFile(
      FILE_LINK,
      nodeGet,
      options(origin, part, { held: () => held, holdPollMs: 20 }),
    );
    expect(got.bytes).toBe(BYTES.length);
    expect(readFileSync(part).equals(BYTES)).toBe(true);
    // Nothing was asked while held; then only the rest.
    expect(requests).toEqual([{ range: 'bytes=1000-' }]);
  });

  it('starts again from the beginning when the server will not send a range', async () => {
    const origin = await stand(fileServer({ ranges: false }));
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    const part = join(dir, '.drashti-x.part');
    writeFileSync(part, 'stale bytes that must go');
    await fetchToFile(FILE_LINK, nodeGet, options(origin, part));
    expect(readFileSync(part).equals(BYTES)).toBe(true);
  });

  it('stops when told, and when the disk would be left with less than the space kept free', async () => {
    const origin = await stand(fileServer());
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    const stop = new AbortController();
    stop.abort();
    await expect(
      fetchToFile(FILE_LINK, nodeGet, options(origin, join(dir, 'a.part'), { signal: stop.signal })),
    ).rejects.toMatchObject({ code: 'stopped' });
    await expect(
      fetchToFile(FILE_LINK, nodeGet, options(origin, join(dir, 'b.part'), { freeBytes: () => 1024 ** 3 })),
    ).rejects.toMatchObject({ code: 'space' });
  });

  it('refuses more than the most it may take', async () => {
    const origin = await stand(fileServer());
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    await expect(
      fetchToFile(FILE_LINK, nodeGet, options(origin, join(dir, 'c.part'), { maxBytes: 1000 })),
    ).rejects.toMatchObject({ code: 'space' });
  });

  it('says so when the download ends short', async () => {
    const origin = await stand((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(BYTES.length) });
      res.write(BYTES.subarray(0, 5000));
      setTimeout(() => res.destroy(), 30);
    });
    const dir = mkdtempSync(join(tmpdir(), 'drashti-dl-'));
    const error = await fetchToFile(FILE_LINK, nodeGet, options(origin, join(dir, 'd.part'))).catch(
      (e: unknown) => e,
    );
    expect((error as { code?: string }).code).toMatch(/short|network/u);
    expect(existsSync(join(dir, 'clip.mp4'))).toBe(false);
  });
});

describe('a disk that fails while a link downloads (alpha.27 dlerrors; stream sweep CRASH 2)', () => {
  /**
   * Dropbox's answer with its first part, the rest only when the test sends it; the part-file on a disk that
   * fails (full: ENOSPC) a moment after its first write, as a file system's error comes back. `room` is what
   * the stand-in takes before a write waits for room.
   */
  function onAFailingDisk(room: number, code = 'ENOSPC') {
    const feed: { rest?: () => void } = {};
    let letGoes = 0;
    const headers = new Headers({ 'content-type': 'video/mp4', 'content-length': String(BYTES.length) });
    const get: Get = () =>
      Promise.resolve<Reply>({
        status: 200,
        header: (name) => headers.get(name),
        async *body() {
          yield BYTES.subarray(0, 1000);
          await new Promise<void>((resolve) => {
            feed.rest = resolve;
          });
          yield BYTES.subarray(1000);
        },
        cancel: () => {
          letGoes++;
        },
      });
    const disk = new Writable({
      highWaterMark: room,
      write(_chunk, _encoding, done) {
        setImmediate(() => {
          done(Object.assign(new Error('placeholder words: the disk said no'), { code }));
        });
      },
    });
    vi.mocked(createWriteStream).mockReturnValueOnce(disk as unknown as ReturnType<typeof createWriteStream>);
    const part = join(mkdtempSync(join(tmpdir(), 'drashti-dl-')), '.drashti-x.part');
    let settled: unknown = 'still downloading';
    void fetchToFile(FILE_LINK, get, options('http://127.0.0.1:9', part)).then(
      () => {
        settled = 'finished';
      },
      (error: unknown) => {
        settled = error;
      },
    );
    return { disk, feed, settled: () => settled, letGoes: () => letGoes };
  }

  const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

  it('says the disk is full, never an uncaught error, when it fails while a read waits', async () => {
    const d = onAFailingDisk(1024 * 1024);
    // The disk has failed, and its file has closed, before the rest comes.
    await vi.waitFor(() => {
      expect(d.disk.destroyed).toBe(true);
    });
    d.feed.rest?.();
    await vi.waitFor(() => {
      expect(d.settled()).toBeInstanceOf(LinkError);
    });
    expect(d.settled()).toMatchObject({ code: 'space' });
  });

  /*
   * And at once (robust27 R27-2): the disk's failure ends the wait for Dropbox's next part, and lets its answer go,
   * rather than lasting until Dropbox sends more (a stalled answer never does). What happened is read before the
   * rest is sent, so a download still waiting fails by what it shows, not by a time limit.
   */
  it('stops at once, and lets the answer go, when the disk fails while the next part is awaited', async () => {
    const d = onAFailingDisk(1024 * 1024);
    await vi.waitFor(() => {
      expect(d.disk.destroyed).toBe(true);
    });
    await turn();
    await turn();
    const before = { settled: d.settled(), letGoes: d.letGoes() };
    // The rest, so a download still waiting (as before robust27 R27-2) settles too.
    d.feed.rest?.();
    await vi.waitFor(() => {
      expect(d.settled()).toBeInstanceOf(LinkError);
    });
    expect(before).toMatchObject({ settled: { code: 'space' }, letGoes: 1 });
  });

  it.each([
    ['ENOSPC', 'space'],
    ['EIO', 'short'],
  ])('says so when the disk fails (%s) while a write waits for room', async (code, said) => {
    const d = onAFailingDisk(1, code);
    await vi.waitFor(() => {
      expect(d.settled()).toBeInstanceOf(LinkError);
    });
    expect(d.settled()).toMatchObject({ code: said });
  });

  /*
   * A guard for robust27 R27-2's read, part by part: a download stopped part way still closes the answer's parts,
   * as a for-await loop did, and their closing's refusal (a transport's own error) is never left uncaught.
   */
  it('closes the answer’s parts when it stops part way, their refusal caught', async () => {
    let closings = 0;
    const parts: AsyncIterator<Uint8Array> = {
      next: () => Promise.resolve({ done: false, value: new Uint8Array(BYTES.subarray(0, 1000)) }),
      return: () => {
        closings++;
        return Promise.reject(new Error('placeholder words: the answer would not close'));
      },
    };
    const headers = new Headers({ 'content-type': 'video/mp4', 'content-length': String(BYTES.length) });
    const get: Get = () =>
      Promise.resolve<Reply>({
        status: 200,
        header: (name) => headers.get(name),
        body: () => ({ [Symbol.asyncIterator]: () => parts }),
        cancel: () => undefined,
      });
    const uncaught: unknown[] = [];
    const hear = (reason: unknown) => {
      uncaught.push(reason);
    };
    process.on('unhandledRejection', hear);
    try {
      const part = join(mkdtempSync(join(tmpdir(), 'drashti-dl-')), '.drashti-x.part');
      await expect(
        fetchToFile(FILE_LINK, get, options('http://127.0.0.1:9', part, { maxBytes: 500 })),
      ).rejects.toMatchObject({ code: 'space' });
      await turn();
      expect({ closings, uncaught: uncaught.length }).toEqual({ closings: 1, uncaught: 0 });
    } finally {
      process.off('unhandledRejection', hear);
    }
  });
});
