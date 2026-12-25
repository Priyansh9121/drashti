import { createReadStream, mkdtempSync, type ReadStream, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEDIA_LINK_MS } from '../../../shared/phones/device-pictures';
import { MediaLinks, MediaServing, sendFile } from './media-serving';

// The files sendFile opens, seen by the test (a device gone before its file is sent, each one shut when its answer
// ends); otherwise as they are.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});

/** Every file sendFile has opened for reading so far in this test (at `path` alone when given), in order. */
function readings(path?: string): ReadStream[] {
  const reads = vi.mocked(createReadStream).mock;
  return reads.calls.flatMap(([at], i) => {
    const made = reads.results[i];
    return made?.type === 'return' && (path === undefined || at === path) ? [made.value] : [];
  });
}

/*
 * A media file sent to a phone in pieces as it plays (Session 54, D1): HTTP Range as a <video> asks for it, an
 * unchanged file answered without being sent again, and links that work for one device, one file and a while.
 * Made-up bytes and ids only.
 */

let dir = '';
let server: Server | null = null;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-media-serving-'));
});
// 15 s for this hook, longer than its 10 s wait for open files (a hook's own default is 10 s too): a file left open
// fails with "files sendFile left open", not "Hook timed out" (review11 M1).
afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
  server = null;
  // A file sent is shut a moment after its answer ends (the close is a step of its own on the disk), and the
  // server's close does not wait for it. On Windows a file still open keeps its folder from going (ENOTEMPTY,
  // shake-out 48194268409): each one is waited for here, and one never shut fails the test.
  const open = readings();
  await vi.waitFor(
    () => {
      expect(open.filter((stream) => !stream.closed).length, 'files sendFile left open').toBe(0);
    },
    { timeout: 10_000 },
  );
  vi.mocked(createReadStream).mockClear();
  // A cleanup safety only, beside the wait above: tried again briefly if Windows still holds the folder.
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}, 15_000);

/** A server sending `file` (or saying it is not there), on a port of its own. */
async function listen(file: string, tag?: string): Promise<number> {
  server = createServer((req, res) => {
    void sendFile(
      req,
      res,
      { path: file, type: 'video/mp4', ...(tag ? { tag } : {}) },
      { 'X-Test': '1' },
    ).then((sent) => {
      if (!sent) {
        res.writeHead(404);
        res.end();
      }
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return typeof address === 'object' && address ? address.port : 0;
}

/** A server sending `file` (or saying it is not there), and a request to it with these headers. */
async function serve(file: string, tag?: string) {
  const port = await listen(file, tag);
  return (headers: Record<string, string> = {}, method = 'GET') =>
    new Promise<{ status: number; body: Buffer; headers: Record<string, string | string[] | undefined> }>(
      (resolve, reject) => {
        const req = request({ host: '127.0.0.1', port, path: '/', method, headers }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: res.headers });
          });
        });
        req.on('error', reject);
        req.end();
      },
    );
}

describe('a file sent in pieces (Session 54, D1)', () => {
  it('sends the whole file, or the piece a Range asks for, from the disk', async () => {
    const bytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
    const file = join(dir, 'clip.mp4');
    writeFileSync(file, bytes);
    const get = await serve(file);
    const whole = await get();
    expect(whole.status).toBe(200);
    expect(whole.body.equals(bytes)).toBe(true);
    expect(whole.headers['accept-ranges']).toBe('bytes');
    expect(whole.headers['content-type']).toBe('video/mp4');
    expect(whole.headers['content-length']).toBe('1000');
    expect(whole.headers['x-test']).toBe('1');
    // As a <video> asks, a piece at a time: the start, a middle, the end, and from a place to the end.
    const start = await get({ Range: 'bytes=0-1' });
    expect(start.status).toBe(206);
    expect(start.headers['content-range']).toBe('bytes 0-1/1000');
    expect([...start.body]).toEqual([0, 1]);
    const middle = await get({ Range: 'bytes=300-309' });
    expect(middle.body.equals(bytes.subarray(300, 310))).toBe(true);
    expect(middle.headers['content-length']).toBe('10');
    const last = await get({ Range: 'bytes=-5' });
    expect(last.headers['content-range']).toBe('bytes 995-999/1000');
    const rest = await get({ Range: 'bytes=990-' });
    expect(rest.body.equals(bytes.subarray(990))).toBe(true);
    // Past the end: 416, saying how big it is.
    const past = await get({ Range: 'bytes=5000-' });
    expect(past.status).toBe(416);
    expect(past.headers['content-range']).toBe('bytes */1000');
    // Several ranges at once: the whole file, as HTTP allows.
    expect((await get({ Range: 'bytes=0-1,5-6' })).status).toBe(200);
  });

  it('answers an unchanged file without sending it again, and a Range for an older one with the whole', async () => {
    const file = join(dir, 'picture.jpg');
    writeFileSync(file, Buffer.alloc(500, 3));
    const get = await serve(file, 'pic-640-v1.jpg');
    const first = await get();
    expect(first.headers['etag']).toBe('"pic-640-v1.jpg"');
    expect(first.headers['cache-control']).toBe('private, no-cache');
    const again = await get({ 'If-None-Match': '"pic-640-v1.jpg"' });
    expect(again.status).toBe(304);
    expect(again.body.length).toBe(0);
    expect((await get({ 'If-None-Match': '"pic-640-v0.jpg"' })).status).toBe(200);
    expect((await get({ Range: 'bytes=0-9', 'If-Range': '"pic-640-v0.jpg"' })).status).toBe(200);
    expect((await get({ Range: 'bytes=0-9', 'If-Range': '"pic-640-v1.jpg"' })).status).toBe(206);
  });

  it('sends nothing for a file that is not there', async () => {
    const get = await serve(join(dir, 'gone.mp4'));
    expect((await get()).status).toBe(404);
  });
});

// A caller may wait long before it sends (server.ts's picture waits while FFmpeg makes the picture's
// step). A device gone by then has nothing to be sent, and the file must not be opened: the answer's close
// has passed before sendFile could listen for it (alpha.27 pipeclose; n4's stream sweep, hardening's NIT-2).
describe('a file for a device that has gone (alpha.27 pipeclose)', () => {
  it('is not opened when the device went away before it was sent', async () => {
    const file = join(dir, 'placeholder.mp4');
    writeFileSync(file, Buffer.alloc(4096, 7));
    const wait: { asked?: () => void; done?: () => void; sending?: Promise<boolean> } = {};
    const asked = new Promise<void>((resolve) => {
      wait.asked = resolve;
    });
    const s = createServer((req, res) => {
      wait.asked?.();
      void new Promise<void>((resolve) => {
        wait.done = resolve;
      }).then(() => {
        wait.sending = sendFile(req, res, { path: file, type: 'video/mp4' }, { 'X-Test': '1' });
      });
    });
    server = s;
    await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
    const address = s.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const accepted = new Promise<Socket>((resolve) => s.once('connection', resolve));
    const req = request({ host: '127.0.0.1', port, path: '/' });
    req.on('error', () => undefined);
    req.end();
    const socket = await accepted;
    const gone = new Promise<void>((resolve) => socket.once('close', () => resolve()));
    await asked;
    // The device goes away while the caller waits, and the server sees it go.
    req.destroy();
    await gone;
    wait.done?.();
    const sent = await vi.waitFor(() => {
      expect(wait.sending).toBeDefined();
      return wait.sending ?? Promise.resolve(false);
    });
    const opened = () => vi.mocked(createReadStream).mock.calls.filter(([path]) => path === file);
    try {
      // Answered: nothing is left to say to a device that has gone.
      expect(sent).toBe(true);
      expect(opened()).toEqual([]);
    } finally {
      // Opened anyway (before the fix): closed here, so the folder can go.
      const reads = vi.mocked(createReadStream).mock;
      for (const [i, [path]] of reads.calls.entries()) {
        if (path === file) (reads.results[i]?.value as ReadStream | undefined)?.destroy();
      }
    }
  });
});

// A file sent to a device is shut once its answer is over, sent whole or cut short: while it is open, Windows keeps it
// from being moved or deleted, and its folder with it (alpha.27 mediaserve11, shake-out 48194268409).
describe('a file sent is shut when its answer ends (alpha.27 mediaserve11)', () => {
  /** The reading sendFile opened for `file`, once it has. */
  const opened = (file: string) =>
    vi.waitFor(
      () => {
        const [stream] = readings(file);
        if (!stream) throw new Error(`${file} is not opened yet`);
        return stream;
      },
      { timeout: 10_000, interval: 5 },
    );

  it('is shut after the whole file, or a piece of it, is sent', async () => {
    const file = join(dir, 'clip.mp4');
    writeFileSync(file, Buffer.alloc(1000, 4));
    const get = await serve(file);
    expect((await get()).status).toBe(200);
    expect((await get({ Range: 'bytes=10-19' })).status).toBe(206);
    const sent = readings(file);
    expect(sent).toHaveLength(2);
    await vi.waitFor(
      () => {
        expect(sent.map((stream) => stream.closed)).toEqual([true, true]);
      },
      { timeout: 10_000 },
    );
  });

  it('is shut at once when the device goes away part way through a piece', async () => {
    // Far more than a connection holds while the device reads none of it: the reading is still under way.
    const file = join(dir, 'long.mp4');
    writeFileSync(file, Buffer.alloc(16 * 1024 * 1024, 5));
    const port = await listen(file);
    // A <video> asks for the rest of the file from a place, then goes (closed, or a seek elsewhere) unread.
    const req = request({ host: '127.0.0.1', port, path: '/', headers: { Range: 'bytes=1000-' } });
    req.on('response', () => undefined);
    req.on('error', () => undefined);
    req.end();
    const stream = await opened(file);
    req.destroy();
    await vi.waitFor(
      () => {
        expect(stream.destroyed).toBe(true);
        expect(stream.closed).toBe(true);
      },
      { timeout: 10_000 },
    );
  });
});

it('asks again for a file’s place after half a minute, the computer’s clock set back or not (alpha.31)', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  try {
    let asked = 0;
    const media = new MediaServing('placeholder-folder', null, () => {
      asked++;
      return Promise.resolve({ path: `Placeholder ${String(asked)}.png`, kind: 'image' });
    });
    await media.source('m');
    vi.setSystemTime(Date.now() - 3_600_000);
    vi.advanceTimersByTime(20_000);
    expect(await media.source('m')).toMatchObject({ path: 'Placeholder 1.png' });
    vi.advanceTimersByTime(11_000);
    expect(await media.source('m'), 'a file put right in Drashti is still the old one').toMatchObject({
      path: 'Placeholder 2.png',
    });
  } finally {
    vi.useRealTimers();
  }
});

describe('a link to a file’s original, for a <video> (Session 54, D1)', () => {
  const key = Buffer.alloc(32, 9);

  it('works for the device and the file it was made for, until it runs out', () => {
    let now = 1_000_000;
    const links = new MediaLinks(key, () => now);
    const { ticket, until } = links.make('device-1', 'media-1');
    expect(until).toBe(1_000_000 + MEDIA_LINK_MS);
    expect(links.check(ticket, 'media-1')).toBe('device-1');
    // Another file, another key (Drashti started again), out of date.
    expect(links.check(ticket, 'media-2')).toBeNull();
    expect(new MediaLinks(Buffer.alloc(32, 8), () => now).check(ticket, 'media-1')).toBeNull();
    now = until + 1;
    expect(links.check(ticket, 'media-1')).toBeNull();
  });

  it('refuses a link changed or made up', () => {
    const links = new MediaLinks(key, () => 1_000_000);
    const { ticket } = links.make('device-1', 'media-1');
    const [, at = '', signature = ''] = ticket.split('.');
    // Another device's name on it, a later time, a signature cut short, or something else entirely.
    expect(links.check(`device-2.${at}.${signature}`, 'media-1')).toBeNull();
    expect(
      links.check(`device-1.${(parseInt(at, 36) + 1000).toString(36)}.${signature}`, 'media-1'),
    ).toBeNull();
    expect(links.check(`device-1.${at}.${signature.slice(1)}`, 'media-1')).toBeNull();
    for (const bad of ['', 'a.b', 'device-1..x', `../x.${at}.${signature}`, `${ticket}.more`])
      expect(links.check(bad, 'media-1'), bad).toBeNull();
  });
});
