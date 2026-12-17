import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type * as Os from 'node:os';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { downloadFile, IDLE_MS } from '../../../scripts/download-file.mjs';

/*
 * The fetch scripts' one download (scripts/download-file.mjs, alpha.27 L25). A Mac CI run's
 * `node scripts/fetch-ffmpeg.mjs` waited 17 min on a mirror that had stopped sending: now a try ends when no bytes
 * have come for 60 s, one fresh try follows (the first try's .partial removed before it is asked for), and then the
 * download stops with a sentence naming the URL and the stall. The scripts' SHA-256 checks stay as they were, and a
 * 404 still fails at once. A stand-in server on 127.0.0.1 (no network) and a limit of 0.25 s, so each row takes
 * well under a second. A download that hangs is "still waiting" when its row's bound ends: the row fails at its
 * assertion, not at the test's timeout.
 */

/** Where fetch-ffmpeg.mjs finds the home folder: this row's own folder (its cache is made there). */
const home = vi.hoisted(() => ({ dir: '' }));
vi.mock('node:os', async (importOriginal) => {
  const os = await importOriginal<typeof Os>();
  return { ...os, homedir: () => home.dir };
});

const SCRIPTS = join(__dirname, '..', '..', '..', 'scripts');
const ARCHIVE = 'Placeholder archive, the whole of it';
/** The limit each row gives the download: no bytes for 0.25 s ends a try. */
const LIMIT_MS = 250;
/** Two tries of 0.25 s, with room for a busy runner; a download that never ends is still waiting here. */
const BOUND_MS = 5_000;
/** A body that keeps coming: a part every 50 ms (5 times under the limit), 12 of them (0.6 s, over twice it). */
const PART_EVERY_MS = 50;
const PARTS = Array.from({ length: 12 }, (_, n) => `Placeholder part ${String(n + 1)}; `);

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** How the stand-in server answers one request. */
type Answer = (res: ServerResponse) => void;
/** Its headers and a first part, then nothing more, the connection kept open. */
const stallAfter =
  (part: string): Answer =>
  (res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.write(part);
  };
/** Nothing at all, not even its headers, the connection kept open. */
const stallBeforeHeaders: Answer = () => undefined;
/** Its headers, then one part every `everyMs` until all are sent, then its end. */
const trickle =
  (parts: readonly string[], everyMs: number): Answer =>
  (res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    let next = 0;
    const timer = setInterval(() => {
      const part = parts[next];
      next += 1;
      if (part === undefined) {
        clearInterval(timer);
        res.end();
        return;
      }
      res.write(part);
    }, everyMs);
    // A row's end closes the connections (afterEach): no timer writes to a closed response.
    res.on('close', () => {
      clearInterval(timer);
    });
  };
const whole =
  (body: string): Answer =>
  (res) => {
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': String(Buffer.byteLength(body)),
    });
    res.end(body);
  };
const notFound: Answer = (res) => {
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Placeholder: not here');
};

let dir = '';
let file = '';
let url = '';
let server: Server;
let answers: Answer[] = [];
/** For each request the server had, in order: whether `<file>.partial` was there when it came. */
let partialThere: boolean[] = [];
/** Every download a row started, settled or not: each is let go before the row's folder is removed. */
let started: Promise<unknown>[] = [];
let log: MockInstance<typeof console.log>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-download-file-'));
  home.dir = dir;
  file = join(dir, 'placeholder.zip');
  answers = [];
  partialThere = [];
  started = [];
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  server = createServer((_request, res) => {
    partialThere.push(existsSync(`${file}.partial`));
    (answers.shift() ?? notFound)(res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/placeholder.zip`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
  await Promise.allSettled(started);
  log.mockRestore();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** How a download ended within the row's bound: done, failed with its message, or still waiting. */
async function within(download: Promise<unknown>) {
  started.push(download);
  let bound: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<{ still: 'waiting' }>((resolve) => {
    bound = setTimeout(() => {
      resolve({ still: 'waiting' });
    }, BOUND_MS);
  });
  try {
    return await Promise.race([
      download.then(
        () => ({ done: true }),
        (error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) }),
      ),
      waited,
    ]);
  } finally {
    clearTimeout(bound);
  }
}

describe('the fetch scripts’ download (scripts/download-file.mjs)', () => {
  it('a body that stalls, then a fresh try that stalls too: it fails in a sentence naming the URL and the stall, inside its bound, leaving no part behind', async () => {
    answers = [stallAfter('Placeholder: the first part'), stallAfter('Placeholder: the second part')];
    expect(await within(downloadFile(url, file, { idleMs: LIMIT_MS }))).toEqual({
      failed: `The download from ${url} stalled: no bytes came for 0.25 s, on either of two tries.`,
    });
    // Two tries, the second from the start: the first one's part was removed before it was asked for.
    expect(partialThere).toEqual([false, false]);
    expect(existsSync(file)).toBe(false);
    // The second one's part is removed too, as the download stops.
    expect(existsSync(`${file}.partial`)).toBe(false);
  });

  it('a first try that stalls before its headers, then a fresh try that is whole: the second is taken, and checks', async () => {
    answers = [stallBeforeHeaders, whole(ARCHIVE)];
    expect(await within(downloadFile(url, file, { idleMs: LIMIT_MS }))).toEqual({ done: true });
    expect(partialThere).toEqual([false, false]);
    // The check each script makes: the file's SHA-256 is the one pinned for it.
    expect(sha256(readFileSync(file))).toBe(sha256(ARCHIVE));
    expect(existsSync(`${file}.partial`)).toBe(false);
    expect(log.mock.calls).toEqual([
      [`No bytes came from ${url} for 0.25 s: trying once more, from the start`],
    ]);
  });

  it('a body that keeps coming, a part at a time, for longer than the limit: it is taken whole in one try (no bytes ends a try, not time)', async () => {
    answers = [trickle(PARTS, PART_EVERY_MS)];
    expect(await within(downloadFile(url, file, { idleMs: LIMIT_MS }))).toEqual({ done: true });
    expect(partialThere).toEqual([false]);
    expect(readFileSync(file, 'utf8')).toBe(PARTS.join(''));
    expect(existsSync(`${file}.partial`)).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  it('a whole download whose SHA-256 is not the one pinned is still refused, and removed (fetch-ffmpeg.mjs)', async () => {
    // fetch-ffmpeg.mjs finds its cache folder as it loads: loaded here, under this row's home folder.
    vi.resetModules();
    const { FFMPEG_BUILDS, FFMPEG_VERSION, fetchFfmpeg } = await import('../../../scripts/fetch-ffmpeg.mjs');
    const target = 'placeholder-target';
    const pinned = sha256('Placeholder: the archive that was pinned');
    FFMPEG_BUILDS[target] = { url, sha256: pinned, member: 'placeholder', exe: 'placeholder' };
    file = join(dir, '.cache', 'drashti', `ffmpeg-${FFMPEG_VERSION}`, `${target}.zip`);
    answers = [whole(ARCHIVE)];
    try {
      expect(await within(fetchFfmpeg(target))).toEqual({
        failed: `FFmpeg for ${target} failed its check: sha256 ${sha256(ARCHIVE)}, expected ${pinned}`,
      });
    } finally {
      Reflect.deleteProperty(FFMPEG_BUILDS, target);
    }
    expect(partialThere).toEqual([false]);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(`${file}.partial`)).toBe(false);
  });

  it('a 404 fails at once, under the 60 s limit: one request, no second try', async () => {
    answers = [notFound];
    // The scripts give no limit: the timer the download arms is the 60 s one (IDLE_MS). within()'s own is there too.
    const armed = vi.spyOn(globalThis, 'setTimeout');
    const outcome = await within(downloadFile(url, file));
    const delays = armed.mock.calls.map(([, ms]) => ms);
    armed.mockRestore();
    expect(outcome).toEqual({ failed: `Download failed: 404 ${url}` });
    expect(delays).toContain(IDLE_MS);
    expect(partialThere).toEqual([false]);
    expect(log).not.toHaveBeenCalled();
    expect(existsSync(file)).toBe(false);
    expect(existsSync(`${file}.partial`)).toBe(false);
  });

  it('fetch-ffmpeg.mjs, fetch-youtube-tools.mjs and fetch-whisper.mjs each download through it alone, at 60 s', () => {
    expect(IDLE_MS).toBe(60_000);
    for (const name of ['fetch-ffmpeg.mjs', 'fetch-youtube-tools.mjs', 'fetch-whisper.mjs']) {
      const script = readFileSync(join(SCRIPTS, name), 'utf8');
      expect(script, name).toContain("import { downloadFile } from './download-file.mjs';");
      expect(script.match(/await downloadFile\(/g), name).toHaveLength(1);
      expect(script, name).not.toMatch(/\bfetch\(|pipeline\(|createWriteStream/);
    }
  });
});
