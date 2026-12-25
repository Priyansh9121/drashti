import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPENING_MS, openingSoundCurve, openingSoundUrl } from '../../../shared/wallpapers/opening';
import { openingSound } from './opening-sound';

/*
 * The opening pack's sound played from its own bytes (alpha.28, a28-hidden; P10, macp9): Main reads the kept copy and
 * gives it to the page through the bridge, Web Audio decodes it, and a buffer source plays it under the two seconds'
 * gentle curve. Until alpha.27 it was an <audio> element fed into Web Audio; on CI's Mac a launch's media were held
 * about 15-16 s (until the GPU process said which video decoders it has), and the opening's element, made inside that
 * hold, stayed at readyState 0: silent. Web Audio's own decoding waits on no media pipeline. Its volume, fade, end and
 * quick fade at a key are as before; it goes to this computer's own sound, never the show's output. A fake audio
 * context, page and bridge stand in here: Vitest has no Web Audio.
 */

const SHA = 'ab'.repeat(32);
const BYTES = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);

class FakeParam {
  value = 1;
  curves: { curve: number[]; at: number; seconds: number }[] = [];
  targets: { value: number; at: number; k: number }[] = [];
  setValueCurveAtTime(curve: Float32Array, at: number, seconds: number) {
    this.curves.push({ curve: [...curve], at, seconds });
  }
  setTargetAtTime(value: number, at: number, k: number) {
    this.targets.push({ value, at, k });
  }
}
class FakeNode {
  to: unknown[] = [];
  connect<T>(node: T): T {
    this.to.push(node);
    return node;
  }
  disconnect() {
    this.to = [];
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
/** Its way out sounds at this level (a sample's size): -40 dBFS. */
let sounding = 0.01;
class FakeAnalyser extends FakeNode {
  fftSize = 32;
  getFloatTimeDomainData(into: Float32Array) {
    into.fill(sounding);
  }
}
class FakeSource extends FakeNode {
  buffer: unknown = null;
  starts: { when: number; offset: number }[] = [];
  stops: number[] = [];
  start(when = 0, offset = 0) {
    this.starts.push({ when, offset });
  }
  stop(when = 0) {
    this.stops.push(when);
  }
}
class FakeContext {
  static made: FakeContext[] = [];
  currentTime = 10;
  destination = new FakeNode();
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  decoded: Uint8Array[] = [];
  mediaElementSources = 0;
  closed = false;
  decode: () => Promise<{ duration: number }> = () => Promise.resolve({ duration: 6 });
  constructor() {
    FakeContext.made.push(this);
  }
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createAnalyser() {
    return new FakeAnalyser();
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createMediaElementSource() {
    this.mediaElementSources++;
    return new FakeNode();
  }
  decodeAudioData(data: ArrayBuffer) {
    this.decoded.push(new Uint8Array(data.slice(0)));
    return this.decode();
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    this.closed = true;
    return Promise.resolve();
  }
}

interface FakeElement {
  tag: string;
  dataset: Record<string, string>;
  hidden: boolean;
  inPage: boolean;
  [more: string]: unknown;
}
let made: FakeElement[] = [];
let asked: string[] = [];
let answer: () => Promise<Uint8Array | null> = () => Promise.resolve(BYTES);

const context = () => {
  const c = FakeContext.made.at(-1);
  if (!c) throw new Error('no audio context made');
  return c;
};
const mark = () => made.find((e) => 'openingSound' in e.dataset);
/** The two seconds' shaping gain: the one given the curve. */
const shape = () => context().gains.find((g) => g.gain.curves.length > 0);
/** Promises settled (the bridge's answer, the decoding). */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  FakeContext.made = [];
  made = [];
  asked = [];
  sounding = 0.01;
  answer = () => Promise.resolve(BYTES);
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      const el: FakeElement = {
        tag,
        dataset: {},
        hidden: false,
        inPage: false,
        paused: true,
        duration: Number.NaN,
        play: () => Promise.resolve(),
        pause: () => undefined,
        load: () => undefined,
        removeAttribute: () => undefined,
        remove() {
          el.inPage = false;
        },
      };
      made.push(el);
      return el;
    },
    body: {
      append: (el: FakeElement) => {
        el.inPage = true;
      },
    },
  });
  vi.stubGlobal('window', {
    drashti: {
      opening: {
        sound: (sha256: string) => {
          asked.push(sha256);
          return answer();
        },
      },
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the opening’s sound, played from its own bytes through Web Audio (alpha.28)', () => {
  it('asks Main for the kept sound’s bytes through the bridge and decodes them: no audio or video element, no media element source, so a launch’s media hold never leaves it silent (P10)', async () => {
    expect(openingSound(openingSoundUrl(SHA))).not.toBeNull();
    await settle();
    expect(asked).toEqual([SHA]);
    expect(made.map((e) => e.tag).filter((t) => t === 'audio' || t === 'video')).toEqual([]);
    expect(context().mediaElementSources).toBe(0);
    expect(context().decoded).toEqual([BYTES]);
  });

  it('start(): plays from the file’s start at once, under the two seconds’ gentle curve on the audio clock, and stops at their end', async () => {
    const player = openingSound(openingSoundUrl(SHA));
    await settle();
    player?.start();
    const [source] = context().sources;
    expect(source?.starts).toEqual([{ when: 10, offset: 0 }]);
    expect(source?.stops).toEqual([10 + OPENING_MS / 1000]);
    expect(shape()?.gain.curves).toEqual([
      { curve: [...Float32Array.from(openingSoundCurve(OPENING_MS))], at: 10, seconds: OPENING_MS / 1000 },
    ]);
    expect(mark()?.dataset['state']).toBe('playing');
    // Asked again: nothing more.
    player?.start();
    expect(context().sources).toHaveLength(1);
  });

  it('decoded only after start(): starts where its two seconds have got to, with the photo, never from the file’s start', async () => {
    let decoded: (v: { duration: number }) => void = () => undefined;
    const player = openingSound(openingSoundUrl(SHA));
    context().decode = () =>
      new Promise((resolve) => {
        decoded = resolve;
      });
    await settle();
    player?.start();
    expect(context().sources).toEqual([]);
    expect(mark()?.dataset['state']).toBe('loading');
    context().currentTime = 10.5;
    decoded({ duration: 6 });
    await settle();
    const [source] = context().sources;
    expect(source?.starts).toEqual([{ when: 10.5, offset: 0.5 }]);
    expect(source?.stops).toEqual([12]);
  });

  it('decoded only once its two seconds are over: it never sounds', async () => {
    let decoded: (v: { duration: number }) => void = () => undefined;
    const player = openingSound(openingSoundUrl(SHA));
    context().decode = () =>
      new Promise((resolve) => {
        decoded = resolve;
      });
    await settle();
    player?.start();
    context().currentTime = 12.2;
    decoded({ duration: 6 });
    await settle();
    expect(context().sources).toEqual([]);
  });

  it('a file shorter than two seconds: its curve over the file’s own length', async () => {
    const player = openingSound(openingSoundUrl(SHA));
    context().decode = () => Promise.resolve({ duration: 0.8 });
    await settle();
    player?.start();
    expect(shape()?.gain.curves[0]?.seconds).toBeCloseTo(0.8, 5);
    expect(context().sources[0]?.stops).toEqual([10.8]);
  });

  it('no bytes (its copy gone) or bytes it cannot decode: silent, nothing thrown, and stop() lets it go', async () => {
    answer = () => Promise.resolve(null);
    const none = openingSound(openingSoundUrl(SHA));
    await settle();
    none?.start();
    expect(context().sources).toEqual([]);
    expect(mark()?.dataset['state']).toBe('failed');
    none?.stop();
    expect(context().closed).toBe(true);
    answer = () => Promise.resolve(BYTES);
    const bad = openingSound(openingSoundUrl(SHA));
    context().decode = () => Promise.reject(new Error('placeholder: not a sound'));
    await settle();
    bad?.start();
    expect(context().sources).toEqual([]);
    bad?.stop();
    expect(context().closed).toBe(true);
  });

  it('stop() while it sounds: out in about a tenth of a second, never cut, then the source stopped, the context closed and its mark gone', async () => {
    const player = openingSound(openingSoundUrl(SHA));
    await settle();
    player?.start();
    context().currentTime = 10.7;
    player?.stop();
    const end = context().gains.find((g) => g.gain.targets.length > 0);
    expect(end?.gain.targets).toEqual([{ value: 0, at: 10.7, k: 0.03 }]);
    expect(context().closed).toBe(false);
    await vi.advanceTimersByTimeAsync(120);
    expect(context().closed).toBe(true);
    expect(context().sources[0]?.stops.length).toBeGreaterThanOrEqual(2);
    expect(mark()?.inPage).toBe(false);
  });

  it('its mark in the page, for the tests: its level as it sounds, where it is in its file, and done after its two seconds', async () => {
    const player = openingSound(openingSoundUrl(SHA));
    expect(mark()?.inPage).toBe(true);
    expect(mark()?.hidden).toBe(true);
    expect(mark()?.dataset['level']).toBe('-100');
    expect(mark()?.dataset['state']).toBe('loading');
    await settle();
    expect(mark()?.dataset['state']).toBe('ready');
    expect(Number(mark()?.dataset['decoded'])).toBe(6);
    player?.start();
    context().currentTime = 11;
    await vi.advanceTimersByTimeAsync(50);
    expect(mark()?.dataset['level']).toBe('-40');
    expect(Number(mark()?.dataset['at'])).toBeCloseTo(1, 5);
    context().currentTime = 12.1;
    await vi.advanceTimersByTimeAsync(50);
    expect(mark()?.dataset['state']).toBe('done');
    expect(mark()?.dataset['level']).toBe('-100');
    // Where it stopped: its two seconds, never further.
    expect(Number(mark()?.dataset['at'])).toBeCloseTo(OPENING_MS / 1000, 5);
  });

  it('an address that is not the opening sound’s own: no sound', () => {
    expect(openingSound('drashti-media://opening/placeholder')).toBeNull();
    expect(openingSound(`drashti-media://opening-sound/${SHA}.mp3`)).toBeNull();
    expect(asked).toEqual([]);
  });
});
