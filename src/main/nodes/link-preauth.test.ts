import { request } from 'node:https';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import { NODE_PATHS, NODE_PROTOCOL } from '../../shared/nodes/nodes';
import { hashToken } from '../network/server/tokens';
import { makeIdentity } from './certificate';
import { type LinkHost, LinkServer } from './link-server';
import * as pake from './pake';

/*
 * The node link before a node has proved itself (security audit, NET-3 and NET-4): an unpaired peer on the local
 * network may reach the link while a node is paired or a node code is offered. Its first frames are small (a hello),
 * so a large frame is refused before it is read, and a pairing start that cannot be kept is refused before the
 * pairing's expensive arithmetic. Made-up codes, names and tokens only; this computer only.
 */

vi.mock('./pake', async (importOriginal) => {
  const actual = await importOriginal<typeof pake>();
  return { ...actual, startPake: vi.fn(actual.startPake), pakeKey: vi.fn(actual.pakeKey) };
});

const VERSION = '1.0.0-test';
const TOKEN = 'test-made-up-preauth-node-token';
const identity = makeIdentity('Placeholder Main');
let server: LinkServer | null = null;
const opened: WebSocket[] = [];

beforeEach(() => {
  vi.mocked(pake.startPake).mockClear();
  vi.mocked(pake.pakeKey).mockClear();
});

afterEach(async () => {
  for (const ws of opened.splice(0)) ws.terminate();
  await server?.stop();
  server = null;
});

async function start() {
  const thumbs: string[] = [];
  const host: LinkHost = {
    paired: (node) => Promise.resolve({ id: 'node-1', name: node.name }),
    offerDropped: () => undefined,
    mediaFile: () => Promise.resolve(null),
    online: () => undefined,
    offline: () => undefined,
    health: () => undefined,
    thumb: (_id, screenId) => {
      thumbs.push(screenId);
    },
    refused: () => undefined,
    resync: () => undefined,
    log: () => undefined,
    report: () => Promise.resolve({ ok: true, reference: 'R-0000-0001' }),
  };
  server = new LinkServer(host);
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    cert: identity.certPem,
    key: identity.keyPem,
    fingerprint: identity.fingerprint,
    main: { id: 'main-1', name: 'Placeholder Main', version: VERSION },
    addresses: ['127.0.0.1'],
    session: 'run-1',
    bytesPerSecond: 50 * 1024 * 1024,
  });
  if (!started.ok) throw new Error(started.message);
  server.engine({
    kind: 'snapshot',
    version: ENGINE_STATE_VERSION,
    rev: 1,
    state: initialEngineState(),
    sentAt: Date.now(),
    session: 'run-1',
  });
  server.setNodes([{ id: 'node-1', name: 'Placeholder node', tokenHash: hashToken(TOKEN) }]);
  return { server, port: started.port, thumbs };
}

const openFeed = (port: number) =>
  new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(`wss://127.0.0.1:${String(port)}${NODE_PATHS.feed}`, {
      rejectUnauthorized: false,
    });
    opened.push(ws);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });

/** How the feed ended: its close code, and whether Main said goodbye first. */
const ending = (ws: WebSocket) =>
  new Promise<{ code: number; bye: boolean }>((resolve) => {
    let bye = false;
    ws.on('message', (data: Buffer) => {
      if ((JSON.parse(data.toString('utf8')) as { type?: string }).type === 'bye') bye = true;
    });
    ws.once('close', (code) => resolve({ code, bye }));
  });

const hello = () =>
  JSON.stringify({
    type: 'hello',
    token: TOKEN,
    version: VERSION,
    protocol: NODE_PROTOCOL,
    engine: ENGINE_STATE_VERSION,
  });

function post(port: number, path: string, body: unknown): Promise<{ status: number; message: string }> {
  const data = Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        rejectUnauthorized: false,
        headers: { 'content-type': 'application/json', 'content-length': data.length },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const answer = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { message?: string };
          resolve({ status: res.statusCode ?? 0, message: answer.message ?? '' });
        });
      },
    );
    req.on('error', reject);
    req.end(data);
  });
}

describe('NET-3: the node feed before hello', () => {
  it('cuts off a frame larger than a hello before reading it, without a goodbye', async () => {
    const { port } = await start();
    const ws = await openFeed(port);
    const ended = ending(ws);
    // A well-formed message a node may send later, padded far beyond any hello.
    ws.send(JSON.stringify({ type: 'resync', pad: 'x'.repeat(64 * 1024) }));
    expect(await ended).toEqual({ code: 1006, bye: false });
  });

  it('still answers an ordinary hello, and still takes a paired node’s large thumbnail after it', async () => {
    const { port, thumbs } = await start();
    const ws = await openFeed(port);
    const welcome = new Promise<string>((resolve) => {
      ws.on('message', (data: Buffer) => {
        const type = (JSON.parse(data.toString('utf8')) as { type: string }).type;
        if (type === 'welcome') resolve(type);
      });
    });
    ws.send(hello());
    expect(await welcome).toBe('welcome');
    ws.send(JSON.stringify({ type: 'thumb', screenId: 'screen-1', jpeg: 'A'.repeat(300 * 1024) }));
    await expect.poll(() => thumbs).toEqual(['screen-1']);
    expect(ws.readyState).toBe(WebSocket.OPEN);
  });

  it('keeps a small unauthorized frame’s plain goodbye', async () => {
    const { port } = await start();
    const ws = await openFeed(port);
    const ended = ending(ws);
    ws.send(JSON.stringify({ type: 'resync' }));
    expect(await ended).toEqual({ code: 4000, bye: true });
  });
});

describe('NET-4: starting a node pairing', () => {
  const share = () => pake.startPake('000000', identity.fingerprint).share;
  const body = (x: string) => ({ x, name: 'Placeholder node', version: VERSION, protocol: NODE_PROTOCOL });

  it('refuses a start the pairing table cannot keep before any pairing arithmetic', async () => {
    const { server: s, port } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const x = share();
    // Twenty starts already waiting, from other computers on the network.
    const pairings = Reflect.get(s, 'pairings') as Map<string, unknown>;
    for (let i = 0; i < 20; i++)
      pairings.set(`made-up-${String(i)}`, {
        key: Buffer.alloc(32),
        code: '482913',
        name: 'Placeholder node',
        version: VERSION,
        address: `192.168.0.${String(i + 10)}`,
        expiresAt: Date.now() + 30_000,
      });
    vi.mocked(pake.startPake).mockClear();
    vi.mocked(pake.pakeKey).mockClear();
    const answer = await post(port, NODE_PATHS.pairStart, body(x));
    expect(answer.status).toBe(429);
    expect(pake.startPake).not.toHaveBeenCalled();
    expect(pake.pakeKey).not.toHaveBeenCalled();
  });

  it('lets one computer hold only a few unfinished starts, and frees them as they expire', async () => {
    const { server: s, port } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const x = share();
    for (let i = 0; i < 4; i++) expect((await post(port, NODE_PATHS.pairStart, body(x))).status).toBe(200);
    vi.mocked(pake.startPake).mockClear();
    vi.mocked(pake.pakeKey).mockClear();
    const fifth = await post(port, NODE_PATHS.pairStart, body(x));
    expect(fifth.status).toBe(429);
    expect(pake.startPake).not.toHaveBeenCalled();
    expect(pake.pakeKey).not.toHaveBeenCalled();
    // Once they have expired, the same computer may start again.
    const pairings = Reflect.get(s, 'pairings') as Map<string, { expiresAt: number }>;
    for (const p of pairings.values()) p.expiresAt = Date.now() - 1;
    expect((await post(port, NODE_PATHS.pairStart, body(x))).status).toBe(200);
  });
});
