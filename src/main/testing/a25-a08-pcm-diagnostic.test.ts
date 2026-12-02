import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import {
  createPcmNativeProbe,
  createPcmServiceCollector,
  pcmClockBounds,
  summarizePcmDiagnostic,
  type PcmClockExchange,
  type PcmDiagnosticInput,
  type PcmNumericRow,
  type PcmServiceSnapshot,
  type PcmServiceSources,
  type PcmGcEntry,
} from './a25-a08-pcm-diagnostic';

function unsupportedService(): PcmServiceSnapshot {
  return {
    timeOrigin: 900,
    limit: 4096,
    gcLimit: 256,
    samples: [1000, 1007, 1506, 1520].map((wall, i) => ({
      wall,
      mono: wall - 900,
      phase: i === 0 ? 0 : i === 3 ? 2 : 1,
      readEndMono: wall - 900,
      cpu: null,
      elu: null,
      resources: null,
    })),
    gc: null,
    supported: { cpu: false, elu: false, resources: false, gc: false },
    dropped: 0,
    gcDropped: 0,
    errors: 0,
    gcCallbackMs: 0,
    stopped: true,
  };
}

function row(stage: number, ordinal: number, wall: number): PcmNumericRow {
  return {
    stage,
    ordinal,
    wall,
    mono: wall - 900,
    captureUs: ordinal * 10_000,
    frames: stage === 8 ? 0 : 480,
    channels: stage === 8 ? 0 : 2,
    bytes: [3, 4, 7].includes(stage) ? 3840 : 0,
    threw: 0,
  };
}

function clock(role: 1 | 2, phase: 1 | 2): PcmClockExchange {
  return {
    role,
    phase,
    before: { wall: 1000, mono: 100 },
    remote: { wall: 1012, mono: 800, timeOrigin: role === 2 ? 900 : 212 },
    after: { wall: 1004, mono: 104 },
  };
}

function input(): PcmDiagnosticInput {
  return {
    from: 1010,
    to: 1510,
    worker: {
      limit: 4096,
      dropped: 0,
      errors: 0,
      ordinalOverflow: 0,
      restored: true,
      rows: [
        ...[1, 2, 3, 4, 5, 6].map((stage) => row(stage, 1, 1005)),
        ...[1, 2, 3, 4, 5, 6].map((stage) => row(stage, 2, 1505)),
      ],
    },
    receiver: {
      limit: 4096,
      dropped: 0,
      errors: 0,
      deliveryDropped: 0,
      rows: [row(7, 1, 1006), row(8, 0, 1007), row(8, 0, 1506), row(7, 2, 1507)],
      deliveries: [
        { wall: 1000, mono: 100 },
        { wall: 1006, mono: 106 },
        { wall: 1507, mono: 607 },
        { wall: 1520, mono: 620 },
      ],
      frames: 960,
      elapsed: 520,
      begin: { wall: 1000, mono: 100 },
      end: { wall: 1520, mono: 620 },
      timeOrigin: 900,
      service: unsupportedService(),
    },
    clocks: [clock(1, 1), clock(1, 2), clock(2, 1), clock(2, 2)],
  };
}

function nativeFixture(limit = 4096) {
  const calls: { receiver: unknown; args: unknown[]; metadata?: unknown }[] = [];
  const failure = new Error('Placeholder native failure');
  class Frame {
    timestamp = 10_000;
    failCopy = false;
    failClose = false;
    numberOfFrames = 480;
    numberOfChannels = 2;
    copyTo(...args: unknown[]): string {
      calls.push({ receiver: this, args });
      if (this.failCopy) throw failure;
      return 'native copy result';
    }
    close(...args: unknown[]): void {
      calls.push({ receiver: this, args });
      if (this.failClose) throw failure;
    }
  }
  class Port {
    fail = false;
    postMessage(...args: unknown[]): string {
      const message = args[0] as Record<string, unknown>;
      calls.push({ receiver: this, args, metadata: message['a25PcmDiagnostic'] });
      if (this.fail) throw failure;
      return 'native post result';
    }
  }
  const originals = [
    Object.getOwnPropertyDescriptor(Frame.prototype, 'copyTo'),
    Object.getOwnPropertyDescriptor(Frame.prototype, 'close'),
    Object.getOwnPropertyDescriptor(Port.prototype, 'postMessage'),
  ];
  let tick = 0;
  const probe = createPcmNativeProbe(
    Frame.prototype,
    Port.prototype,
    () => ({ wall: 1000 + tick, mono: tick++ }),
    limit,
  );
  const frame = new Frame(),
    port = new Port();
  const data = new ArrayBuffer(3840);
  const message = { kind: 'audio', data, frames: 480 };
  return { Frame, Port, frame, port, data, message, calls, originals, probe, failure };
}

describe('bounded native PCM diagnostic contracts', () => {
  it('correlates multiple plane copies, native post and close under one native frame ordinal without logging PCM', () => {
    const f = nativeFixture();
    try {
      const plane = new Float32Array(480);
      f.frame.copyTo(plane, { planeIndex: 0 });
      f.frame.copyTo(plane, { planeIndex: 1 });
      f.port.postMessage(f.message);
      f.frame.close();
      const snapshot = f.probe.stop();
      expect(snapshot.rows.map((r) => r.stage)).toEqual([1, 2, 1, 2, 3, 4, 5, 6]);
      expect(snapshot.rows.every((r) => r.ordinal === 1 && r.captureUs === 10_000)).toBe(true);
      expect(f.calls[2]?.metadata).toEqual({ ordinal: 1, captureUs: 10_000, frames: 480, channels: 2 });
      expect(snapshot.rows.every((r) => Object.values(r).every((v) => typeof v === 'number'))).toBe(true);
      expect(snapshot.errors).toBe(0);
    } finally {
      f.probe.stop();
    }
  });

  it('preserves native receivers, argument identity/count, return values and buffer length; restores original descriptors', () => {
    const f = nativeFixture();
    try {
      const plane = new Float32Array(480),
        options = { planeIndex: 0 };
      expect(f.frame.copyTo(plane, options)).toBe('native copy result');
      expect(f.port.postMessage(f.message)).toBe('native post result');
      f.frame.close();
      expect(f.calls[0]?.receiver).toBe(f.frame);
      expect(f.calls[0]?.args).toHaveLength(2);
      expect(f.calls[0]?.args[0]).toBe(plane);
      expect(f.calls[0]?.args[1]).toBe(options);
      expect(f.calls[1]?.receiver).toBe(f.port);
      expect(f.calls[1]?.args).toHaveLength(1);
      expect(f.calls[1]?.args[0]).toBe(f.message);
      expect(f.message).toEqual({ kind: 'audio', data: f.data, frames: 480 });
      expect(f.data.byteLength).toBe(3840);
      expect(f.probe.stop().restored).toBe(true);
      expect([
        Object.getOwnPropertyDescriptor(f.Frame.prototype, 'copyTo'),
        Object.getOwnPropertyDescriptor(f.Frame.prototype, 'close'),
        Object.getOwnPropertyDescriptor(f.Port.prototype, 'postMessage'),
      ]).toEqual(f.originals);
    } finally {
      f.probe.stop();
    }
  });

  it('preserves the exact native exception and removes transient packet metadata on failure', () => {
    const f = nativeFixture();
    try {
      f.frame.copyTo(new Float32Array(480));
      f.port.fail = true;
      let thrown: unknown;
      try {
        f.port.postMessage(f.message);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBe(f.failure);
      f.frame.close();
      const snapshot = f.probe.stop();
      expect(snapshot.rows.find((r) => r.stage === 4)?.threw).toBe(1);
      expect(Object.hasOwn(f.message, 'a25PcmDiagnostic')).toBe(false);
    } finally {
      f.probe.stop();
    }
  });

  it('bounds every row and reports overflow while all original native calls still execute', () => {
    const f = nativeFixture(2);
    try {
      f.frame.copyTo(new Float32Array(480));
      f.port.postMessage(f.message);
      f.frame.close();
      const snapshot = f.probe.stop();
      expect(snapshot.rows).toHaveLength(2);
      expect(snapshot.dropped).toBe(4);
      expect(f.calls).toHaveLength(3);
    } finally {
      f.probe.stop();
    }
  });

  it('refuses unsupported native descriptors and invalid bounds before installing any wrapper', () => {
    const audio = { copyTo: () => 0, close: () => 0 },
      port = {};
    const copy = audio.copyTo;
    expect(() => createPcmNativeProbe(audio, port, () => ({ wall: 0, mono: 0 }))).toThrow('native');
    expect(audio.copyTo).toBe(copy);
    expect(() => createPcmNativeProbe(audio, port, () => ({ wall: 0, mono: 0 }), 4097)).toThrow('limit');
  });

  it('bounds wall offset by the complete same-clock round trip with one-millisecond edge uncertainty', () => {
    expect(pcmClockBounds(clock(1, 1))).toEqual({ minMs: 7, maxMs: 13, roundTripMs: 4 });
    const invalid = clock(1, 1);
    invalid.after.mono = 99;
    expect(() => pcmClockBounds(invalid)).toThrow('clock');
    invalid.after.mono = 104;
    invalid.remote.timeOrigin = Number.NaN;
    expect(() => pcmClockBounds(invalid)).toThrow('clock');
  });

  it('keeps complete causal data distinct from the unchanged strict wait verdict, including watch boundaries', () => {
    const result = summarizePcmDiagnostic(input());
    expect(result.complete).toBe(true);
    expect(result.arrivals).toBe(2);
    expect(result.correlated).toBe(2);
    expect(result.receiverWaitMs).toBe(501);
    expect(result.heartbeatWaitMs).toBe(499);
    expect(result.clockBounds).toHaveLength(4);
  });

  it('keeps ordinal identity across plane copies, increments between frames and accepts native mono/timestamp zero', () => {
    const f = nativeFixture();
    try {
      for (let index = 0; index < 2; index++) {
        const frame = new f.Frame();
        frame.timestamp = index * 10_000;
        frame.numberOfChannels = 1;
        frame.copyTo(new Float32Array(480));
        frame.copyTo(new Float32Array(480));
        f.port.postMessage({ kind: 'audio', data: f.data, frames: 480 });
        frame.close();
      }
      const posts = f.probe.stop().rows.filter((r) => r.stage === 3);
      expect(posts.map((r) => [r.ordinal, r.captureUs, r.channels, r.bytes])).toEqual([
        [1, 0, 1, 3840],
        [2, 10_000, 1, 3840],
      ]);
    } finally {
      f.probe.stop();
    }
  });

  it.each(['failCopy', 'failClose'] as const)(
    'retains the native %s exception and its numeric thrown marker',
    (key) => {
      const f = nativeFixture();
      try {
        f.frame[key] = true;
        if (key === 'failCopy') expect(() => f.frame.copyTo(new Float32Array(480))).toThrow(f.failure);
        else {
          f.frame.copyTo(new Float32Array(480));
          expect(() => f.frame.close()).toThrow(f.failure);
        }
        expect(f.probe.stop().rows.find((r) => r.stage === (key === 'failCopy' ? 2 : 6))?.threw).toBe(1);
      } finally {
        f.probe.stop();
      }
    },
  );

  it('never replaces a native call/return when the diagnostic clock or a native metadata getter fails', () => {
    for (const badGetter of [false, true]) {
      const f = nativeFixture();
      f.probe.stop();
      const probe = createPcmNativeProbe(f.Frame.prototype, f.Port.prototype, () => {
        throw new Error('Placeholder observer clock');
      });
      try {
        if (badGetter)
          Object.defineProperty(f.frame, 'timestamp', {
            get() {
              throw new Error('Placeholder getter');
            },
          });
        expect(f.frame.copyTo(new Float32Array(480))).toBe('native copy result');
        expect(f.port.postMessage(f.message)).toBe('native post result');
        f.frame.close();
        expect(f.calls).toHaveLength(3);
        expect(probe.stop().errors).toBeGreaterThan(0);
      } finally {
        probe.stop();
      }
    }
  });

  it('preserves a second native argument, existing metadata descriptors and frozen packet objects', () => {
    const f = nativeFixture();
    try {
      f.frame.copyTo(new Float32Array(480));
      const transfer = [f.data];
      expect(f.port.postMessage(f.message, transfer)).toBe('native post result');
      expect(f.calls[1]?.args[1]).toBe(transfer);
      const existing = { kind: 'audio', data: f.data, frames: 480, a25PcmDiagnostic: 17 };
      const descriptor = Object.getOwnPropertyDescriptor(existing, 'a25PcmDiagnostic');
      f.port.postMessage(existing);
      expect(Object.getOwnPropertyDescriptor(existing, 'a25PcmDiagnostic')).toEqual(descriptor);
      const frozen = Object.freeze({ kind: 'audio', data: f.data, frames: 480 });
      expect(f.port.postMessage(frozen)).toBe('native post result');
      expect(f.calls.at(-1)?.args[0]).toBe(frozen);
      expect(f.probe.stop().errors).toBeGreaterThan(0);
    } finally {
      f.probe.stop();
    }
  });

  it('fails installation atomically if any native descriptor cannot be wrapped', () => {
    const audio = { copyTo: () => 0, close: () => 0 },
      port = { postMessage: () => 0 };
    Object.defineProperty(port, 'postMessage', { configurable: false });
    const before = Object.getOwnPropertyDescriptors(audio);
    expect(() => createPcmNativeProbe(audio, port, () => ({ wall: 0, mono: 0 }))).toThrow('native');
    expect(Object.getOwnPropertyDescriptors(audio)).toEqual(before);
  });

  it('does not wrap ordinals after 65535, bounds rows and still executes every native post and close', () => {
    let posts = 0,
      closes = 0,
      tick = 0;
    class Frame {
      timestamp = 0;
      numberOfFrames = 1;
      numberOfChannels = 1;
      copyTo() {
        return 0;
      }
      close() {
        closes++;
      }
    }
    class Port {
      postMessage(_message: unknown) {
        posts++;
      }
    }
    const probe = createPcmNativeProbe(
      Frame.prototype,
      Port.prototype,
      () => ({ wall: tick, mono: tick++ }),
      1,
    );
    try {
      const port = new Port(),
        data = new ArrayBuffer(8);
      for (let index = 0; index < 65536; index++) {
        const frame = new Frame();
        frame.copyTo();
        port.postMessage({ kind: 'audio', data, frames: 1 });
        frame.close();
      }
      const snapshot = probe.stop();
      expect(snapshot.ordinalOverflow).toBeGreaterThan(0);
      expect(snapshot.rows).toHaveLength(1);
      expect(posts).toBe(65536);
      expect(closes).toBe(65536);
    } finally {
      probe.stop();
    }
  });

  it('rejects receiver loss, native-call failure, duplicate clock domains and invalid wall-clock exchanges', () => {
    for (const mutate of [
      (d: PcmDiagnosticInput) => {
        d.receiver.dropped = 1;
      },
      (d: PcmDiagnosticInput) => {
        d.receiver.errors = 1;
      },
      (d: PcmDiagnosticInput) => {
        d.receiver.deliveryDropped = 1;
      },
      (d: PcmDiagnosticInput) => {
        d.worker.rows = d.worker.rows.filter((r) => r.stage !== 4);
      },
      (d: PcmDiagnosticInput) => {
        const r = d.worker.rows.find((r) => r.stage === 6);
        if (r) r.threw = 1;
      },
      (d: PcmDiagnosticInput) => {
        d.clocks[1] = clock(1, 1);
      },
      (d: PcmDiagnosticInput) => {
        const c = d.clocks[0];
        if (c) c.after.wall = c.before.wall - 1;
      },
    ]) {
      const d = input();
      mutate(d);
      expect(summarizePcmDiagnostic(d).complete).toBe(false);
    }
  });

  it.each(['dropped', 'errors', 'ordinalOverflow'] as const)('marks worker %s as incomplete', (key) => {
    const data = input();
    data.worker[key] = 1;
    expect(summarizePcmDiagnostic(data).complete).toBe(false);
  });

  it('rejects duplicate/missing ordinals, mismatched frame bytes, missing native close and absent restoration', () => {
    for (const mutate of [
      (d: PcmDiagnosticInput) => {
        const r = d.receiver.rows.at(-1);
        if (r) r.ordinal = 1;
      },
      (d: PcmDiagnosticInput) => {
        const r = d.receiver.rows.at(-1);
        if (r) r.ordinal = 3;
      },
      (d: PcmDiagnosticInput) => {
        const r = d.receiver.rows.at(-1);
        if (r) r.bytes = 0;
      },
      (d: PcmDiagnosticInput) => {
        d.worker.rows = d.worker.rows.filter((r) => r.stage !== 6);
      },
      (d: PcmDiagnosticInput) => {
        d.worker.restored = false;
      },
    ]) {
      const data = input();
      mutate(data);
      expect(summarizePcmDiagnostic(data).complete).toBe(false);
    }
  });

  it('does not treat watch boundaries as packets, nor accept missing watch/heartbeat/clock coverage', () => {
    for (const mutate of [
      (d: PcmDiagnosticInput) => {
        d.receiver.frames = 1440;
      },
      (d: PcmDiagnosticInput) => {
        d.receiver.deliveries = d.receiver.deliveries.slice(1);
        d.from = 1000;
      },
      (d: PcmDiagnosticInput) => {
        d.receiver.rows = d.receiver.rows.filter((r) => r.stage !== 8);
      },
      (d: PcmDiagnosticInput) => {
        d.clocks = d.clocks.slice(1);
      },
      (d: PcmDiagnosticInput) => {
        d.to = d.from;
      },
      (d: PcmDiagnosticInput) => {
        const r = d.receiver.rows[0];
        if (r) r.mono = Number.NaN;
      },
    ]) {
      const data = input();
      mutate(data);
      expect(summarizePcmDiagnostic(data).complete).toBe(false);
    }
  });
  it.each([
    [
      'missing copy entry',
      (d: PcmDiagnosticInput) => {
        d.worker.rows = d.worker.rows.filter((r) => r.stage !== 1);
      },
    ],
    [
      'missing copy return',
      (d: PcmDiagnosticInput) => {
        d.worker.rows = d.worker.rows.filter((r) => r.stage !== 2);
      },
    ],
    [
      'missing close entry',
      (d: PcmDiagnosticInput) => {
        d.worker.rows = d.worker.rows.filter((r) => r.stage !== 5);
      },
    ],
    [
      'copy after post',
      (d: PcmDiagnosticInput) => {
        const rows = d.worker.rows;
        const first = rows.shift();
        if (first) rows.push(first);
      },
    ],
    [
      'arrival timestamp differs from delivery',
      (d: PcmDiagnosticInput) => {
        const r = d.receiver.rows[0];
        if (r) r.mono += 0.1;
      },
    ],
    [
      'nonfinite watch begin',
      (d: PcmDiagnosticInput) => {
        d.receiver.begin.mono = Number.NaN;
      },
    ],
    [
      'nonfinite watch end',
      (d: PcmDiagnosticInput) => {
        d.receiver.end.mono = Number.NaN;
      },
    ],
    [
      'nonfinite watch elapsed',
      (d: PcmDiagnosticInput) => {
        d.receiver.elapsed = Number.NaN;
      },
    ],
    [
      'inconsistent watch elapsed',
      (d: PcmDiagnosticInput) => {
        d.receiver.elapsed++;
      },
    ],
    [
      'watch boundary differs from delivery',
      (d: PcmDiagnosticInput) => {
        d.receiver.begin.wall++;
      },
    ],
    [
      'nonfinite receiver origin',
      (d: PcmDiagnosticInput) => {
        d.receiver.timeOrigin = Number.NaN;
      },
    ],
    [
      'nonfinite worker counter',
      (d: PcmDiagnosticInput) => {
        d.worker.dropped = Number.NaN;
      },
    ],
    [
      'receiver clock origin changes',
      (d: PcmDiagnosticInput) => {
        const c = d.clocks[3];
        if (c) c.remote.timeOrigin++;
      },
    ],
    [
      'clock origin does not identify receiver',
      (d: PcmDiagnosticInput) => {
        d.receiver.timeOrigin++;
      },
    ],
  ] as const)('fails attribution closed for %s', (_name, mutate) => {
    const d = input();
    mutate(d);
    expect(summarizePcmDiagnostic(d).complete).toBe(false);
  });
});

function serviceFixture(limit = 4096, gcLimit = 256) {
  let tick = 0,
    calls = 0,
    disconnects = 0;
  let receive: ((read: () => PcmGcEntry[]) => void) | undefined;
  const sources: PcmServiceSources = {
    now: () => ({ wall: 1000 + tick, mono: tick++ }),
    timeOrigin: 1000,
    cpu: () => {
      calls++;
      return { user: 100 + tick * 10000, system: 20 + tick };
    },
    elu: () => ({ idle: tick, active: tick * 2, utilization: 2 / 3 }),
    resources: () => ({
      maxRSS: 500,
      minorPageFault: tick,
      majorPageFault: 0,
      voluntaryContextSwitches: tick,
      involuntaryContextSwitches: tick,
    }),
    observeGc: (callback) => {
      receive = callback;
      return {
        drain: () => [{ startTime: 1, duration: 0.2, kind: 1, flags: 0 }],
        disconnect: () => {
          disconnects++;
        },
      };
    },
  };
  const collector = createPcmServiceCollector(sources, limit, gcLimit);
  return {
    collector,
    sources,
    at: () => sources.now(),
    calls: () => calls,
    disconnects: () => disconnects,
    emit: (entries: PcmGcEntry[]) => receive?.(() => entries),
    emitRead: (read: () => PcmGcEntry[]) => receive?.(read),
  };
}

describe('bounded utility service observations', () => {
  it('retains cumulative process counters at identical heartbeat entry stamps with a measured read window', () => {
    const f = serviceFixture();
    const begin = f.at();
    f.collector.sample(0, begin);
    const heartbeat = f.at();
    f.collector.sample(1, heartbeat);
    const end = f.at();
    const d = f.collector.stop(end);
    expect(d.samples.map((s) => [s.phase, s.wall, s.mono])).toEqual([
      [0, begin.wall, begin.mono],
      [1, heartbeat.wall, heartbeat.mono],
      [2, end.wall, end.mono],
    ]);
    expect(d.samples.every((s) => s.readEndMono >= s.mono)).toBe(true);
    expect(d.supported).toEqual({ cpu: true, elu: true, resources: true, gc: true });
    expect(d.samples[1]?.cpu?.user).toBeGreaterThan(1000);
    expect(d.errors).toBe(0);
    expect(d.stopped).toBe(true);
  });

  it('preserves unsupported groups and individual resource fields as null, without invented zero observations', () => {
    let tick = 1;
    const c = createPcmServiceCollector({ now: () => ({ wall: 1000, mono: tick++ }), timeOrigin: 900 });
    c.sample(0, { wall: 1000, mono: 0 });
    const d = c.stop({ wall: 1000, mono: 2 });
    expect(d.supported).toEqual({ cpu: false, elu: false, resources: false, gc: false });
    expect(d.samples.every((s) => s.cpu === null && s.elu === null && s.resources === null)).toBe(true);
    expect(d.gc).toBeNull();
    expect(d.errors).toBe(0);
    const f = serviceFixture();
    f.sources.resources = () => ({
      maxRSS: 1,
      minorPageFault: 0,
      majorPageFault: null,
      voluntaryContextSwitches: null,
      involuntaryContextSwitches: null,
    });
    f.collector.sample(0, f.at());
    const r = f.collector.stop(f.at());
    expect(r.samples[0]?.resources?.voluntaryContextSwitches).toBeNull();
  });

  it('clones only numeric whitelisted counters and never retains objects or private extra fields from sources', () => {
    const f = serviceFixture();
    const cpu = { user: 20, system: 10, privateText: 'Placeholder private data' };
    f.sources.cpu = () => cpu;
    f.collector.sample(0, f.at());
    cpu.user = 999;
    const d = f.collector.snapshot();
    expect(d.samples[0]?.cpu).toEqual({ user: 20, system: 10 });
    if (d.samples[0]?.cpu) d.samples[0].cpu.user = 200;
    expect(f.collector.snapshot().samples[0]?.cpu?.user).toBe(20);
    expect(JSON.stringify(f.collector.stop(f.at()))).not.toContain('privateText');
  });

  it('bounds sampling work and dropped rows without calling counter sources again after the cap', () => {
    const f = serviceFixture(2);
    f.collector.sample(0, f.at());
    f.collector.sample(1, f.at());
    const calls = f.calls();
    f.collector.sample(1, f.at());
    const d = f.collector.stop(f.at());
    expect(d.samples).toHaveLength(2);
    expect(d.dropped).toBe(2);
    expect(f.calls()).toBe(calls);
  });

  it('bounds numeric GC evidence, measures callback cost, drains then disconnects exactly once', () => {
    const f = serviceFixture(8, 2);
    f.collector.sample(0, f.at());
    f.emit([
      { startTime: 0, duration: 0.2, kind: 1, flags: 0 },
      { startTime: 1, duration: 0.1, kind: 4, flags: 0 },
      { startTime: 2, duration: 0.1, kind: 1, flags: 0 },
    ]);
    const d = f.collector.stop(f.at());
    expect(d.gc).toHaveLength(2);
    expect(d.gcDropped).toBe(2);
    expect(d.gcCallbackMs).toBeGreaterThanOrEqual(0);
    expect(f.disconnects()).toBe(1);
    const before = f.collector.snapshot();
    f.emit([{ startTime: 3, duration: 1, kind: 1, flags: 0 }]);
    expect(f.collector.stop(f.at())).toEqual(before);
    expect(f.disconnects()).toBe(1);
  });

  it('reports bad counter reads and GC metadata without throwing through heartbeat service', () => {
    const f = serviceFixture();
    f.sources.cpu = () => {
      throw new Error('Placeholder counter error');
    };
    f.sources.elu = () => ({ idle: 0, active: Number.NaN, utilization: 0 });
    f.collector.sample(0, f.at());
    f.emit([{ startTime: 0, duration: -1, kind: 1, flags: 0 }]);
    const d = f.collector.stop(f.at());
    expect(d.samples[0]?.cpu).toBeNull();
    expect(d.samples[0]?.elu).toBeNull();
    expect(d.errors).toBeGreaterThanOrEqual(3);
    expect(d.stopped).toBe(true);
  });

  it('disconnects even when final GC draining fails and retains the cleanup failure', () => {
    let disconnects = 0;
    const c = createPcmServiceCollector({
      now: () => ({ wall: 1000, mono: 10 }),
      timeOrigin: 900,
      observeGc: () => ({
        drain: () => {
          throw new Error('Placeholder drain error');
        },
        disconnect: () => {
          disconnects++;
        },
      }),
    });
    c.sample(0, { wall: 1000, mono: 0 });
    const d = c.stop({ wall: 1000, mono: 10 });
    expect(disconnects).toBe(1);
    expect(d.errors).toBeGreaterThan(0);
    expect(d.stopped).toBe(true);
  });

  it.each([
    [0, 2],
    [4097, 2],
    [2, 0],
    [2, 257],
  ])('rejects invalid bounds %i/%i before subscribing', (limit, gcLimit) => {
    let subscriptions = 0;
    expect(() =>
      createPcmServiceCollector(
        {
          now: () => ({ wall: 0, mono: 0 }),
          timeOrigin: 0,
          observeGc: () => {
            subscriptions++;
            return { drain: () => [], disconnect: () => undefined };
          },
        },
        limit,
        gcLimit,
      ),
    ).toThrow('limit');
    expect(subscriptions).toBe(0);
  });

  it('serializes into the generated utility without imported runtime closures', () => {
    const create = runInNewContext(
      `(${createPcmServiceCollector.toString()})`,
    ) as typeof createPcmServiceCollector;
    const c = create({ now: () => ({ wall: 1000, mono: 1 }), timeOrigin: 900 });
    c.sample(0, { wall: 1000, mono: 0 });
    expect(c.stop({ wall: 1000, mono: 2 }).samples).toHaveLength(2);
  });

  it('contains an optional GC metadata getter failure and still drains/disconnects', () => {
    const f = serviceFixture();
    f.collector.sample(0, f.at());
    const entry = { startTime: 0, duration: 0.1, kind: 1, flags: 0 };
    Object.defineProperty(entry, 'duration', {
      get() {
        throw new Error('Placeholder GC getter');
      },
    });
    try {
      expect(() => f.emit([entry])).not.toThrow();
      expect(f.collector.snapshot().errors).toBeGreaterThan(0);
    } finally {
      f.collector.stop(f.at());
      expect(f.disconnects()).toBe(1);
    }
  });

  it('rejects a GC event that ends after its same-origin callback observation', () => {
    const d = input();
    d.receiver.service.supported.gc = true;
    d.receiver.service.gc = [{ startTime: 106, duration: 50, kind: 1, flags: 0, observedMono: 107 }];
    expect(summarizePcmDiagnostic(d).complete).toBe(false);
  });

  it('contains a throwing native GC entry-list read and normalizes native detail only inside the cap', () => {
    const f = serviceFixture();
    f.collector.sample(0, f.at());
    expect(() =>
      f.emitRead(() => {
        throw new Error('Placeholder native list read');
      }),
    ).not.toThrow();
    expect(f.collector.snapshot().errors).toBe(1);
    f.emit([{ startTime: 0, duration: 0.1, detail: { kind: 1, flags: 0 } }]);
    expect(f.collector.snapshot().gc?.[0]).toMatchObject({ startTime: 0, duration: 0.1, kind: 1, flags: 0 });
    const entry = { startTime: 0, duration: 0.1, detail: { kind: 1, flags: 0 } };
    Object.defineProperty(entry, 'detail', {
      get() {
        throw new Error('Placeholder native detail');
      },
    });
    expect(() => f.emit([entry])).not.toThrow();
    expect(f.collector.snapshot().errors).toBe(2);
    f.collector.stop(f.at());
    let reads = 0;
    f.emitRead(() => {
      reads++;
      return [];
    });
    expect(reads).toBe(0);
  });

  it('supports process CPU greater than wall duration and falling ELU ratio without confusing either with elapsed time', () => {
    const d = input(),
      service = d.receiver.service;
    service.supported = { cpu: true, elu: true, resources: true, gc: true };
    service.gc = [];
    service.samples.forEach((s, i) => {
      s.cpu = { user: i * 2_000_000, system: i * 100_000 };
      s.elu = { idle: i * 100, active: 20 + i, utilization: (20 + i) / (20 + i + i * 100) };
      s.resources = {
        maxRSS: 100,
        minorPageFault: i,
        majorPageFault: 0,
        voluntaryContextSwitches: i,
        involuntaryContextSwitches: i,
      };
    });
    expect(summarizePcmDiagnostic(d).complete).toBe(true);
    expect(summarizePcmDiagnostic(d).receiverWaitMs).toBe(501);
  });

  it('masks known unsupported Windows resource counters as null even when the API returns zero', () => {
    const c = createPcmServiceCollector({
      now: () => ({ wall: 1000, mono: 10 }),
      timeOrigin: 900,
      platform: 'win32',
      resources: () => ({
        maxRSS: 20,
        minorPageFault: 0,
        majorPageFault: 0,
        voluntaryContextSwitches: 0,
        involuntaryContextSwitches: 0,
      }),
    });
    c.sample(0, { wall: 1000, mono: 0 });
    const d = c.stop({ wall: 1000, mono: 10 });
    expect(d.samples[0]?.resources).toEqual({
      maxRSS: 20,
      minorPageFault: 0,
      majorPageFault: null,
      voluntaryContextSwitches: null,
      involuntaryContextSwitches: null,
    });
  });

  it.each(['setup', 'disconnect'] as const)(
    'retains GC %s failures and never reactivates after stop',
    (stage) => {
      const c = createPcmServiceCollector({
        now: () => ({ wall: 1000, mono: 10 }),
        timeOrigin: 900,
        observeGc: () => {
          if (stage === 'setup') throw new Error('Placeholder setup');
          return {
            drain: () => [],
            disconnect: () => {
              throw new Error('Placeholder disconnect');
            },
          };
        },
      });
      c.sample(0, { wall: 1000, mono: 0 });
      const d = c.stop({ wall: 1000, mono: 10 });
      expect(d.supported.gc).toBe(true);
      expect(d.errors).toBe(1);
      expect(d.stopped).toBe(true);
      c.sample(1, { wall: 1000, mono: 11 });
      expect(c.snapshot()).toEqual(d);
    },
  );

  it('deep-clones ELU, resource and GC values, including callback observation time, without reading overflow entries', () => {
    const f = serviceFixture(4, 1);
    const elu = { idle: 0, active: 1, utilization: 1, privateText: 'Placeholder' };
    const resources = {
      maxRSS: 20,
      minorPageFault: 0,
      majorPageFault: 0,
      voluntaryContextSwitches: 0,
      involuntaryContextSwitches: 0,
      privateText: 'Placeholder',
    };
    f.sources.elu = () => elu;
    f.sources.resources = () => resources;
    f.collector.sample(0, f.at());
    const entries = [{ startTime: 0, duration: 0.1, kind: 1, flags: 0 }];
    Object.defineProperty(entries, 1, {
      get() {
        throw new Error('Overflow entry must not be inspected');
      },
    });
    f.emit(entries);
    elu.active = 9;
    resources.maxRSS = 90;
    const d = f.collector.snapshot();
    expect(d.samples[0]?.elu?.active).toBe(1);
    expect(d.samples[0]?.resources?.maxRSS).toBe(20);
    expect(d.gc?.[0]?.observedMono).toBeTypeOf('number');
    expect(d.gcDropped).toBe(1);
    if (d.gc?.[0]) d.gc[0].duration = 9;
    if (d.samples[0]?.elu) d.samples[0].elu.active = 90;
    if (d.samples[0]?.resources) d.samples[0].resources.maxRSS = 900;
    expect(JSON.stringify(f.collector.snapshot())).not.toContain('privateText');
    expect(f.collector.snapshot().gc?.[0]?.duration).toBe(0.1);
    expect(f.collector.snapshot().samples[0]?.elu?.active).toBe(1);
    expect(f.collector.snapshot().samples[0]?.resources?.maxRSS).toBe(20);
    f.collector.stop(f.at());
  });

  it.each([
    [
      'missing service',
      (d: PcmDiagnosticInput) => {
        Reflect.deleteProperty(d.receiver, 'service');
      },
    ],
    [
      'missing heartbeat sample',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.samples.splice(1, 1);
      },
    ],
    [
      'incorrect heartbeat entry',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[1];
        if (s) s.mono++;
      },
    ],
    [
      'missing begin',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.samples.shift();
      },
    ],
    [
      'missing end',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.samples.pop();
      },
    ],
    [
      'service clock origin',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.timeOrigin++;
      },
    ],
    [
      'negative read cost',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[1];
        if (s) s.readEndMono = s.mono - 1;
      },
    ],
    [
      'nonfinite read cost',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[1];
        if (s) s.readEndMono = Infinity;
      },
    ],
    [
      'dropped samples',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.dropped = 1;
      },
    ],
    [
      'dropped GC',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.gcDropped = 1;
      },
    ],
    [
      'source read error',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.errors = 1;
      },
    ],
    [
      'not stopped',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.stopped = false;
      },
    ],
    [
      'invalid sample limit',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.limit = 0;
      },
    ],
    [
      'invalid GC limit',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.gcLimit = 257;
      },
    ],
    [
      'unsupported CPU fabricated',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[0];
        if (s) s.cpu = { user: 0, system: 0 };
      },
    ],
    [
      'supported CPU missing',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.cpu = true;
      },
    ],
    [
      'invalid ELU',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.elu = true;
        for (const s of d.receiver.service.samples) s.elu = { idle: 1, active: 1, utilization: 2 };
      },
    ],
    [
      'regressing CPU',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.cpu = true;
        d.receiver.service.samples.forEach((s, i) => {
          s.cpu = { user: 100 - i, system: 0 };
        });
      },
    ],
    [
      'regressing resources',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.resources = true;
        d.receiver.service.samples.forEach((s, i) => {
          s.resources = {
            maxRSS: 100,
            minorPageFault: 10 - i,
            majorPageFault: null,
            voluntaryContextSwitches: null,
            involuntaryContextSwitches: null,
          };
        });
      },
    ],
    [
      'GC support inconsistent',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.gc = [];
      },
    ],
    [
      'invalid GC sample',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.gc = true;
        d.receiver.service.gc = [{ startTime: 0, duration: -1, kind: 1, flags: 0, observedMono: 100 }];
      },
    ],
    [
      'invalid callback cost',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.gcCallbackMs = Number.NaN;
      },
    ],
    [
      'incorrect phase',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[1];
        if (s) s.phase = 0;
      },
    ],
    [
      'read crosses next entry',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[0];
        if (s) s.readEndMono = 108;
      },
    ],
    [
      'duplicate heartbeat',
      (d: PcmDiagnosticInput) => {
        const s = d.receiver.service.samples[1];
        if (s) d.receiver.service.samples.splice(2, 0, { ...s });
      },
    ],
    [
      'resource support changes',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.resources = true;
        d.receiver.service.samples.forEach((s, i) => {
          s.resources = {
            maxRSS: 20,
            minorPageFault: 0,
            majorPageFault: null,
            voluntaryContextSwitches: i ? 0 : null,
            involuntaryContextSwitches: null,
          };
        });
      },
    ],
    [
      'regressing cumulative ELU',
      (d: PcmDiagnosticInput) => {
        d.receiver.service.supported.elu = true;
        d.receiver.service.samples.forEach((s, i) => {
          s.elu = { idle: 10 - i, active: i, utilization: i / 10 };
        });
      },
    ],
    [
      'missing capability declaration',
      (d: PcmDiagnosticInput) => {
        Reflect.deleteProperty(d.receiver.service.supported, 'cpu');
      },
    ],
  ] as const)('rejects incomplete utility service attribution: %s', (_name, mutate) => {
    const d = input();
    mutate(d);
    expect(summarizePcmDiagnostic(d).complete).toBe(false);
  });
});
