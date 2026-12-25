import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { CAMERA_SESSION_PROTOCOL, type WirelessCameraView } from '../../shared/phones/wireless-camera';
import { makeAuthority } from '../stream/testing/made-up-ca';
import { CameraSecureServer } from './secure-server';
import { outlive, runCameraWorker } from './worker-run';
import type { CameraWorkerAnswer, FromCameraWorker, ToCameraWorker } from './worker-protocol';

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0).reverse()) await clean();
  vi.restoreAllMocks();
});
function fixture(firstStartGate?: Promise<void>) {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-camera-runtime-'));
  cleanups.push(() => rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  mkdirSync(join(directory, 'assets'));
  writeFileSync(join(directory, 'camera.html'), '<title>Generated camera test</title>');
  const identity = makeAuthority();
  const options = {
    origin: 'https://127.0.0.1:0',
    bind: '127.0.0.1',
    port: 0,
    webDir: directory,
    tls: { cert: identity.certPem, key: identity.keyPem },
  };
  const messages: FromCameraWorker[] = [];
  const callbacks = new Map<string, (answer: CameraWorkerAnswer) => void>();
  let server: CameraSecureServer | null = null;
  let opened = false;
  let listeners = 0;
  const run = runCameraWorker(
    (message) => {
      messages.push(message);
      if (message.type === 'reply') {
        callbacks.get(message.requestId)?.(message.answer);
        callbacks.delete(message.requestId);
      }
    },
    (options, hub) => {
      const created = new CameraSecureServer(options, hub);
      server = created;
      const first = ++listeners === 1;
      return {
        start: async () => {
          await created.start();
          opened = true;
          if (first && firstStartGate) await firstStartGate;
        },
        stop: () => created.stop(),
      };
    },
  );
  function request(message: ToCameraWorker & { requestId: string }): Promise<CameraWorkerAnswer> {
    return new Promise((resolve) => {
      callbacks.set(message.requestId, resolve);
      run(message);
    });
  }
  cleanups.push(async () => {
    await request({ type: 'stop', requestId: randomUUID() });
  });
  const view = (): WirelessCameraView[] => {
    const message = [...messages].reverse().find((message) => message.type === 'view');
    return message?.type === 'view' ? message.view : [];
  };
  const origin = () => {
    if (!server) throw new Error('Expected the generated TLS listener');
    return server.publicOrigin;
  };
  const socket = async () => {
    const url = new URL('/camera-signal', origin());
    url.protocol = 'wss:';
    const client = new WebSocket(url, CAMERA_SESSION_PROTOCOL, { ca: identity.caPem, origin: origin() });
    client.on('error', () => undefined);
    cleanups.push(() => client.terminate());
    await once(client, 'open');
    return client;
  };
  const pair = async (cameraId: string) => {
    const reply = await request({ type: 'invite', cameraId, requestId: randomUUID() });
    if (!reply.ok || !('invitation' in reply)) throw new Error('Expected a generated invitation');
    const phone = await socket();
    const paired = once(phone, 'message');
    phone.send(JSON.stringify({ type: 'join', invitation: reply.invitation.secret }));
    await paired;
    phone.send(JSON.stringify({ type: 'ready', ready: true }));
    await vi.waitFor(() => expect(view().find((camera) => camera.id === cameraId)?.state).toBe('ready'));
    return phone;
  };
  return { run, request, messages, options, socket, pair, view, origin, opened: () => opened };
}

describe('the production camera utility runtime over generated TLS', () => {
  it('cancels an unreturned invite and an attached lease; an unrelated receiver and phone remain alive', async () => {
    const f = fixture();
    const first = randomUUID();
    const second = randomUUID();
    f.run({
      type: 'restore',
      inputs: [
        { id: first, name: 'Generated phone A' },
        { id: second, name: 'Generated phone B' },
      ],
    });
    expect(await f.request({ type: 'start', requestId: randomUUID(), options: f.options })).toEqual({
      ok: true,
    });
    const requestId = randomUUID();
    const reply = await f.request({ type: 'invite', requestId, cameraId: first });
    if (!reply.ok || !('invitation' in reply)) throw new Error('Expected an invitation');
    f.run({ type: 'cancel', requestId });
    const refused = await f.socket();
    const closed = once(refused, 'close');
    refused.send(JSON.stringify({ type: 'join', invitation: reply.invitation.secret }));
    expect((await closed)[0]).toBe(1008);
    const phoneA = await f.pair(first);
    const phoneB = await f.pair(second);
    const pendingId = randomUUID();
    const lease = await f.request({
      type: 'attach',
      requestId: pendingId,
      cameraId: first,
      owner: 'owner A',
    });
    const other = await f.request({
      type: 'attach',
      requestId: randomUUID(),
      cameraId: second,
      owner: 'owner B',
    });
    if (!lease.ok || !('sessionId' in lease) || !other.ok || !('sessionId' in other))
      throw new Error('Expected receiver leases');
    f.run({ type: 'cancel', requestId: pendingId });
    expect(f.messages).toContainEqual({ type: 'closed', owner: 'owner A', sessionId: lease.sessionId });
    expect(f.view().find((camera) => camera.id === second)?.receivers).toBe(1);
    expect(phoneA.readyState).toBe(WebSocket.OPEN);
    expect(phoneB.readyState).toBe(WebSocket.OPEN);
    // A forged owner cannot release the other page's exact lease.
    f.run({ type: 'release', owner: 'owner A', sessionId: other.sessionId });
    expect(f.view().find((camera) => camera.id === second)?.receivers).toBe(1);
  });

  it('removed inputs revoke their invitation, reconnect credential and every receiver immediately', async () => {
    const f = fixture();
    const id = randomUUID();
    f.run({ type: 'restore', inputs: [{ id, name: 'Generated phone' }] });
    expect(await f.request({ type: 'start', requestId: randomUUID(), options: f.options })).toEqual({
      ok: true,
    });
    const phone = await f.pair(id);
    const lease = await f.request({ type: 'attach', requestId: randomUUID(), cameraId: id, owner: 'owner' });
    if (!lease.ok || !('sessionId' in lease)) throw new Error('Expected receiver');
    const closed = once(phone, 'close');
    f.run({ type: 'restore', inputs: [] });
    await closed;
    expect(f.view()).toEqual([]);
    expect(f.messages).toContainEqual({ type: 'closed', owner: 'owner', sessionId: lease.sessionId });
    expect(await f.request({ type: 'invite', requestId: randomUUID(), cameraId: id })).toEqual({ ok: false });
    expect(
      await f.request({ type: 'attach', requestId: randomUUID(), cameraId: id, owner: 'owner' }),
    ).toEqual({ ok: false });
  });

  it('cancelling a start closes that exact listener and a late completion cannot stop its replacement', async () => {
    let complete: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const f = fixture(gate);
    const requestId = randomUUID();
    const old = f.request({ type: 'start', requestId, options: f.options });
    await vi.waitFor(() => expect(f.opened()).toBe(true));
    f.run({ type: 'cancel', requestId });
    const next = f.request({ type: 'start', requestId: randomUUID(), options: f.options });
    expect(await next).toEqual({ ok: true });
    complete?.();
    expect(await old).toEqual({ ok: false });
    const cameraId = randomUUID();
    f.run({ type: 'restore', inputs: [{ id: cameraId, name: 'Replacement phone' }] });
    const phone = await f.pair(cameraId);
    expect(phone.readyState).toBe(WebSocket.OPEN);
  });
});

it('an error nobody handled is told by its kind alone, only so many times, and ends nothing (alpha.31)', () => {
  const process = new EventEmitter();
  const told: FromCameraWorker[] = [];
  outlive(process, (message) => told.push(message));
  process.emit('uncaughtException', new RangeError('Invalid frame: placeholder words of a phone'));
  expect(told).toEqual([{ type: 'trouble', error: 'RangeError' }]);
  for (let i = 0; i < 1000; i++) process.emit('uncaughtException', 'placeholder');
  expect(told).toHaveLength(20);
  expect(JSON.stringify(told)).not.toContain('placeholder');
});
