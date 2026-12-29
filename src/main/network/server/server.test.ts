import type { RateLimiter } from './limits';
import { createReadStream, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { EventEmitter } from 'node:events';
import { PassThrough, type Duplex } from 'node:stream';
import { Agent, type IncomingMessage, request, type Server } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { STOPPED_REFUSAL } from '../../../shared/access/access';
import { EngineMirror } from '../../../shared/engine/mirror';
import { diffState } from '../../../shared/engine/patch';
import type { EngineMessage, EngineSnapshotMessage } from '../../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, type EngineState, initialEngineState } from '../../../shared/engine/state';
import { lowerThirdSchema, NEW_LOWER_THIRD } from '../../../shared/lower-thirds/lower-thirds';
import {
  ALPHA18_PHONE_LOWER_THIRD_MOTIONS,
  PHONE_LOWER_THIRD_MOTIONS,
  type ToDevice,
} from '../../../shared/phones/network';
import { TEMPLATE_DESIGNS_29 } from '../../../shared/lower-thirds/templates/lower-third-template-data';
import type { DeviceAuth, DeviceRequest } from '../../../shared/phones/network-api';
import { PHONE_REFUSAL } from '../../../shared/phones/phone-rule';
import type * as PhoneRule from '../../../shared/phones/phone-rule';
import { alpha17LowerThirdSchema } from '../../../shared/testing/alpha17-lower-third';
import { NetworkServer, type ServerHost, SOCKET_LIMITS } from './server';
import { hashToken } from './tokens';
import { WEB_PAGES } from './web-files';

vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});

/**
 * The phone rule (alpha.23, QA23-PHONE-1) in the network's process, stood aside while `ruleAside.on`: what this process
 * did for a request a phone may no longer make (a file's original and its link, a body's own limit, the library's
 * pages) stays until alpha.24 deletes it, and no other kind of device reaches it, so each such test proves a phone's
 * refusal first, then that handling as before with the rule aside.
 */
const ruleAside = vi.hoisted(() => ({ on: false }));
vi.mock('../../../shared/phones/phone-rule', async (original) => {
  const rule = await original<typeof PhoneRule>();
  return {
    ...rule,
    phoneOpRefusal: (...args: Parameters<typeof rule.phoneOpRefusal>) =>
      ruleAside.on ? null : rule.phoneOpRefusal(...args),
  };
});

/*
 * The network server on this computer only, with a stand-in for the main
 * process, and made-up tokens.
 */

const REMOTE_TOKEN = 'test-made-up-remote-token-0000000000';
const STAGE_TOKEN = 'test-made-up-stage-token-00000000000';

const devices: DeviceAuth[] = [
  { id: 'd-remote', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(REMOTE_TOKEN) },
  { id: 'd-stage', name: 'Placeholder tablet', kind: 'stage', tokenHash: hashToken(STAGE_TOKEN) },
];

let dir = '';
let server: NetworkServer | null = null;
afterEach(async () => {
  ruleAside.on = false;
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

interface Fake extends ServerHost {
  busy?(): void;
  requests: DeviceRequest[];
  connectedNow: string[];
  resyncs: number;
}

function fakeHost(): Fake {
  const host: Fake = {
    requests: [],
    connectedNow: [],
    resyncs: 0,
    request: (r) => {
      host.requests.push(r);
      return Promise.resolve({ status: 200, body: { ok: true, op: r.op } });
    },
    pair: (code) =>
      Promise.resolve(
        code === '123456'
          ? {
              ok: true as const,
              token: 'test-made-up-new-token-000000000000',
              device: {
                id: 'd-new',
                name: 'Placeholder new phone',
                kind: 'remote' as const,
                tokenHash: hashToken('test-made-up-new-token-000000000000'),
              },
            }
          : { ok: false as const, status: 403, message: 'That code is wrong or has expired.' },
      ),
    mediaSource: () => Promise.resolve(null),
    connected: (ids) => {
      host.connectedNow = ids;
    },
    seen: () => undefined,
    resync: () => {
      host.resyncs++;
    },
    log: () => undefined,
  };
  return host;
}

async function start(
  options: { refuseLoopback?: boolean; sockets?: { total: number; perAddress: number } } = {},
) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-net-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  writeFileSync(join(dir, 'web', 'pair.html'), '<!doctype html><title>pair</title>');
  writeFileSync(join(dir, 'web', 'remote.html'), '<!doctype html><title>remote</title>');
  writeFileSync(join(dir, 'web', 'assets', 'remote-abc.js'), 'console.log(1)');
  writeFileSync(join(dir, 'drashti.sqlite'), 'the library');
  const host = fakeHost();
  server = new NetworkServer(host);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
    refuseLoopback: options.refuseLoopback,
    ...(options.sockets ? { sockets: options.sockets } : {}),
  });
  if (!started.ok) throw new Error(started.message);
  server.setDevices(devices);
  // Let in (Session 54): the main process says so as it starts the server.
  server.setLetIn(true);
  return { host, port: started.port, server };
}

function call(
  port: number,
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: string; agent?: Agent } = {},
): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: options.method ?? 'GET',
        headers: { Host: `127.0.0.1:${port}`, ...options.headers },
        agent: options.agent,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
            headers: res.headers,
          });
        });
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** A phone's answer in the phone rule's words (QA23-PHONE-1). */
const phoneRefused = (r: { status: number; body: string }, words: string, what: string) => {
  expect(r.status, what).toBe(403);
  expect(JSON.parse(r.body), what).toEqual({ ok: false, message: words });
};

/** A PNG read back: each chunk's CRC checked, its header, and its rows as stored (each with its filter byte first). */
function readPng(png: Uint8Array): {
  width: number;
  height: number;
  depth: number;
  colour: number;
  rows: Buffer;
} {
  const data = Buffer.from(png);
  expect(data.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  let at = 8;
  let header: Buffer | null = null;
  const stored: Buffer[] = [];
  let ended = false;
  while (at < data.length) {
    const length = data.readUInt32BE(at);
    const type = data.toString('latin1', at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + length);
    expect(data.readUInt32BE(at + 8 + length)).toBe(crc32(data.subarray(at + 4, at + 8 + length)));
    if (type === 'IHDR') header = body;
    else if (type === 'IDAT') stored.push(body);
    else if (type === 'IEND') ended = true;
    at += 12 + length;
  }
  expect(ended).toBe(true);
  if (!header) throw new Error('The PNG has no header.');
  return {
    width: header.readUInt32BE(0),
    height: header.readUInt32BE(4),
    depth: header[8] ?? 0,
    colour: header[9] ?? 0,
    rows: inflateSync(Buffer.concat(stored)),
  };
}

function feed(
  port: number,
  headers: Record<string, string> = {},
): Promise<{ ws: WebSocket; messages: ToDevice[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/v1/feed`, { headers });
    const messages: ToDevice[] = [];
    ws.on('message', (data: Buffer) => messages.push(JSON.parse(data.toString('utf8')) as ToDevice));
    ws.on('open', () => {
      resolve({ ws, messages });
    });
    ws.on('error', reject);
  });
}

const until = async (check: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

const snapshot = (rev: number): EngineMessage => ({
  kind: 'snapshot',
  version: ENGINE_STATE_VERSION,
  rev,
  state: initialEngineState(),
  sentAt: Date.now(),
});

/** A raw connection from this computer, and whether the server has closed it (a moment after connecting). */
function socketTo(port: number): Promise<{ socket: Socket; closed: () => boolean }> {
  return new Promise((resolve, reject) => {
    let closed = false;
    const socket = connect(port, '127.0.0.1', () => {
      resolve({ socket, closed: () => closed });
    });
    socket.on('close', () => {
      closed = true;
    });
    socket.on('error', () => {
      closed = true;
    });
    socket.once('error', reject);
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

describe('connections at once (Sessions 31–36, SEC-11)', () => {
  it('closes at once the one too many from an address', async () => {
    const { port } = await start({ sockets: { total: 50, perAddress: 3 } });
    const open = await Promise.all([socketTo(port), socketTo(port), socketTo(port)]);
    const extra = await socketTo(port);
    await settle();
    expect(open.map((o) => o.closed())).toEqual([false, false, false]);
    expect(extra.closed()).toBe(true);
    // One closed: room again.
    open[0].socket.destroy();
    await settle();
    const again = await socketTo(port);
    await settle();
    expect(again.closed()).toBe(false);
    for (const o of [...open, again]) o.socket.destroy();
  });

  it('closes at once the one too many in all', async () => {
    const { port } = await start({ sockets: { total: 2, perAddress: 50 } });
    const open = await Promise.all([socketTo(port), socketTo(port)]);
    const extra = await socketTo(port);
    await settle();
    expect(open.map((o) => o.closed())).toEqual([false, false]);
    expect(extra.closed()).toBe(true);
    for (const o of open) o.socket.destroy();
  });

  it('leaves room from one address for 10 feeds and a browser’s page fetches, and the Performance check’s 10 devices', () => {
    // A browser opens up to 6 connections to one address for pages; the Performance check's 10 devices, all
    // from this computer, each keep a feed open and fetch pages.
    expect(SOCKET_LIMITS.perAddress).toBeGreaterThan(10 + 6);
    expect(SOCKET_LIMITS.perAddress).toBeGreaterThanOrEqual(10 * 2);
    expect(SOCKET_LIMITS.total).toBeGreaterThan(100);
  });
});

describe('the network server', () => {
  it('forwards the phone’s lowercase slide query and makes the PNG here from the captured pixels', async () => {
    const { host, port } = await start();
    // Two pixels as the computer captured them (blue, green, red, then alpha; the second half see-through).
    const picture = { width: 2, height: 1, pixels: new Uint8Array([10, 20, 30, 255, 40, 50, 60, 128]) };
    let order = 'bgra';
    host.request = (request) => {
      host.requests.push(request);
      return Promise.resolve({ status: 200, body: { ok: true, picture: { ...picture, order } } });
    };
    const save = () =>
      fetch(
        `http://127.0.0.1:${String(port)}/api/v1/presentations/placeholder-deck?format=png&slide=placeholder-slide&click=1`,
        { headers: bearer(REMOTE_TOKEN) },
      );
    const response = await save();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    // C6's review, MEDIUM 1: made in the network's own process, never on Main's thread: red, green, blue, over black.
    expect(readPng(new Uint8Array(await response.arrayBuffer()))).toEqual({
      width: 2,
      height: 1,
      depth: 8,
      colour: 2,
      rows: Buffer.from([0, 30, 20, 10, 60, 50, 40]),
    });
    order = 'rgba';
    expect(readPng(new Uint8Array(await (await save()).arrayBuffer())).rows).toEqual(
      Buffer.from([0, 10, 20, 30, 40, 50, 60]),
    );
    expect(host.requests).toMatchObject([
      {
        op: 'presentation',
        args: { presentationId: 'placeholder-deck', format: 'png', slideId: 'placeholder-slide', click: '1' },
      },
      { op: 'presentation' },
    ]);
  });

  it('limits a high-density capture to 1920 on its long side when it makes the PNG', async () => {
    const { host, port } = await start();
    const width = 3840;
    const height = 4;
    const pixels = Buffer.alloc(width * height * 4).fill(Buffer.from([10, 30, 200, 255, 30, 50, 220, 255]));
    host.request = () =>
      Promise.resolve({ status: 200, body: { picture: { width, height, pixels, order: 'bgra' } } });
    const response = await fetch(
      `http://127.0.0.1:${String(port)}/api/v1/presentations/placeholder-deck?format=png&slide=placeholder-slide&click=1`,
      { headers: bearer(REMOTE_TOKEN) },
    );
    expect(response.status).toBe(200);
    const saved = readPng(new Uint8Array(await response.arrayBuffer()));
    expect(saved).toMatchObject({ width: 1920, height: 2 });
    expect(saved.rows.subarray(0, 4)).toEqual(Buffer.from([0, 210, 40, 20]));
  });

  it('makes the PNG only once the hall screens are still, by the engine state it follows (C18’s review, LOW-2)', async () => {
    const { host, port, server: network } = await start();
    // The operator's Next came just after the capture: its dissolve is under way as Main answers.
    const shownAt = Date.now();
    const state = initialEngineState();
    state.layers.slide = {
      presentationId: 'placeholder-deck',
      slideIndex: 1,
      slide: { id: 'placeholder-next', width: 1280, height: 720, background: '#000000', elements: [] },
      notes: '',
      shownAt,
      transition: { kind: 'dissolve', durationMs: 400 },
    };
    network.engine({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 1, state, sentAt: shownAt });
    host.request = () =>
      Promise.resolve({
        status: 200,
        body: {
          ok: true,
          picture: {
            width: 2,
            height: 1,
            pixels: new Uint8Array([10, 20, 30, 255, 40, 50, 60, 255]),
            order: 'bgra',
          },
        },
      });
    const response = await fetch(
      `http://127.0.0.1:${String(port)}/api/v1/presentations/placeholder-deck?format=png&slide=placeholder-slide&click=1`,
      { headers: bearer(REMOTE_TOKEN) },
    );
    expect(response.status).toBe(200);
    expect(Date.now()).toBeGreaterThanOrEqual(shownAt + 400);
    expect(readPng(new Uint8Array(await response.arrayBuffer())).rows).toEqual(
      Buffer.from([0, 30, 20, 10, 60, 50, 40]),
    );
  });

  it('never sends pixels that are not the picture’s size', async () => {
    const { host, port } = await start();
    host.request = () =>
      Promise.resolve({
        status: 200,
        body: { ok: true, picture: { width: 2, height: 2, pixels: new Uint8Array(8), order: 'bgra' } },
      });
    const response = await fetch(
      `http://127.0.0.1:${String(port)}/api/v1/presentations/placeholder-deck?format=png&slide=placeholder-slide&click=1`,
      { headers: bearer(REMOTE_TOKEN) },
    );
    expect(response.headers.get('Content-Type')).not.toBe('image/png');
  });

  // Announcements from phones were taken out after alpha.25: no page, no sending, no queue, for any device.
  it('has no announcements page and no announcements requests', async () => {
    const { port, host } = await start();
    expect(Object.keys(WEB_PAGES)).not.toContain('/announce');
    // An old poster's link gets the one line below (410), never the page or a request it made.
    for (const path of ['/announce', '/announce.html'])
      expect((await call(port, path)).status, path).toBe(410);
    const ask = (method: 'GET' | 'POST', path: string, token: string) =>
      call(port, path, {
        method,
        headers: { ...bearer(token), 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify({ text: 'Placeholder words' }) } : {}),
      });
    for (const token of [REMOTE_TOKEN, STAGE_TOKEN]) {
      for (const [method, path] of [
        ['POST', '/api/v1/announcements'],
        ['GET', '/api/v1/announcements/placeholder-id'],
        ['GET', '/api/v1/announcement-queue'],
        ['POST', '/api/v1/announcement-queue/placeholder-id/approve'],
        ['POST', '/api/v1/announcement-queue/placeholder-id/reject'],
        ['POST', '/api/v1/announcement-queue/placeholder-id/take-off'],
      ] as const) {
        const answer = await ask(method, path, token);
        expect(answer.status, `${method} ${path}`).toBe(404);
        expect(answer.body).toContain('There is no such request.');
      }
    }
    expect(host.requests).toEqual([]);
  });

  /*
   * An announcements poster printed before alpha.26 opens /announce (its key after #, which a browser never sends). It
   * says in one line that announcements are gone, as 410 Gone (owner item 5, alpha.27 N13), and loads or runs nothing.
   */
  it('answers an old announcements poster’s link with one line saying they are gone, as 410 Gone (N13)', async () => {
    const { port, host } = await start();
    // The whole page, byte for byte: the owner's one line, once, and nothing a page could run, load or follow.
    const page =
      '<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>Drashti</title>\n<p>Announcements from phones are no longer part of Drashti.</p>\n';
    // HEAD first, without the line: no body to wait for, so a Content-Length too long or too short fails here at once.
    const head = await call(port, '/announce', { method: 'HEAD' });
    expect(head.status).toBe(410);
    expect(head.headers['content-length']).toBe(String(Buffer.byteLength(page)));
    expect(head.body).toBe('');
    for (const path of ['/announce', '/announce.html', '/announce?from=an-old-poster']) {
      const gone = await call(port, path, { headers: { Accept: 'text/html' } });
      expect(gone.status, path).toBe(410);
      expect(gone.headers['content-type'], path).toBe('text/html; charset=utf-8');
      expect(gone.headers['content-length'], path).toBe(String(Buffer.byteLength(page)));
      expect(gone.headers['cache-control'], path).toBe('no-store');
      expect(gone.headers['x-content-type-options'], path).toBe('nosniff');
      expect(gone.headers['x-frame-options'], path).toBe('DENY');
      expect(gone.headers['content-security-policy'], path).toBe(
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );
      expect(gone.body, path).toBe(page);
    }
    // Any other method is refused, as for any page.
    expect((await call(port, '/announce', { method: 'POST' })).status).toBe(405);
    // Only those two paths: nothing beside them is answered.
    for (const path of ['/announce/', '/announce.js', '/announcements', '/Announce'])
      expect((await call(port, path)).status, path).toBe(404);
    expect(host.requests).toEqual([]);
  });

  it('serves the pages, and nothing by a path that escapes', async () => {
    const { port } = await start();
    const page = await call(port, '/remote');
    expect(page.status).toBe(200);
    expect(page.headers['content-security-policy']).toContain(`connect-src 'self' ws://127.0.0.1:${port}`);
    expect(page.headers['x-frame-options']).toBe('DENY');
    expect((await call(port, '/assets/remote-abc.js')).headers['cache-control']).toContain('immutable');
    expect((await call(port, '/')).body).toContain('pair');
    for (const path of [
      '/../drashti.sqlite',
      '/assets/../../drashti.sqlite',
      '/assets/%2e%2e/%2e%2e/drashti.sqlite',
      '/assets/..%2f..%2fdrashti.sqlite',
      '/%2e%2e/drashti.sqlite',
    ]) {
      const r = await call(port, path);
      expect(r.status, path).toBe(400);
      expect(r.body).not.toContain('the library');
    }
    expect((await call(port, '/drashti.sqlite')).status).toBe(404);
    expect((await call(port, '/index.html')).status).toBe(404);
  });

  describe('the files of its pages, several tablets behind one address (alpha.31)', () => {
    const web = Array.from({ length: 120 }, (_, i) => `/assets/placeholder-${String(i)}.js`);
    /** A tablet's browser: six connections, kept. */
    const browser = () => new Agent({ keepAlive: true, maxSockets: 6 });
    const withFiles = async (big = '') => {
      const made = await start();
      writeFileSync(join(dir, 'web', 'assets/placeholder-big.js'), big);
      for (const file of web) writeFileSync(join(dir, 'web', file), 'export {}');
      await made.server.stop();
      const again = await made.server.start({
        port: 0,
        bind: '127.0.0.1',
        webDir: join(dir, 'web'),
        ffmpeg: null,
        previewDir: join(dir, 'previews'),
        localName: null,
      });
      if (!again.ok) throw new Error(again.message);
      return again.port;
    };
    /** How many of these are answered 429, asked for all at once by one browser. */
    const tooMany = async (port: number, paths: readonly string[], agent: Agent) => {
      const answers = await Promise.all(paths.map((path) => call(port, path, { agent })));
      return answers.filter((r) => r.status === 429).length;
    };

    it('five open a page of 120 files in the same moment: every file comes', async () => {
      const port = await withFiles();
      const tablets = Array.from({ length: 5 }, browser);
      try {
        const refused = await Promise.all(tablets.map((agent) => tooMany(port, web, agent)));
        expect(refused, 'files refused, for each tablet').toEqual([0, 0, 0, 0, 0]);
      } finally {
        for (const agent of tablets) agent.destroy();
      }
    });

    it('somebody asking for what is not there is refused as before, and takes no page’s files with it', async () => {
      const port = await withFiles();
      const agent = browser();
      try {
        const nothing = Array.from({ length: 600 }, (_, i) => `/placeholder-${String(i)}`);
        expect(await tooMany(port, nothing, agent)).toBeGreaterThan(0);
        expect(await tooMany(port, web, agent)).toBe(0);
      } finally {
        agent.destroy();
      }
    });

    it('have an end too: past it a file is refused, and only the files', async () => {
      const port = await withFiles();
      vi.spyOn(Reflect.get(server ?? {}, 'pageFiles') as RateLimiter, 'take').mockReturnValue(false);
      expect((await call(port, '/remote')).status).toBe(429);
      expect((await call(port, '/assets/placeholder-0.js')).status).toBe(429);
      expect((await call(port, '/placeholder')).status).toBe(404);
      expect((await call(port, '/api/v1/me', { headers: bearer(STAGE_TOKEN) })).status).toBe(200);
    });

    it('somebody who asks for hundreds and reads none holds no more than its own connections may, and gives them back', async () => {
      const port = await withFiles('x'.repeat(4 * 1024 ** 2));
      const big = '/assets/placeholder-big.js';
      const open = Reflect.get(server ?? {}, 'sentFiles') as Map<unknown, unknown>;
      const asked = vi.spyOn(Reflect.get(server ?? {}, 'pageFiles') as RateLimiter, 'take');
      const socket = connect(port, '127.0.0.1').pause();
      const agent = browser();
      try {
        socket.write(`GET ${big} HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\n\r\n`.repeat(400));
        await vi.waitFor(() => {
          expect(asked).toHaveBeenCalledTimes(400);
        });
        expect(open.size, 'files held open').toBe(SOCKET_LIMITS.perAddress);
        expect((await call(port, '/assets/placeholder-1.js')).status, 'one more from its address').toBe(503);
        // Every other phone's files come: this one is as if from another address in the hall.
        (Reflect.get(server ?? {}, 'server') as Server).once('connection', (other: Socket) => {
          Object.defineProperty(other, 'remoteAddress', { value: '192.168.7.7' });
        });
        expect((await call(port, '/assets/placeholder-1.js', { agent })).status, 'another phone').toBe(200);
      } finally {
        agent.destroy();
        socket.destroy();
      }
      await vi.waitFor(() => {
        expect(open.size, 'files still open once they had gone').toBe(0);
      });
      expect((await call(port, '/assets/placeholder-1.js')).status).toBe(200);
    });
  });

  it('refuses a foreign Host, a foreign Origin, and addresses outside the local network', async () => {
    const { port } = await start();
    expect((await call(port, '/remote', { headers: { Host: `attacker.example:${port}` } })).status).toBe(421);
    expect((await call(port, '/remote', { headers: { Host: '127.0.0.1:1' } })).status).toBe(421);
    expect(
      (
        await call(port, '/api/v1/me', {
          headers: { ...bearer(REMOTE_TOKEN), Origin: 'http://attacker.example' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(port, '/api/v1/me', {
          headers: { ...bearer(REMOTE_TOKEN), Origin: `http://127.0.0.1:${port}` },
        })
      ).status,
    ).toBe(200);
    await expect(feed(port, { Origin: 'http://attacker.example' })).rejects.toThrow(/403/u);
    await expect(feed(port, { Host: `attacker.example:${port}` })).rejects.toThrow(/421/u);
    await server?.stop();
    const outside = await start({ refuseLoopback: true });
    const refused = await call(outside.port, '/remote');
    expect(refused.status).toBe(403);
    expect(refused.body).toContain('Only devices on this local network');
    await expect(feed(outside.port)).rejects.toThrow(/403/u);
  });

  it('answers at this computer’s new address the moment it moves to another network (the owner, 11 Dec)', async () => {
    const { port, host } = await start();
    // Placeholder addresses (never this computer's real ones): the home Wi-Fi, then a phone's hotspot.
    let addresses = ['192.168.77.20'];
    host.interfaces = () => addresses;
    expect((await call(port, '/remote', { headers: { Host: `192.168.77.20:${port}` } })).status).toBe(200);
    addresses = ['172.20.10.9'];
    // A moment later, not after the names' 5 s: the code redrawn at the new address may be scanned straight away.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect((await call(port, '/remote', { headers: { Host: `172.20.10.9:${port}` } })).status).toBe(200);
    // Still only this computer's own addresses: another one on that network is refused, as before.
    expect((await call(port, '/remote', { headers: { Host: `172.20.10.1:${port}` } })).status).toBe(421);
    expect((await call(port, '/remote', { headers: { Host: `attacker.example:${port}` } })).status).toBe(421);
  });

  it('answers at the new address too when the clock is put right, an hour back, as it joins that network (alpha.31)', async () => {
    const { port, host } = await start();
    let addresses = ['192.168.77.20'];
    host.interfaces = () => addresses;
    expect((await call(port, '/remote', { headers: { Host: `192.168.77.20:${port}` } })).status).toBe(200);
    addresses = ['172.20.10.9'];
    const clock = vi.spyOn(Date, 'now');
    try {
      const right = Date.now() - 3_600_000;
      clock.mockImplementation(() => right);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect((await call(port, '/remote', { headers: { Host: `172.20.10.9:${port}` } })).status).toBe(200);
    } finally {
      clock.mockRestore();
    }
  });

  it('needs a token for anything with data, and lets each kind of device do only its own things; never a phone the library’s pages or its search (QA23-PHONE-1)', async () => {
    const { port, host } = await start();
    const none = await call(port, '/api/v1/me');
    expect(none.status).toBe(401);
    expect(none.headers['www-authenticate']).toBe('Bearer');
    expect(
      (await call(port, '/api/v1/me', { headers: bearer('test-made-up-wrong-token-000000000') })).status,
    ).toBe(401);
    expect(JSON.parse((await call(port, '/api/v1/me', { headers: bearer(STAGE_TOKEN) })).body)).toMatchObject(
      {
        device: { kind: 'stage', name: 'Placeholder tablet' },
      },
    );
    // Stage watches; it cannot run the show or read playlists.
    expect(
      (await call(port, '/api/v1/trigger/next', { method: 'POST', headers: bearer(STAGE_TOKEN) })).status,
    ).toBe(403);
    expect((await call(port, '/api/v1/playlists', { headers: bearer(STAGE_TOKEN) })).status).toBe(403);
    // The remote's request reaches the main process as an op with its arguments.
    const next = await call(port, '/api/v1/trigger/next', { method: 'POST', headers: bearer(REMOTE_TOKEN) });
    expect(next.status).toBe(200);
    // With the address it came from.
    expect(host.requests.at(-1)).toEqual({
      deviceId: 'd-remote',
      op: 'command',
      args: { type: 'next' },
      address: '127.0.0.1',
    });
    await call(port, '/api/v1/trigger/slide', {
      method: 'POST',
      headers: { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' },
      body: JSON.stringify({ presentationId: 'p1', slideIndex: 2, type: 'clearAll' }),
    });
    expect(host.requests.at(-1)?.args).toEqual({ presentationId: 'p1', slideIndex: 2, type: 'goLive' });
    expect((await call(port, '/api/v1/trigger/next', { headers: bearer(REMOTE_TOKEN) })).status).toBe(405);
    expect((await call(port, '/api/v1/nothing', { headers: bearer(REMOTE_TOKEN) })).status).toBe(404);
    expect(
      (await call(port, '/api/v1/timers/..%2f/start', { method: 'POST', headers: bearer(REMOTE_TOKEN) }))
        .status,
    ).toBe(400);
    // A Shastra passage plays like a presentation: its id (with "/" and "#") comes percent-encoded.
    const passage = 'shastra:pg/ppr#14-16';
    expect(
      (
        await call(port, `/api/v1/presentations/${encodeURIComponent(passage)}`, {
          headers: bearer(REMOTE_TOKEN),
        })
      ).status,
    ).toBe(200);
    expect(host.requests.at(-1)).toMatchObject({ op: 'presentation', args: { presentationId: passage } });
    // Only a passage's own shape, and never a dot segment.
    expect(
      (
        await call(port, `/api/v1/presentations/${encodeURIComponent('shastra:x/../y#1')}`, {
          headers: bearer(REMOTE_TOKEN),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(port, `/api/v1/presentations/${encodeURIComponent('shastra:x y#1')}`, {
          headers: bearer(REMOTE_TOKEN),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(port, `/api/v1/timers/${encodeURIComponent('shastra:pg#1')}/start`, {
          method: 'POST',
          headers: bearer(REMOTE_TOKEN),
        })
      ).status,
    ).toBe(404);
    // A phone (QA23-PHONE-1, the owner's Q2: the playlist only): neither the library's pages nor its search, in the
    // phone rule's words, the main process never asked.
    const askedBefore = host.requests.length;
    for (const path of ['/api/v1/presentations?offset=100&limit=50', '/api/v1/search?q=placeholder%20words'])
      phoneRefused(await call(port, path, { headers: bearer(REMOTE_TOKEN) }), PHONE_REFUSAL.library, path);
    expect(host.requests).toHaveLength(askedBefore);
    // With the rule aside, as the presenter's remote had them (Session 18): a page at a time, and searched, by query
    // string.
    ruleAside.on = true;
    expect(
      (await call(port, '/api/v1/presentations?offset=100&limit=50', { headers: bearer(REMOTE_TOKEN) }))
        .status,
    ).toBe(200);
    expect(host.requests.at(-1)).toMatchObject({
      op: 'presentations',
      args: { offset: '100', limit: '50' },
    });
    expect(
      (await call(port, '/api/v1/search?q=placeholder%20words', { headers: bearer(REMOTE_TOKEN) })).status,
    ).toBe(200);
    expect(host.requests.at(-1)).toMatchObject({ op: 'search', args: { query: 'placeholder words' } });
    ruleAside.on = false;
    expect((await call(port, '/api/v1/search?q=x', { headers: bearer(STAGE_TOKEN) })).status).toBe(403);
    expect(
      (await call(port, '/api/v1/presentations', { method: 'POST', headers: bearer(REMOTE_TOKEN) })).status,
    ).toBe(405);
    const big = await call(port, '/api/v1/trigger/next', {
      method: 'POST',
      headers: { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(20_000) }),
    });
    expect(big.status).toBe(413);
  });

  // Session 51 (S4-4): a tablet's stage display draws the audience picture box from the same small previews as a
  // remote's live picture, under the same rules (a paired device's token, a media id).
  it('takes the time bar’s move, Pause and Play from a remote as the engine’s commands, and none from a stage display (Session 54)', async () => {
    const { port, host } = await start();
    const send = (path: string, token: string, body: unknown) =>
      call(port, path, {
        method: 'POST',
        headers: { ...bearer(token), 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const playing = { layer: 'slide', mediaId: 'placeholder-video' };
    // Its own words only: a body naming another command is still a move.
    expect(
      (await send('/api/v1/playing/move', REMOTE_TOKEN, { playing, toMs: 61_500, type: 'clearAll' })).status,
    ).toBe(200);
    expect(host.requests.at(-1)?.args).toEqual({ type: 'moveTo', playing, toMs: 61_500 });
    await send('/api/v1/playing/pause', REMOTE_TOKEN, { playing });
    expect(host.requests.at(-1)?.args).toEqual({ type: 'pausePlaying', playing });
    await send('/api/v1/playing/play', REMOTE_TOKEN, { playing });
    expect(host.requests.at(-1)?.args).toEqual({ type: 'resumePlaying', playing });
    const asked = host.requests.length;
    expect((await send('/api/v1/playing/pause', STAGE_TOKEN, { playing })).status).toBe(403);
    expect(host.requests).toHaveLength(asked);
  });

  it('gives a stage display the same small previews as a remote, and a stranger none', async () => {
    const { port } = await start();
    const preview = (headers: Record<string, string>) =>
      call(port, '/api/v1/media/placeholder-media/preview', { headers });
    // The stand-in main process knows no media: past the device's kind, there is no such item.
    for (const token of [REMOTE_TOKEN, STAGE_TOKEN]) {
      const answer = await preview(bearer(token));
      expect(answer.status, token).toBe(404);
      expect(answer.body).toContain('There is no such media item.');
    }
    expect((await preview({})).status).toBe(401);
  });

  it('pairs with the right code, and refuses an address after five wrong ones', async () => {
    const { port } = await start();
    const pair = (code: string) =>
      call(port, '/api/v1/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
    const ok = await pair('123 456');
    expect(ok.status).toBe(200);
    const token = (JSON.parse(ok.body) as { token: string }).token;
    expect((await call(port, '/api/v1/me', { headers: bearer(token) })).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await pair('000000')).status).toBe(403);
    // The sixth try in the minute is refused, even with the right code.
    expect((await pair('123456')).status).toBe(429);
  });

  // On Windows no answer waits for the engine's word of a clock that was set (clock-answers.ts): both ways are walked.
  it.each(['darwin', 'win32'] as const)(
    'sends the whole state, then each change; answers the clock; cuts off a removed device at once (%s)',
    async (system) => {
      const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue(system);
      const { port, server: s, host } = await start();
      platform.mockRestore();
      s.engine(snapshot(5));
      const { ws, messages } = await feed(port);
      ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
      await until(() => messages.some((m) => m.type === 'engine'));
      expect(messages[0]).toEqual({ type: 'welcome', device: { name: 'Placeholder phone', kind: 'remote' } });
      expect(messages[1]).toMatchObject({ type: 'engine', message: { kind: 'snapshot', rev: 5 } });
      await until(() => host.connectedNow.includes('d-remote'));
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: 5,
        rev: 6,
        ops: [{ path: ['blackout'], value: true }],
        sentAt: Date.now(),
      });
      await until(() => messages.length === 3);
      expect(messages[2]).toMatchObject({ type: 'engine', message: { kind: 'patch', rev: 6 } });
      // The engine's word of the time alone, at no new revision: sent on too, and not taken for one missed.
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: 6,
        rev: 6,
        ops: [],
        sentAt: Date.now(),
      });
      await until(() => messages.length === 4);
      expect(messages[3]).toMatchObject({ type: 'engine', message: { kind: 'patch', rev: 6, ops: [] } });
      expect(host.resyncs).toBe(0);
      // A patch that does not follow on asks the main process for a fresh snapshot.
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: 9,
        rev: 10,
        ops: [],
        sentAt: Date.now(),
      });
      expect(host.resyncs).toBe(1);
      const t0 = Date.now();
      ws.send(JSON.stringify({ type: 'clock', t0 }));
      await until(() => messages.some((m) => m.type === 'clock'));
      const clock = messages.find((m) => m.type === 'clock');
      expect(clock).toMatchObject({ type: 'clock', t0 });
      expect(Math.abs((clock?.type === 'clock' ? clock.server : 0) - Date.now())).toBeLessThan(1000);
      expect(clock).not.toHaveProperty('clockSet');
      // How far Drashti's clock has been set goes with the change, the clock's answer and a whole copy (alpha.31).
      messages.length = 0;
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: 6,
        rev: 7,
        ops: [],
        sentAt: Date.now(),
        clockSet: -3_600_000,
      });
      ws.send(JSON.stringify({ type: 'clock', t0 }));
      ws.send(JSON.stringify({ type: 'resync' }));
      await until(() => messages.length === 3);
      expect(messages).toMatchObject([
        { type: 'engine', message: { kind: 'patch', clockSet: -3_600_000 } },
        { type: 'clock', t0, clockSet: -3_600_000 },
        { type: 'engine', message: { kind: 'snapshot', rev: 7, clockSet: -3_600_000 } },
      ]);
      // Two clocks that drifted 1.2 s apart over quiet hours: no figure of the worker's own (the reader's find). One that
      // was set: the engine's word of it goes first, and the answer has its figure.
      const real = Date.now.bind(Date);
      let ahead = 1200;
      const now = vi.spyOn(Date, 'now').mockImplementation(() => real() + ahead);
      try {
        messages.length = 0;
        ws.send(JSON.stringify({ type: 'clock', t0: 1 }));
        await until(() => messages.length === 1);
        expect(messages[0]).toMatchObject({ type: 'clock', t0: 1, clockSet: -3_600_000 });
        ahead += 7_200_000;
        ws.send(JSON.stringify({ type: 'clock', t0: 2 }));
        if (system === 'win32') {
          // Told at once, and the engine's time still: nothing of what this worker alone has seen.
          await until(() => messages.length === 2);
          const [told] = messages.splice(1);
          expect(told).toMatchObject({ type: 'clock', t0: 2, clockSet: -3_600_000 });
          expect(Math.abs((told?.type === 'clock' ? told.server : 0) - real())).toBeLessThan(500);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 50));
          expect(messages).toHaveLength(1);
        }
        s.engine({
          kind: 'patch',
          version: ENGINE_STATE_VERSION,
          baseRev: 7,
          rev: 8,
          ops: [],
          sentAt: Date.now(),
          clockSet: 3_600_000,
        });
        if (system === 'win32') ws.send(JSON.stringify({ type: 'clock', t0: 2 }));
        await until(() => messages.length === 3);
        expect(messages.slice(1)).toMatchObject([
          { type: 'engine', message: { kind: 'patch', clockSet: 3_600_000 } },
          { type: 'clock', t0: 2, clockSet: 3_600_000 },
        ]);
        const last = messages.at(-1);
        expect(Math.abs((last?.type === 'clock' ? last.server : 0) - Date.now())).toBeLessThan(500);
      } finally {
        now.mockRestore();
      }
      const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
      s.setDevices(devices.filter((d) => d.id !== 'd-remote'));
      expect(await closed).toBe(4000);
      expect(messages.at(-1)).toEqual({ type: 'bye', reason: 'revoked' });
      await until(() => host.connectedNow.length === 0);
    },
  );

  it('tells a phone which presentations changed when Drashti names them, and nothing named otherwise (QA24-PHONE-C)', async () => {
    const { port, server: s } = await start();
    s.engine(snapshot(5));
    const { ws, messages } = await feed(port);
    ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
    await until(() => messages.some((m) => m.type === 'engine'));
    s.hint('presentations', ['p-one', 'p-two']);
    s.hint('presentations');
    s.hint('playlists');
    await until(() => messages.filter((m) => m.type === 'changed').length === 3);
    expect(messages.filter((m) => m.type === 'changed')).toEqual([
      { type: 'changed', what: 'presentations', ids: ['p-one', 'p-two'] },
      { type: 'changed', what: 'presentations' },
      { type: 'changed', what: 'playlists' },
    ]);
    ws.close();
  });

  it('sends a compatible lower third to a phone tab left open from alpha.17', async () => {
    const { port, server: s } = await start();
    const lowerThird = lowerThirdSchema.parse({
      ...NEW_LOWER_THIRD,
      id: 'placeholder-third',
      lines: ['Placeholder speaker', 'Placeholder title'],
      look: { ...NEW_LOWER_THIRD.look, style: 'ribbon', accent: '#446688', motion: 'streaks' },
      outAnimation: 'slide-left-steady',
      seconds: 15,
    });
    expect(alpha17LowerThirdSchema.safeParse(lowerThird).success).toBe(false);
    const active = { ...lowerThird, shownAt: 1000 };
    const initial = initialEngineState();
    const showing = { ...initial, layers: { ...initial.layers, lowerThird: active } };
    const offAt = 2000;
    const hiding = { ...initial, lowerThirdOff: { layer: active, at: offAt } };

    s.engine({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 5, state: showing, sentAt: 1100 });
    const [oldTab, currentTab] = await Promise.all([feed(port), feed(port)]);
    oldTab.ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
    currentTab.ws.send(
      JSON.stringify({ type: 'hello', token: REMOTE_TOKEN, lowerThirdMotions: PHONE_LOWER_THIRD_MOTIONS }),
    );

    const tabs = [
      { ...oldTab, mirror: new EngineMirror(), schema: alpha17LowerThirdSchema, motion: 'line' },
      { ...currentTab, mirror: new EngineMirror(), schema: lowerThirdSchema, motion: 'streaks' },
    ];
    const expectLayer = async (index: number, kind: EngineMessage['kind'], leaving = false) => {
      for (const tab of tabs) {
        await until(() => tab.messages.length > index);
        const envelope = tab.messages[index];
        if (envelope?.type !== 'engine') throw new Error('Expected an engine message');
        expect(envelope.message.kind).toBe(kind);
        expect(tab.mirror.apply(envelope.message)).toBe('applied');
        const state = tab.mirror.state;
        const layer = leaving ? state?.lowerThirdOff?.layer : state?.layers.lowerThird;
        if (!layer) throw new Error('Expected a lower third');
        const { shownAt, ...third } = layer;
        expect(third, kind).toEqual({ ...lowerThird, look: { ...lowerThird.look, motion: tab.motion } });
        expect(tab.schema.safeParse(third).success, kind).toBe(true);
        expect(shownAt).toBe(active.shownAt);
        expect(state?.lowerThirdOff?.at ?? null).toBe(leaving ? offAt : null);
        if (leaving) expect(state?.layers.lowerThird).toBeNull();
      }
    };
    const patch = (baseRev: number, from: EngineState, to: EngineState) =>
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev,
        rev: baseRev + 1,
        ops: diffState(from, to),
        sentAt: offAt,
      });

    await expectLayer(1, 'snapshot');
    patch(5, showing, hiding);
    await expectLayer(2, 'patch', true);
    for (const tab of tabs) tab.ws.send(JSON.stringify({ type: 'resync' }));
    await expectLayer(3, 'snapshot', true);
    patch(6, hiding, showing);
    await expectLayer(4, 'patch');
    for (const tab of tabs) tab.ws.close();
  });

  // Independent review of 1676e1f8b (15 Dec 2026): an alpha.18 to alpha.28 page (its hello says 'alpha.18') draws no
  // style it lacks and throws on one, blanking the page. It is sent an alpha.29 template as the plain box and the
  // whole-box Fade; a current page is sent the template as it is.
  it('sends an alpha.29 template to a page left open from alpha.18 to alpha.28 as a plain box and the Fade', async () => {
    const { port, server: s } = await start();
    const design = TEMPLATE_DESIGNS_29[40];
    if (!design) throw new Error('Expected a template');
    const lowerThird = lowerThirdSchema.parse({ ...design.template.input, id: 'placeholder-template' });
    const active = { ...lowerThird, shownAt: 1000 };
    const initial = initialEngineState();
    const showing = { ...initial, layers: { ...initial.layers, lowerThird: active } };
    const hiding = { ...initial, lowerThirdOff: { layer: active, at: 2000 } };
    s.engine({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 5, state: showing, sentAt: 1100 });
    const [olderTab, currentTab] = await Promise.all([feed(port), feed(port)]);
    olderTab.ws.send(
      JSON.stringify({
        type: 'hello',
        token: REMOTE_TOKEN,
        lowerThirdMotions: ALPHA18_PHONE_LOWER_THIRD_MOTIONS,
      }),
    );
    currentTab.ws.send(
      JSON.stringify({ type: 'hello', token: REMOTE_TOKEN, lowerThirdMotions: PHONE_LOWER_THIRD_MOTIONS }),
    );
    const older = { ...lowerThird, animation: 'fade-steady', look: { ...lowerThird.look, style: 'box' } };
    const tabs = [
      { ...olderTab, mirror: new EngineMirror(), expected: older },
      { ...currentTab, mirror: new EngineMirror(), expected: lowerThird },
    ];
    const expectLayer = async (index: number, leaving: boolean) => {
      for (const tab of tabs) {
        await until(() => tab.messages.length > index);
        const envelope = tab.messages[index];
        if (envelope?.type !== 'engine') throw new Error('Expected an engine message');
        expect(tab.mirror.apply(envelope.message)).toBe('applied');
        const layer = leaving ? tab.mirror.state?.lowerThirdOff?.layer : tab.mirror.state?.layers.lowerThird;
        if (!layer) throw new Error('Expected a lower third');
        const { shownAt, ...third } = layer;
        expect(third).toEqual(tab.expected);
        expect(shownAt).toBe(active.shownAt);
      }
    };
    await expectLayer(1, false);
    s.engine({
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev: 5,
      rev: 6,
      ops: diffState(showing, hiding),
      sentAt: 2000,
    });
    await expectLayer(2, true);
    for (const tab of tabs) tab.ws.close();
  });

  // Session 53: each run of the engine (Drashti started again after a crash or an update) counts its revisions from
  // 0 again. To a phone's or tablet's page left open over the restart, a snapshot that did not say its run was old
  // news: the page kept the last run's picture, and its Next, sent with the last run's revision, did nothing.
  it('says which run of the engine each snapshot is from: a page left open over a restart follows the new run', async () => {
    const { port, server: s, host } = await start();
    const run = (rev: number, session: string, blackout: boolean): EngineSnapshotMessage => ({
      kind: 'snapshot',
      version: ENGINE_STATE_VERSION,
      rev,
      state: { ...initialEngineState(), blackout },
      sentAt: Date.now(),
      session,
    });
    // The page's copy, as a phone keeps it (web/feed.ts, engine/engine-store.ts).
    const page = new EngineMirror();
    const follow = async () => {
      const f = await feed(port);
      f.ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
      await until(() => f.messages.some((m) => m.type === 'engine'));
      const first = f.messages.find((m) => m.type === 'engine');
      return { ...f, first, result: first?.type === 'engine' ? page.apply(first.message) : null };
    };
    s.engine(run(57, 'run-1', false));
    const before = await follow();
    expect(before.result).toBe('applied');
    before.ws.close();
    // Drashti starts again: the new run's state, a few revisions in; the page connects again by itself.
    s.engine(run(3, 'run-2', true));
    const after = await follow();
    expect(after.result).toBe('applied');
    expect({ rev: page.rev, session: page.session, blackout: page.state?.blackout }).toEqual({
      rev: 3,
      session: 'run-2',
      blackout: true,
    });
    expect(before.first).toMatchObject({ message: { kind: 'snapshot', rev: 57, session: 'run-1' } });
    expect(after.first).toMatchObject({ message: { kind: 'snapshot', rev: 3, session: 'run-2' } });
    // The whole state asked for again (a revision went missing) says its run too, and so does the API's state.
    after.ws.send(JSON.stringify({ type: 'resync' }));
    await until(() => after.messages.filter((m) => m.type === 'engine').length === 2);
    expect(after.messages.filter((m) => m.type === 'engine').at(-1)).toMatchObject({
      message: { kind: 'snapshot', rev: 3, session: 'run-2' },
    });
    const state = await call(port, '/api/v1/state', { headers: bearer(STAGE_TOKEN) });
    expect(JSON.parse(state.body)).toMatchObject({ ok: true, rev: 3, session: 'run-2' });
    // A phone's Next says the run it saw with the revision: both reach the main process.
    await call(port, '/api/v1/trigger/next', {
      method: 'POST',
      headers: { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: 3, session: 'run-2' }),
    });
    expect(host.requests.at(-1)?.args).toEqual({ type: 'next', rev: 3, session: 'run-2' });
    // So do its other presses (alpha.31): one that comes late over a broken Wi-Fi is told from one made now.
    for (const [path, args] of [
      ['trigger/back', { type: 'back' }],
      ['trigger/previous', { type: 'previous' }],
      ['clear/slide', { type: 'clearLayer', layer: 'slide' }],
      ['trigger/item', { type: 'playItem', playlistId: 'l1', itemId: 'i1' }],
    ] as const) {
      await call(port, `/api/v1/${path}`, {
        method: 'POST',
        headers: { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 3, session: 'run-2', ...('itemId' in args ? args : {}) }),
      });
      expect(host.requests.at(-1)?.args, path).toEqual({ ...args, rev: 3, session: 'run-2' });
    }
    after.ws.close();
  });

  it('closes a feed that does not say hello with a token, and one from a device that may not watch', async () => {
    const { port, server: network } = await start();
    const bad = await feed(port);
    bad.ws.send(JSON.stringify({ type: 'hello', token: 'test-made-up-wrong-token-000000000' }));
    await until(() => bad.messages.some((m) => m.type === 'bye'));
    expect(bad.messages.at(-1)).toEqual({ type: 'bye', reason: 'unauthorized' });
    // A device of a kind Drashti no longer has (an alpha.25 Announcements phone; Drashti never loads one since
    // migration 95, devices.ts) is not let watch, should one ever reach the server.
    const oldToken = 'test-made-up-old-kind-token-000000000';
    network.addDevice({
      id: 'd-old-kind',
      name: 'Placeholder old phone',
      kind: 'announcements' as DeviceAuth['kind'],
      tokenHash: hashToken(oldToken),
    });
    const old = await feed(port);
    old.ws.send(JSON.stringify({ type: 'hello', token: oldToken }));
    await until(() => old.messages.some((m) => m.type === 'bye'));
    expect(old.messages.at(-1)).toEqual({ type: 'bye', reason: 'not-allowed' });
  });
});

it('refuses a phone a playlist’s Undo and a new playlist before their bodies are read (QA23-PHONE-1); with the rule aside, fits a thousand playlist IDs in one paired Undo request under its own body limit', async () => {
  const { host, port } = await start();
  const ids = Array.from(
    { length: 1000 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  );
  const body = JSON.stringify({ ids });
  const headers = { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' };
  expect(Buffer.byteLength(body)).toBeGreaterThan(16 * 1024);
  // A phone: the library's changes are the computer's; a body over any limit is never read (403, not 413).
  for (const path of ['/api/v1/playlists/restore', '/api/v1/playlists/new'])
    phoneRefused(await call(port, path, { method: 'POST', headers, body }), PHONE_REFUSAL.computer, path);
  expect(host.requests).toEqual([]);
  ruleAside.on = true;
  const restore = await call(port, '/api/v1/playlists/restore', { method: 'POST', headers, body });
  expect(restore.status).toBe(200);
  const request = host.requests[0];
  expect(request?.op).toBe('playlist.restore');
  expect((request?.args as { ids?: string[] } | undefined)?.ids).toHaveLength(1000);
  expect((await call(port, '/api/v1/playlists/new', { method: 'POST', headers, body })).status).toBe(413);
  expect(
    (
      await call(port, '/api/v1/playlists/restore', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ids, note: 'x'.repeat(16_384) }),
      })
    ).status,
  ).toBe(413);
  expect(host.requests).toHaveLength(1);
});

describe('full quality for phones and tablets (Session 54, D1 and D2)', () => {
  /** A PNG's headers saying this size, as a stand-in picture in the media folder. */
  function pictureFile(width: number, height: number): string {
    const b = Buffer.alloc(64);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'latin1');
    b.writeUInt32BE(width, 16);
    b.writeUInt32BE(height, 20);
    b[24] = 8;
    b[25] = 2;
    const file = join(dir, 'placeholder-picture.png');
    writeFileSync(file, b);
    return file;
  }

  const CLIP = 'Placeholder clip bytes. '.repeat(40);

  /** The server, its stand-in main process knowing a picture and a video by these ids. */
  async function withMedia() {
    const started = await start();
    const picture = pictureFile(640, 360);
    const video = join(dir, 'placeholder-clip.mp4');
    writeFileSync(video, CLIP);
    started.host.mediaSource = (mediaId) =>
      Promise.resolve(
        mediaId === 'm-picture'
          ? { path: picture, kind: 'image' as const }
          : mediaId === 'm-video'
            ? { path: video, kind: 'video' as const }
            : null,
      );
    return started;
  }

  it('gives a Remote and a Stage device a picture at the width asked, up to the file itself, and others none', async () => {
    const { port } = await withMedia();
    const picture = (width: string, headers: Record<string, string>) =>
      call(port, `/api/v1/media/m-picture/picture?width=${width}`, { headers });
    for (const token of [REMOTE_TOKEN, STAGE_TOKEN]) {
      // Asked wider than it is (640): the file itself, never made bigger.
      const whole = await picture('1280', bearer(token));
      expect(whole.status, token).toBe(200);
      expect(whole.headers['content-type']).toBe('image/png');
      expect(whole.headers['content-length']).toBe('64');
      expect(whole.headers['x-content-type-options']).toBe('nosniff');
      // Asked smaller: FFmpeg would make it (the tests have none), so not yet; never the 320 preview instead.
      const smaller = await picture('320', bearer(token));
      expect(smaller.status).toBe(503);
      expect(JSON.parse(smaller.body)).toEqual({
        ok: false,
        message: 'That picture is not ready yet: try again in a moment.',
      });
    }
    expect((await picture('1280', {})).status).toBe(401);
    expect(
      (await call(port, '/api/v1/media/m-nothing/picture?width=640', { headers: bearer(REMOTE_TOKEN) }))
        .status,
    ).toBe(404);
    expect(
      (await call(port, '/api/v1/media/..%2Fm-picture/picture', { headers: bearer(REMOTE_TOKEN) })).status,
    ).toBe(400);
  });

  it('refuses a Remote a video’s own file and its link in the phone rule’s words (QA23-PHONE-1); with the rule aside, streams it to a Remote in pieces, by its token or a link made for it, and to no other kind', async () => {
    const { port, host } = await withMedia();
    for (const path of ['/api/v1/media/m-video/original', '/api/v1/media/m-video/link'])
      phoneRefused(
        await call(port, path, { headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-10' } }),
        PHONE_REFUSAL.media,
        path,
      );
    expect(host.requests).toEqual([]);
    ruleAside.on = true;
    const piece = await call(port, '/api/v1/media/m-video/original', {
      headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-10' },
    });
    expect(piece.status).toBe(206);
    expect(piece.body).toBe(CLIP.slice(0, 11));
    expect(piece.headers['content-range']).toBe(`bytes 0-10/${String(CLIP.length)}`);
    expect(piece.headers['content-type']).toBe('video/mp4');
    expect((await call(port, '/api/v1/media/m-video/original', { headers: bearer(REMOTE_TOKEN) })).body).toBe(
      CLIP,
    );
    // A Stage device draws pictures only.
    expect(
      (await call(port, '/api/v1/media/m-video/original', { headers: bearer(STAGE_TOKEN) })).status,
    ).toBe(403);
    expect((await call(port, '/api/v1/media/m-video/link', { headers: bearer(STAGE_TOKEN) })).status).toBe(
      403,
    );
    // A <video> cannot send the token: the link, made for this device and this file, plays without it.
    const made = await call(port, '/api/v1/media/m-video/link', { headers: bearer(REMOTE_TOKEN) });
    expect(made.status).toBe(200);
    const { url, until } = JSON.parse(made.body) as { url: string; until: string };
    expect(url).toMatch(/^\/api\/v1\/media\/m-video\/original\?link=d-remote\.[0-9a-z]+\.[A-Za-z0-9_-]+$/u);
    expect(Date.parse(until)).toBeGreaterThan(0);
    const played = await call(port, url, { headers: { Range: `bytes=${String(CLIP.length - 4)}-` } });
    expect(played.status).toBe(206);
    expect(played.body).toBe(CLIP.slice(-4));
    // Never for a media item there is none of.
    expect((await call(port, '/api/v1/media/m-nothing/link', { headers: bearer(REMOTE_TOKEN) })).status).toBe(
      404,
    );
  });

  it('refuses a Remote a link (QA23-PHONE-1), and one made with the rule aside once it is back; with the rule aside, refuses a link for another file, with a token beside it, made up, or once its device is removed', async () => {
    const { port, server: s } = await withMedia();
    phoneRefused(
      await call(port, '/api/v1/media/m-video/link', { headers: bearer(REMOTE_TOKEN) }),
      PHONE_REFUSAL.media,
      'link',
    );
    ruleAside.on = true;
    const made = await call(port, '/api/v1/media/m-video/link', { headers: bearer(REMOTE_TOKEN) });
    const { url } = JSON.parse(made.body) as { url: string };
    const ticket = url.split('link=')[1] ?? '';
    // The picture's address with the video's link; the picture link never made.
    expect((await call(port, `/api/v1/media/m-picture/original?link=${ticket}`)).status).toBe(401);
    // A link is for the original alone: never a picture, nor anything else.
    expect((await call(port, `/api/v1/media/m-video/picture?link=${ticket}`)).status).toBe(401);
    expect((await call(port, `/api/v1/state?link=${ticket}`)).status).toBe(401);
    // With a token it does not belong to, the token decides.
    expect((await call(port, url, { headers: bearer('test-made-up-wrong-token-000000000') })).status).toBe(
      401,
    );
    const [deviceId = '', at = '', signature = ''] = ticket.split('.');
    expect((await call(port, `/api/v1/media/m-video/original?link=d-stage.${at}.${signature}`)).status).toBe(
      401,
    );
    expect(
      (await call(port, `/api/v1/media/m-video/original?link=${deviceId}.${at}.x${signature}`)).status,
    ).toBe(401);
    // The device removed in Drashti: its links stop at once.
    expect((await call(port, url)).status).toBe(200);
    // The rule back: the link made while it was aside plays nothing, its token-less request a phone's too.
    ruleAside.on = false;
    phoneRefused(await call(port, url), PHONE_REFUSAL.media, 'a link made with the rule aside');
    ruleAside.on = true;
    s.setDevices(devices.filter((d) => d.id !== 'd-remote'));
    expect((await call(port, url)).status).toBe(401);
  });

  it('refuses a Remote a sound’s own file and its link, the main process never asked (QA23-PHONE-1); with the rule aside, streams it to a Remote only while a playlist shared with phones has it (D3)', async () => {
    const { port, host } = await withMedia();
    const TONE = 'Placeholder tone bytes. '.repeat(20);
    const tone = join(dir, 'placeholder-tone.wav');
    writeFileSync(tone, TONE);
    // The stand-in main process: the sound while its playlist is shared, nothing once it is not.
    let shared = true;
    const soundsAsked: string[] = [];
    host.sharedSound = (mediaId) => {
      soundsAsked.push(mediaId);
      return Promise.resolve(mediaId === 'm-sound' && shared ? tone : null);
    };
    for (const path of ['/api/v1/media/m-sound/original', '/api/v1/media/m-sound/link'])
      phoneRefused(
        await call(port, path, { headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-9' } }),
        PHONE_REFUSAL.media,
        path,
      );
    expect(soundsAsked).toEqual([]);
    ruleAside.on = true;
    const piece = await call(port, '/api/v1/media/m-sound/original', {
      headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-9' },
    });
    expect(piece.status).toBe(206);
    expect(piece.body).toBe(TONE.slice(0, 10));
    expect(piece.headers['content-type']).toBe('audio/wav');
    // An <audio> cannot send the token either: a link, as a video's.
    const made = await call(port, '/api/v1/media/m-sound/link', { headers: bearer(REMOTE_TOKEN) });
    expect(made.status).toBe(200);
    const { url } = JSON.parse(made.body) as { url: string };
    const rest = await call(port, url, { headers: { Range: 'bytes=10-' } });
    expect(rest.status).toBe(206);
    expect(rest.body).toBe(TONE.slice(10));
    // Never a Stage device's, and never a picture of it.
    expect(
      (await call(port, '/api/v1/media/m-sound/original', { headers: bearer(STAGE_TOKEN) })).status,
    ).toBe(403);
    expect(
      (await call(port, '/api/v1/media/m-sound/picture?width=640', { headers: bearer(REMOTE_TOKEN) })).status,
    ).toBe(404);
    // Stop Sharing: refused at once, by the token and by the link made while it was shared; no new link.
    shared = false;
    expect(
      (await call(port, '/api/v1/media/m-sound/original', { headers: bearer(REMOTE_TOKEN) })).status,
    ).toBe(404);
    expect((await call(port, url)).status).toBe(404);
    expect((await call(port, '/api/v1/media/m-sound/link', { headers: bearer(REMOTE_TOKEN) })).status).toBe(
      404,
    );
  });

  it('puts a phone’s zoom on the screens, and the screens back to whole, as a Remote’s commands (D2)', async () => {
    const { port, host } = await start();
    const zoom = await call(port, '/api/v1/zoom', {
      method: 'POST',
      headers: { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoom: 2.5, x: 0.25, y: -0.5, type: 'clearAll' }),
    });
    expect(zoom.status).toBe(200);
    expect(host.requests.at(-1)).toMatchObject({
      op: 'command',
      args: { type: 'zoomLive', zoom: 2.5, x: 0.25, y: -0.5 },
    });
    await call(port, '/api/v1/zoom/whole', { method: 'POST', headers: bearer(REMOTE_TOKEN) });
    expect(host.requests.at(-1)).toEqual(
      expect.objectContaining({ op: 'command', args: { type: 'resetLiveZoom' } }),
    );
    expect((await call(port, '/api/v1/zoom', { method: 'POST', headers: bearer(STAGE_TOKEN) })).status).toBe(
      403,
    );
    // With the showing the phone zoomed (D1/D2 review): the engine does nothing when another is up by then.
    const json = { ...bearer(REMOTE_TOKEN), 'Content-Type': 'application/json' };
    await call(port, '/api/v1/zoom', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ zoom: 2, x: 0, y: 0, showing: 'slide:5000' }),
    });
    expect(host.requests.at(-1)?.args).toEqual({
      type: 'zoomLive',
      zoom: 2,
      x: 0,
      y: 0,
      showing: 'slide:5000',
    });
    await call(port, '/api/v1/zoom/whole', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ showing: 'slide:5000' }),
    });
    expect(host.requests.at(-1)?.args).toEqual({ type: 'resetLiveZoom', showing: 'slide:5000' });
  });

  /** A POST answered while its body is still being sent (it is never finished): the answer, then the request dropped. */
  function answeredMidBody(
    port: number,
    path: string,
  ): Promise<{ status: number; body: string; connection: string | undefined }> {
    return new Promise((resolve, reject) => {
      let answered = false;
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: 'POST',
          headers: {
            Host: `127.0.0.1:${port}`,
            ...bearer(REMOTE_TOKEN),
            'Content-Type': 'application/json',
            'Content-Length': '100000',
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            answered = true;
            resolve({
              status: res.statusCode ?? 0,
              body: Buffer.concat(chunks).toString('utf8'),
              connection: res.headers.connection,
            });
            req.destroy();
          });
        },
      );
      req.on('error', (error) => {
        if (!answered) reject(error);
      });
      req.write('{"name":"placeholder');
    });
  }

  it('refuses a phone a video’s own file, an upload and the music before reading a body or asking Drashti (QA23-PHONE-1)', async () => {
    const { port, host } = await withMedia();
    const asked = host.requests.length;
    // A video's own file in pieces, and a link a <video> plays it by: never a phone's.
    for (const path of ['/api/v1/media/m-video/original', '/api/v1/media/m-video/link']) {
      const r = await call(port, path, { headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-10' } });
      expect(r.status, path).toBe(403);
      expect(JSON.parse(r.body), path).toEqual({ ok: false, message: PHONE_REFUSAL.media });
    }
    // A file a phone adds, its piece, and the music: answered at once, their bodies never read.
    const piece = '/api/v1/uploads/01234567-89ab-cdef-0123-456789abcdef/piece?offset=0';
    for (const [path, words] of [
      ['/api/v1/uploads', PHONE_REFUSAL.files],
      [piece, PHONE_REFUSAL.files],
      ['/api/v1/music/play', PHONE_REFUSAL.media],
    ] as const) {
      const r = await answeredMidBody(port, path);
      expect(r.status, path).toBe(403);
      expect(JSON.parse(r.body), path).toEqual({ ok: false, message: words });
      // The connection ends with the answer: what the phone still sends is never waited for (the review's L2).
      expect(r.connection, path).toBe('close');
    }
    // Nothing reached the main process; a picture at a width still does for the live picture (both modes').
    expect(host.requests.length).toBe(asked);
    expect(
      (await call(port, '/api/v1/media/m-picture/picture?width=1280', { headers: bearer(REMOTE_TOKEN) }))
        .status,
    ).toBe(200);
    // A Stage device's picture box, as before.
    expect(
      (await call(port, '/api/v1/media/m-picture/picture?width=1280', { headers: bearer(STAGE_TOKEN) }))
        .status,
    ).toBe(200);
  });

  it('refuses a phone a video’s file by a link without its token too (the review’s S1)', async () => {
    const { port, host, server: s } = await withMedia();
    // No phone can be given a link now: one made as the server makes them, for a Remote and this video.
    const links = (s as unknown as { media: { links: { make(d: string, m: string): { ticket: string } } } })
      .media.links;
    const { ticket } = links.make('d-remote', 'm-video');
    const asked = host.requests.length;
    const r = await call(port, `/api/v1/media/m-video/original?link=${ticket}`, {
      headers: { Range: 'bytes=0-10' },
    });
    expect(r.status).toBe(403);
    expect(JSON.parse(r.body)).toEqual({ ok: false, message: PHONE_REFUSAL.media });
    expect(host.requests.length).toBe(asked);
  });

  it('spends nothing of a phone’s allowance on what it is refused: its Next after a burst of them is never 429 (QA23-PHONE-1)', async () => {
    const { port, host } = await start();
    // Far past the per-device allowance (40 at once, 20 a second): a page still asking for what it may not.
    for (let i = 0; i < 120; i += 1) {
      const refused = await call(port, i % 2 === 0 ? '/api/v1/timers' : '/api/v1/messages', {
        headers: bearer(REMOTE_TOKEN),
      });
      expect(refused.status, String(i)).toBe(403);
    }
    // Its allowed requests still reach the main process.
    const status = await call(port, '/api/v1/status', { headers: bearer(REMOTE_TOKEN) });
    expect(status.status).toBe(200);
    const next = await call(port, '/api/v1/trigger/next', { method: 'POST', headers: bearer(REMOTE_TOKEN) });
    expect(next.status).toBe(200);
    expect(host.requests.map((r) => r.op)).toEqual(['status', 'command']);
  });
});

it('gives a phone a presentation that came written out as the JSON it is (alpha.33)', async () => {
  const { port, host } = await start();
  const presentation = { id: 'placeholder', name: 'Placeholder ગુજરાતી' };
  host.request = () =>
    Promise.resolve({
      status: 200,
      body: new TextEncoder().encode(JSON.stringify({ ok: true, presentation })),
    });
  const got = await call(port, '/api/v1/presentations/placeholder', { headers: bearer(REMOTE_TOKEN) });
  expect(got.status).toBe(200);
  expect(got.headers['content-type']).toBe('application/json; charset=utf-8');
  expect(JSON.parse(got.body)).toEqual({ ok: true, presentation });
});

it('answers a phone’s Next at once though it looked through a hundred pages of a PDF just before (alpha.33)', async () => {
  const { port, host } = await start();
  const picture = join(dir, 'placeholder-page.jpg');
  writeFileSync(picture, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  host.mediaSource = () => Promise.resolve({ path: picture, kind: 'image' as const });
  const pages: number[] = [];
  for (let i = 0; i < 100; i += 1)
    pages.push(
      (
        await call(port, `/api/v1/media/page-${String(i)}/picture?width=320`, {
          headers: bearer(REMOTE_TOKEN),
        })
      ).status,
    );
  expect(pages.filter((status) => status === 429).length, 'pictures have a limit too').toBeGreaterThan(0);
  const next = await call(port, '/api/v1/trigger/next', { method: 'POST', headers: bearer(REMOTE_TOKEN) });
  expect(next.status).toBe(200);
});

describe('while Drashti is not let in (Session 54, access by Gmail)', () => {
  it('refuses a feed while not let in, and closes every open feed the moment it stops', async () => {
    const { port, server: s } = await start();
    s.engine(snapshot(1));
    // Let in: a phone follows the show.
    const { ws, messages } = await feed(port);
    ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
    await until(() => messages.some((m) => m.type === 'engine'));
    const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
    s.setLetIn(false);
    // Told why, and closed: nothing more of the show reaches it.
    await until(() => messages.some((m) => m.type === 'bye'));
    expect(messages.find((m) => m.type === 'bye')).toEqual({ type: 'bye', reason: 'stopped' });
    expect(await closed).toBe(4000);
    // A new feed is refused while Drashti is not let in.
    await expect(feed(port)).rejects.toThrow(/503/u);
    s.setLetIn(true);
    const again = await feed(port);
    again.ws.close();
  });

  it('never starts sending a phone a video’s file (QA23-PHONE-1); with the rule aside, cuts off a file still being sent the moment Drashti stops, or its device is removed', async () => {
    const { port, host, server: s } = await start();
    // A video's original, far larger than what a connection holds unread.
    const big = join(dir, 'placeholder-big.mp4');
    writeFileSync(big, Buffer.alloc(24 * 1024 * 1024, 7));
    host.mediaSource = (mediaId) =>
      Promise.resolve(mediaId === 'm-video' ? { path: big, kind: 'video' as const } : null);
    phoneRefused(
      await call(port, '/api/v1/media/m-video/original', {
        headers: { ...bearer(REMOTE_TOKEN), Range: 'bytes=0-' },
      }),
      PHONE_REFUSAL.media,
      'the whole file',
    );
    ruleAside.on = true;
    /** A <video>'s request for the whole file, read slowly (here: not at all until told). */
    const playing = () => {
      let answer: IncomingMessage | null = null;
      const ended = new Promise<{ complete: boolean; got: number }>((resolve) => {
        const req = request(
          {
            host: '127.0.0.1',
            port,
            path: '/api/v1/media/m-video/original',
            headers: { Host: `127.0.0.1:${port}`, ...bearer(REMOTE_TOKEN), Range: 'bytes=0-' },
          },
          (res) => {
            answer = res;
            res.pause();
            let got = 0;
            res.on('data', (c: Buffer) => (got += c.length));
            res.on('error', () => undefined);
            res.on('close', () => {
              resolve({ complete: res.complete, got });
            });
          },
        );
        req.on('error', () => {
          resolve({ complete: false, got: -1 });
        });
        req.end();
      });
      return { ended, started: () => answer !== null, read: () => answer?.resume() };
    };
    const first = playing();
    await until(() => first.started());
    s.setLetIn(false);
    first.read();
    const cut = await first.ended;
    expect(cut.complete).toBe(false);
    expect(cut.got).toBeLessThan(24 * 1024 * 1024);
    // Let in again: a device removed in Drashti has its file cut off too.
    s.setLetIn(true);
    const second = playing();
    await until(() => second.started());
    s.setDevices(devices.filter((d) => d.id !== 'd-remote'));
    second.read();
    expect((await second.ended).complete).toBe(false);
  });

  it('refuses every request, those answered here too: pairing, the state, a command, a preview, a picture, an original, a link, an upload (the link made with the phone rule aside, QA23-PHONE-1)', async () => {
    const started = await start();
    const { port, host, server: s } = started;
    const video = join(dir, 'placeholder-clip.mp4');
    writeFileSync(video, 'Placeholder clip bytes. '.repeat(10));
    host.mediaSource = (mediaId) =>
      Promise.resolve(mediaId === 'm-video' ? { path: video, kind: 'video' as const } : null);
    // A link made while let in, with the phone rule aside (a phone is refused one: QA23-PHONE-1): a <video>'s way to
    // the file, without the token.
    ruleAside.on = true;
    const made = await call(port, '/api/v1/media/m-video/link', { headers: bearer(REMOTE_TOKEN) });
    expect(made.status).toBe(200);
    ruleAside.on = false;
    const { url } = JSON.parse(made.body) as { url: string };
    const asked = host.requests.length;
    s.setLetIn(false);
    const json = { 'Content-Type': 'application/json' };
    const refused = [
      await call(port, '/api/v1/pair', { method: 'POST', headers: json, body: '{"code":"123456"}' }),
      await call(port, '/api/v1/me', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/state', { headers: bearer(STAGE_TOKEN) }),
      await call(port, '/api/v1/status', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/command', {
        method: 'POST',
        headers: { ...bearer(REMOTE_TOKEN), ...json },
        body: '{"type":"next"}',
      }),
      await call(port, '/api/v1/media/m-video/preview', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/media/m-video/picture?width=640', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/media/m-video/original', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/media/m-video/link', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, url),
      await call(port, '/api/v1/uploads', { headers: bearer(REMOTE_TOKEN) }),
      await call(port, '/api/v1/uploads', {
        method: 'POST',
        headers: { ...bearer(REMOTE_TOKEN), ...json },
        body: '{"name":"placeholder.jpg","bytes":10}',
      }),
    ];
    for (const r of refused) {
      expect(r.status).toBe(503);
      expect(JSON.parse(r.body)).toEqual({ ok: false, message: STOPPED_REFUSAL });
    }
    // Nothing reached the main process.
    expect(host.requests.length).toBe(asked);
    // The pages themselves still load, to say so.
    expect((await call(port, '/remote')).status).toBe(200);
    // Let in again (as a new start would be): as before, and the link a phone's request, so refused.
    s.setLetIn(true);
    expect((await call(port, '/api/v1/me', { headers: bearer(REMOTE_TOKEN) })).status).toBe(200);
    phoneRefused(await call(port, url), PHONE_REFUSAL.media, 'the link once let in again');
  });
});

// Admission is exercised over loopback; each accept is observed before the next device connects.
describe('places for paired devices', () => {
  it('admits paired HTTP and both device feeds while new connections are waiting', async () => {
    const { port, server: network } = await start({ sockets: { total: 8, perAddress: 32 } });
    const sockets: Socket[] = [];
    const listener = Reflect.get(network, 'server') as Server;
    try {
      for (let i = 0; i < 8; i++) {
        const accepted = new Promise<void>((resolve) => listener.once('connection', () => resolve()));
        const { socket } = await socketTo(port);
        sockets.push(socket);
        await accepted;
      }
      expect((await call(port, '/api/v1/me', { headers: bearer(REMOTE_TOKEN) })).status).toBe(200);
      for (const token of [REMOTE_TOKEN, STAGE_TOKEN]) {
        const { ws } = await feed(port);
        try {
          const welcome = new Promise<ToDevice>((resolve) =>
            ws.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToDevice)),
          );
          ws.send(JSON.stringify({ type: 'hello', token }));
          expect(await welcome).toMatchObject({ type: 'welcome' });
        } finally {
          ws.terminate();
        }
      }
    } finally {
      for (const socket of sockets) socket.destroy();
    }
  });

  it('keeps a paired feed and admits another paired device when the address has waiting feeds', async () => {
    const { port } = await start();
    const waiting: WebSocket[] = [];
    const paired = await feed(port);
    const welcome = new Promise<ToDevice>((resolve) =>
      paired.ws.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToDevice)),
    );
    paired.ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
    expect(await welcome).toMatchObject({ type: 'welcome' });
    try {
      for (let i = 0; i < 9; i++) waiting.push((await feed(port)).ws);
      const stage = await feed(port);
      try {
        const admitted = new Promise<ToDevice>((resolve) =>
          stage.ws.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToDevice)),
        );
        stage.ws.send(JSON.stringify({ type: 'hello', token: STAGE_TOKEN }));
        expect(await admitted).toMatchObject({ type: 'welcome' });
        const clock = new Promise<ToDevice>((resolve) =>
          paired.ws.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToDevice)),
        );
        paired.ws.send(JSON.stringify({ type: 'clock', t0: 76 }));
        expect(await clock).toMatchObject({ type: 'clock', t0: 76 });
      } finally {
        stage.ws.terminate();
      }
    } finally {
      paired.ws.terminate();
      for (const ws of waiting) ws.terminate();
    }
  });
});

it('asks a newcomer to wait when the open places are busy', async () => {
  const { port, server: network } = await start({ sockets: { total: 8, perAddress: 32 } });
  const sockets: Socket[] = [];
  const listener = Reflect.get(network, 'server') as Server;
  try {
    for (let i = 0; i < 2; i++) {
      const accepted = new Promise<void>((resolve) => listener.once('connection', () => resolve()));
      const { socket } = await socketTo(port);
      sockets.push(socket);
      await accepted;
    }
    const answer = await call(port, '/pair');
    expect(answer.status).toBe(503);
    expect(JSON.parse(answer.body)).toEqual({
      ok: false,
      message:
        'Drashti is busy. Paired devices keep their places. Ask the operator before pairing a new device.',
    });
  } finally {
    for (const socket of sockets) socket.destroy();
  }
});

it('protects an authenticated reply while it waits for Main and coalesces the operator notice', async () => {
  const { port, host, server: network } = await start({ sockets: { total: 8, perAddress: 32 } });
  let notices = 0;
  host.busy = () => {
    notices++;
  };
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let answer!: (value: Awaited<ReturnType<ServerHost['request']>>) => void;
  host.request = () =>
    new Promise((resolve) => {
      answer = resolve;
      arrived();
    });
  const reply = call(port, '/api/v1/status', { headers: bearer(REMOTE_TOKEN) });
  const sockets: Socket[] = [];
  const listener = Reflect.get(network, 'server') as Server;
  try {
    await requested;
    for (let i = 0; i < 4; i++) {
      const accepted = new Promise<void>((resolve) => listener.once('connection', () => resolve()));
      const { socket } = await socketTo(port);
      sockets.push(socket);
      await accepted;
    }
    answer({ status: 200, body: { ok: true, op: 'status' } });
    expect(await reply).toMatchObject({ status: 200, body: JSON.stringify({ ok: true, op: 'status' }) });
    expect(notices).toBe(1);
    expect((await call(port, '/remote', { headers: { Accept: 'text/html' } })).status).toBe(200);
    expect((await call(port, '/pair', { headers: { Accept: 'text/html' } })).status).toBe(200);
  } finally {
    for (const socket of sockets) socket.destroy();
  }
});

it('admits a paired device after waiting feeds from many loopback addresses', async () => {
  const { port, server: network } = await start();
  class LocalFeed extends EventEmitter {
    readonly OPEN = WebSocket.OPEN;
    readyState: number = WebSocket.OPEN;
    readonly bufferedAmount = 0;
    readonly sent: ToDevice[] = [];
    send(text: string): void {
      this.sent.push(JSON.parse(text) as ToDevice);
    }
    close(): void {
      this.readyState = WebSocket.CLOSED;
      this.emit('close');
    }
    terminate(): void {
      this.close();
    }
  }
  // Stand-in transports allow many loopback addresses without changing this computer's interfaces.
  // The server's address gate, feed admission and pairing checks are the production methods.
  const feeds: LocalFeed[] = [];
  const sockets: PassThrough[] = [];
  let candidate = new LocalFeed();
  Reflect.set(network, 'wss', {
    handleUpgrade: (
      _req: IncomingMessage,
      socket: Duplex,
      _head: Buffer,
      accept: (ws: WebSocket) => void,
    ) => {
      const ws = candidate;
      socket.once('close', () => ws.terminate());
      accept(ws as unknown as WebSocket);
    },
  });
  const upgrade = Reflect.get(network, 'onUpgrade') as (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => void;
  const open = (address: string) => {
    candidate = new LocalFeed();
    feeds.push(candidate);
    const socket = Object.assign(new PassThrough(), { remoteAddress: address, remotePort: feeds.length });
    sockets.push(socket);
    const req = {
      socket,
      headers: { host: `127.0.0.1:${String(port)}` },
      url: '/api/v1/feed',
    } as unknown as IncomingMessage;
    upgrade.call(network, req, socket, Buffer.alloc(0));
    return candidate;
  };
  try {
    for (let i = 0; i < 100; i++) open(`127.0.0.${String(2 + (i % 16))}`);
    const paired = open('127.0.0.1');
    paired.emit('message', Buffer.from(JSON.stringify({ type: 'hello', token: STAGE_TOKEN })), false);
    expect(paired.sent).toContainEqual({
      type: 'welcome',
      device: { name: 'Placeholder tablet', kind: 'stage' },
    });
  } finally {
    for (const ws of feeds) ws.terminate();
    for (const socket of sockets) socket.destroy();
  }
});

it('waits for a served page file to close before shutdown completes', async () => {
  const { port, server: network } = await start();
  // A response can finish before Windows releases the file handle. Hold that close event explicitly.
  const page = new PassThrough({ autoDestroy: false, emitClose: false });
  vi.mocked(createReadStream).mockReturnValueOnce(page as unknown as ReturnType<typeof createReadStream>);
  page.end('<!doctype html><title>pair</title>');
  expect((await call(port, '/pair')).status).toBe(200);
  const listener = Reflect.get(network, 'server') as Server;
  const closed = new Promise<void>((resolve) => listener.once('close', resolve));
  let stopped = false;
  const stopping = network.stop().then(() => {
    stopped = true;
  });
  try {
    await closed;
    // Flush the stop promise's continuation after the listener's close callback.
    await Promise.resolve();
    expect(page.destroyed).toBe(true);
    expect(stopped).toBe(false);
  } finally {
    page.emit('close');
    page.destroy();
    await stopping;
  }
});

// A phone that stops reading a preview part way (it scrolled on, its Wi-Fi dropped) must not leave the file
// open for as long as Drashti runs (alpha.27 pipeclose; n-splitter-fd-sweep.md finding 9). Its sibling, a
// page file, already lets go (served page files, above).
it('lets go of a preview’s file when the phone stops reading it part way', async () => {
  const { port, host, server: network } = await start();
  host.mediaSource = () => Promise.resolve({ path: join(dir, 'placeholder.jpg'), kind: 'image' as const });
  // The preview made already (FFmpeg would make it; the tests have none), and its file never all read.
  const previews = Reflect.get(network, 'previews') as { get: () => Promise<string | null> };
  vi.spyOn(previews, 'get').mockResolvedValue(join(dir, 'placeholder-preview.jpg'));
  const file = new PassThrough();
  vi.mocked(createReadStream).mockReturnValueOnce(file as unknown as ReturnType<typeof createReadStream>);
  file.write(Buffer.alloc(1024, 0x5a));
  const status = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/v1/media/placeholder-media/preview',
        headers: { Host: `127.0.0.1:${String(port)}`, ...bearer(REMOTE_TOKEN) },
      },
      (res) => {
        // The phone stops reading after its first part.
        res.destroy();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
    req.end();
  });
  expect(status).toBe(200);
  try {
    await vi.waitFor(() => {
      expect(file.destroyed).toBe(true);
    });
  } finally {
    file.destroy();
  }
});

// The phone may go away while its preview is still being made (FFmpeg takes its time). Then there is no one
// to send it to, and the file must not be opened: its answer's close has passed already (hardening's review
// of pipeclose, SHOULD-1).
it('opens no preview file for a phone that went away while the preview was made', async () => {
  const { port, host, server: network } = await start();
  host.mediaSource = () => Promise.resolve({ path: join(dir, 'placeholder.jpg'), kind: 'image' as const });
  const preview = join(dir, 'placeholder-preview.jpg');
  const previews = Reflect.get(network, 'previews') as { get: () => Promise<string | null> };
  const made: { asked?: () => void; done?: (file: string) => void } = {};
  const asked = new Promise<void>((resolve) => {
    made.asked = resolve;
  });
  vi.spyOn(previews, 'get').mockImplementation(() => {
    made.asked?.();
    return new Promise<string>((resolve) => {
      made.done = resolve;
    });
  });
  const listener = Reflect.get(network, 'server') as Server;
  const accepted = new Promise<Socket>((resolve) => listener.once('connection', resolve));
  const req = request({
    host: '127.0.0.1',
    port,
    path: '/api/v1/media/placeholder-media/preview',
    headers: { Host: `127.0.0.1:${String(port)}`, ...bearer(REMOTE_TOKEN) },
  });
  req.on('error', () => undefined);
  req.end();
  const socket = await accepted;
  const gone = new Promise<void>((resolve) => socket.once('close', () => resolve()));
  await asked;
  // The phone goes away while the preview is made, and the server sees it go.
  req.destroy();
  await gone;
  made.done?.(preview);
  // The server's answer to a made preview runs before anything later in this turn.
  await new Promise((resolve) => setImmediate(resolve));
  expect(vi.mocked(createReadStream).mock.calls.filter(([path]) => path === preview)).toEqual([]);
});

it.each([false, true])(
  'SECNET-01: malformed feed frames close only their sender (paired=%s)',
  async (paired) => {
    const { port, server: s } = await start();
    s.engine(snapshot(1));
    const peer = await feed(port);
    peer.ws.send(JSON.stringify({ type: 'hello', token: REMOTE_TOKEN }));
    await until(() => peer.messages.some((m) => m.type === 'welcome'));
    try {
      for (const frame of [
        'null',
        '[]',
        '1',
        'true',
        '"scalar"',
        '{}',
        '{"type":"unknown"}',
        '{"type":"clock","t0":"bad"}',
      ]) {
        const bad = await feed(port);
        if (paired) {
          bad.ws.send(JSON.stringify({ type: 'hello', token: STAGE_TOKEN }));
          await until(() => bad.messages.some((m) => m.type === 'welcome'));
        }
        const clients = Reflect.get(s, 'clients') as Set<{ ws: WebSocket }>;
        const sender = [...clients].at(-1);
        if (!sender) throw new Error('No test sender');
        // Invoke the registered wire callback synchronously: a thrown null access fails this assertion directly.
        expect(() => sender.ws.emit('message', Buffer.from(frame), false), frame).not.toThrow();
        await until(() => bad.ws.readyState === WebSocket.CLOSED);
        expect(peer.ws.readyState).toBe(WebSocket.OPEN);
        const limiter = Reflect.get(s, 'feedMessages') as RateLimiter;
        expect((Reflect.get(limiter, 'buckets') as Map<string, unknown>).size).toBe(1);
      }
      peer.ws.send(JSON.stringify({ type: 'clock', t0: 42 }));
      await until(() => peer.messages.some((m) => m.type === 'clock' && m.t0 === 42));
      expect((await call(port, '/remote')).status).toBe(200);
    } finally {
      peer.ws.terminate();
    }
  },
);

/** A request on a connection of its own, kept open after its answer (or its refusal) as a browser keeps one. */
function keptAsk(port: number, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(
        `GET /api/v1/me HTTP/1.1\r\nHost: 127.0.0.1:${String(port)}\r\nAuthorization: Bearer ${token}\r\nConnection: keep-alive\r\n\r\n`,
      );
    });
    socket.once('data', () => resolve(socket));
    socket.once('close', () => resolve(socket));
    socket.once('error', reject);
  });
}

it('gives a chat phone no paired place, so the Chat QR cannot keep the Remote out (security NET-2)', async () => {
  const { port, server: network } = await start({ sockets: { total: 8, perAddress: 32 } });
  const CHAT_TOKEN = 'test-made-up-chat-token-000000000000';
  network.setDevices([
    ...devices,
    { id: 'd-chat', name: 'Placeholder chat phone', kind: 'chat', tokenHash: hashToken(CHAT_TOKEN) },
  ]);
  const kept: Socket[] = [];
  try {
    // One chat phone's token (the Chat QR is shown to everyone) asking on every place there is, each kept open.
    for (let i = 0; i < 8; i++) kept.push(await keptAsk(port, CHAT_TOKEN));
    // The operator's Remote still gets in on a new connection.
    expect((await call(port, '/api/v1/me', { headers: bearer(REMOTE_TOKEN) })).status).toBe(200);
  } finally {
    for (const socket of kept) socket.destroy();
  }
});

describe('a closed feed gives its place back (pairsafe27 858-B: each place given back by its own close)', () => {
  it('ten feeds from one address closed: the next feed has its place, and Drashti is not busy', async () => {
    const { port, host } = await start();
    let busy = 0;
    host.busy = () => {
      busy++;
    };
    // The most feeds one address may keep (MAX_CLIENTS_PER_ADDRESS), all closed again.
    const first = await Promise.all(Array.from({ length: 10 }, () => feed(port)));
    for (const { ws } of first) ws.terminate();
    await settle();
    const next = await feed(port);
    try {
      await settle();
      expect(busy, 'no place is still held by a closed feed').toBe(0);
      expect(next.ws.readyState).toBe(WebSocket.OPEN);
    } finally {
      next.ws.terminate();
    }
  });
});
