/** Complete wire budgets and PRIVATE pre-seal jobs, in bytes (one megabit = 125,000 bytes). */
export const RELAY_UPLOAD_LIMITS = {
  liveBytesPerSecond: 125_000,
  idleBytesPerSecond: 500_000,
  queueBytes: 1024 * 1024,
  queueFrames: 32,
  encryptedFrameBytes: 64 * 1024,
} as const;

export interface RelayUploadState {
  peers: number;
  onAir: boolean;
  recording: boolean;
}

export interface RelayUploadFrame {
  kind: 'feed' | 'picture';
  /** Opaque bounded identifier, never included in introspection or diagnostics. */
  key: string;
  bytes: Uint8Array;
  /** COMPLETE predicted wire-cost upper bound, including routing, WS and TLS reservation. */
  cost: number;
  /** Owned material + possible sealed output, accounted together while one job is in flight. */
  materialCost?: number;
  /** Trusted local owner identity only; never accepted from a wire request or exposed in introspection. */
  token?: object;
}

export type RelayUploadDisposal = 'discarded' | 'aborted' | 'committed';

export type RelayUploadResult = 'queued' | 'dropped' | 'slow';
export type RelayUploadSnapshot = Readonly<{
  peers: number;
  rate: number;
  tokens: number;
  queuedFrames: number;
  queuedBytes: number;
  feedFrames: number;
  pictureFrames: number;
  droppedPictures: number;
  slowFeeds: number;
}>;

const increment = (value: number): number => Math.min(Number.MAX_SAFE_INTEGER, value + 1);

function captureState(raw: unknown): RelayUploadState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Relay upload state refused');
  const value = raw as Record<string, unknown>;
  const peers = value['peers'];
  const onAir = value['onAir'];
  const recording = value['recording'];
  if (
    typeof peers !== 'number' ||
    !Number.isSafeInteger(peers) ||
    peers < 0 ||
    typeof onAir !== 'boolean' ||
    typeof recording !== 'boolean'
  )
    throw new Error('Relay upload state refused');
  return { peers, onAir, recording };
}

function captureFrame(raw: unknown): Readonly<RelayUploadFrame> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const kind = value['kind'];
  const key = value['key'];
  const bytes = value['bytes'];
  const cost = value['cost'];
  const materialCost = value['materialCost'] ?? (bytes instanceof Uint8Array ? bytes.byteLength : 0);
  const token = value['token'];
  if (
    (kind !== 'feed' && kind !== 'picture') ||
    typeof key !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/u.test(key) ||
    !(bytes instanceof Uint8Array) ||
    !(bytes.buffer instanceof ArrayBuffer) ||
    bytes.byteLength === 0 ||
    bytes.byteLength > RELAY_UPLOAD_LIMITS.encryptedFrameBytes ||
    typeof cost !== 'number' ||
    !Number.isSafeInteger(cost) ||
    cost < bytes.byteLength ||
    // Every admitted frame must remain drainable within one live second after an idle-to-live transition.
    cost > RELAY_UPLOAD_LIMITS.liveBytesPerSecond ||
    typeof materialCost !== 'number' ||
    !Number.isSafeInteger(materialCost) ||
    materialCost < bytes.byteLength ||
    materialCost > RELAY_UPLOAD_LIMITS.queueBytes ||
    (token !== undefined && (!token || typeof token !== 'object' || Array.isArray(token)))
  )
    return null;
  return Object.freeze({
    kind,
    key,
    bytes: new Uint8Array(bytes),
    cost,
    materialCost,
    ...(token ? { token } : {}),
  });
}

/**
 * Pure synchronous PRE-SEAL queue. Priority/coalescing applies only before begin(). begin() owns one immutable job
 * without debiting; it cannot be dropped or overtaken. commit() charges the current mode immediately before wire
 * handoff, removes the job and wipes its owned material. Credit starts at zero and is capped at one current-mode
 * second. A cancelled/failed seal must close its channel before aborting; no sealed counter may be skipped.
 * All material/capabilities are JS-private. JSON contains finite numeric statistics only; no sockets or timers.
 */
export class RelayUploadCap {
  #now: () => number;
  #dispose: ((frame: Readonly<RelayUploadFrame>, reason: RelayUploadDisposal) => void) | undefined;
  #at: number;
  #clockFailed = false;
  #peers = 0;
  #rate: number = RELAY_UPLOAD_LIMITS.idleBytesPerSecond;
  #tokens = 0;
  #feed: Readonly<RelayUploadFrame>[] = [];
  #pictures: Readonly<RelayUploadFrame>[] = [];
  #inflight: Readonly<RelayUploadFrame> | undefined;
  #queuedCost = 0;
  #queuedMaterial = 0;
  #feedCost = 0;
  #feedMaterial = 0;
  #droppedPictures = 0;
  #slowFeeds = 0;

  constructor(
    now: () => number = () => performance.now(),
    dispose?: (frame: Readonly<RelayUploadFrame>, reason: RelayUploadDisposal) => void,
  ) {
    this.#now = now;
    this.#dispose = dispose;
    this.#at = now();
    if (!Number.isFinite(this.#at) || Math.abs(this.#at) > Number.MAX_SAFE_INTEGER) {
      throw new Error('Relay upload clock refused');
    }
  }

  setState(state: RelayUploadState): void {
    const captured = captureState(state);
    const rate =
      captured.onAir || captured.recording
        ? RELAY_UPLOAD_LIMITS.liveBytesPerSecond
        : RELAY_UPLOAD_LIMITS.idleBytesPerSecond;
    // Clamp before crediting time. Idle elapsed time can never be credited at 4 Mbit/s on entering a live mode.
    this.#refill(Math.min(this.#rate, rate));
    this.#rate = rate;
    this.#peers = captured.peers;
    if (this.#peers === 0) {
      const frames = [...(this.#inflight ? [this.#inflight] : []), ...this.#feed, ...this.#pictures];
      this.#inflight = undefined;
      this.#feed.length = 0;
      this.#pictures.length = 0;
      this.#queuedCost = 0;
      this.#queuedMaterial = 0;
      this.#feedCost = 0;
      this.#feedMaterial = 0;
      this.#tokens = 0;
      for (const frame of frames) this.#finish(frame, 'aborted');
    }
  }

  enqueue(frame: RelayUploadFrame): RelayUploadResult {
    const captured = captureFrame(frame);
    const healthy = this.#refill();
    if (!captured || !healthy || this.#peers === 0) {
      captured?.bytes.fill(0);
      return this.#refused(frame.kind);
    }

    if (captured.kind === 'picture') {
      for (let i = this.#pictures.length - 1; i >= 0; i -= 1) {
        if (this.#pictures[i]?.key === captured.key) this.#dropPicture(i);
      }
    }
    // Work already accepted into the feed is never discarded to make room for another frame.
    if (
      this.#feed.length + (this.#inflight ? 1 : 0) + 1 > RELAY_UPLOAD_LIMITS.queueFrames ||
      this.#feedCost + (this.#inflight?.kind === 'picture' ? this.#inflight.cost : 0) + captured.cost >
        RELAY_UPLOAD_LIMITS.queueBytes ||
      this.#feedMaterial +
        (this.#inflight?.kind === 'picture' ? this.#material(this.#inflight) : 0) +
        this.#material(captured) >
        RELAY_UPLOAD_LIMITS.queueBytes
    ) {
      captured.bytes.fill(0);
      return this.#refused(captured.kind);
    }

    while (
      this.#feed.length + this.#pictures.length + (this.#inflight ? 1 : 0) + 1 >
        RELAY_UPLOAD_LIMITS.queueFrames ||
      this.#queuedCost + captured.cost > RELAY_UPLOAD_LIMITS.queueBytes ||
      this.#queuedMaterial + this.#material(captured) > RELAY_UPLOAD_LIMITS.queueBytes
    )
      this.#dropPicture(0);

    if (captured.kind === 'feed') {
      this.#feed.push(captured);
      this.#feedCost += captured.cost;
      this.#feedMaterial += this.#material(captured);
    } else {
      this.#pictures.push(captured);
    }
    this.#queuedCost += captured.cost;
    this.#queuedMaterial += this.#material(captured);
    return 'queued';
  }

  begin(): Readonly<RelayUploadFrame> | null {
    if (!this.#refill() || this.#peers === 0 || this.#inflight) return null;
    const queue = this.#feed.length > 0 ? this.#feed : this.#pictures;
    const frame = queue[0];
    if (!frame || frame.cost > this.#tokens) return null;
    queue.shift();
    this.#inflight = frame;
    return frame;
  }

  commit(actualCost: number): boolean {
    const frame = this.#inflight;
    if (!frame || this.#peers === 0) return false;
    if (!this.#refill()) throw new Error('Relay upload clock refused');
    if (!Number.isSafeInteger(actualCost) || actualCost < 1 || actualCost > frame.cost)
      throw new Error('Relay upload cost refused');
    if (actualCost > this.#tokens) return false;
    // Pop/debit before caller sends. No refund, no sealed-frame eviction, and no automatic resubmission exists.
    this.#tokens -= actualCost;
    this.#inflight = undefined;
    this.#queuedCost -= frame.cost;
    this.#queuedMaterial -= this.#material(frame);
    if (frame.kind === 'feed') {
      this.#feedCost -= frame.cost;
      this.#feedMaterial -= this.#material(frame);
    }
    this.#finish(frame, 'committed');
    return true;
  }

  snapshot(): RelayUploadSnapshot {
    this.#refill();
    return Object.freeze({
      peers: this.#peers,
      rate: this.#rate,
      tokens: this.#tokens,
      queuedFrames: this.#feed.length + this.#pictures.length + (this.#inflight ? 1 : 0),
      queuedBytes: Math.max(this.#queuedCost, this.#queuedMaterial),
      feedFrames: this.#feed.length + (this.#inflight?.kind === 'feed' ? 1 : 0),
      pictureFrames: this.#pictures.length + (this.#inflight?.kind === 'picture' ? 1 : 0),
      droppedPictures: this.#droppedPictures,
      slowFeeds: this.#slowFeeds,
    });
  }

  toJSON(): RelayUploadSnapshot {
    return this.snapshot();
  }

  #refill(rate = this.#rate): boolean {
    if (this.#clockFailed) return false;
    const now = this.#now();
    if (!Number.isFinite(now) || Math.abs(now) > Number.MAX_SAFE_INTEGER) {
      this.#clockFailed = true;
      this.#tokens = 0;
      return false;
    }
    const at = Math.max(this.#at, now);
    const elapsed = Math.min(1000, at - this.#at);
    this.#at = at;
    this.#tokens = this.#peers === 0 ? 0 : Math.min(rate, this.#tokens + (elapsed * rate) / 1000);
    return true;
  }

  #dropPicture(index: number): void {
    const [picture] = this.#pictures.splice(index, 1);
    if (!picture) throw new Error('Relay upload queue refused');
    this.#queuedCost -= picture.cost;
    this.#queuedMaterial -= this.#material(picture);
    this.#droppedPictures = increment(this.#droppedPictures);
    this.#finish(picture, 'discarded');
  }

  #material(frame: Readonly<RelayUploadFrame>): number {
    return frame.materialCost ?? frame.bytes.byteLength;
  }
  #finish(frame: Readonly<RelayUploadFrame>, reason: RelayUploadDisposal): void {
    // Close callbacks run before wiping a possibly sealed job. Detached queue state prevents reentrant replay.
    try {
      this.#dispose?.(frame, reason);
    } catch {
      /* A failed owner callback cannot restore discarded work. */
    }
    frame.bytes.fill(0);
  }
  #refused(kind: unknown): RelayUploadResult {
    if (kind === 'picture') {
      this.#droppedPictures = increment(this.#droppedPictures);
      return 'dropped';
    }
    this.#slowFeeds = increment(this.#slowFeeds);
    return 'slow';
  }
}
