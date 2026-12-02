import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { RelayHostClient, relayPublicAddress, relayWireCost } from './client';
import type {
  RelayClientSocket,
  RelayHostClientOptions,
  RelayHostQueueFrame,
  RelaySocketOptions,
} from './client';
import { ReferenceRelayServer } from './reference-server';
import { hashRelayTicket } from './room';
import type { RelayPacket } from './room';

const HOST = Buffer.alloc(32, 1).toString('base64url');
const PHONE = Buffer.alloc(32, 2).toString('base64url');
const DEVICE = Buffer.alloc(16, 2).toString('base64url');
const ORIGIN = 'https://publisher.example';
const ENDPOINT = 'wss://relay.example/relay/v1';
const clients: RelayHostClient[] = [];
const realSockets: WebSocket[] = [];
let reference: ReferenceRelayServer | null = null;

afterEach(async () => {
  for (const client of clients.splice(0)) client.stop();
  for (const socket of realSockets.splice(0)) socket.terminate();
  await reference?.stop();
  reference = null;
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
  pings = 0;
  terminated = 0;
  failSend = false;
  deferSendCallbacks = false;
  sendCallbacks: ((error?: Error) => void)[] = [];
  listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  on(event: string, listener: (...args: unknown[]) => void): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }
  emit(event: string, ...args: unknown[]): void {
    if (event === 'open') this.readyState = 1;
    if (event === 'close') this.readyState = 3;
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
  send(bytes: Uint8Array, callback?: (error?: Error) => void): void {
    this.sent.push(new Uint8Array(bytes));
    if (this.deferSendCallbacks && callback) this.sendCallbacks.push(callback);
    else if (this.failSend) callback?.(new Error('placeholder transport failure'));
    else callback?.();
  }
  completeSend(error?: Error): void {
    const callback = this.sendCallbacks.shift();
    if (!callback) throw new Error('Expected deferred transport callback');
    callback(error);
  }
  ping(): void {
    this.pings += 1;
  }
  terminate(): void {
    this.terminated += 1;
    this.readyState = 3;
  }
}

function fixture(overrides: Partial<RelayHostClientOptions> = {}) {
  const clock = new Clock();
  const opened: {
    socket: Socket;
    url: string;
    protocols: readonly string[];
    options: Readonly<RelaySocketOptions>;
  }[] = [];
  const packets: Readonly<RelayPacket>[] = [];
  let resolved = 0;
  let addresses = [{ address: '8.8.8.8', family: 4 }];
  const client = new RelayHostClient(
    {
      endpoint: ENDPOINT,
      origin: ORIGIN,
      hostTicket: HOST,
      onPacket: (packet) => {
        packets.push(packet);
      },
      ...overrides,
    },
    {
      now: () => clock.now,
      schedule: clock.schedule,
      cancel: clock.cancel,
      resolve: () => {
        resolved += 1;
        return Promise.resolve(addresses);
      },
      socketFactory: (url, protocols, options) => {
        const socket = new Socket();
        opened.push({ socket, url, protocols, options });
        return socket;
      },
    },
  );
  clients.push(client);
  return {
    client,
    clock,
    opened,
    packets,
    resolutions: () => resolved,
    setAddresses: (value: typeof addresses) => {
      addresses = value;
    },
  };
}

/** Existing transport contracts now supply a trusted lazy sealer; source bytes are copied by the private queue. */
function job(frame: Pick<RelayHostQueueFrame, 'kind' | 'key' | 'deviceId' | 'bytes'>): RelayHostQueueFrame {
  return {
    ...frame,
    maxEncryptedBytes: frame.bytes.byteLength,
    seal: (owned) => Promise.resolve(new Uint8Array(owned)),
    close: () => {
      /* Inert test/fallback callback. */
    },
    current: () => true,
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

function first(state: ReturnType<typeof fixture>): Socket {
  const socket = state.opened[0]?.socket;
  if (!socket) throw new Error('Expected injected socket');
  return socket;
}

describe('independent relay host client', () => {
  it('accepts the exact selected WebSocket protocol before announcing connected', async () => {
    const state = fixture();
    await state.client.start();
    expect(first(state).protocol).toBe('drashti-relay-v1');
    first(state).emit('open');
    expect(state.client.status().state).toBe('connected');
  });

  it.each(['', 'drashti-relay-v0', 'unexpected'])(
    'refuses selected WebSocket protocol %s before any application handoff',
    async (protocol) => {
      const state = fixture();
      await state.client.start();
      first(state).protocol = protocol;
      first(state).emit('open');
      expect(state.client.status().state).toBe('waiting');
      expect(first(state).sent).toHaveLength(0);
    },
  );

  it('keeps strict TLS/redirect/compression bounds and sends a ticket only as a subprotocol', async () => {
    const state = fixture();
    await state.client.start();
    const opened = state.opened[0];
    if (!opened) throw new Error('Expected injected connection');
    expect(opened.url).toBe(ENDPOINT);
    expect(opened.protocols).toEqual(['drashti-relay-v1', 'role.host', `ticket.${HOST}`]);
    expect(opened.options).toMatchObject({
      origin: ORIGIN,
      rejectUnauthorized: true,
      followRedirects: false,
      maxRedirects: 0,
      perMessageDeflate: false,
      handshakeTimeout: 5000,
      maxPayload: 1024 * 1024,
      servername: 'relay.example',
    });
    expect(opened.options.ca).toBeUndefined();
    expect(opened.options.headers).toBeUndefined();
    expect(opened.options.checkServerIdentity).toBeUndefined();
    expect(opened.url).not.toContain(HOST);
    // These are deterministic option contracts, not a claim that a real TLS connection was made.
    expect(state.client.status().state).toBe('connecting');
  });

  it('pins the checked DNS result and never asks DNS again inside socket lookup', async () => {
    const state = fixture();
    const answers = [{ address: '8.8.8.8', family: 4 }];
    state.setAddresses(answers);
    await state.client.start();
    answers[0] = { address: '127.0.0.1', family: 4 };
    const lookup = state.opened[0]?.options.lookup;
    if (!lookup) throw new Error('Expected pinned lookup');
    const found = await new Promise<unknown>((resolve, reject) => {
      lookup('relay.example', { all: true }, (error, address) => {
        if (error) reject(error);
        else resolve(address);
      });
    });
    expect(found).toEqual([{ address: '8.8.8.8', family: 4 }]);
    expect(state.resolutions()).toBe(1);
  });

  it.each([
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.0.0.1',
    '192.0.2.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '240.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '2002:7f00:1::',
    '3fff::1',
    '64:ff9b::808:808',
    '::ffff:8.8.8.8',
    '0:0:0:0:0:ffff:0808:0808',
    'not-an-ip',
  ])('rejects unsafe or mapped DNS answer %s even mixed with a public answer', async (address) => {
    const state = fixture();
    const family = address.includes(':') ? 6 : 4;
    state.setAddresses([
      { address: '8.8.8.8', family: 4 },
      { address, family },
    ]);
    await state.client.start();
    expect(state.opened).toHaveLength(0);
    expect(state.client.status().state).toBe('waiting');
    expect(state.clock.jobs.size).toBe(1);
  });

  it('requires a canonical WSS endpoint and explicit HTTPS publisher origin without normalizing private settings', () => {
    for (const endpoint of [
      'ws://relay.example/relay/v1',
      'https://relay.example/relay/v1',
      'wss://user:pass@relay.example/relay/v1',
      'wss://relay.example/relay/v1?x=1',
      'wss://relay.example/relay/v1#x',
      'wss://relay.example/other',
      'ws://127.0.0.1:12345/relay/v1',
    ]) {
      expect(() => fixture({ endpoint })).toThrow('Relay client refused');
    }
    for (const origin of [
      'http://publisher.example',
      'https://publisher.example/',
      'https://user:pass@publisher.example',
      'null',
    ]) {
      expect(() => fixture({ origin })).toThrow('Relay client refused');
    }
    expect(() => fixture({ hostTicket: 'placeholder' })).toThrow('Relay client refused');
  });

  it('accepts only actual public unicast in the policy and conservatively charges complete application-wire cost', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
      expect(relayPublicAddress(address)).toBe(true);
    expect(relayPublicAddress('::ffff:8.8.8.8')).toBe(false);
    expect(relayWireCost(1)).toBe(799);
    expect(relayWireCost(65536)).toBe(85_278);
    expect(() => relayWireCost(0)).toThrow('Relay client refused');
    expect(() => relayWireCost(65537)).toThrow('Relay client refused');
  });

  it('backs off 1,2,4 seconds up to 60 with one timer and fresh DNS on every actual attempt', async () => {
    const state = fixture();
    await state.client.start();
    for (const delay of [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]) {
      const socket = state.opened.at(-1)?.socket;
      if (!socket) throw new Error('Expected reconnect socket');
      socket.emit('error', new Error('placeholder private transport error'));
      socket.emit('close');
      expect(state.client.status().retryInMs).toBe(delay);
      expect(state.clock.jobs.size).toBe(1);
      const count = state.opened.length;
      state.clock.advance(delay - 1);
      await settle();
      expect(state.opened).toHaveLength(count);
      state.clock.advance(1);
      await settle();
      expect(state.opened).toHaveLength(count + 1);
      expect(state.resolutions()).toBe(count + 1);
    }
    state.client.stop();
    expect(state.clock.jobs.size).toBe(0);
  });

  it('cannot resurrect after stop or deliver stale open/data/close callbacks from an old generation', async () => {
    const state = fixture();
    await state.client.start();
    const old = first(state);
    state.client.stop();
    old.emit('open');
    old.emit('message', Buffer.concat([Buffer.from(DEVICE, 'base64url'), Buffer.from([1])]), true);
    old.emit('close');
    state.clock.advance(100_000);
    await settle();
    expect(state.client.status().state).toBe('stopped');
    expect(state.packets).toHaveLength(0);
    expect(state.opened).toHaveLength(1);
    expect(state.clock.jobs.size).toBe(0);
  });

  it('drops stopped DNS completion without creating a socket or retry timer', async () => {
    const clock = new Clock();
    let finish: ((value: { address: string; family: number }[]) => void) | undefined;
    let factories = 0;
    const client = new RelayHostClient(
      {
        endpoint: ENDPOINT,
        origin: ORIGIN,
        hostTicket: HOST,
        onPacket: () => {
          /* Inert test/fallback callback. */
        },
      },
      {
        now: () => clock.now,
        schedule: clock.schedule,
        cancel: clock.cancel,
        resolve: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
        socketFactory: () => {
          factories += 1;
          return new Socket();
        },
      },
    );
    clients.push(client);
    const started = client.start().catch(() => undefined);
    client.stop();
    if (!finish) {
      await started;
      throw new Error('Client did not begin the required DNS lookup');
    }
    finish([{ address: '8.8.8.8', family: 4 }]);
    await started;
    expect(factories).toBe(0);
    expect(client.status().state).toBe('stopped');
    expect(clock.jobs.size).toBe(0);
  });

  it('queues only a current connected generation and purges all application bytes at zero peers or close', async () => {
    const state = fixture();
    const frame = { kind: 'feed' as const, key: 'feed', deviceId: DEVICE, bytes: new Uint8Array([7]) };
    expect(state.client.queue(job(frame))).toBe('slow');
    await state.client.start();
    first(state).emit('open');
    expect(state.client.queue(job(frame))).toBe('slow');
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    expect(state.client.queue(job(frame))).toBe('queued');
    expect(state.client.status().queuedFrames).toBe(1);
    state.client.setUsage({ peers: 0, onAir: true, recording: false });
    expect(state.client.status().queuedFrames).toBe(0);
    state.clock.advance(1000);
    expect(first(state).sent).toHaveLength(0);
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    expect(state.client.queue(job(frame))).toBe('queued');
    first(state).emit('close');
    expect(state.client.status().queuedFrames).toBe(0);
    state.clock.advance(1000);
    await settle();
    state.opened.at(-1)?.socket.emit('open');
    state.clock.advance(1000);
    expect(state.opened.at(-1)?.socket.sent).toHaveLength(0);
  });

  it('uses live/recording cap before drain, captures bytes, and never refunds or replays failed sends', async () => {
    const state = fixture();
    await state.client.start();
    const socket = first(state);
    socket.emit('open');
    state.client.setUsage({ peers: 1, onAir: false, recording: true });
    const bytes = new Uint8Array(65536).fill(7);
    expect(state.client.queue(job({ kind: 'feed', key: 'a', deviceId: DEVICE, bytes }))).toBe('queued');
    expect(state.client.queue(job({ kind: 'feed', key: 'b', deviceId: DEVICE, bytes }))).toBe('queued');
    bytes.fill(9);
    state.clock.advance(1000);
    await settle();
    expect(socket.sent).toHaveLength(1);
    expect(socket.sent[0]?.[16]).toBe(7);
    expect(state.client.status().queuedFrames).toBe(1);
    socket.failSend = true;
    state.clock.advance(1000);
    await settle();
    expect(state.client.status().state).toBe('waiting');
    expect(state.client.status().queuedFrames).toBe(0);
    state.clock.advance(1000);
    await settle();
    state.opened.at(-1)?.socket.emit('open');
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    state.clock.advance(1000);
    expect(state.opened.at(-1)?.socket.sent).toHaveLength(0);
  });

  it('closes the handed-off channel on an asynchronous write error and never resubmits its frame', async () => {
    const state = fixture();
    await state.client.start();
    const socket = first(state);
    socket.emit('open');
    socket.deferSendCallbacks = true;
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    let closes = 0;
    const queued = {
      ...job({ kind: 'feed', key: 'async-once', deviceId: DEVICE, bytes: new Uint8Array([7]) }),
      close: () => {
        closes += 1;
      },
    };
    expect(state.client.queue(queued)).toBe('queued');
    state.clock.advance(1000);
    await settle();
    expect(socket.sent).toHaveLength(1);
    expect(socket.sendCallbacks).toHaveLength(1);
    expect(state.client.status().state).toBe('connected');
    expect(state.client.status().queuedFrames).toBe(0);
    expect(closes).toBe(0);
    socket.completeSend(new Error('placeholder asynchronous uncertain delivery'));
    expect(state.client.status().state).toBe('waiting');
    expect(state.client.status().queuedFrames).toBe(0);
    expect(closes).toBe(1);
    state.clock.advance(1000);
    await settle();
    const next = state.opened.at(-1)?.socket;
    if (!next || next === socket) throw new Error('Expected fresh transport');
    next.emit('open');
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    state.clock.advance(1000);
    await settle();
    expect(next.sent).toHaveLength(0);
    expect(closes).toBe(1);
  });

  it('ignores an old asynchronous write error after restart and closes only the old channel', async () => {
    const state = fixture();
    await state.client.start();
    const old = first(state);
    old.emit('open');
    old.deferSendCallbacks = true;
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    let oldCloses = 0;
    let newCloses = 0;
    expect(
      state.client.queue({
        ...job({ kind: 'feed', key: 'old', deviceId: DEVICE, bytes: new Uint8Array([1]) }),
        close: () => {
          oldCloses += 1;
        },
      }),
    ).toBe('queued');
    state.clock.advance(1000);
    await settle();
    expect(old.sent).toHaveLength(1);
    expect(old.sendCallbacks).toHaveLength(1);
    state.client.stop();
    expect(oldCloses).toBe(1);
    await state.client.start();
    const current = state.opened.at(-1)?.socket;
    if (!current || current === old) throw new Error('Expected independent new transport');
    current.emit('open');
    current.deferSendCallbacks = true;
    state.client.setUsage({ peers: 1, onAir: true, recording: false });
    expect(
      state.client.queue({
        ...job({ kind: 'feed', key: 'new', deviceId: DEVICE, bytes: new Uint8Array([2]) }),
        close: () => {
          newCloses += 1;
        },
      }),
    ).toBe('queued');
    state.clock.advance(1000);
    await settle();
    expect(current.sent).toHaveLength(1);
    expect(current.sendCallbacks).toHaveLength(1);
    const before = state.client.status();
    old.completeSend(new Error('placeholder obsolete asynchronous write error'));
    expect(state.client.status()).toEqual(before);
    expect(state.client.status().state).toBe('connected');
    expect(current.terminated).toBe(0);
    expect(oldCloses).toBe(1);
    expect(newCloses).toBe(0);
    current.completeSend();
    state.client.stop();
    expect(oldCloses).toBe(1);
    expect(newCloses).toBe(1);
  });

  it('rejects overfull transport buffers and malformed packets and closes on callback failure without metadata leakage', async () => {
    const slow = fixture();
    await slow.client.start();
    first(slow).emit('open');
    slow.client.setUsage({ peers: 1, onAir: true, recording: false });
    first(slow).bufferedAmount = 1024 * 1024;
    slow.clock.advance(1000);
    expect(
      slow.client.queue(job({ kind: 'feed', key: 'a', deviceId: DEVICE, bytes: new Uint8Array([1]) })),
    ).toBe('queued');
    expect(slow.client.status().state).toBe('waiting');
    expect(first(slow).sent).toHaveLength(0);
    const malformed = fixture();
    await malformed.client.start();
    first(malformed).emit('open');
    first(malformed).emit('message', Buffer.alloc(16), true);
    expect(malformed.client.status().state).toBe('waiting');
    const badCallback = fixture({
      onPacket: () => {
        throw new Error(`placeholder ${HOST}`);
      },
    });
    await badCallback.client.start();
    first(badCallback).emit('open');
    first(badCallback).emit(
      'message',
      Buffer.concat([Buffer.from(DEVICE, 'base64url'), Buffer.from([1])]),
      true,
    );
    expect(badCallback.client.status().state).toBe('waiting');
    expect(JSON.stringify(badCallback.client)).not.toContain(HOST);
    expect(JSON.stringify(badCallback.client.status())).not.toContain('placeholder');
  });

  it('keeps ticket, endpoint, origin, packets and sockets outside JSON/enumerable status', async () => {
    const state = fixture();
    await state.client.start();
    first(state).emit('open');
    const json = JSON.stringify(state.client);
    for (const privateValue of [HOST, ENDPOINT, ORIGIN, 'socketFactory', 'protocols', 'onPacket'])
      expect(json).not.toContain(privateValue);
    expect(Object.keys(state.client)).toEqual([]);
    expect(Object.isFrozen(state.client.status())).toBe(true);
    expect(state.client.status()).toMatchObject({ state: 'connected', attempts: 1, queuedFrames: 0 });
  });

  it('owns one heartbeat/pump timer, detects missing pong, and cancels every callback on stop', async () => {
    const state = fixture();
    await state.client.start();
    const socket = first(state);
    socket.emit('open');
    expect(state.clock.jobs.size).toBe(1);
    state.clock.advance(30_000);
    expect(socket.pings).toBe(1);
    expect(state.clock.jobs.size).toBe(1);
    state.clock.advance(10_000);
    expect(state.client.status().state).toBe('waiting');
    expect(state.clock.jobs.size).toBe(1);
    state.client.stop();
    state.clock.advance(100_000);
    await settle();
    expect(state.clock.jobs.size).toBe(0);
    expect(state.opened).toHaveLength(1);
  });

  it('actually dials the explicit loopback reference, carries encrypted opaque packets, revokes and stops', async () => {
    reference = new ReferenceRelayServer({
      roomId: Buffer.alloc(16, 1).toString('base64url'),
      hostTicketHash: hashRelayTicket(HOST),
      browserOrigin: ORIGIN,
    });
    const { url } = await reference.start();
    let now = 0;
    let connected: (() => void) | undefined;
    const ready = new Promise<void>((resolve) => {
      connected = resolve;
    });
    let incoming: ((packet: Readonly<RelayPacket>) => void) | undefined;
    const inbound = new Promise<Readonly<RelayPacket>>((resolve) => {
      incoming = resolve;
    });
    const client = new RelayHostClient(
      {
        endpoint: url,
        origin: ORIGIN,
        hostTicket: HOST,
        onPacket: (packet) => {
          incoming?.(packet);
        },
        onStatus: (status) => {
          if (status.state === 'connected') connected?.();
        },
      },
      { reference: true, now: () => now },
    );
    clients.push(client);
    await client.start();
    await ready;
    const hostSocket = reference.hostSocket();
    if (!hostSocket) throw new Error('Reference host did not attach');
    expect(
      reference.room.setTickets(hostSocket, [
        { deviceId: DEVICE, ticketHash: hashRelayTicket(PHONE), expiresAt: Date.now() + 120_000 },
      ]),
    ).toBe(true);
    const phone = new WebSocket(
      url,
      ['drashti-relay-v1', 'role.phone', `ticket.${PHONE}`, `device.${DEVICE}`],
      { origin: ORIGIN },
    );
    realSockets.push(phone);
    await once(phone, 'open');
    const key = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode('placeholder relay control');
    const cipher = new Uint8Array(
      await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext),
    );
    client.setUsage({ peers: 1, onAir: true, recording: false });
    now = 1000;
    const delivered = once(phone, 'message');
    expect(client.queue(job({ kind: 'feed', key: 'encrypted', deviceId: DEVICE, bytes: cipher }))).toBe(
      'queued',
    );
    const events: readonly unknown[] = await delivered;
    const packet = events[0];
    if (!Buffer.isBuffer(packet)) throw new Error('Expected binary reference packet');
    expect(packet.subarray(0, 16)).toEqual(Buffer.from(DEVICE, 'base64url'));
    expect(packet.subarray(16)).toEqual(Buffer.from(cipher));
    expect(packet.includes(Buffer.from(plaintext))).toBe(false);
    expect(
      new Uint8Array(
        await globalThis.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv },
          key,
          new Uint8Array(packet.subarray(16)),
        ),
      ),
    ).toEqual(plaintext);
    phone.send(packet);
    expect(await inbound).toEqual({ deviceId: DEVICE, sealed: cipher });
    const revoked = once(phone, 'close');
    expect(reference.room.setTickets(hostSocket, [])).toBe(true);
    expect((await revoked)[0]).toBe(1008);
    client.setUsage({ peers: 0, onAir: true, recording: false });
    client.stop();
    expect(client.status().state).toBe('stopped');
  });
});
