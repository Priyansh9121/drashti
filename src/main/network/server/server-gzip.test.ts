import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import type { DeviceAuth } from '../../../shared/phones/network-api';
import { GzipPages } from './page-gzip';
import { NetworkServer, type ServerHost } from './server';
import { hashToken } from './tokens';

/*
 * alpha.28 (perf28 item 3): a phone's first visit fetches the pages' text gzipped when it says it takes gzip, about
 * 900 KB of Remote down to about 250 KB over the mandir's Wi-Fi. Only the pages' own files, the same for everyone:
 * never an API answer (a pairing answer holds a token), never a font or picture, never a request for part of a file,
 * and nothing compressed is ever taken from a phone. Made-up tokens; this computer only.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-0000000000';
const NEW_TOKEN = 'test-made-up-new-token-000000000000';
const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
];
const host: ServerHost = {
  request: (r) => Promise.resolve({ status: 200, body: { ok: true, op: r.op } }),
  pair: (code) =>
    Promise.resolve(
      code === '123456'
        ? {
            ok: true as const,
            token: NEW_TOKEN,
            device: {
              id: 'd-new',
              name: 'Placeholder new phone',
              kind: 'remote' as const,
              tokenHash: hashToken(NEW_TOKEN),
            },
          }
        : { ok: false as const, status: 403, message: 'That code is wrong or has expired.' },
    ),
  mediaSource: () => Promise.resolve(null),
  connected: () => undefined,
  seen: () => undefined,
  resync: () => undefined,
  log: () => undefined,
};

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The text files, each with room to shrink, by the path a phone asks for. */
const TEXT: Record<string, string> = {
  '/remote': 'remote.html',
  '/': 'pair.html',
  '/assets/remote-abc.js': 'assets/remote-abc.js',
  '/assets/remote-abc.css': 'assets/remote-abc.css',
  '/assets/mark-abc.svg': 'assets/mark-abc.svg',
  '/assets/words-abc.json': 'assets/words-abc.json',
};
/** Compressed already: never compressed again, though these made-up bytes would shrink. */
const PACKED = ['/assets/face-abc.woff2', '/assets/face-abc.woff', '/assets/logo-abc.png'];

async function start() {
  dir = mkdtempSync(join(tmpdir(), 'drashti-net-gzip-'));
  const web = join(dir, 'web');
  mkdirSync(join(web, 'assets'), { recursive: true });
  writeFileSync(
    join(web, 'remote.html'),
    `<!doctype html><title>remote</title>\n${'<p>Remote</p>\n'.repeat(400)}`,
  );
  writeFileSync(join(web, 'pair.html'), `<!doctype html><title>pair</title>\n${'<p>Pair</p>\n'.repeat(400)}`);
  writeFileSync(join(web, 'assets', 'remote-abc.js'), 'console.log("remote");\n'.repeat(2000));
  writeFileSync(join(web, 'assets', 'remote-abc.css'), '.row{color:red}\n'.repeat(1000));
  writeFileSync(
    join(web, 'assets', 'mark-abc.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg">${'<rect width="1" height="1"/>'.repeat(500)}</svg>`,
  );
  writeFileSync(join(web, 'assets', 'words-abc.json'), JSON.stringify(Array(500).fill('Drashti')));
  for (const path of PACKED) writeFileSync(join(dir, 'web', path), Buffer.alloc(4096, 0x41));
  // gzip's own header and trailer make one byte larger: that one is sent as it is.
  writeFileSync(join(web, 'assets', 'tiny-abc.js'), ';');
  server = new NetworkServer(host);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: web,
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
  });
  if (!started.ok) throw new Error(started.message);
  server.setDevices(devices);
  server.setLetIn(true);
  return started.port;
}

const bytesOf = (path: string) => readFileSync(join(dir, 'web', TEXT[path] ?? path));

interface Answer {
  status: number;
  body: Buffer;
  headers: Record<string, string | string[] | undefined>;
}
function get(
  port: number,
  path: string,
  headers: Record<string, string> = {},
  method = 'GET',
  body?: Buffer | string,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    // Node's own client asks for no encoding unless told: each request here says exactly what it takes.
    const req = request(
      { host: '127.0.0.1', port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks), headers: res.headers });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const GZIP = { 'Accept-Encoding': 'gzip, deflate, br' };
/** The headers an answer has whether or not it is compressed. */
const SAME = [
  'content-type',
  'cache-control',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'cross-origin-resource-policy',
  'cross-origin-opener-policy',
];

/** As it was sent before alpha.28: no encoding, its whole length, every byte. Buffer.equals: toEqual is slow. */
function expectWhole(r: Answer, bytes: Buffer, what: string) {
  expect(r.status, what).toBe(200);
  expect(r.headers['content-encoding'], what).toBeUndefined();
  expect(r.headers['content-length'], what).toBe(String(bytes.length));
  expect(r.body.equals(bytes), what).toBe(true);
}

describe('the pages’ files gzipped for a phone that takes gzip (alpha.28, perf28 item 3)', () => {
  it('sends each text file gzipped, with its own length and Vary, unzipping to the same bytes; HEAD says the same', async () => {
    const port = await start();
    for (const path of Object.keys(TEXT)) {
      const plain = await get(port, path);
      const zipped = await get(port, path, GZIP);
      expect(zipped.status, path).toBe(200);
      expect(zipped.headers['content-encoding'], path).toBe('gzip');
      expect(zipped.headers['vary'], path).toBe('Accept-Encoding');
      expect(zipped.headers['content-length'], path).toBe(String(zipped.body.length));
      expect(zipped.body.length, path).toBeLessThan(plain.body.length);
      expect(gunzipSync(zipped.body).equals(bytesOf(path)), path).toBe(true);
      for (const name of SAME) expect(zipped.headers[name], `${path} ${name}`).toBe(plain.headers[name]);
      // Made once and kept: the same bytes each time.
      expect((await get(port, path, GZIP)).body.equals(zipped.body), path).toBe(true);
      const head = await get(port, path, GZIP, 'HEAD');
      expect(head.status, path).toBe(200);
      expect(head.headers['content-encoding'], path).toBe('gzip');
      expect(head.headers['content-length'], path).toBe(zipped.headers['content-length']);
      expect(head.body.length, path).toBe(0);
    }
  });

  it('sends a browser that does not take gzip the same text as before, whole, saying it varies', async () => {
    const port = await start();
    const bytes = bytesOf('/assets/remote-abc.js');
    for (const accept of [
      undefined,
      '',
      'identity',
      'br',
      'deflate, br',
      'gzip;q=0',
      'gzip; q=0.000',
      '*;q=0',
      'br, *;q=0',
      'gzip;q=abc',
      'gzipped',
    ]) {
      const r = await get(
        port,
        '/assets/remote-abc.js',
        accept === undefined ? {} : { 'Accept-Encoding': accept },
      );
      expectWhole(r, bytes, String(accept));
      expect(r.headers['vary'], String(accept)).toBe('Accept-Encoding');
    }
  });

  it('takes gzip in any spelling RFC 9110 allows: its alias, any case, any weight above 0, or *', async () => {
    const port = await start();
    for (const accept of [
      'gzip',
      'GZIP',
      'x-gzip',
      'br;q=1, gzip;q=0.001',
      '*',
      'identity;q=0.5, *',
      '*;q=0, gzip',
      ' deflate , gzip ; q=0.5 ',
    ]) {
      const r = await get(port, '/assets/remote-abc.js', { 'Accept-Encoding': accept });
      expect(r.headers['content-encoding'], accept).toBe('gzip');
      expect(gunzipSync(r.body).equals(bytesOf('/assets/remote-abc.js')), accept).toBe(true);
    }
  });

  it('never compresses fonts or pictures, which are compressed already, nor a file gzip would make larger', async () => {
    const port = await start();
    for (const path of PACKED) {
      const r = await get(port, path, GZIP);
      expectWhole(r, bytesOf(path), path);
      // Nothing about them varies.
      expect(r.headers['vary'], path).toBeUndefined();
    }
    const tiny = await get(port, '/assets/tiny-abc.js', GZIP);
    expectWhole(tiny, bytesOf('/assets/tiny-abc.js'), 'tiny');
    expect(tiny.headers['vary']).toBe('Accept-Encoding');
  });

  it('answers a request for part of a file as before: the whole file, never compressed', async () => {
    const port = await start();
    for (const path of ['/assets/remote-abc.js', '/remote']) {
      const r = await get(port, path, { ...GZIP, Range: 'bytes=0-9' });
      expectWhole(r, bytesOf(path), path);
      expect(r.headers['content-range'], path).toBeUndefined();
    }
  });

  it('compresses nothing but the pages’ files: no pairing answer with its token, API answer or refusal', async () => {
    const port = await start();
    const paired = await get(
      port,
      '/api/v1/pair',
      { ...GZIP, 'Content-Type': 'application/json' },
      'POST',
      JSON.stringify({ code: '123456' }),
    );
    expect(paired.status).toBe(200);
    expect(paired.headers['content-encoding']).toBeUndefined();
    expect((JSON.parse(paired.body.toString('utf8')) as { token: string }).token).toBe(NEW_TOKEN);
    const me = await get(port, '/api/v1/me', { ...GZIP, Authorization: `Bearer ${REMOTE_TOKEN}` });
    expect(me.status).toBe(200);
    expect(me.headers['content-encoding']).toBeUndefined();
    for (const [path, method, status] of [
      ['/no-such-page.js', 'GET', 404],
      ['/remote', 'POST', 405],
      ['/assets/../remote.html', 'GET', 400],
    ] as const) {
      const r = await get(port, path, GZIP, method);
      expect(r.status, path).toBe(status);
      expect(r.headers['content-encoding'], path).toBeUndefined();
    }
  });

  it('takes nothing compressed from a phone: a gzipped body is never unzipped, and the feed agrees to no compression', async () => {
    const port = await start();
    const zipped = await get(
      port,
      '/api/v1/pair',
      { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
      'POST',
      gzipSync(JSON.stringify({ code: '123456' })),
    );
    expect(zipped.status).toBe(400);
    expect(zipped.body.toString('utf8')).not.toContain(NEW_TOKEN);
    // The ws client offers permessage-deflate unless told not to; the server agrees to none.
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/feed`);
    try {
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
      expect(ws.extensions).toBe('');
    } finally {
      ws.terminate();
    }
  });

  it('waits for every page it began to gzip before its stop completes', async () => {
    await start();
    const network = server;
    assert.ok(network);
    let finish: (() => void) | undefined;
    vi.spyOn(GzipPages.prototype, 'settled').mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const listener = Reflect.get(network, 'server') as Server;
    const closed = new Promise<void>((resolve) => listener.once('close', resolve));
    let stopped = false;
    const stopping = network.stop().then(() => {
      stopped = true;
    });
    server = null;
    try {
      await closed;
      // Every microtask runs before setImmediate's callback: a stop that did not wait would have ended by then.
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(stopped).toBe(false);
    } finally {
      finish?.();
      await stopping;
    }
    expect(stopped).toBe(true);
  });
});
