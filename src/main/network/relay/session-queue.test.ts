import { afterEach, describe, expect, it } from 'vitest';
import { derivePairKey, generateIdentity, randomId } from '../../../shared/relay/crypto';
import type { RelayFrame } from '../../../shared/relay/protocol';
import { RelaySession } from '../../../shared/relay/session';
import { RelayHostClient } from './client';
import type { RelayClientSocket, RelayHostQueueFrame } from './client';
import { RelayUploadCap } from './upload-cap';

const ORIGIN = 'https://publisher.example';
const DEVICE = Buffer.alloc(16, 2).toString('base64url');
const clients: RelayHostClient[] = [];
afterEach(() => {
  for (const client of clients.splice(0)) client.stop();
});

class Clock {
  now = 0;
  serial = 0;
  jobs = new Map<number, { at: number; run: () => void }>();
  schedule = (run: () => void, delay: number): number => {
    const id = ++this.serial;
    this.jobs.set(id, { at: this.now + delay, run });
    return id;
  };
  cancel = (id: unknown): void => {
    if (typeof id === 'number') this.jobs.delete(id);
  };
  advance(ms: number): void {
    this.now += ms;
    for (const [id, job] of [...this.jobs].sort((a, b) => a[1].at - b[1].at)) {
      if (job.at <= this.now && this.jobs.delete(id)) job.run();
    }
  }
}

class Socket implements RelayClientSocket {
  readyState = 0;
  protocol = 'drashti-relay-v1';
  bufferedAmount = 0;
  sent: Uint8Array[] = [];
  failSend = false;
  waits: { count: number; resolve: () => void }[] = [];
  listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  on(event: string, listener: (...args: unknown[]) => void): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }
  emit(event: string): void {
    if (event === 'open') this.readyState = 1;
    if (event === 'close') this.readyState = 3;
    for (const listener of this.listeners.get(event) ?? []) listener();
  }
  send(bytes: Uint8Array, callback?: (error?: Error) => void): void {
    this.sent.push(new Uint8Array(bytes));
    for (const waiter of this.waits) if (this.sent.length >= waiter.count) waiter.resolve();
    this.waits = this.waits.filter((waiter) => this.sent.length < waiter.count);
    callback?.(this.failSend ? new Error('placeholder uncertain delivery') : undefined);
  }
  ping(): void {
    /* No heartbeat side effect in this socket fixture. */
  }
  terminate(): void {
    this.readyState = 3;
  }
  waitFor(count: number): Promise<void> {
    return this.sent.length >= count
      ? Promise.resolve()
      : new Promise((resolve) => {
          this.waits.push({ count, resolve });
        });
  }
}

async function nativePair(): Promise<{ host: RelaySession; phone: RelaySession }> {
  const hostIdentity = await generateIdentity();
  const phoneIdentity = await generateIdentity();
  const secret = randomId(32);
  const context = { origin: ORIGIN, room: Buffer.alloc(16, 1).toString('base64url'), device: DEVICE };
  const binding = {
    origin: ORIGIN,
    room: context.room,
    pairingId: randomId(),
    hostKey: hostIdentity.publicKey,
    phoneKey: phoneIdentity.publicKey,
  };
  const [hostPairKey, phonePairKey] = await Promise.all([
    derivePairKey(hostIdentity, phoneIdentity.publicKey, secret, binding),
    derivePairKey(phoneIdentity, hostIdentity.publicKey, secret, binding),
  ]);
  const [host, phone] = await Promise.all([
    RelaySession.create({
      role: 'host',
      context,
      pairKey: hostPairKey,
      identity: hostIdentity,
      peerPublicKey: phoneIdentity.publicKey,
    }),
    RelaySession.create({
      role: 'phone',
      context,
      pairKey: phonePairKey,
      identity: phoneIdentity,
      peerPublicKey: hostIdentity.publicKey,
    }),
  ]);
  await Promise.all([host.complete(phone.hello()), phone.complete(host.hello())]);
  const [hostConfirm, phoneConfirm] = await Promise.all([host.confirm(), phone.confirm()]);
  await Promise.all([host.open(phoneConfirm), phone.open(hostConfirm)]);
  return { host, phone };
}

async function connectedClient() {
  const clock = new Clock();
  const sockets: Socket[] = [];
  const client = new RelayHostClient(
    {
      endpoint: 'wss://relay.example/relay/v1',
      origin: ORIGIN,
      hostTicket: Buffer.alloc(32, 1).toString('base64url'),
      onPacket: () => {
        /* Inert test/fallback callback. */
      },
    },
    {
      now: () => clock.now,
      schedule: clock.schedule,
      cancel: clock.cancel,
      resolve: () => Promise.resolve([{ address: '8.8.8.8', family: 4 }]),
      socketFactory: () => {
        const socket = new Socket();
        sockets.push(socket);
        return socket;
      },
    },
  );
  clients.push(client);
  await client.start();
  const socket = sockets[0];
  if (!socket) throw new Error('Expected current transport');
  socket.emit('open');
  client.setUsage({ peers: 1, onAir: true, recording: false });
  return { client, clock, socket, sockets };
}

const encoded = (frame: RelayFrame): Uint8Array => new TextEncoder().encode(JSON.stringify(frame));
const decoded = (wire: Uint8Array): unknown => {
  expect(wire.subarray(0, 16)).toEqual(new Uint8Array(Buffer.from(DEVICE, 'base64url')));
  const value: unknown = JSON.parse(new TextDecoder().decode(wire.subarray(16)));
  return value;
};
async function readEveryHandedFrame(phone: RelaySession, wires: readonly Uint8Array[]): Promise<string[]> {
  const texts: string[] = [];
  for (const wire of wires) {
    const message = await phone.open(decoded(wire));
    expect(message.kind).toBe('data');
    texts.push(new TextDecoder().decode(message.payload));
  }
  return texts;
}
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}
function channel(host: RelaySession) {
  return {
    seal: async (owned: Uint8Array) => encoded(await host.send(owned)),
    close: () => {
      host.close();
    },
    current: () => host.state() === 'confirmed',
  };
}
function nativeJob(
  callbacks: ReturnType<typeof channel>,
  kind: 'feed' | 'picture',
  key: string,
  text: string,
): RelayHostQueueFrame {
  return {
    kind,
    key,
    deviceId: DEVICE,
    bytes: new TextEncoder().encode(text),
    maxEncryptedBytes: 4096,
    ...callbacks,
  };
}
function counter(wire: Uint8Array): string {
  const value = decoded(wire);
  if (!value || typeof value !== 'object' || !('counter' in value) || typeof value.counter !== 'string')
    throw new Error('Expected authenticated counter');
  return value.counter;
}

describe('native strict relay counters composed with upload policy', () => {
  it('prioritizes feed over picture while every handed frame decrypts with contiguous native counters', async () => {
    const { host, phone } = await nativePair();
    const { client, clock, socket } = await connectedClient();
    const callbacks = channel(host);
    expect(client.queue(nativeJob(callbacks, 'picture', 'page', 'placeholder picture'))).toBe('queued');
    expect(client.queue(nativeJob(callbacks, 'feed', 'feed', 'placeholder feed'))).toBe('queued');
    clock.now = 1000;
    client.setUsage({ peers: 1, onAir: true, recording: false });
    await socket.waitFor(2);
    expect(socket.sent).toHaveLength(2);
    expect(await readEveryHandedFrame(phone, socket.sent)).toEqual([
      'placeholder feed',
      'placeholder picture',
    ]);
    expect(socket.sent.map(counter)).toEqual(['1', '2']);
    expect(phone.state()).toBe('confirmed');
  });

  it('coalesces same-key pictures before assigning a counter and decrypts the newest picture without a gap', async () => {
    const { host, phone } = await nativePair();
    const { client, clock, socket } = await connectedClient();
    const callbacks = channel(host);
    expect(client.queue(nativeJob(callbacks, 'picture', 'page', 'placeholder old picture'))).toBe('queued');
    expect(client.queue(nativeJob(callbacks, 'picture', 'page', 'placeholder current picture'))).toBe(
      'queued',
    );
    clock.now = 1000;
    client.setUsage({ peers: 1, onAir: true, recording: false });
    await socket.waitFor(1);
    expect(socket.sent).toHaveLength(1);
    expect(await readEveryHandedFrame(phone, socket.sent)).toEqual(['placeholder current picture']);
    expect(socket.sent.map(counter)).toEqual(['1']);
    expect(phone.state()).toBe('confirmed');
  });

  it.each(['send-failure', 'stop'] as const)(
    'closes the reserved native channel on %s and never replays into a new transport generation',
    async (reason) => {
      const { host } = await nativePair();
      const { client, clock, socket, sockets } = await connectedClient();
      const job = nativeJob(channel(host), 'feed', 'once', 'placeholder once');
      expect(client.queue(job)).toBe('queued');
      if (reason === 'send-failure') {
        socket.failSend = true;
        clock.now = 1000;
        client.setUsage({ peers: 1, onAir: true, recording: false });
        await socket.waitFor(1);
        expect(client.status().state).toBe('waiting');
        expect(socket.sent).toHaveLength(1);
        clock.advance(1000);
        await settle();
        sockets.at(-1)?.emit('open');
        client.setUsage({ peers: 1, onAir: true, recording: false });
        clock.now += 1000;
        client.setUsage({ peers: 1, onAir: true, recording: false });
        expect(sockets.at(-1)?.sent).toHaveLength(0);
      } else {
        client.stop();
        clock.advance(100_000);
        await settle();
        expect(socket.sent).toHaveLength(0);
        expect(sockets).toHaveLength(1);
        expect(client.status().state).toBe('stopped');
      }
      expect(host.state()).toBe('closed');
      await expect(host.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
    },
  );

  it('serializes only numeric queue statistics and keeps owned material, keys and arrays out of introspection', () => {
    const cap = new RelayUploadCap(() => 0);
    cap.setState({ peers: 1, onAir: true, recording: false });
    expect(
      cap.enqueue({
        kind: 'feed',
        key: 'private-queue-key',
        bytes: new TextEncoder().encode('placeholder private job material'),
        cost: 1000,
      }),
    ).toBe('queued');
    expect(Object.keys(cap)).toEqual([]);
    const json = JSON.stringify(cap);
    expect(json).not.toContain('private-queue-key');
    expect(json).not.toContain('placeholder');
    expect(json).not.toContain('[');
    expect(
      Object.values(cap.snapshot()).every((value) => typeof value === 'number' && Number.isFinite(value)),
    ).toBe(true);
  });

  it('never coalesces or overtakes a picture after its native counter can have been reserved', async () => {
    const { host, phone } = await nativePair();
    const { client, clock, socket } = await connectedClient();
    let started: (() => void) | undefined;
    const reserved = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const callbacks = channel(host);
    const first = nativeJob(callbacks, 'picture', 'page', 'placeholder selected picture');
    first.seal = async (owned) => {
      const frame = await host.send(owned);
      started?.();
      await gate;
      return encoded(frame);
    };
    clock.now = 1000;
    expect(client.queue(first)).toBe('queued');
    await reserved;
    expect(client.queue(nativeJob(callbacks, 'picture', 'page', 'placeholder newest picture'))).toBe(
      'queued',
    );
    expect(client.queue(nativeJob(callbacks, 'feed', 'feed', 'placeholder feed'))).toBe('queued');
    expect(socket.sent).toHaveLength(0);
    expect(client.status().queuedFrames).toBe(3);
    release?.();
    await socket.waitFor(3);
    expect(await readEveryHandedFrame(phone, socket.sent)).toEqual([
      'placeholder selected picture',
      'placeholder feed',
      'placeholder newest picture',
    ]);
    expect(socket.sent.map(counter)).toEqual(['1', '2', '3']);
  });

  it('charges the current live mode at actual handoff when native sealing began with idle credit', async () => {
    const { host, phone } = await nativePair();
    const { client, clock, socket } = await connectedClient();
    client.setUsage({ peers: 1, onAir: false, recording: false });
    let started: (() => void) | undefined;
    const reserved = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let seals = 0;
    const callbacks = channel(host);
    const seal = async (owned: Uint8Array): Promise<Uint8Array> => {
      const frame = await host.send(owned);
      seals += 1;
      if (seals === 1) {
        started?.();
        await gate;
      }
      const bytes = new Uint8Array(65536).fill(0x20);
      bytes.set(encoded(frame));
      return bytes;
    };
    clock.now = 1000;
    expect(
      client.queue({
        ...nativeJob(callbacks, 'feed', 'first', 'placeholder first'),
        maxEncryptedBytes: 65536,
        seal,
      }),
    ).toBe('queued');
    await reserved;
    expect(
      client.queue({
        ...nativeJob(callbacks, 'feed', 'second', 'placeholder second'),
        maxEncryptedBytes: 65536,
        seal,
      }),
    ).toBe('queued');
    client.setUsage({ peers: 1, onAir: true, recording: false });
    release?.();
    await socket.waitFor(1);
    await settle();
    expect(socket.sent).toHaveLength(1);
    expect(seals).toBe(1);
    expect(client.status().queuedFrames).toBe(1);
    clock.now += 1000;
    client.setUsage({ peers: 1, onAir: true, recording: false });
    await socket.waitFor(2);
    expect(await readEveryHandedFrame(phone, socket.sent)).toEqual([
      'placeholder first',
      'placeholder second',
    ]);
    expect(socket.sent.map(counter)).toEqual(['1', '2']);
  });

  it('closes a selected native channel before wiping material on stop and drops late crypto into a new generation', async () => {
    const { host } = await nativePair();
    const { client, clock, socket, sockets } = await connectedClient();
    let started: (() => void) | undefined;
    const reserved = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let owned: Uint8Array | undefined;
    let closeSawMaterial = false;
    let closes = 0;
    const callbacks = channel(host);
    const job = nativeJob(callbacks, 'feed', 'once', 'placeholder private selected material');
    job.seal = async (bytes) => {
      owned = bytes;
      const frame = await host.send(bytes);
      started?.();
      await gate;
      return encoded(frame);
    };
    job.close = () => {
      closes += 1;
      closeSawMaterial = owned?.some((byte) => byte !== 0) ?? false;
      host.close();
    };
    clock.now = 1000;
    expect(client.queue(job)).toBe('queued');
    await reserved;
    expect(JSON.stringify(client)).not.toContain('placeholder');
    expect(JSON.stringify(client)).not.toContain('[');
    client.stop();
    expect(host.state()).toBe('closed');
    expect(closes).toBe(1);
    expect(closeSawMaterial).toBe(true);
    expect(owned?.every((byte) => byte === 0)).toBe(true);
    await client.start();
    sockets.at(-1)?.emit('open');
    client.setUsage({ peers: 1, onAir: true, recording: false });
    release?.();
    await settle();
    expect(socket.sent).toHaveLength(0);
    expect(sockets.at(-1)?.sent).toHaveLength(0);
    expect(client.status().state).toBe('connected');
    expect(closes).toBe(1);
  });

  it('captures the trusted sealer, close and current callbacks and material before any asynchronous work', async () => {
    const { host, phone } = await nativePair();
    const { client, clock, socket } = await connectedClient();
    let originalClose = 0;
    let replaced = 0;
    const callbacks = channel(host);
    const job = nativeJob(callbacks, 'feed', 'capture', 'placeholder original material');
    job.close = () => {
      originalClose += 1;
      host.close();
    };
    expect(client.queue(job)).toBe('queued');
    job.bytes.fill(0);
    job.seal = () => {
      replaced += 1;
      return Promise.reject(new Error('placeholder replaced'));
    };
    job.close = () => {
      replaced += 1;
    };
    job.current = () => false;
    clock.now = 1000;
    client.setUsage({ peers: 1, onAir: true, recording: false });
    await socket.waitFor(1);
    expect(await readEveryHandedFrame(phone, socket.sent)).toEqual(['placeholder original material']);
    client.stop();
    expect(originalClose).toBe(1);
    expect(replaced).toBe(0);
  });

  it.each(['current-revoked', 'zero-peers'] as const)(
    'closes a gated native reservation on %s before any subsequent seal or handoff',
    async (reason) => {
      const { host } = await nativePair();
      const { client, clock, socket } = await connectedClient();
      let started: (() => void) | undefined;
      const reserved = new Promise<void>((resolve) => {
        started = resolve;
      });
      let release: (() => void) | undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let live = true;
      let closes = 0;
      let seals = 0;
      let owned: Uint8Array | undefined;
      let closedBeforeWipe = false;
      const callbacks = {
        seal: async (bytes: Uint8Array): Promise<Uint8Array> => {
          seals += 1;
          owned = bytes;
          const frame = await host.send(bytes);
          started?.();
          await gate;
          return encoded(frame);
        },
        close: () => {
          closes += 1;
          closedBeforeWipe = owned?.some((byte) => byte !== 0) ?? false;
          host.close();
        },
        current: () => live && host.state() === 'confirmed',
      };
      clock.now = 1000;
      expect(
        client.queue(nativeJob(callbacks, 'feed', 'selected', 'placeholder selected private material')),
      ).toBe('queued');
      await reserved;
      expect(
        client.queue(nativeJob(callbacks, 'feed', 'following', 'placeholder following private material')),
      ).toBe('queued');
      expect(client.status().queuedFrames).toBe(2);
      expect(socket.sent).toHaveLength(0);
      if (reason === 'current-revoked') live = false;
      client.setUsage({ peers: reason === 'zero-peers' ? 0 : 1, onAir: true, recording: false });
      expect(client.status().state).toBe('waiting');
      expect(client.status().queuedFrames).toBe(0);
      expect(host.state()).toBe('closed');
      expect(closes).toBe(1);
      expect(closedBeforeWipe).toBe(true);
      expect(owned?.every((byte) => byte === 0)).toBe(true);
      const stopped = client.status();
      release?.();
      await settle();
      expect(client.status()).toEqual(stopped);
      expect(socket.sent).toHaveLength(0);
      expect(seals).toBe(1);
      expect(closes).toBe(1);
      await expect(host.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
    },
  );
});
