import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EngineState, initialEngineState } from '../../../shared/engine/state';

/*
 * A30-UNMEASURED-LOUDNESS (the lead, 19 Dec 2026, from video-cue-cost:309 on the real Mac): a video played before Even
 * loudness has measured it plays at its own level (gainOf: 1, by design), and when the measurement lands its level
 * steps to the even gain, eased over 15 ms: up to ~11 dB down at once for a hot file (0.865 for the first 100 ms, then
 * 0.24). alpha.30, bug free: "no audible level step when a measurement lands mid-play (ease over ~1 s at most, or hold
 * the first sound until a fast first-seconds measurement), proven on hall and stream".
 *
 * Both players here are the real ones (the hall's page, audio/main.ts; the stream's StreamSound), with Web Audio's
 * gains standing in: each keeps what it is told and plays it back as Web Audio would (a set at once, a
 * setTargetAtTime's ease, a linear ramp), so the level the room or the stream hears can be read at every moment.
 * A video plays a second unmeasured, then its measurement lands (gain 0.24, about -12.4 dB). Heard, the level never
 * moves more than STEP_DB in any 100 ms, and it is at the even gain (within 1 dB) SETTLED_S after the measurement.
 * The first 0.2 s a sound is heard is its start, not a step (a fix that holds the first sound may fade it in).
 */

const STEP_DB = 3;
const SETTLED_S = 1.5;
const EVEN_GAIN = 0.24;
const VIDEO = 'placeholder-video';

/** What the page's engine store holds: the show and its revision. */
interface View {
  state: unknown;
  rev: number;
}
const h = vi.hoisted(() => {
  const view: View = { state: null, rev: 0 };
  const listeners: ((view: unknown, was: unknown) => void)[] = [];
  /** Every gain either page made, in order. */
  const gains: { gain: unknown }[] = [];
  return { view, listeners, gains };
});
vi.mock('../engine/engine-store', () => ({
  connectEngine: () => undefined,
  useEngine: {
    subscribe: (listener: (view: unknown, was: unknown) => void) => {
      h.listeners.push(listener);
      return () => undefined;
    },
    getState: () => h.view,
  },
}));
vi.mock('../render/video/playback', () => ({
  startPlayback: () => Object.assign(() => undefined, { resync: () => undefined }),
}));
vi.mock('./tone-chain', () => ({ toneThrough: () => null, bandsText: () => '' }));

/** The audio clock both fakes read: the page's own (faked) time, in seconds. */
const audioNow = (): number => performance.now() / 1000;

type Told =
  | { kind: 'set'; at: number; to: number }
  | { kind: 'target'; at: number; to: number; tau: number }
  | { kind: 'ramp'; at: number; to: number };

const eased = (level: number, target: number, tau: number, dt: number): number =>
  tau <= 0 || !Number.isFinite(dt) ? target : target + (level - target) * Math.exp(-dt / tau);

/** A gain's AudioParam: what it was told, played back as Web Audio plays it. */
class LevelParam {
  readonly told: Told[] = [];
  get value(): number {
    return this.at(audioNow());
  }
  set value(to: number) {
    this.told.push({ kind: 'set', at: audioNow(), to });
  }
  setValueAtTime(to: number, at: number): this {
    this.told.push({ kind: 'set', at, to });
    return this;
  }
  setTargetAtTime(to: number, at: number, tau: number): this {
    this.told.push({ kind: 'target', at, to, tau });
    return this;
  }
  linearRampToValueAtTime(to: number, at: number): this {
    this.told.push({ kind: 'ramp', at, to });
    return this;
  }
  cancelScheduledValues(at: number): this {
    for (let i = this.told.length - 1; i >= 0; i--)
      if ((this.told[i]?.at ?? -Infinity) >= at) this.told.splice(i, 1);
    return this;
  }
  /** Its level at audio time `t`. */
  at(t: number): number {
    // Since `from`, the level goes from `level` toward `target` (at once when tau is 0).
    let level = 1;
    let target = 1;
    let tau = 0;
    let from = -Infinity;
    for (const e of [...this.told].sort((a, b) => a.at - b.at)) {
      if (e.kind === 'ramp') {
        const start = Math.min(Math.max(from, -1e9), e.at);
        const startLevel = eased(level, target, tau, start - from);
        if (t < e.at && e.at > start)
          return startLevel + (e.to - startLevel) * ((t - start) / (e.at - start));
        level = e.to;
        target = e.to;
        tau = 0;
        from = e.at;
        continue;
      }
      if (e.at > t) break;
      level = eased(level, target, tau, e.at - from);
      target = e.to;
      tau = e.kind === 'target' ? e.tau : 0;
      from = e.at;
    }
    return eased(level, target, tau, t - from);
  }
}

const node = () => ({ connect: (to: unknown) => to, disconnect: () => undefined });
const gainNode = (context: unknown) => {
  const made = { ...node(), context, gain: new LevelParam() };
  h.gains.push(made);
  return made;
};

/** The hall's context: plays on a chosen output (setSinkId), its clock the page's. */
class HallContext extends EventTarget {
  state: AudioContextState = 'running';
  readonly sampleRate = 48_000;
  readonly destination = {};
  sinkId = '';
  get currentTime(): number {
    return audioNow();
  }
  setSinkId(id: string): Promise<void> {
    this.sinkId = id;
    return Promise.resolve();
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  createGain() {
    return gainNode(this);
  }
  createMediaElementSource() {
    return node();
  }
  createAnalyser() {
    return {
      ...node(),
      fftSize: 2048,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.1),
      getFloatFrequencyData: (samples: Float32Array) => samples.fill(-40),
    };
  }
}

/** The stream's context. */
class StreamContext extends HallContext {
  createDelay() {
    const delayTime = { value: 0, setValueAtTime: (v: number) => (delayTime.value = v) };
    return { ...node(), delayTime };
  }
  createMediaStreamDestination() {
    return { ...node(), stream: { getAudioTracks: () => [] } };
  }
  createConstantSource() {
    return { ...node(), offset: { value: 0 }, start: () => undefined };
  }
}

/** The show: a background video playing, measured (its even gain) or not yet. */
function show(measured: boolean): EngineState {
  const state = initialEngineState();
  state.layers.background = {
    kind: 'media',
    mediaId: VIDEO,
    media: 'video',
    fit: 'fill',
    loop: true,
    startedAt: Date.now(),
  };
  state.sound = { stepsAside: true, gains: measured ? { [VIDEO]: EVEN_GAIN } : {}, silent: [] };
  return state;
}

const db = (level: number): number => 20 * Math.log10(level);

/**
 * The level the video's gain played from `from` to `to` (audio seconds): its largest change in any 100 ms while heard
 * (above -40 dB; not in the first 0.2 s it is heard), and its level at `settledAt`.
 */
function heard(param: LevelParam, from: number, to: number, settledAt: number) {
  const HEARD = 0.01;
  let firstHeard = Infinity;
  for (let t = from; t <= to; t += 0.005)
    if (param.at(t) >= HEARD) {
      firstHeard = t;
      break;
    }
  let worst = { db: 0, at: NaN, fromLevel: NaN, toLevel: NaN };
  for (let t = firstHeard + 0.2; t + 0.1 <= to; t += 0.005) {
    const a = param.at(t);
    const b = param.at(t + 0.1);
    if (a < HEARD || b < HEARD) continue;
    const step = Math.abs(db(b) - db(a));
    if (step > worst.db) worst = { db: step, at: t, fromLevel: a, toLevel: b };
  }
  return { worst, settled: param.at(settledAt), end: param.at(to) };
}

/** The one gain the even gain reached: the video's own level. */
function videoGain(): LevelParam {
  const told = h.gains
    .map((g) => g.gain)
    .filter((p): p is LevelParam => p instanceof LevelParam)
    .filter((p) => p.told.some((e) => Math.abs(e.to - EVEN_GAIN) < 1e-6));
  expect(told, 'one gain was given the even gain (the video’s own level)').toHaveLength(1);
  const [only] = told;
  if (!only) throw new Error('no gain was given the even gain');
  return only;
}

function judge(where: string, measuredAt: number): void {
  const param = videoGain();
  const began = Math.min(...param.told.map((e) => e.at));
  const { worst, settled, end } = heard(param, began, measuredAt + 3, measuredAt + SETTLED_S);
  expect(
    Math.abs(db(settled) - db(EVEN_GAIN)),
    `${where}: at the even gain ${String(SETTLED_S)} s after the measurement (level ${settled.toFixed(3)})`,
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(db(end) - db(EVEN_GAIN)), `${where}: still at the even gain 3 s on`).toBeLessThanOrEqual(1);
  expect(
    worst.db,
    `A30-UNMEASURED-LOUDNESS ${where}: the level moved ${worst.db.toFixed(1)} dB in 100 ms from ${(worst.at - measuredAt).toFixed(3)} s after the measurement landed (${worst.fromLevel.toFixed(3)} -> ${worst.toLevel.toFixed(3)})`,
  ).toBeLessThanOrEqual(STEP_DB);
}

describe('A30-UNMEASURED-LOUDNESS: a measurement landing mid-play moves the level smoothly', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    h.view = { state: null, rev: 0 };
    h.listeners = [];
    h.gains = [];
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('in the hall (the audio page)', async () => {
    const element = () => ({
      dataset: {},
      paused: false,
      ended: false,
      muted: false,
      readyState: 4,
      currentTime: 0,
      playbackRate: 1,
      volume: 1,
      loop: false,
      setSinkId: () => Promise.resolve(),
      remove: () => undefined,
    });
    vi.stubGlobal('navigator', {
      mediaDevices: Object.assign(new EventTarget(), { enumerateDevices: () => Promise.resolve([]) }),
    });
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function HallAudioContext() {
        return new HallContext();
      }),
    );
    vi.stubGlobal('document', { body: { dataset: {}, append: () => undefined }, createElement: element });
    vi.stubGlobal(
      'Audio',
      class {
        setSinkId = () => Promise.resolve();
      },
    );
    vi.stubGlobal('window', {
      drashti: {
        audio: {
          onChosen: () => undefined,
          onTestTone: () => undefined,
          getOutput: () => Promise.resolve({ chosen: null, devices: [], state: 'default', checked: false }),
          reportDevices: () => Promise.resolve(),
        },
      },
    });
    await import('./main');
    await vi.advanceTimersByTimeAsync(0);
    const push = async (state: EngineState) => {
      const was = h.view;
      h.view = { state, rev: was.rev + 1 };
      for (const listener of h.listeners) listener(h.view, was);
      await vi.advanceTimersByTimeAsync(0);
    };
    const unmeasured = show(false);
    await push(unmeasured);
    await vi.advanceTimersByTimeAsync(1000);
    const measuredAt = audioNow();
    const measured = show(true);
    measured.layers.background = unmeasured.layers.background;
    await push(measured);
    await vi.advanceTimersByTimeAsync(3000);
    judge('hall', measuredAt);
  });

  it('on the stream (its own sound)', async () => {
    vi.stubGlobal('AudioContext', StreamContext);
    vi.stubGlobal('document', {
      body: { dataset: {}, append: () => undefined },
      createElement: () => ({ dataset: {}, remove: () => undefined }),
    });
    const { StreamSound } = await import('../program/sound');
    const sound = new StreamSound();
    const unmeasured = show(false);
    sound.setOwnSound(true, unmeasured);
    await vi.advanceTimersByTimeAsync(1000);
    const measuredAt = audioNow();
    const measured = show(true);
    measured.layers.background = unmeasured.layers.background;
    sound.setOwnSound(true, measured);
    await vi.advanceTimersByTimeAsync(3000);
    judge('stream', measuredAt);
  });
});
