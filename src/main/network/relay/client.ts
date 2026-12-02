import type { ConnectionOptions } from 'node:tls';
import { isIP } from 'node:net';
import WebSocket from 'ws';
import { bounded, publicAddress, resolveAddresses } from '../outbound-policy';
import type { Address, Resolve } from '../outbound-policy';
import { canonicalEndpoint, unbase64url } from '../../../shared/relay/protocol';
import type { RelayPacket } from './room';
import { RelayUploadCap } from './upload-cap';
import type {
  RelayUploadDisposal,
  RelayUploadFrame,
  RelayUploadResult,
  RelayUploadState,
} from './upload-cap';

export type RelaySocketOptions = WebSocket.ClientOptions & ConnectionOptions;

export interface RelayClientSocket {
  readonly readyState: number;
  readonly protocol: string;
  readonly bufferedAmount: number;
  on: (event: string, listener: (...args: unknown[]) => void) => unknown;
  send: (bytes: Uint8Array, callback?: (error?: Error) => void) => void;
  ping: () => void;
  terminate: () => void;
}

export interface RelayHostClientOptions {
  endpoint: string;
  /** Exact trusted publisher origin; it may differ from the relay endpoint origin. */
  origin: string;
  hostTicket: string;
  onPacket: (packet: Readonly<RelayPacket>) => void;
  onStatus?: (status: RelayHostClientStatus) => void;
}

export type RelayClientTimer = number | ReturnType<typeof setTimeout>;
/** Injections are for bounded tests; reference:true permits only explicit ws://127.0.0.1. */
export interface RelayHostClientDependencies {
  reference?: boolean;
  resolve?: Resolve;
  now?: () => number;
  socketFactory?: (
    url: string,
    protocols: readonly string[],
    options: Readonly<RelaySocketOptions>,
  ) => RelayClientSocket;
  schedule?: (callback: () => void, delayMs: number) => RelayClientTimer;
  cancel?: (handle: RelayClientTimer) => void;
}

export interface RelayHostQueueFrame {
  kind: 'feed' | 'picture';
  /** Canonical 16-byte public routing id. */
  deviceId: string;
  /** Opaque ASCII identifier, at most 41 characters (routing prefix occupies the other 23). */
  key: string;
  /** Unsealed material, copied before returning from queue(). No counter may be allocated before selection. */
  bytes: Uint8Array;
  maxEncryptedBytes: number;
  /** Trusted local closures bound to ONE channel/payload, never functions received from a wire/IPC request. */
  seal: (ownedBytes: Uint8Array) => Promise<Uint8Array>;
  close: () => void;
  current: () => boolean;
}

interface OwnedSealJob {
  kind: 'feed' | 'picture';
  key: string;
  deviceId: string;
  maxEncryptedBytes: number;
  predictedCost: number;
  seal: RelayHostQueueFrame['seal'];
  close: RelayHostQueueFrame['close'];
  current: RelayHostQueueFrame['current'];
  closed: boolean;
}
interface PendingSeal {
  job: OwnedSealJob;
  material: Readonly<RelayUploadFrame>;
  phase: 'sealing' | 'sealed';
  cipher?: Uint8Array;
  actualCost?: number;
}

function captureSealJob(raw: unknown): { job: OwnedSealJob; bytes: Uint8Array } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Relay client refused');
  const value = raw as Record<string, unknown>;
  const kind = value['kind'],
    key = value['key'],
    deviceId = value['deviceId'],
    bytes = value['bytes'];
  const maximum = value['maxEncryptedBytes'],
    seal = value['seal'],
    close = value['close'],
    current = value['current'];
  if (
    (kind !== 'feed' && kind !== 'picture') ||
    typeof key !== 'string' ||
    !/^[A-Za-z0-9_-]{1,41}$/u.test(key) ||
    typeof deviceId !== 'string' ||
    !(bytes instanceof Uint8Array) ||
    !(bytes.buffer instanceof ArrayBuffer) ||
    bytes.byteLength < 1 ||
    bytes.byteLength > 64 * 1024 ||
    typeof maximum !== 'number' ||
    typeof seal !== 'function' ||
    typeof close !== 'function' ||
    typeof current !== 'function'
  )
    throw new Error('Relay client refused');
  unbase64url(deviceId, 16);
  return {
    job: {
      kind,
      key,
      deviceId,
      maxEncryptedBytes: maximum,
      predictedCost: relayWireCost(maximum),
      seal: seal as RelayHostQueueFrame['seal'],
      close: close as RelayHostQueueFrame['close'],
      current: current as RelayHostQueueFrame['current'],
      closed: false,
    },
    bytes,
  };
}

export type RelayHostClientStatus = Readonly<{
  state: 'stopped' | 'connecting' | 'connected' | 'waiting';
  generation: number;
  attempts: number;
  retryInMs: number;
  peers: number;
  queuedFrames: number;
  queuedBytes: number;
  handedOffFrames: number;
  receivedFrames: number;
}>;

/** Conservative complete application-wire reservation, not a measurement of live TLS/network traffic. */
export function relayWireCost(encryptedBytes: number): number {
  if (!Number.isSafeInteger(encryptedBytes) || encryptedBytes < 1 || encryptedBytes > 64 * 1024) {
    throw new Error('Relay client refused');
  }
  // Routing id + maximum masked client WS header; reserve 512 bytes per 16 KiB TLS record, then 256 bytes per
  // 1024 transport bytes for network framing. Handshake/heartbeat and retransmission are not application payloads.
  const websocket = encryptedBytes + 16 + 14;
  const tls = websocket + Math.ceil(websocket / 16_384) * 512;
  return tls + Math.ceil(tls / 1024) * 256;
}

/** Supplement the existing outbound policy by refusing all IPv4-mapped IPv6 answers, including public mappings. */
export function relayPublicAddress(address: string): boolean {
  try {
    if (isIP(address) === 6 && new URL(`http://[${address}]/`).hostname.startsWith('[::ffff:')) return false;
    return publicAddress(address);
  } catch {
    return false;
  }
}

function checkedAnswers(raw: unknown, reference: boolean): Address[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 16) throw new Error('Relay client refused');
  const found: Address[] = [];
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== 'object') throw new Error('Relay client refused');
    const value = item as Record<string, unknown>;
    const address = value['address'];
    const family = value['family'];
    if (
      typeof address !== 'string' ||
      (family !== 4 && family !== 6) ||
      isIP(address) !== family ||
      (reference ? address !== '127.0.0.1' || family !== 4 : !relayPublicAddress(address))
    )
      throw new Error('Relay client refused');
    found.push({ address, family });
  }
  return found;
}

function defaultSocketFactory(
  url: string,
  protocols: readonly string[],
  options: Readonly<RelaySocketOptions>,
): RelayClientSocket {
  const socket = new WebSocket(url, [...protocols], options);
  return {
    get readyState() {
      return socket.readyState;
    },
    get protocol() {
      return socket.protocol;
    },
    get bufferedAmount() {
      return socket.bufferedAmount;
    },
    on: (event, listener) => socket.on(event, listener),
    send: (bytes, callback) => {
      socket.send(Buffer.from(bytes), callback);
    },
    ping: () => {
      socket.ping();
    },
    terminate: () => {
      socket.terminate();
    },
  };
}

const increment = (value: number): number => Math.min(Number.MAX_SAFE_INTEGER, value + 1);
const MAX_BUFFERED = 1024 * 1024;
const MAX_INCOMING = 1024 * 1024;

/**
 * Independent outbound opaque transport. It owns one deadline/reconnect/pump/heartbeat timer and never retries an
 * application frame. All capabilities/configuration use JS private fields, including the raw admission credential.
 * No production module imports this client. Injected TLS-option tests are not real public TLS/deployment proof.
 */
export class RelayHostClient {
  #endpoint: string;
  #origin: string;
  #hostname: string;
  #ticket: string;
  #reference: boolean;
  #resolve: Resolve;
  #now: () => number;
  #factory: NonNullable<RelayHostClientDependencies['socketFactory']>;
  #schedule: NonNullable<RelayHostClientDependencies['schedule']>;
  #cancel: NonNullable<RelayHostClientDependencies['cancel']>;
  #onPacket: RelayHostClientOptions['onPacket'];
  #onStatus: RelayHostClientOptions['onStatus'];
  #cap: RelayUploadCap;
  #usage: RelayUploadState = { peers: 0, onAir: false, recording: false };
  #state: RelayHostClientStatus['state'] = 'stopped';
  #active = false;
  #epoch: object = {};
  #generation = 0;
  #attempts = 0;
  #retryInMs = 0;
  #nextRetry = 1000;
  #handedOff = 0;
  #received = 0;
  #socket: RelayClientSocket | undefined;
  #timer: RelayClientTimer | undefined;
  #timerToken: object | undefined;
  #controller: AbortController | undefined;
  #pendingResolution: Promise<Address[]> | undefined;
  #lastNow: number;
  #heartbeatAt = 0;
  #pongAt = 0;
  #waitingPong = false;
  #jobs = new Set<OwnedSealJob>();
  #channels = new Map<string, OwnedSealJob>();
  #inflight: PendingSeal | undefined;

  constructor(options: RelayHostClientOptions, dependencies: RelayHostClientDependencies = {}) {
    try {
      const endpoint = canonicalEndpoint(options.endpoint, dependencies.reference === true);
      if (endpoint.url !== options.endpoint) throw new Error('Relay client refused');
      const reference = dependencies.reference === true;
      if (
        reference &&
        !(new URL(endpoint.url).protocol === 'ws:' && new URL(endpoint.url).hostname === '127.0.0.1')
      )
        throw new Error('Relay client refused');
      const origin = canonicalEndpoint(`${options.origin}/relay/v1`);
      if (origin.origin !== options.origin || !options.origin.startsWith('https://'))
        throw new Error('Relay client refused');
      unbase64url(options.hostTicket, 32);
      if (
        typeof options.onPacket !== 'function' ||
        (options.onStatus !== undefined && typeof options.onStatus !== 'function')
      )
        throw new Error('Relay client refused');
      this.#endpoint = endpoint.url;
      this.#origin = origin.origin;
      this.#hostname = new URL(endpoint.url).hostname;
      this.#ticket = options.hostTicket;
      this.#reference = reference;
      this.#resolve = dependencies.resolve ?? resolveAddresses;
      const clock = dependencies.now ?? (() => performance.now());
      this.#now = () => {
        try {
          return clock();
        } catch {
          return Number.NaN;
        }
      };
      this.#factory = dependencies.socketFactory ?? defaultSocketFactory;
      this.#schedule = dependencies.schedule ?? ((callback, delay) => setTimeout(callback, delay));
      this.#cancel =
        dependencies.cancel ??
        ((handle) => {
          clearTimeout(handle);
        });
      this.#onPacket = options.onPacket;
      this.#onStatus = options.onStatus;
      this.#cap = this.#newCap();
      this.#lastNow = this.#now();
      if (!Number.isFinite(this.#lastNow) || Math.abs(this.#lastNow) > Number.MAX_SAFE_INTEGER)
        throw new Error('Relay client refused');
    } catch {
      throw new Error('Relay client refused');
    }
  }

  start(): Promise<void> {
    if (this.#active) return Promise.resolve();
    this.#active = true;
    this.#nextRetry = 1000;
    return this.#connect();
  }

  stop(): void {
    this.#stop(true);
  }

  setUsage(state: RelayUploadState): void {
    try {
      // Delegate full runtime validation to the bounded queue before retaining any supplied state values.
      const copy = { peers: state.peers, onAir: state.onAir, recording: state.recording };
      if (!Number.isSafeInteger(copy.peers) || copy.peers < 0 || copy.peers > 100)
        throw new Error('Relay client refused');
      if (copy.peers === 0 && this.#inflight) {
        this.#fail(this.#epoch);
        return;
      }
      if (copy.peers === 0) {
        this.#closeChannels();
        this.#channels.clear();
      }
      this.#cap.setState(this.#state === 'connected' ? copy : { ...copy, peers: 0 });
      this.#usage = { ...copy, peers: this.#state === 'connected' ? copy.peers : 0 };
      if (this.#state === 'connected') this.#drain(this.#epoch);
    } catch {
      this.#fail(this.#epoch);
      throw new Error('Relay client refused');
    }
  }

  queue(frame: RelayHostQueueFrame): RelayUploadResult {
    const refused = frame.kind === 'picture' ? 'dropped' : 'slow';
    if (this.#state !== 'connected' || this.#usage.peers === 0) return refused;
    let job: OwnedSealJob | undefined;
    try {
      const captured = captureSealJob(frame);
      job = captured.job;
      this.#jobs.add(job);
      const result = this.#cap.enqueue({
        kind: job.kind,
        key: `${job.deviceId}_${job.key}`,
        bytes: captured.bytes,
        cost: job.predictedCost,
        materialCost: captured.bytes.byteLength + job.maxEncryptedBytes,
        token: job,
      });
      if (result !== 'queued') this.#jobs.delete(job);
      if (result === 'slow') this.#fail(this.#epoch, job);
      else this.#drain(this.#epoch);
      return result;
    } catch {
      this.#fail(this.#epoch, job);
      return refused;
    }
  }

  status(): RelayHostClientStatus {
    const cap = this.#cap.snapshot();
    return Object.freeze({
      state: this.#state,
      generation: this.#generation,
      attempts: this.#attempts,
      retryInMs: this.#retryInMs,
      peers: this.#usage.peers,
      queuedFrames: cap.queuedFrames,
      queuedBytes: cap.queuedBytes,
      handedOffFrames: this.#handedOff,
      receivedFrames: this.#received,
    });
  }

  toJSON(): RelayHostClientStatus {
    return this.status();
  }

  async #connect(): Promise<void> {
    if (!this.#active) return;
    // Timed-out/cancelled native resolution cannot be cancelled by Node. Keep at most ONE raw resolver promise
    // alive, even across repeated starts/timeouts; later attempts wait rather than accumulating work.
    if (this.#pendingResolution) {
      this.#reconnect();
      return;
    }
    this.#cancelTimer();
    this.#advance();
    const epoch = this.#epoch;
    this.#state = 'connecting';
    this.#retryInMs = 0;
    this.#attempts = increment(this.#attempts);
    this.#clearApplication();
    const controller = new AbortController();
    this.#controller = controller;
    this.#setTimer(5000, epoch, () => {
      this.#fail(epoch);
    });
    if (!this.#notify() || !this.#current(epoch)) return;
    try {
      const raw = this.#reference
        ? Promise.resolve([{ address: '127.0.0.1', family: 4 }])
        : this.#resolve(this.#hostname);
      this.#pendingResolution = raw;
      const settled = () => {
        if (this.#pendingResolution === raw) this.#pendingResolution = undefined;
      };
      void raw.then(settled, settled);
      const answers = checkedAnswers(await bounded(raw, controller.signal), this.#reference);
      if (!this.#current(epoch)) return;
      const chosen = answers[0];
      if (!chosen) throw new Error('Relay client refused');
      const address = chosen.address;
      const family = chosen.family;
      const hostname = this.#hostname;
      const options: RelaySocketOptions = {
        origin: this.#origin,
        rejectUnauthorized: true,
        followRedirects: false,
        maxRedirects: 0,
        perMessageDeflate: false,
        handshakeTimeout: 5000,
        maxPayload: MAX_INCOMING,
        servername: this.#reference ? undefined : hostname,
        lookup: (host, lookupOptions, callback) => {
          if (host !== hostname) {
            callback(new Error('Relay client refused'), '');
            return;
          }
          if (lookupOptions.all) callback(null, [{ address, family }]);
          else callback(null, address, family);
        },
      };
      const socket = this.#factory(
        this.#endpoint,
        ['drashti-relay-v1', 'role.host', `ticket.${this.#ticket}`],
        Object.freeze(options),
      );
      if (!this.#current(epoch)) {
        socket.terminate();
        return;
      }
      this.#socket = socket;
      socket.on('open', () => {
        this.#opened(epoch, socket);
      });
      socket.on('close', () => {
        this.#fail(epoch);
      });
      socket.on('error', () => {
        this.#fail(epoch);
      });
      socket.on('message', (bytes, binary) => {
        this.#message(epoch, socket, bytes, binary);
      });
      socket.on('pong', () => {
        if (!this.#current(epoch, socket) || this.#state !== 'connected') return;
        try {
          this.#waitingPong = false;
          this.#heartbeatAt = this.#time() + 30_000;
          this.#arm(epoch);
        } catch {
          this.#fail(epoch);
        }
      });
      if (socket.readyState === WebSocket.OPEN) this.#opened(epoch, socket);
    } catch {
      this.#fail(epoch);
    }
  }

  #opened(epoch: object, socket: RelayClientSocket): void {
    if (!this.#current(epoch, socket) || this.#state !== 'connecting') return;
    try {
      if (socket.protocol !== 'drashti-relay-v1') throw new Error('Relay client refused');
      this.#cancelTimer();
      this.#controller = undefined;
      this.#state = 'connected';
      this.#retryInMs = 0;
      this.#nextRetry = 1000;
      this.#cap = this.#newCap();
      this.#cap.setState(this.#usage);
      this.#waitingPong = false;
      this.#heartbeatAt = this.#time() + 30_000;
      this.#arm(epoch);
      this.#notify();
    } catch {
      this.#fail(epoch);
    }
  }

  #message(epoch: object, socket: RelayClientSocket, bytes: unknown, binary: unknown): void {
    if (!this.#current(epoch, socket) || this.#state !== 'connected') return;
    try {
      if (
        binary !== true ||
        !Buffer.isBuffer(bytes) ||
        bytes.byteLength <= 16 ||
        bytes.byteLength > MAX_INCOMING
      )
        throw new Error('Relay client refused');
      const packet = Object.freeze({
        deviceId: bytes.subarray(0, 16).toString('base64url'),
        sealed: new Uint8Array(bytes.subarray(16)),
      });
      this.#received = increment(this.#received);
      this.#onPacket(packet);
    } catch {
      this.#fail(epoch);
    }
  }

  #drain(epoch: object): void {
    if (!this.#current(epoch) || this.#state !== 'connected') return;
    const socket = this.#socket;
    if (!socket) {
      this.#fail(epoch);
      return;
    }
    try {
      if (
        socket.readyState !== WebSocket.OPEN ||
        !Number.isFinite(socket.bufferedAmount) ||
        socket.bufferedAmount < 0 ||
        socket.bufferedAmount >= MAX_BUFFERED
      )
        throw new Error('Relay client refused');
      const pending = this.#inflight;
      if (pending) {
        this.#checkJob(epoch, pending.job);
        if (pending.phase === 'sealing') {
          this.#arm(epoch);
          return;
        }
        const cipher = pending.cipher;
        const cost = pending.actualCost;
        const job = pending.job;
        this.#checkJob(epoch, job);
        if (
          !cipher ||
          cost === undefined ||
          cipher.byteLength > job.maxEncryptedBytes ||
          cost > job.predictedCost
        )
          throw new Error('Relay client refused');
        if (!this.#cap.commit(cost)) {
          this.#arm(epoch);
          return;
        }
        // The current-mode budget is debited before any handoff. The one sealed frame cannot be evicted,
        // reprioritized or retried; its closure remains captured for an uncertain asynchronous write failure.
        const wire = Buffer.concat([Buffer.from(job.deviceId, 'base64url'), Buffer.from(cipher)]);
        if (socket.bufferedAmount + wire.byteLength > MAX_BUFFERED) throw new Error('Relay client refused');
        this.#inflight = undefined;
        cipher.fill(0);
        this.#handedOff = increment(this.#handedOff);
        socket.send(wire, (error) => {
          if (error) this.#fail(epoch, job);
        });
        this.#drain(epoch);
        return;
      }
      const material = this.#cap.begin();
      if (material) {
        const token = material.token as OwnedSealJob | undefined;
        if (!token || !this.#jobs.has(token)) throw new Error('Relay client refused');
        this.#checkJob(epoch, token);
        if (!this.#channels.has(token.deviceId) && this.#channels.size >= 100)
          throw new Error('Relay client refused');
        this.#channels.set(token.deviceId, token);
        const flight: PendingSeal = { job: token, material, phase: 'sealing' };
        this.#inflight = flight;
        void this.#seal(epoch, flight);
      }
      this.#arm(epoch);
    } catch {
      this.#fail(epoch);
    }
  }

  async #seal(epoch: object, flight: PendingSeal): Promise<void> {
    const job = flight.job;
    const seal = job.seal;
    const material = flight.material.bytes;
    try {
      this.#checkJob(epoch, job);
      const raw: unknown = await seal(material);
      if (!this.#current(epoch) || this.#inflight !== flight) {
        this.#closeJob(job);
        return;
      }
      this.#checkJob(epoch, job);
      if (
        !(raw instanceof Uint8Array) ||
        !(raw.buffer instanceof ArrayBuffer) ||
        raw.byteLength < 1 ||
        raw.byteLength > job.maxEncryptedBytes
      )
        throw new Error('Relay client refused');
      const actualCost = relayWireCost(raw.byteLength);
      if (actualCost > job.predictedCost) throw new Error('Relay client refused');
      flight.cipher = new Uint8Array(raw);
      flight.actualCost = actualCost;
      flight.phase = 'sealed';
      this.#drain(epoch);
    } catch {
      this.#fail(epoch, job);
    }
  }

  #checkJob(epoch: object, job: OwnedSealJob): void {
    if (!this.#current(epoch) || job.closed || !job.current() || !this.#current(epoch))
      throw new Error('Relay client refused');
  }

  #arm(epoch: object): void {
    if (!this.#current(epoch) || this.#state !== 'connected') return;
    const now = this.#time();
    const deadline = this.#waitingPong ? this.#pongAt : this.#heartbeatAt;
    const delay = Math.max(
      1,
      Math.ceil(Math.min(deadline - now, this.#cap.snapshot().queuedFrames > 0 ? 50 : 30_000)),
    );
    this.#setTimer(delay, epoch, () => {
      try {
        const time = this.#time();
        const socket = this.#socket;
        if (!socket) throw new Error('Relay client refused');
        if (this.#waitingPong && time >= this.#pongAt) throw new Error('Relay client refused');
        if (!this.#waitingPong && time >= this.#heartbeatAt) {
          this.#waitingPong = true;
          this.#pongAt = time + 10_000;
          socket.ping();
        }
        this.#drain(epoch);
      } catch {
        this.#fail(epoch);
      }
    });
  }

  #fail(epoch: object, job?: OwnedSealJob): void {
    if (!this.#current(epoch)) {
      if (job) this.#closeJob(job);
      return;
    }
    this.#closeAttempt(job);
    if (this.#active) this.#reconnect();
  }

  #reconnect(): void {
    if (!this.#active) return;
    this.#state = 'waiting';
    const delay = this.#nextRetry;
    this.#retryInMs = delay;
    this.#nextRetry = Math.min(60_000, delay * 2);
    const epoch = this.#epoch;
    this.#setTimer(delay, epoch, () => {
      void this.#connect();
    });
    this.#notify();
  }

  #stop(notify: boolean): void {
    this.#active = false;
    this.#closeAttempt();
    this.#state = 'stopped';
    this.#retryInMs = 0;
    if (notify) this.#notify();
  }

  #closeAttempt(job?: OwnedSealJob): void {
    this.#advance();
    this.#cancelTimer();
    this.#controller?.abort(new Error('Relay client refused'));
    this.#controller = undefined;
    const socket = this.#socket;
    this.#socket = undefined;
    this.#closeChannels(job);
    this.#clearApplication();
    this.#waitingPong = false;
    try {
      socket?.terminate();
    } catch {
      /* No transport detail enters status or logs. */
    }
  }

  #clearApplication(): void {
    this.#closeChannels();
    this.#usage = { ...this.#usage, peers: 0 };
    this.#cap.setState(this.#usage);
    this.#inflight?.cipher?.fill(0);
    this.#inflight = undefined;
    this.#jobs.clear();
    this.#channels.clear();
  }

  #newCap(): RelayUploadCap {
    return new RelayUploadCap(this.#now, (frame, reason) => {
      this.#disposed(frame, reason);
    });
  }
  #disposed(frame: Readonly<RelayUploadFrame>, reason: RelayUploadDisposal): void {
    const token = frame.token as OwnedSealJob | undefined;
    if (!token || !this.#jobs.delete(token)) return;
    if (reason === 'aborted') this.#closeJob(token);
  }
  #closeJob(job: OwnedSealJob): void {
    if (job.closed) return;
    job.closed = true;
    try {
      job.close();
    } catch {
      /* Channel closure failure cannot restore a dropped transport generation. */
    }
  }
  #closeChannels(extra?: OwnedSealJob): void {
    const jobs = new Set([
      ...this.#jobs,
      ...this.#channels.values(),
      ...(this.#inflight ? [this.#inflight.job] : []),
      ...(extra ? [extra] : []),
    ]);
    const closed = new Set<() => void>();
    for (const job of jobs) {
      if (job.closed) {
        closed.add(job.close);
        continue;
      }
      job.closed = true;
      if (closed.has(job.close)) continue;
      closed.add(job.close);
      try {
        job.close();
      } catch {
        /* Transport is already invalidated; no detail or payload enters logs. */
      }
    }
  }

  #advance(): void {
    this.#epoch = {};
    this.#generation = increment(this.#generation);
  }
  #current(epoch: object, socket?: RelayClientSocket): boolean {
    return this.#active && this.#epoch === epoch && (socket === undefined || this.#socket === socket);
  }
  #time(): number {
    const now = this.#now();
    if (!Number.isFinite(now) || Math.abs(now) > Number.MAX_SAFE_INTEGER)
      throw new Error('Relay client refused');
    this.#lastNow = Math.max(this.#lastNow, now);
    return this.#lastNow;
  }
  #setTimer(delay: number, epoch: object, run: () => void): void {
    this.#cancelTimer();
    const token = {};
    this.#timerToken = token;
    this.#timer = this.#schedule(() => {
      if (this.#timerToken !== token || !this.#current(epoch)) return;
      this.#timer = undefined;
      this.#timerToken = undefined;
      run();
    }, delay);
  }
  #cancelTimer(): void {
    if (this.#timer !== undefined) this.#cancel(this.#timer);
    this.#timer = undefined;
    this.#timerToken = undefined;
  }
  #notify(): boolean {
    try {
      this.#onStatus?.(this.status());
      return true;
    } catch {
      this.#stop(false);
      return false;
    }
  }
}
