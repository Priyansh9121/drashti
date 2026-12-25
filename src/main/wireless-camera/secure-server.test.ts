import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { get } from 'node:https';
import { connect, type Server, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect as tlsConnect } from 'node:tls';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { WebSocket } from 'ws';
import { BadWifi } from '../../../tests/e2e/network/bad-wifi';
import { CAMERA_SESSION_PROTOCOL, readCameraServerMessage } from '../../shared/phones/wireless-camera';
import { makeIdentity } from '../nodes/certificate';
import { CameraSignalingHub } from './signaling-hub';
import { CameraSecureServer } from './secure-server';

const servers: CameraSecureServer[] = [];
const directories: string[] = [];
const clients: WebSocket[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const client of clients.splice(0)) client.terminate();
  for (const server of servers.splice(0)) await server.stop();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
async function fixture(escapedAssets = false, defaultBind = false) {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-camera-'));
  directories.push(directory);
  const webDir = join(directory, 'web');
  mkdirSync(webDir, { recursive: true });
  const assets = escapedAssets ? join(directory, 'not-public-assets') : join(webDir, 'assets');
  mkdirSync(assets);
  if (escapedAssets) symlinkSync(assets, join(webDir, 'assets'), 'junction');
  writeFileSync(join(webDir, 'camera.html'), '<!doctype html><title>Placeholder camera</title>');
  writeFileSync(join(assets, 'placeholder.js'), '/* Placeholder public asset. */');
  const outside = join(directory, 'not-public.js');
  writeFileSync(outside, 'Placeholder private file.');
  // Generated per test and trusted only by this test client's CA option. No machine/browser trust is changed.
  const identity = makeIdentity('localhost');
  const hub = new CameraSignalingHub(vi.fn());
  const server = new CameraSecureServer(
    {
      origin: 'https://localhost:0',
      ...(defaultBind ? {} : { bind: '127.0.0.1' }),
      port: 0,
      webDir,
      tls: { cert: identity.certPem, key: identity.keyPem },
    },
    hub,
  );
  servers.push(server);
  await server.start();
  const origin = server.publicOrigin;
  const fetch = (path: string, headers?: Record<string, string>, trusted = true) =>
    new Promise<{ status: number; headers: Record<string, unknown>; text: string }>((resolve, reject) => {
      const request = get(
        new URL(path, origin),
        {
          family: 4,
          servername: 'localhost',
          ...(trusted ? { ca: identity.certPem } : {}),
          headers,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.once('end', () =>
            resolve({
              status: response.statusCode ?? 0,
              headers: response.headers,
              text: Buffer.concat(chunks).toString('utf8'),
            }),
          );
        },
      );
      request.setTimeout(2000, () => request.destroy(new Error('Placeholder request did not finish.')));
      request.once('error', reject);
    });
  const socket = (path = '/camera-signal', givenOrigin = origin, protocol = CAMERA_SESSION_PROTOCOL) => {
    const url = new URL(path, origin);
    url.protocol = 'wss:';
    const client = new WebSocket(url, protocol, { family: 4, ca: identity.certPem, origin: givenOrigin });
    client.on('error', () => undefined);
    clients.push(client);
    return client;
  };
  const open = async () => {
    const client = socket();
    await once(client, 'open');
    return client;
  };
  /** The same, over this Wi-Fi: a phone still names Drashti's own address. */
  const over = async (wifi: BadWifi) => {
    const client = new WebSocket(
      `wss://localhost:${String(await wifi.listen())}/camera-signal`,
      CAMERA_SESSION_PROTOCOL,
      { family: 4, ca: identity.certPem, origin, headers: { Host: new URL(origin).host } },
    );
    client.on('error', () => undefined);
    clients.push(client);
    await once(client, 'open');
    return client;
  };
  return { server, hub, origin, webDir, fetch, socket, open, over };
}
async function exchange(client: WebSocket, message: unknown): Promise<unknown> {
  const reply = once(client, 'message');
  client.send(JSON.stringify(message));
  const [data] = (await reply) as [Buffer, boolean];
  return JSON.parse(data.toString('utf8')) as unknown;
}
async function rejected(client: WebSocket): Promise<number> {
  return new Promise((resolve, reject) => {
    client.once('open', () => reject(new Error('An unauthorized socket opened.')));
    client.once('unexpected-response', (_request, response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
      client.terminate();
    });
  });
}

/** Every connection from here on comes from one address on the local network, as one phone's do. */
function oneAddress(): void {
  const peer = Socket.prototype as unknown as { _getpeername: () => object };
  const own = peer._getpeername;
  vi.spyOn(peer, '_getpeername').mockImplementation(function (this: Socket) {
    return { ...own.call(this as never), address: '192.168.1.50' };
  });
}
/** A feed asked for by hand: what came back first, `behind` sent in one piece with the request. */
async function byHand(origin: string, path: string, behind = Buffer.alloc(0)): Promise<string> {
  const { host, port } = new URL(origin);
  const socket = tlsConnect({ host: '127.0.0.1', port: Number(port), rejectUnauthorized: false });
  socket.on('error', () => undefined);
  await once(socket, 'secureConnect');
  const request = [
    `GET ${path} HTTP/1.1`,
    `Host: ${host}`,
    `Origin: ${origin}`,
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Version: 13',
    'Sec-WebSocket-Key: cGxhY2Vob2xkZXIta2V5IQ==',
    `Sec-WebSocket-Protocol: ${CAMERA_SESSION_PROTOCOL}`,
  ];
  const answer = once(socket, 'data');
  socket.write(Buffer.concat([Buffer.from(`${request.join('\r\n')}\r\n\r\n`), behind]));
  const [first] = (await answer) as [Buffer];
  socket.destroy();
  return first.toString('latin1').split('\r\n')[0] ?? '';
}

describe('camera-only trusted TLS and WebSocket transport', () => {
  it('accepts verified loopback TLS with the app’s default listener family while retaining exact Host authority', async () => {
    const f = await fixture(false, true);
    expect((await f.fetch('/camera')).status).toBe(200);
    expect((await f.fetch('/camera', { Host: 'elsewhere.example' })).status).toBe(403);
    const phone = await f.open();
    expect(phone.readyState).toBe(WebSocket.OPEN);
  });
  it('serves only its camera page and public assets, with camera-only policy and fragment-only admission', async () => {
    const f = await fixture();
    const page = await f.fetch('/camera');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Placeholder camera');
    expect(page.headers['permissions-policy']).toBe(
      'camera=(self), microphone=(), display-capture=(), geolocation=()',
    );
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    const header = page.headers['content-security-policy'];
    if (typeof header !== 'string') throw new Error('Expected the exact camera CSP header');
    const directives = new Map(
      header.split(';').map((directive) => {
        const [name, ...values] = directive.trim().split(/\s+/u);
        return [name, values] as const;
      }),
    );
    const socketOrigin = new URL(f.origin);
    socketOrigin.protocol = 'wss:';
    expect(directives.get('connect-src')).toEqual(["'self'", socketOrigin.origin]);
    expect(directives.get('default-src')).toEqual(["'none'"]);
    expect(directives.get('script-src')).toEqual(["'self'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'none'"]);
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directives.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
    expect(directives.get('media-src')).toEqual(["'self'", 'blob:']);
    expect(directives.get('font-src')).toEqual(["'self'", 'data:']);
    expect([...directives.keys()].sort()).toEqual([
      'base-uri',
      'connect-src',
      'default-src',
      'font-src',
      'form-action',
      'frame-ancestors',
      'img-src',
      'media-src',
      'object-src',
      'script-src',
      'style-src',
    ]);
    expect((await f.fetch('/assets/placeholder.js')).status).toBe(200);
    for (const path of ['/remote', '/api/state', '/assets/outside.js', '/camera?invite=placeholder'])
      expect((await f.fetch(path)).status).toBe(404);
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const url = new URL(f.server.invitationUrl(invitation));
    expect(url.pathname).toBe('/camera');
    expect(url.search).toBe('');
    expect(new URLSearchParams(url.hash.replace(/^#/u, '')).get('invite')).toBe(invitation.secret);
    await expect(f.fetch('/camera', undefined, false)).rejects.toThrow(/self.signed/iu);
  });

  it('rejects wrong Host, cross-origin upgrades, absent protocol and unrelated API paths', async () => {
    const f = await fixture();
    expect((await f.fetch('/camera', { Host: 'elsewhere.example' })).status).toBe(403);
    expect((await f.fetch('/camera', { Origin: 'https://elsewhere.example' })).status).toBe(403);
    expect(await rejected(f.socket('/camera-signal', 'https://elsewhere.example'))).toBe(403);
    expect(await rejected(f.socket('/camera-signal', f.origin, 'placeholder-other-protocol'))).toBe(403);
    expect(await rejected(f.socket('/api/state'))).toBe(403);
    expect(f.hub.view()).toEqual([]);
  });

  it('does not serve an assets junction outside the built camera folder or hang when a page file disappears', async () => {
    const f = await fixture(true);
    expect((await f.fetch('/assets/placeholder.js')).status).toBe(404);
    rmSync(join(f.webDir, 'camera.html'));
    expect((await f.fetch('/camera')).status).toBe(404);
  });

  it('exchanges a one-use admission and bounded signaling over real encrypted sockets, then revokes on disconnect', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const client = await f.open();
    const paired = await exchange(client, { type: 'join', invitation: invitation.secret });
    const admitted = readCameraServerMessage(JSON.stringify(paired));
    expect(admitted?.type).toBe('paired');
    if (admitted?.type !== 'paired') throw new Error('Expected a paired camera');
    expect(admitted.cameraId).toBe(invitation.cameraId);
    expect(typeof admitted.credential).toBe('string');
    client.send(JSON.stringify({ type: 'ready', ready: true }));
    await vi.waitFor(() => expect(f.hub.view()[0]?.state).toBe('ready'));
    const received = vi.fn();
    const closed = vi.fn();
    const receiver = f.hub.attach(invitation.cameraId, { signal: received, closed });
    if (!receiver) throw new Error('Expected a receiver');
    const incomingOffer = once(client, 'message');
    expect(
      receiver.signal(
        JSON.stringify({ type: 'offer', sessionId: receiver.sessionId, sdp: 'placeholder offer' }),
      ),
    ).toBe(true);
    const [data] = (await incomingOffer) as [Buffer, boolean];
    expect(JSON.parse(data.toString()) as unknown).toEqual({
      type: 'offer',
      sessionId: receiver.sessionId,
      sdp: 'placeholder offer',
    });
    const done = once(client, 'close');
    f.hub.disconnect(invitation.cameraId);
    const [code] = (await done) as [number, Buffer];
    expect(code).toBe(1008);
    expect(closed).toHaveBeenCalledOnce();
    expect(f.hub.view()[0]?.state).toBe('disconnected');
    expect(received).not.toHaveBeenCalled();
  });

  // The phone's page stops its camera and forgets its pairing on a policy close (phone-client.ts): never for the Wi-Fi.
  it('a camera whose Wi-Fi broke may come back by itself: it is let go, never told it is refused (alpha.31)', async () => {
    const f = await fixture();
    const wifi = new BadWifi(Number(new URL(f.origin).port), 31);
    try {
      const invitation = f.hub.invite('Placeholder phone');
      if (!invitation) throw new Error('Expected an invitation');
      const client = await f.over(wifi);
      const paired = await exchange(client, { type: 'join', invitation: invitation.secret });
      const admitted = readCameraServerMessage(JSON.stringify(paired));
      if (admitted?.type !== 'paired') throw new Error('Expected a paired camera');
      const closed = once(client, 'close');
      wifi.goAway();
      const beats = f.server as unknown as { beat(): void };
      beats.beat();
      // The next beat is 20 s later: this one's ping has long left the computer by then.
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      beats.beat();
      await vi.waitFor(() => expect(f.hub.view()[0]?.state).toBe('disconnected'));
      wifi.comeBack();
      const [code] = (await closed) as [number, Buffer];
      expect(code, 'why the phone’s page heard its camera ended').not.toBe(1008);
      const again = await f.open();
      const { credential } = admitted;
      expect(
        await exchange(again, { type: 'resume', cameraId: admitted.cameraId, credential }),
      ).toMatchObject({ type: 'paired', cameraId: admitted.cameraId });
    } finally {
      await wifi.close();
    }
  });

  it('says a word to each paired camera at every beat, and nothing to one that waits (alpha.31)', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const [camera, waiting] = [await f.open(), await f.open()];
    await exchange(camera, { type: 'join', invitation: invitation.secret });
    const told = vi.fn();
    waiting.on('message', told);
    const word = once(camera, 'message');
    (f.server as unknown as { beat(): void }).beat();
    const [data] = (await word) as [Buffer];
    expect(readCameraServerMessage(data.toString('utf8'))).toEqual({ type: 'here' });
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(told).not.toHaveBeenCalled();
  });

  it('a camera’s hello that takes six seconds over a slow Wi-Fi is let in (alpha.31)', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const client = await f.open();
    await new Promise((resolve) => {
      setTimeout(resolve, 6000);
    });
    expect(client.readyState, 'the connection was ended before its hello could come').toBe(WebSocket.OPEN);
    expect(await exchange(client, { type: 'join', invitation: invitation.secret })).toMatchObject({
      type: 'paired',
    });
  });

  it('connections that say nothing never shut a camera out, and one let in keeps its place (alpha.31)', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const camera = await f.open();
    await exchange(camera, { type: 'join', invitation: invitation.secret });
    const silent: Socket[] = [];
    try {
      for (let i = 0; i < 300; i++) {
        const socket = connect(Number(new URL(f.origin).port), '127.0.0.1');
        socket.on('error', () => undefined);
        silent.push(socket);
        await once(socket, 'connect');
      }
      expect((await f.fetch('/camera')).status, 'the camera page with 300 silent connections').toBe(200);
    } finally {
      for (const socket of silent) socket.destroy();
    }
    for (let i = 0; i < 16; i++) await f.open();
    const second = f.hub.invite('Placeholder second phone');
    if (!second) throw new Error('Expected an invitation');
    const late = await f.open();
    expect(await exchange(late, { type: 'join', invitation: second.secret })).toMatchObject({
      type: 'paired',
    });
    expect(camera.readyState, 'the camera let in before').toBe(WebSocket.OPEN);
  });

  // An error nobody listens for ends the cameras' whole process, every camera and its pairing with it: vitest fails on it.
  it('a connection refused for want of a place, a broken frame behind its request, ends nothing but itself (alpha.31)', async () => {
    oneAddress();
    const f = await fixture();
    const cameras: WebSocket[] = [];
    for (let i = 0; i < 4; i++) {
      const invitation = f.hub.invite(`Placeholder phone ${i}`);
      if (!invitation) throw new Error('Expected an invitation');
      const camera = await f.open();
      await exchange(camera, { type: 'join', invitation: invitation.secret });
      cameras.push(camera);
    }
    for (const broken of [[0xff, 0xff, 0, 0], [0x81, 0xff], []])
      expect(await byHand(f.origin, '/camera-signal', Buffer.from(broken))).toBe(
        'HTTP/1.1 503 Service Unavailable',
      );
    // And one let in to wait, or on another path, that breaks off there.
    f.hub.disconnect(f.hub.view()[0]?.id ?? '');
    await vi.waitFor(() => expect(cameras[0]?.readyState).toBe(WebSocket.CLOSED));
    expect(await byHand(f.origin, '/camera-signal', Buffer.from([0xff, 0xff, 0, 0]))).toBe(
      'HTTP/1.1 101 Switching Protocols',
    );
    expect(await byHand(f.origin, '/elsewhere', Buffer.from([0xff, 0xff, 0, 0]))).toBe(
      'HTTP/1.1 403 Forbidden',
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    expect(cameras.slice(1).map((camera) => camera.readyState)).toEqual([1, 1, 1]);
  });

  it('a refused caller that never closes keeps no connection (alpha.31)', async () => {
    const f = await fixture();
    for (let i = 0; i < 5; i++) {
      // Nobody reads the answer, so nothing closes at this end.
      const caller = tlsConnect({
        host: '127.0.0.1',
        port: Number(new URL(f.origin).port),
        rejectUnauthorized: false,
      });
      caller.on('error', () => undefined);
      onTestFinished(() => void caller.destroy());
      await once(caller, 'secureConnect');
      caller.write('GET /x HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    }
    const kept = () =>
      new Promise<number>((resolve) => {
        const { server } = f.server as unknown as { server: Server };
        server.getConnections((_error, count) => resolve(count));
      });
    await expect.poll(kept, { message: 'connections kept', timeout: 3000 }).toBe(0);
  });

  it('the oldest of one phone’s own waiting connections makes way for its newest (alpha.31)', async () => {
    oneAddress();
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const waiting = [await f.open(), await f.open(), await f.open(), await f.open()];
    const oldest = waiting[0];
    const newest = await f.open();
    expect(await exchange(newest, { type: 'join', invitation: invitation.secret })).toMatchObject({
      type: 'paired',
    });
    await vi.waitFor(() => expect(oldest?.readyState).toBe(WebSocket.CLOSED));
    expect(waiting.slice(1).map((client) => client.readyState)).toEqual([1, 1, 1]);
  });

  it('a camera too slow for its messages is let go, never told it is refused (alpha.31)', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const client = await f.open();
    await exchange(client, { type: 'join', invitation: invitation.secret });
    client.send(JSON.stringify({ type: 'ready', ready: true }));
    await vi.waitFor(() => expect(f.hub.view()[0]?.state).toBe('ready'));
    const receiver = f.hub.attach(invitation.cameraId, { signal: vi.fn(), closed: vi.fn() });
    if (!receiver) throw new Error('Expected a receiver');
    const [held] = (f.server as unknown as { clients: Set<{ socket: WebSocket }> }).clients;
    Object.defineProperty(held?.socket, 'bufferedAmount', { value: 256 * 1024 });
    const closed = once(client, 'close');
    receiver.signal(
      JSON.stringify({ type: 'offer', sessionId: receiver.sessionId, sdp: 'placeholder offer' }),
    );
    const [code] = (await closed) as [number, Buffer];
    expect(code, 'why the phone’s page heard its camera ended').not.toBe(1008);
    expect(f.hub.view()[0]?.state).toBe('disconnected');
  });

  it('pings without end end their connection, not Drashti’s memory (alpha.31)', async () => {
    const f = await fixture();
    const invitation = f.hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const client = await f.open();
    await exchange(client, { type: 'join', invitation: invitation.secret });
    for (let sent = 0; sent < 20_000 && client.readyState === WebSocket.OPEN; sent += 1000) {
      for (let i = 0; i < 1000; i++) client.ping(Buffer.alloc(125));
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    }
    await vi.waitFor(() => expect(client.readyState).not.toBe(WebSocket.OPEN), 3000);
  });

  it('does not leave a pending unauthenticated socket alive after shutdown', async () => {
    const f = await fixture();
    const client = await f.open();
    const closed = once(client, 'close');
    await f.server.stop();
    await closed;
    expect(f.hub.view()).toEqual([]);
  });
});
