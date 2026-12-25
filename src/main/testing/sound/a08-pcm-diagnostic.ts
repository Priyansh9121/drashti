/** Test-only numeric PCM observations. No production module imports this file. */
import { longestPcmWait, type PcmDelivery } from './pcm-gaps';

export interface PcmStamp {
  wall: number;
  mono: number;
}

/** 1/2 copy entry/return, 3/4 native post entry/return, 5/6 close entry/return, 7 arrival, 8 heartbeat. */
export interface PcmNumericRow extends PcmStamp {
  stage: number;
  ordinal: number;
  captureUs: number;
  frames: number;
  channels: number;
  bytes: number;
  threw: number;
}

export interface PcmNativeSnapshot {
  rows: PcmNumericRow[];
  limit: number;
  dropped: number;
  errors: number;
  ordinalOverflow: number;
  restored: boolean;
}

export interface PcmNativeProbe {
  snapshot: () => PcmNativeSnapshot;
  stop: () => PcmNativeSnapshot;
}

export interface PcmReceiverSnapshot {
  rows: PcmNumericRow[];
  limit: number;
  dropped: number;
  errors: number;
  deliveryDropped: number;
  deliveries: PcmDelivery[];
  frames: number;
  elapsed: number;
  begin: PcmStamp;
  end: PcmStamp;
  timeOrigin: number;
  /** Supplemental same-origin native begin-reply call span; never subtracted from delivery waits. */
  beginReply?: { before: PcmStamp; after: PcmStamp | null } | null;
  service: PcmServiceSnapshot;
}

export interface PcmCpuCounters {
  user: number;
  system: number;
}

export interface PcmEluCounters {
  idle: number;
  active: number;
  utilization: number;
}

export interface PcmResourceCounters {
  maxRSS: number | null;
  minorPageFault: number | null;
  majorPageFault: number | null;
  voluntaryContextSwitches: number | null;
  involuntaryContextSwitches: number | null;
}

export interface PcmGcEntry {
  startTime: number;
  duration: number;
  kind?: number;
  flags?: number;
  detail?: { kind?: number; flags?: number };
}

export interface PcmGcSample extends PcmGcEntry {
  kind: number;
  flags: number;
  /** Callback/drain observation time, distinct from GC startTime/duration, same utility origin. */
  observedMono: number;
}

export interface PcmServiceSample extends PcmStamp {
  /** 0 watch begin, 1 heartbeat entry, 2 watch end. Read window uses this same utility clock. */
  phase: 0 | 1 | 2;
  readEndMono: number;
  cpu: PcmCpuCounters | null;
  elu: PcmEluCounters | null;
  resources: PcmResourceCounters | null;
}

export interface PcmServiceSnapshot {
  timeOrigin: number;
  limit: number;
  gcLimit: number;
  samples: PcmServiceSample[];
  gc: PcmGcSample[] | null;
  supported: { cpu: boolean; elu: boolean; resources: boolean; gc: boolean };
  dropped: number;
  gcDropped: number;
  errors: number;
  gcCallbackMs: number;
  stopped: boolean;
}

export interface PcmServiceSources {
  now: () => PcmStamp;
  timeOrigin: number;
  platform?: string;
  cpu?: () => PcmCpuCounters;
  elu?: () => PcmEluCounters;
  resources?: () => PcmResourceCounters;
  observeGc?: (receive: (read: () => PcmGcEntry[]) => void) => {
    drain: () => PcmGcEntry[];
    disconnect: () => void;
  };
}

export interface PcmServiceCollector {
  sample: (phase: 0 | 1, at: PcmStamp) => void;
  snapshot: () => PcmServiceSnapshot;
  stop: (at?: PcmStamp) => PcmServiceSnapshot;
}

/** Self-contained for the generated test utility. Counters are cumulative, never verdict corrections. */
export function createPcmServiceCollector(
  sources: PcmServiceSources,
  limit = 4096,
  gcLimit = 256,
): PcmServiceCollector {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 4096 ||
    !Number.isInteger(gcLimit) ||
    gcLimit < 1 ||
    gcLimit > 256
  )
    throw new Error('Invalid PCM service limit');
  if (!Number.isFinite(sources.timeOrigin)) throw new Error('Invalid PCM service clock');
  const supported = {
    cpu: typeof sources.cpu === 'function',
    elu: typeof sources.elu === 'function',
    resources: typeof sources.resources === 'function',
    gc: typeof sources.observeGc === 'function',
  };
  const samples: PcmServiceSample[] = [],
    gc: PcmGcSample[] = [];
  const windows = sources.platform === 'win32';
  let dropped = 0,
    gcDropped = 0,
    errors = 0,
    gcCallbackMs = 0,
    stopped = false;
  const nonnegative = (value: number): boolean => Number.isFinite(value) && value >= 0;
  const counter = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  const resourceKeys = [
    'maxRSS',
    'minorPageFault',
    'majorPageFault',
    'voluntaryContextSwitches',
    'involuntaryContextSwitches',
  ] as const;
  const read = <T>(
    enabled: boolean,
    source: (() => T) | undefined,
    copy: (value: T) => T | null,
  ): T | null => {
    if (!enabled) return null;
    try {
      if (!source) throw new Error('Unavailable service source');
      const value = copy(source());
      if (value === null) errors++;
      return value;
    } catch {
      errors++;
      return null;
    }
  };
  const now = (fallback: PcmStamp): PcmStamp => {
    try {
      const at = sources.now();
      if (!Number.isFinite(at.wall) || !Number.isFinite(at.mono)) throw new Error('Invalid service stamp');
      return at;
    } catch {
      errors++;
      return { ...fallback };
    }
  };
  const add = (phase: 0 | 1 | 2, at: PcmStamp): void => {
    if (stopped) return;
    if (samples.length >= limit) {
      dropped++;
      return;
    }
    const cpu = read(supported.cpu, sources.cpu, (v) =>
      counter(v.user) && counter(v.system) ? { user: v.user, system: v.system } : null,
    );
    const elu = read(supported.elu, sources.elu, (v) =>
      nonnegative(v.idle) && nonnegative(v.active) && nonnegative(v.utilization) && v.utilization <= 1
        ? { idle: v.idle, active: v.active, utilization: v.utilization }
        : null,
    );
    const resources = read(supported.resources, sources.resources, (v) =>
      resourceKeys.every((key) => v[key] === null || counter(v[key]))
        ? {
            maxRSS: v.maxRSS,
            minorPageFault: v.minorPageFault,
            majorPageFault: windows ? null : v.majorPageFault,
            voluntaryContextSwitches: windows ? null : v.voluntaryContextSwitches,
            involuntaryContextSwitches: windows ? null : v.involuntaryContextSwitches,
          }
        : null,
    );
    samples.push({ wall: at.wall, mono: at.mono, phase, cpu, elu, resources, readEndMono: now(at).mono });
  };
  const receiveGc = (readEntries: () => PcmGcEntry[]): void => {
    if (stopped) return;
    const at = now({ wall: 0, mono: 0 });
    try {
      // The native list getter and every in-cap metadata getter execute inside containment.
      const entries = readEntries();
      if (!Array.isArray(entries)) throw new Error('Invalid service GC batch');
      const available = Math.max(0, gcLimit - gc.length);
      for (let i = 0; i < Math.min(entries.length, available); i++) {
        try {
          const entry = entries[i];
          if (!entry) throw new Error('Missing service GC entry');
          const startTime = entry.startTime,
            duration = entry.duration,
            kind = entry.detail?.kind ?? entry.kind,
            flags = entry.detail?.flags ?? entry.flags;
          if (!nonnegative(startTime) || !nonnegative(duration) || !counter(kind) || !counter(flags))
            throw new Error('Invalid service GC metadata');
          gc.push({ startTime, duration, kind, flags, observedMono: at.mono });
        } catch {
          errors++;
        }
      }
      gcDropped += Math.max(0, entries.length - available);
    } catch {
      errors++;
    } finally {
      const cost = now(at).mono - at.mono;
      if (nonnegative(cost)) gcCallbackMs += cost;
      else errors++;
    }
  };
  let observer: ReturnType<NonNullable<PcmServiceSources['observeGc']>> | undefined;
  if (supported.gc) {
    try {
      observer = sources.observeGc?.(receiveGc);
      if (!observer || typeof observer.drain !== 'function' || typeof observer.disconnect !== 'function')
        throw new Error('Invalid service GC observer');
    } catch {
      errors++;
    }
  }
  const snapshot = (): PcmServiceSnapshot => ({
    timeOrigin: sources.timeOrigin,
    limit,
    gcLimit,
    supported: { ...supported },
    samples: samples.map((s) => ({
      ...s,
      cpu: s.cpu && { ...s.cpu },
      elu: s.elu && { ...s.elu },
      resources: s.resources && { ...s.resources },
    })),
    gc: supported.gc ? gc.map((entry) => ({ ...entry })) : null,
    dropped,
    gcDropped,
    errors,
    gcCallbackMs,
    stopped,
  });
  return {
    sample: add,
    snapshot,
    stop: (at) => {
      if (!stopped) {
        try {
          if (at) add(2, at);
          if (observer) {
            const current = observer;
            try {
              receiveGc(() => current.drain());
            } catch {
              errors++;
            }
          }
        } finally {
          try {
            observer?.disconnect();
          } catch {
            errors++;
          }
          stopped = true;
        }
      }
      return snapshot();
    },
  };
}

function pcmServiceReasons(receiver: PcmReceiverSnapshot): string[] {
  const d = (receiver as { service?: PcmServiceSnapshot }).service;
  const supported = (d as { supported?: PcmServiceSnapshot['supported'] } | undefined)?.supported;
  if (!d || !Array.isArray(d.samples) || !supported) return ['utility service missing'];
  const reasons = new Set<string>();
  const nonnegative = (n: number): boolean => Number.isFinite(n) && n >= 0;
  const counter = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;
  if (
    ![d.dropped, d.gcDropped, d.errors].every(counter) ||
    d.dropped ||
    d.gcDropped ||
    d.errors ||
    !d.stopped
  )
    reasons.add('utility service incomplete');
  if (
    !Number.isInteger(d.limit) ||
    d.limit < 1 ||
    d.limit > 4096 ||
    d.samples.length > d.limit ||
    !Number.isInteger(d.gcLimit) ||
    d.gcLimit < 1 ||
    d.gcLimit > 256 ||
    !Number.isFinite(d.timeOrigin) ||
    d.timeOrigin !== receiver.timeOrigin ||
    !nonnegative(d.gcCallbackMs)
  )
    reasons.add('utility service bounds or clock');
  if (!(['cpu', 'elu', 'resources', 'gc'] as const).every((key) => typeof d.supported[key] === 'boolean'))
    reasons.add('utility service capabilities');
  const expected = [
    { ...receiver.begin, phase: 0 },
    ...receiver.rows.filter((row) => row.stage === 8).map((row) => ({ ...row, phase: 1 })),
    { ...receiver.end, phase: 2 },
  ];
  if (d.samples.length !== expected.length) reasons.add('utility service heartbeat coverage');
  const resourceKeys = [
    'maxRSS',
    'minorPageFault',
    'majorPageFault',
    'voluntaryContextSwitches',
    'involuntaryContextSwitches',
  ] as const;
  for (const [index, s] of d.samples.entries()) {
    const e = expected[index],
      previous = d.samples[index - 1];
    if (
      s.phase !== e?.phase ||
      s.wall !== e.wall ||
      s.mono !== e.mono ||
      !nonnegative(s.readEndMono) ||
      s.readEndMono < s.mono ||
      (previous !== undefined && s.mono < previous.readEndMono)
    )
      reasons.add('utility service heartbeat stamps');
    if (
      !d.supported.cpu
        ? s.cpu !== null
        : !s.cpu ||
          !counter(s.cpu.user) ||
          !counter(s.cpu.system) ||
          (previous?.cpu && (s.cpu.user < previous.cpu.user || s.cpu.system < previous.cpu.system))
    )
      reasons.add('utility service CPU counters');
    if (
      !d.supported.elu
        ? s.elu !== null
        : !s.elu ||
          !nonnegative(s.elu.idle) ||
          !nonnegative(s.elu.active) ||
          !nonnegative(s.elu.utilization) ||
          s.elu.utilization > 1 ||
          (previous?.elu && (s.elu.idle < previous.elu.idle || s.elu.active < previous.elu.active))
    )
      reasons.add('utility service ELU counters');
    if (
      !d.supported.resources
        ? s.resources !== null
        : !s.resources ||
          !resourceKeys.every((key) => {
            const value = s.resources?.[key],
              prior = previous?.resources?.[key];
            return (
              (value === null || (value !== undefined && counter(value))) &&
              (prior === undefined || (prior === null ? value === null : value !== null && value >= prior))
            );
          })
    )
      reasons.add('utility service resource counters');
  }
  if (
    !d.supported.gc
      ? d.gc !== null
      : !Array.isArray(d.gc) ||
        d.gc.length > d.gcLimit ||
        d.gc.some(
          (entry, index) =>
            !nonnegative(entry.startTime) ||
            !nonnegative(entry.duration) ||
            !counter(entry.kind) ||
            !counter(entry.flags) ||
            !nonnegative(entry.observedMono) ||
            entry.observedMono < entry.startTime ||
            !Number.isFinite(entry.startTime + entry.duration) ||
            entry.startTime + entry.duration > entry.observedMono ||
            (index > 0 && entry.observedMono < (d.gc?.[index - 1]?.observedMono ?? Infinity)),
        )
  )
    reasons.add('utility service GC observations');
  return [...reasons];
}

export interface PcmClockExchange {
  role: 1 | 2;
  phase: 1 | 2;
  before: PcmStamp;
  remote: PcmStamp & { timeOrigin: number };
  after: PcmStamp;
}

export interface PcmClockBounds {
  minMs: number;
  maxMs: number;
  roundTripMs: number;
}

export interface PcmDiagnosticInput {
  worker: PcmNativeSnapshot;
  receiver: PcmReceiverSnapshot;
  clocks: PcmClockExchange[];
  from: number;
  to: number;
}

export interface PcmDiagnosticSummary {
  complete: boolean;
  reasons: string[];
  arrivals: number;
  correlated: number;
  receiverWaitMs: number | null;
  heartbeatWaitMs: number | null;
  clockBounds: PcmClockBounds[];
}

/** Self-contained so Playwright can install this exact function in the actual PCM worker. */
export function createPcmNativeProbe(
  audioPrototype?: object,
  portPrototype?: object,
  clock?: () => PcmStamp,
  limit = 4096,
): PcmNativeProbe {
  if (!Number.isInteger(limit) || limit < 1 || limit > 4096) throw new Error('Invalid PCM row limit');
  const scope = globalThis as unknown as {
    AudioData: { prototype: object };
    MessagePort: { prototype: object };
    a25PcmNativeProbe?: PcmNativeProbe;
  };
  const audio = audioPrototype ?? scope.AudioData.prototype;
  const port = portPrototype ?? scope.MessagePort.prototype;
  const now = clock ?? (() => ({ wall: Date.now(), mono: performance.now() }));
  const copy = Object.getOwnPropertyDescriptor(audio, 'copyTo');
  const close = Object.getOwnPropertyDescriptor(audio, 'close');
  const post = Object.getOwnPropertyDescriptor(port, 'postMessage');
  if (![copy, close, post].every((d) => d?.configurable && typeof d.value === 'function'))
    throw new Error('Unsupported native PCM descriptors');
  // Narrow all three before the first mutation; a failed install restores the full original set.
  if (!copy || !close || !post) throw new Error('Missing native PCM descriptors');
  const copyCall = copy.value as (this: object, ...args: unknown[]) => unknown;
  const closeCall = close.value as (this: object, ...args: unknown[]) => unknown;
  const postCall = post.value as (this: object, ...args: unknown[]) => unknown;
  interface Meta {
    ordinal: number;
    captureUs: number;
    frames: number;
    channels: number;
  }
  const metadata = new WeakMap<object, Meta>();
  const rows: PcmNumericRow[] = [];
  let ordinal = 0,
    dropped = 0,
    errors = 0,
    ordinalOverflow = 0,
    restored = false;
  let active: Meta | null = null;
  const metaFor = (frame: object): Meta | null => {
    const known = metadata.get(frame);
    if (known) return known;
    try {
      const native = frame as { timestamp: number; numberOfFrames: number; numberOfChannels: number };
      const captureUs = native.timestamp,
        frames = native.numberOfFrames,
        channels = native.numberOfChannels;
      if (
        !Number.isFinite(captureUs) ||
        !Number.isInteger(frames) ||
        frames < 1 ||
        !Number.isInteger(channels) ||
        channels < 1
      ) {
        errors++;
        return null;
      }
      if (ordinal >= 65535) {
        ordinalOverflow++;
        return null;
      }
      const value = { ordinal: ++ordinal, captureUs, frames, channels };
      metadata.set(frame, value);
      return value;
    } catch {
      errors++;
      return null;
    }
  };
  const record = (stage: number, meta: Meta | null, bytes: number, threw = 0): void => {
    try {
      const stamp = now();
      if (!Number.isFinite(stamp.wall) || !Number.isFinite(stamp.mono)) {
        errors++;
        return;
      }
      if (rows.length >= limit) {
        dropped++;
        return;
      }
      rows.push({
        stage,
        ordinal: meta?.ordinal ?? 0,
        captureUs: meta?.captureUs ?? 0,
        frames: meta?.frames ?? 0,
        channels: meta?.channels ?? 0,
        bytes,
        threw,
        wall: stamp.wall,
        mono: stamp.mono,
      });
    } catch {
      errors++;
    }
  };
  const restore = (): void => {
    if (restored) return;
    try {
      Object.defineProperty(audio, 'copyTo', copy);
      Object.defineProperty(audio, 'close', close);
      Object.defineProperty(port, 'postMessage', post);
      restored = true;
    } catch {
      errors++;
    }
  };
  try {
    Object.defineProperty(audio, 'copyTo', {
      ...copy,
      value(this: object, ...args: unknown[]): unknown {
        const meta = metaFor(this);
        active = meta;
        record(1, meta, 0);
        let threw = 1;
        try {
          const result = Reflect.apply(copyCall, this, args);
          threw = 0;
          return result;
        } finally {
          record(2, meta, 0, threw);
        }
      },
    });
    Object.defineProperty(audio, 'close', {
      ...close,
      value(this: object, ...args: unknown[]): unknown {
        const meta = metadata.get(this) ?? null;
        record(5, meta, 0);
        let threw = 1;
        try {
          const result = Reflect.apply(closeCall, this, args);
          threw = 0;
          return result;
        } finally {
          record(6, meta, 0, threw);
          if (active === meta) active = null;
          metadata.delete(this);
        }
      },
    });
    Object.defineProperty(port, 'postMessage', {
      ...post,
      value(this: object, ...args: unknown[]): unknown {
        let message: Record<string, unknown> | null = null;
        let meta: Meta | null = null,
          bytes = 0,
          tagged = false,
          audioPacket = false;
        try {
          const value = args[0];
          if (value !== null && typeof value === 'object') {
            message = value as Record<string, unknown>;
            if (message['kind'] === 'audio') {
              audioPacket = true;
              meta = active;
              const data = message['data'];
              bytes = data instanceof ArrayBuffer ? data.byteLength : 0;
              if (
                !meta ||
                message['frames'] !== meta.frames ||
                bytes !== meta.frames * 2 * 4 ||
                Object.hasOwn(message, 'a25PcmDiagnostic') ||
                !Object.isExtensible(message)
              )
                errors++;
              else {
                // Native post clones this same buffer/frame count, with an additive test-only correlation record.
                Object.defineProperty(message, 'a25PcmDiagnostic', {
                  value: { ...meta },
                  enumerable: true,
                  configurable: true,
                });
                tagged = true;
              }
            }
          }
        } catch {
          errors++;
        }
        if (audioPacket) record(3, meta, bytes);
        let threw = 1;
        try {
          const result = Reflect.apply(postCall, this, args);
          threw = 0;
          return result;
        } finally {
          if (audioPacket) record(4, meta, bytes, threw);
          if (tagged && message) {
            try {
              delete message['a25PcmDiagnostic'];
            } catch {
              errors++;
            }
          }
        }
      },
    });
  } catch (error) {
    restore();
    throw error;
  }
  const snapshot = (): PcmNativeSnapshot => ({
    rows: rows.map((r) => ({ ...r })),
    limit,
    dropped,
    errors,
    ordinalOverflow,
    restored,
  });
  const probe = {
    snapshot,
    stop: () => {
      restore();
      return snapshot();
    },
  };
  if (audioPrototype === undefined) scope.a25PcmNativeProbe = probe;
  return probe;
}

/** Offset interval from epoch wall clocks; the round-trip duration uses only the controller's monotonic clock. */
export function pcmClockBounds(sample: PcmClockExchange): PcmClockBounds {
  const { before, remote, after } = sample;
  if (
    ![before.wall, before.mono, remote.wall, remote.mono, remote.timeOrigin, after.wall, after.mono].every(
      Number.isFinite,
    ) ||
    after.wall < before.wall ||
    after.mono < before.mono
  )
    throw new Error('Invalid PCM clock exchange');
  return {
    minMs: remote.wall - after.wall - 1,
    maxMs: remote.wall - before.wall + 1,
    roundTripMs: after.mono - before.mono,
  };
}

/** Attribution completeness is deliberately independent of the original 1000/30 ms pass/fail verdict. */
export function summarizePcmDiagnostic(input: PcmDiagnosticInput): PcmDiagnosticSummary {
  const { worker, receiver, clocks, from, to } = input;
  const reasons = new Set<string>();
  for (const reason of pcmServiceReasons(receiver)) reasons.add(reason);
  if (
    ![
      worker.dropped,
      worker.errors,
      worker.ordinalOverflow,
      receiver.dropped,
      receiver.errors,
      receiver.deliveryDropped,
    ].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    reasons.add('invalid counters');
  if (worker.dropped || worker.errors || worker.ordinalOverflow || !worker.restored)
    reasons.add('worker incomplete');
  if (receiver.dropped || receiver.errors || receiver.deliveryDropped) reasons.add('receiver incomplete');
  if (
    ![worker.limit, receiver.limit].every((n) => Number.isInteger(n) && n >= 1 && n <= 4096) ||
    worker.rows.length > worker.limit ||
    receiver.rows.length > receiver.limit ||
    receiver.deliveries.length > receiver.limit
  )
    reasons.add('row bounds');
  const finite = (r: PcmNumericRow): boolean => Object.values(r).every(Number.isFinite);
  if (!worker.rows.every(finite) || !receiver.rows.every(finite)) reasons.add('invalid numeric row');
  const ordered = (list: readonly PcmStamp[]): boolean =>
    list.every(
      (r, i) =>
        Number.isFinite(r.wall) &&
        Number.isFinite(r.mono) &&
        (i === 0 || (r.mono >= (list[i - 1]?.mono ?? Infinity) && r.wall >= (list[i - 1]?.wall ?? Infinity))),
    );
  const sameStamp = (a: PcmStamp | undefined, b: PcmStamp | undefined): boolean => {
    if (a === undefined || b === undefined) return false;
    return a.wall === b.wall && a.mono === b.mono;
  };
  if (!ordered(worker.rows) || !ordered(receiver.rows) || !ordered(receiver.deliveries))
    reasons.add('reversed clocks');
  if (worker.rows.some((r) => r.threw !== 0)) reasons.add('native exception');
  if (
    !ordered([receiver.begin, receiver.end]) ||
    !Number.isFinite(receiver.elapsed) ||
    receiver.elapsed !== receiver.end.mono - receiver.begin.mono ||
    receiver.elapsed <= 0 ||
    !Number.isFinite(receiver.timeOrigin) ||
    !sameStamp(receiver.begin, receiver.deliveries[0]) ||
    !sameStamp(receiver.end, receiver.deliveries.at(-1))
  )
    reasons.add('watch clock boundaries');
  if (
    receiver.rows.some(
      (r) =>
        r.mono < receiver.begin.mono ||
        r.mono > receiver.end.mono ||
        r.wall < receiver.begin.wall ||
        r.wall > receiver.end.wall,
    )
  )
    reasons.add('row outside watch');
  if (
    worker.rows.some((r) => ![1, 2, 3, 4, 5, 6].includes(r.stage)) ||
    receiver.rows.some((r) => ![7, 8].includes(r.stage))
  )
    reasons.add('unexpected stage');
  let receiverWaitMs: number | null = null,
    heartbeatWaitMs: number | null = null;
  try {
    const wait = longestPcmWait(receiver.deliveries, from, to);
    if (Number.isFinite(wait)) receiverWaitMs = wait;
    else reasons.add('invalid receiver wait');
    if (
      (receiver.deliveries[0]?.wall ?? Infinity) > from ||
      (receiver.deliveries.at(-1)?.wall ?? -Infinity) < to
    )
      reasons.add('watch coverage');
    const beats = receiver.rows.filter((r) => r.stage === 8);
    if (!beats.length) reasons.add('missing heartbeat');
    else {
      const wait = longestPcmWait([receiver.begin, ...beats, receiver.end], from, to);
      if (Number.isFinite(wait)) heartbeatWaitMs = wait;
      else reasons.add('invalid heartbeat wait');
    }
  } catch {
    reasons.add('invalid watch');
  }
  const nativeRows = new Map<number, PcmNumericRow[]>();
  for (const r of worker.rows) {
    const list = nativeRows.get(r.ordinal) ?? [];
    list.push(r);
    nativeRows.set(r.ordinal, list);
  }
  const arrivals = receiver.rows.filter((r) => r.stage === 7);
  let previous: number | null = null,
    correlated = 0,
    frameSum = 0;
  for (const [index, r] of arrivals.entries()) {
    if (
      !Number.isInteger(r.ordinal) ||
      r.ordinal < 1 ||
      r.ordinal > 65535 ||
      (previous !== null && r.ordinal !== previous + 1)
    )
      reasons.add('packet ordinals');
    previous = r.ordinal;
    frameSum += r.frames;
    if (!sameStamp(r, receiver.deliveries[index + 1])) reasons.add('arrival stamp');
    const list = nativeRows.get(r.ordinal) ?? [];
    let next = 0,
      copies = 0;
    while (list[next]?.stage === 1 && list[next + 1]?.stage === 2) {
      copies++;
      next += 2;
    }
    const sequence =
      copies > 0 &&
      list
        .slice(next)
        .map((v) => v.stage)
        .join(',') === '3,4,5,6';
    const metadataMatches = list.every(
      (v) =>
        v.ordinal === r.ordinal &&
        v.captureUs === r.captureUs &&
        v.frames === r.frames &&
        v.channels === r.channels &&
        v.threw === 0 &&
        v.bytes === ([3, 4].includes(v.stage) ? r.bytes : 0),
    );
    if (
      !sequence ||
      !metadataMatches ||
      !Number.isInteger(r.frames) ||
      r.frames < 1 ||
      !Number.isInteger(r.channels) ||
      r.channels < 1 ||
      r.bytes !== r.frames * 2 * 4
    )
      reasons.add('packet correlation');
    else correlated++;
  }
  if (
    !arrivals.length ||
    !Number.isSafeInteger(receiver.frames) ||
    frameSum !== receiver.frames ||
    receiver.deliveries.length !== arrivals.length + 2
  )
    reasons.add('packet accounting');
  const clockBounds: PcmClockBounds[] = [];
  const roles = new Set<string>(),
    origins = new Map<number, number>();
  for (const sample of clocks) {
    const key = `${sample.role}:${sample.phase}`;
    if (roles.has(key) || ![1, 2].includes(sample.role) || ![1, 2].includes(sample.phase))
      reasons.add('clock domains');
    roles.add(key);
    const origin = origins.get(sample.role);
    if (
      (origin !== undefined && origin !== sample.remote.timeOrigin) ||
      (sample.role === 2 && sample.remote.timeOrigin !== receiver.timeOrigin)
    )
      reasons.add('clock origin');
    origins.set(sample.role, sample.remote.timeOrigin);
    try {
      clockBounds.push(pcmClockBounds(sample));
    } catch {
      reasons.add('invalid clock exchange');
    }
  }
  if (roles.size !== 4 || clocks.length !== 4) reasons.add('clock coverage');
  return {
    complete: reasons.size === 0,
    reasons: [...reasons],
    arrivals: arrivals.length,
    correlated,
    receiverWaitMs,
    heartbeatWaitMs,
    clockBounds,
  };
}
