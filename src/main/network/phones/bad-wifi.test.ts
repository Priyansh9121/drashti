import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as tlsConnect } from 'node:tls';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { BadWifi } from '../../../../tests/e2e/network/bad-wifi';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../../shared/engine/state';
import { FEED_PATH } from '../../../shared/phones/network';
import { NODE_PATHS } from '../../../shared/nodes/nodes';
import { LinkClient } from '../../node-mode/link-client';
import { makeIdentity } from '../../nodes/certificate';
import { LinkServer } from '../../nodes/link-server';
import { NetworkServer } from '../server/server';
import { hashToken } from '../server/tokens';

/*
 * The mandir's Wi-Fi at its worst (alpha.31's hard tests), over a small proxy on this computer that loses, delays and
 * breaks (tests/e2e/network/bad-wifi.ts): a slow hello never costs a phone or a node its pairing, a node finds out by itself
 * that its link is dead, and pings sent without end fill no memory.
 */

const TOKEN = 'test-made-up-token-000000000000000000';
const identity = makeIdentity('Placeholder Main');
const stops: (() => unknown)[] = [];
/** The server started last, for its count of connections. */
let lastServer: object = {};

afterEach(async () => {
  vi.useRealTimers();
  for (const stop of stops.splice(0).reverse()) await stop();
});

async function phones(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wifi-'));
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  writeFileSync(join(dir, 'web', 'pair.html'), '<!doctype html><title>pair</title>');
  const server = new NetworkServer({
    request: () => Promise.resolve({ status: 200, body: { ok: true } }),
    pair: () => Promise.resolve({ ok: false, status: 403, message: 'no' }),
    mediaSource: () => Promise.resolve(null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  });
  lastServer = server;
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
  });
  if (!started.ok) throw new Error(started.message);
  server.setDevices([{ id: 'd1', name: 'Placeholder phone', kind: 'remote', tokenHash: hashToken(TOKEN) }]);
  server.setLetIn(true);
  stops.push(async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  return `ws://127.0.0.1:${started.port}${FEED_PATH}`;
}

/** Main's link and a paired node, the Wi-Fi between them. */
async function link() {
  const server = new LinkServer({
    paired: () => Promise.resolve(null),
    offerDropped: () => undefined,
    mediaFile: () => Promise.resolve(null),
    online: () => undefined,
    offline: () => undefined,
    health: () => undefined,
    thumb: () => undefined,
    refused: () => undefined,
    resync: () => undefined,
    log: () => undefined,
  });
  lastServer = server;
  const started = await server.start({
    port: 0,
    bind: '127.0.0.1',
    cert: identity.certPem,
    key: identity.keyPem,
    fingerprint: identity.fingerprint,
    main: { id: 'main-1', name: 'Placeholder Main', version: 'v' },
    addresses: ['127.0.0.1'],
    session: 'run-1',
    bytesPerSecond: 50 * 1024 * 1024,
  });
  if (!started.ok) throw new Error(started.message);
  stops.push(() => server.stop());
  server.setNodes([{ id: 'n1', name: 'Placeholder node', tokenHash: hashToken(TOKEN) }]);
  const show = (rev: number) => {
    server.engine({
      kind: 'snapshot',
      version: ENGINE_STATE_VERSION,
      rev,
      state: initialEngineState(),
      sentAt: Date.now(),
      session: 'run-1',
    });
  };
  show(1);
  const wifi = new BadWifi(started.port);
  const port = await wifi.listen();
  stops.push(() => wifi.close());
  const node = { rev: 0, states: [] as string[], removed: false };
  const client = new LinkClient(
    {
      id: 'main-1',
      name: 'Placeholder Main',
      certPem: identity.certPem,
      fingerprint: identity.fingerprint,
      addresses: ['127.0.0.1'],
      port,
    },
    TOKEN,
    'v',
    {
      state: (state) => node.states.push(state),
      welcome: () => undefined,
      message: (m) => {
        if (m.type === 'engine') node.rev = m.message.rev;
      },
      clock: () => undefined,
      removed: () => {
        node.removed = true;
      },
    },
  );
  stops.push(() => {
    client.stop();
  });
  return { client, node, show, wifi, url: `wss://127.0.0.1:${started.port}${NODE_PATHS.feed}` };
}

async function opened(url: string): Promise<{ ws: WebSocket; heard: string[]; closed: Promise<void> }> {
  const ws = new WebSocket(url, { rejectUnauthorized: false });
  const heard: string[] = [];
  ws.on('message', (data) => heard.push((data as Buffer).toString()));
  ws.on('error', () => undefined);
  const closed = new Promise<void>((resolve) => ws.once('close', () => resolve()));
  await new Promise((resolve) => ws.once('open', resolve));
  stops.push(() => {
    ws.terminate();
  });
  return { ws, heard, closed };
}

describe('a hello that comes late', () => {
  it.each(['a phone', 'a node'])(
    'the feed of %s whose hello has not come is closed, never told its pairing is gone (it would forget it)',
    async (who) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const feed = await opened(who === 'a phone' ? await phones() : (await link()).url);
      // Eight seconds is an ordinary wait over a Wi-Fi that just came back.
      vi.advanceTimersByTime(8000);
      expect(feed.ws.readyState).toBe(WebSocket.OPEN);
      vi.advanceTimersByTime(60_000);
      await feed.closed;
      expect(feed.heard).toEqual([]);
    },
  );
});

describe('a refused caller that never closes', () => {
  it.each(['a phone', 'a node'])('keeps no connection of the server of %s', async (who) => {
    const url = new URL(who === 'a phone' ? await phones() : (await link()).url);
    const to = { host: '127.0.0.1', port: Number(url.port) };
    const secure = url.protocol === 'wss:';
    for (let i = 0; i < 5; i++) {
      // Nobody reads the answer, so nothing closes at this end.
      const caller = secure ? tlsConnect({ ...to, rejectUnauthorized: false }) : connect(to);
      caller.on('error', () => undefined);
      stops.push(() => caller.destroy());
      await once(caller, secure ? 'secureConnect' : 'connect');
      caller.write(
        `GET /x HTTP/1.1\r\nHost: ${url.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`,
      );
    }
    const kept = () =>
      new Promise<number>((resolve) => {
        (lastServer as { server: Server }).server.getConnections((_error, count) => resolve(count));
      });
    await expect.poll(kept, { message: 'connections kept', timeout: 3000 }).toBe(0);
  });
});

describe('pings without end', () => {
  it.each(['a phone', 'a node'])(
    'the feed of %s that sends them is ended, each answer not kept in memory for good',
    async (who) => {
      const { ws, closed } = await opened(who === 'a phone' ? await phones() : (await link()).url);
      for (let sent = 0; sent < 20_000 && ws.readyState === WebSocket.OPEN; sent += 1000) {
        for (let i = 0; i < 1000; i++) ws.ping(Buffer.alloc(125));
        await new Promise((resolve) => setImmediate(resolve));
      }
      await expect
        .poll(() => ws.readyState, { message: 'twenty thousand pings were all taken' })
        .not.toBe(WebSocket.OPEN);
      await closed;
    },
  );
});

describe('a Wi-Fi that breaks without a word', () => {
  it('a node finds out by itself, and has the show again as soon as the Wi-Fi is back', async () => {
    // The beats alone are held: the connection itself is real.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { client, node, show, wifi } = await link();
    client.start();
    await expect.poll(() => node.rev).toBe(1);
    // A quiet show is no broken Wi-Fi: Main's beats are heard.
    for (let s = 0; s < 60; s++) {
      vi.advanceTimersByTime(1000);
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(node.states).toEqual(['connecting', 'online']);
    wifi.goAway();
    show(2);
    vi.advanceTimersByTime(20_000);
    await expect
      .poll(() => node.states.at(-1), { message: 'the node still thinks it is connected' })
      .not.toBe('online');
    wifi.comeBack();
    await expect.poll(() => node.rev, { timeout: 5000 }).toBe(2);
    expect(node.removed).toBe(false);
  });
});
