import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSeek } from '../../../shared/media';
import {
  FADE_PICTURE_LIMITS,
  PICTURE_LIMITS,
  playbackOffset,
  playbackPosition,
  SOUND_LIMITS,
} from '../../../shared/media';
import { startPlayback } from './playback';

/*
 * owner item 6 (video4k): a downloaded 4K video lagged in Drashti. A YouTube download above 1080p is VP9 (or AV1),
 * which most computers decode in software at that size, and its keyframes are seconds apart. A seek decodes every
 * frame from the keyframe before where it lands, so landing mid-GOP takes longer than the quarter second off that made
 * a picture jump: on CI (run 46806499425) a 4K picture that could decode 56 frames a second showed a quarter of its 30,
 * jumping again and again, each jump landing further behind than the last had (render/playback.ts aims a jump at most
 * half a second ahead). A picture whose landing took longer than its jump point is brought back by speed after it
 * (faster, a picture has no pitch to keep), and jumps again only when it is further off than its landing takes;
 * sounds, and a picture whose seeks land quickly, are as before.
 *
 * The stand-in plays on the test's clock (fake timers drive Date.now, performance.now and the timers alike), as
 * playback.test.ts's FakeMedia does; a seek lands after `baseMs` plus `frameMs` for every frame from the keyframe
 * before where it lands (one every `gop` seconds), as Chromium's software decoders do.
 */

class GopMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  /** Its picture's size, as a video reports it once its metadata is in (0 × 0: not known). */
  videoWidth = 0;
  videoHeight = 0;
  seeks = 0;
  /** How long (ms) it has spent seeking: its picture still all that time. */
  seekingMs = 0;
  private source: string | null = null;
  private rate = 1;
  private base = 0;
  private since = 0;
  private stopped = true;

  constructor(
    private readonly length: number,
    private readonly cost: { fps: number; gop: number; frameMs: number; baseMs: number },
  ) {
    super();
  }

  /** What a seek to `to` costs (ms): every frame from the keyframe before it is decoded. */
  landingMs(to: number): number {
    const fromKey = to - Math.floor(to / this.cost.gop + 1e-9) * this.cost.gop;
    return this.cost.baseMs + Math.round(fromKey * this.cost.fps) * this.cost.frameMs;
  }

  private running(): number {
    return this.base + (Math.max(0, Date.now() - this.since) / 1000) * this.rate;
  }

  get paused(): boolean {
    if (!this.stopped && !this.seeking && this.running() >= this.length) {
      this.base = this.length;
      this.stopped = true;
    }
    return this.stopped;
  }

  get ended(): boolean {
    return this.readyState >= 1 && this.currentTime >= this.length;
  }

  get currentTime(): number {
    if (this.paused || this.seeking) return this.base;
    return Math.min(this.length, this.running());
  }

  set currentTime(value: number) {
    this.seeks++;
    this.base = Math.max(0, Math.min(this.length, value));
    this.seeking = true;
    const took = this.landingMs(this.base);
    this.seekingMs += took;
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now();
      this.dispatchEvent(new Event('seeked'));
    }, took);
  }

  /** A busy moment: it stands still `ms` where it is (not seeking), then plays on. */
  stall(ms: number): void {
    this.base = this.currentTime;
    this.since = Date.now() + ms;
  }

  get playbackRate(): number {
    return this.rate;
  }

  set playbackRate(value: number) {
    this.base = this.currentTime;
    this.since = Date.now();
    this.rate = value;
    this.dispatchEvent(new Event('ratechange'));
  }

  set src(url: string) {
    this.source = url;
    setTimeout(() => {
      this.duration = this.length;
      this.readyState = 4;
      this.dispatchEvent(new Event('loadedmetadata'));
      this.dispatchEvent(new Event('loadeddata'));
    }, 10);
  }

  play(): Promise<void> {
    if (this.paused) {
      this.since = Date.now();
      this.stopped = false;
      setTimeout(() => this.dispatchEvent(new Event('playing')), 0);
    }
    return Promise.resolve();
  }

  pause(): void {
    if (this.paused) return;
    this.base = this.currentTime;
    this.stopped = true;
  }

  load(): void {
    this.readyState = 0;
  }

  getAttribute(name: string): string | null {
    return name === 'src' ? this.source : null;
  }

  removeAttribute(): void {
    this.source = null;
    this.duration = NaN;
  }
}

/** CI's Windows, a 4K VP9 picture alone (run 46806499425): 56 frames decoded a second, keyframes 5 s apart. */
const SOFTWARE_4K = { fps: 30, gop: 5, frameMs: 18, baseMs: 40 };
/** A graphics chip's decoder: the same file, a seek lands in a frame or two. */
const HARDWARE_4K = { fps: 30, gop: 5, frameMs: 1, baseMs: 20 };

describe('a picture whose seeks land slowly (owner item 6: downloaded 4K)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const LENGTH = 120;

  /** A picture (or, `audible`, a sound) playing from the top, which the engine can send somewhere new. */
  const played = (v: GopMedia, audible = false) => {
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'download-4k',
      startedAt,
      audible,
      limits: audible ? SOUND_LIMITS : PICTURE_LIMITS,
      timing: () => timing,
    });
    return {
      stop: playback,
      offset: () =>
        playbackOffset(
          v.currentTime,
          playbackPosition({ startedAt, ...timing }, LENGTH, Date.now()),
          LENGTH,
          false,
        ),
      sendTo: (toMs: number) => {
        timing.seek = { at: Date.now(), toMs };
        playback.resync();
      },
    };
  };

  /** Run the clock on in 1 ms steps: how far off it was (|s|) at the end, and the worst meanwhile. */
  const runFor = (s: ReturnType<typeof played>, ms: number) => {
    const offs: number[] = [];
    for (let i = 0; i < ms; i++) {
      vi.advanceTimersByTime(1);
      offs.push(Math.abs(s.offset()));
    }
    return { worst: Math.max(...offs), end: offs.at(-1) ?? NaN };
  };

  it('sent mid-GOP by the engine: one jump there, no chase of jumps after its slow landing, then in step by speed', () => {
    const v = new GopMedia(LENGTH, SOFTWARE_4K);
    const s = played(v);
    const rates: number[] = [];
    v.addEventListener('ratechange', () => rates.push(v.playbackRate));
    runFor(s, 3000);
    expect(Math.abs(s.offset()), 'in step before it is sent').toBeLessThan(2 / 30);
    const before = { seeks: v.seeks, still: v.seekingMs };
    // Forward to 32.5 s: 2.5 s past a keyframe, a 1.39 s landing.
    s.sendTo(32_500);
    runFor(s, 2000);
    const after = runFor(s, 6000);
    const jumps = v.seeks - before.seeks;
    const still = v.seekingMs - before.still;
    expect(jumps, `jumps after being sent (${String(jumps)}; picture still ${String(still)} ms)`).toBe(1);
    expect(still, 'its picture still for that one landing only').toBe(v.landingMs(32.5));
    expect(Math.max(...rates), 'faster while it catches up, never past a quarter').toBeLessThanOrEqual(1.25);
    expect(after.end, `${after.end.toFixed(3)} s off 8 s after being sent`).toBeLessThan(2 / 30);
    s.stop();
  });

  it('a busy moment mid-GOP (0.4 s still): back in step by speed, never chasing slow landings', () => {
    const v = new GopMedia(LENGTH, SOFTWARE_4K);
    const s = played(v);
    runFor(s, 7500);
    const before = { seeks: v.seeks, still: v.seekingMs };
    v.stall(400);
    const after = runFor(s, 10_000);
    const jumps = v.seeks - before.seeks;
    expect(jumps, `jumps after the busy moment (${String(jumps)})`).toBeLessThanOrEqual(1);
    expect(v.seekingMs - before.still, 'its picture still no longer than one landing').toBeLessThanOrEqual(
      v.landingMs(8.5) + 500,
    );
    expect(after.end, `${after.end.toFixed(3)} s off 10 s on`).toBeLessThan(2 / 30);
    s.stop();
  });

  it('sent far again while it catches up: one jump, landing at its own speed (its quarter faster not carried over)', () => {
    const v = new GopMedia(LENGTH, SOFTWARE_4K);
    const s = played(v);
    runFor(s, 3000);
    s.sendTo(32_500);
    runFor(s, 1600);
    expect(v.playbackRate, 'catching up its slow landing by speed').toBeGreaterThan(
      1 + PICTURE_LIMITS.maxRateChange,
    );
    const before = v.seeks;
    // Forward again, 40 s on: far past anything speed would bring back.
    s.sendTo(72_500);
    expect(v.seeking, 'jumped there at once').toBe(true);
    expect(v.playbackRate, 'and lands at its own speed').toBe(1);
    const after = runFor(s, 8000);
    expect(v.seeks - before, 'one jump for the move').toBe(1);
    expect(after.end, `${after.end.toFixed(3)} s off 8 s after`).toBeLessThan(2 / 30);
    s.stop();
  });

  it("in a crossfade (its ease, render/picture-fade.ts) it is no longer jumped to catch up: eased by the fade's 8% only, no quarter faster carried in", () => {
    // The fade's limits go first (s60-avfade; the lead's ruling (a), 2 Dec 2026: a picture is no longer jumped to
    // catch up inside a crossfade). However far off, it changes speed by their 8% at most, and its catching-up speed
    // from before the fade is not carried in; what is left is put right by its own limits once the fade is over.
    const v = new GopMedia(LENGTH, SOFTWARE_4K);
    const fading = { now: false };
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'download-4k',
      startedAt,
      limits: PICTURE_LIMITS,
      timing: () => timing,
      ease: () => (fading.now ? FADE_PICTURE_LIMITS : null),
    });
    vi.advanceTimersByTime(3000);
    timing.seek = { at: Date.now(), toMs: 32_500 };
    stop.resync();
    vi.advanceTimersByTime(1600);
    expect(v.playbackRate, 'catching up its slow landing by speed').toBeGreaterThan(
      1 + FADE_PICTURE_LIMITS.maxRateChange,
    );
    const before = v.seeks;
    fading.now = true;
    vi.advanceTimersByTime(260);
    expect(v.playbackRate, 'within the fade’s 8% by its next check').toBeLessThanOrEqual(
      1 + FADE_PICTURE_LIMITS.maxRateChange + 1e-9,
    );
    const rates: number[] = [];
    const whileBehind: number[] = [];
    for (let i = 0; i < 3000; i++) {
      vi.advanceTimersByTime(1);
      rates.push(v.playbackRate);
      const at = playbackPosition({ startedAt, ...timing }, LENGTH, Date.now());
      // More than a frame behind its clock.
      if (playbackOffset(v.currentTime, at, LENGTH, false) < -1 / 30) whileBehind.push(v.playbackRate);
    }
    expect(v.seeks - before, 'no jump in the fade').toBe(0);
    expect(
      rates.every((r) => Math.abs(r - 1) <= FADE_PICTURE_LIMITS.maxRateChange + 1e-9),
      `speeds in the fade: ${[...new Set(rates)].join(', ')}`,
    ).toBe(true);
    // mount's S1, as the lead decided: while it is still behind, the fade's 8% faster is used.
    expect(whileBehind.length, 'ms in the fade spent behind').toBeGreaterThan(0);
    expect(
      whileBehind.some((r) => Math.abs(r - (1 + FADE_PICTURE_LIMITS.maxRateChange)) < 1e-9),
      `speeds while behind: ${[...new Set(whileBehind)].join(', ')}`,
    ).toBe(true);
    stop();
  });

  it('a picture whose seeks land quickly is jumped and aimed again as before', () => {
    const v = new GopMedia(LENGTH, HARDWARE_4K);
    const s = played(v);
    runFor(s, 3000);
    const before = v.seeks;
    s.sendTo(32_500);
    const after = runFor(s, 1500);
    expect(v.seeks - before, 'the jump it was sent').toBeGreaterThanOrEqual(1);
    expect(after.end, 'in step within 1.5 s, by its jumps').toBeLessThan(2 / 30);
    expect(v.playbackRate, 'at its own speed: never eased like a slow picture').toBe(1);
    s.stop();
  });

  it('a sound with slow seeks is as before: aimed again after landing, never sped past its 2%', () => {
    const v = new GopMedia(LENGTH, SOFTWARE_4K);
    const s = played(v, true);
    const rates: number[] = [];
    v.addEventListener('ratechange', () => rates.push(v.playbackRate));
    runFor(s, 3000);
    s.sendTo(32_500);
    runFor(s, 8000);
    expect(
      rates.every((r) => Math.abs(r - 1) <= SOUND_LIMITS.maxRateChange + 1e-9),
      `a sound's speeds ${rates.join(', ')}`,
    ).toBe(true);
    s.stop();
  });
});

/** CI's Windows, a 1080p H.264 picture (skips.spec.ts:522): about 125 frames decoded a second, keyframes 5 s apart. */
const SOFTWARE_1080 = { fps: 30, gop: 5, frameMs: 8, baseMs: 40 };

describe('a picture of 1080p or less whose 15 s jump lands slowly (S2, alpha.27: the owner’s 1080p lag)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-12-09T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const LENGTH = 120;

  /** A picture of this size playing from the top, which the engine can send somewhere new; its speeds as set. */
  const played = (width: number, height: number) => {
    const v = new GopMedia(LENGTH, SOFTWARE_1080);
    v.videoWidth = width;
    v.videoHeight = height;
    const rates: number[] = [];
    v.addEventListener('ratechange', () => rates.push(v.playbackRate));
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'hall-1080p',
      startedAt,
      limits: PICTURE_LIMITS,
      timing: () => timing,
    });
    const offset = () =>
      playbackOffset(
        v.currentTime,
        playbackPosition({ startedAt, ...timing }, LENGTH, Date.now()),
        LENGTH,
        false,
      );
    return {
      v,
      rates,
      stop: playback,
      offset,
      sendTo: (toMs: number) => {
        timing.seek = { at: Date.now(), toMs };
        playback.resync();
      },
      /** Run the clock on in 1 ms steps until it is within `bar` seconds of its clock (ms taken), or `most` ms. */
      until: (bar: number, most: number) => {
        for (let ms = 1; ms <= most; ms++) {
          vi.advanceTimersByTime(1);
          if (!v.seeking && Math.abs(offset()) < bar) return ms;
        }
        return Number.POSITIVE_INFINITY;
      },
    };
  };

  /** Forward 15 s from 19.5 s to 34.5 s, 4.5 s past a keyframe: a 1.12 s landing, aimed by nothing learned yet. */
  const forward = (s: ReturnType<typeof played>) => {
    vi.advanceTimersByTime(19_500);
    expect(Math.abs(s.offset()), 'in step before the jump').toBeLessThan(2 / 30);
    s.sendTo(34_500);
    expect(s.v.seeking, 'jumped at once').toBe(true);
    vi.advanceTimersByTime(s.v.landingMs(34.5));
    expect(s.v.seeking, 'landed').toBe(false);
    const behind = -s.offset();
    expect(behind, 'landed about its landing’s time behind').toBeGreaterThan(1);
    return behind;
  };

  it('1920 × 1080: lands once, then catches up at 1.5x (not 1.25x), within the 0.25 s bar in half the time, then plays at 1x', () => {
    const s = played(1920, 1080);
    const seeks = s.v.seeks;
    const behind = forward(s);
    // At 1.5x it closes half a second a second: (1.12 - 0.25) / 0.5 = 1.74 s, plus up to one 250 ms check to start.
    const tookMs = s.until(0.25, 6000);
    expect(
      tookMs,
      `ms from landing ${behind.toFixed(2)} s behind to within the 0.25 s bar`,
    ).toBeLessThanOrEqual(((behind - 0.25) / 0.5) * 1000 + 300);
    expect(Math.max(...s.rates), `speeds ${s.rates.join(', ')}`).toBeCloseTo(1.5, 9);
    expect(s.until(2 / 30, 4000), 'then within two frames').toBeLessThan(4000);
    vi.advanceTimersByTime(3000);
    expect(s.v.playbackRate, 'back at its own speed once in step').toBe(1);
    expect(Math.abs(s.offset()), 'and stays in step').toBeLessThan(2 / 30);
    expect(s.v.seeks - seeks, 'the one jump it was sent: no chase of jumps').toBe(1);
    s.stop();
  });

  it('upright 1080 × 1920 (a phone’s video) counts as 1080p: 1.5x', () => {
    const s = played(1080, 1920);
    forward(s);
    s.until(0.25, 6000);
    expect(Math.max(...s.rates), `speeds ${s.rates.join(', ')}`).toBeCloseTo(1.5, 9);
    s.stop();
  });

  for (const [what, width, height] of [
    ['3840 × 2160 (4K: its decoder may not keep up faster)', 3840, 2160],
    ['2560 × 1440 (larger than 1080p)', 2560, 1440],
    ['a size not known yet (0 × 0)', 0, 0],
  ] as const) {
    it(`${what}: as before, never faster than 1.25x`, () => {
      const s = played(width, height);
      forward(s);
      vi.advanceTimersByTime(8000);
      expect(Math.max(...s.rates), `speeds ${s.rates.join(', ')}`).toBeCloseTo(1.25, 9);
      expect(Math.abs(s.offset()), 'in step by speed, 8 s on').toBeLessThan(2 / 30);
      s.stop();
    });
  }

  it('a second press while the first is landing (b508): its jump is made the moment the first lands, at 1x, then 1.5x', () => {
    const s = played(1920, 1080);
    vi.advanceTimersByTime(19_500);
    const seeks = s.v.seeks;
    s.sendTo(34_500);
    vi.advanceTimersByTime(500);
    expect(s.v.seeking, 'still landing the first').toBe(true);
    s.sendTo(49_500);
    expect(s.v.seeks - seeks, 'the second waits for the first to land').toBe(1);
    vi.advanceTimersByTime(s.v.landingMs(34.5) - 500);
    expect(s.v.seeks - seeks, 'the second is jumped the moment the first lands').toBe(2);
    expect(s.v.seeking, 'and is landing').toBe(true);
    expect(s.v.playbackRate, 'at its own speed').toBe(1);
    const tookMs = s.until(0.25, 6000);
    expect(tookMs, 'then within the 0.25 s bar').toBeLessThan(6000);
    vi.advanceTimersByTime(4000);
    expect(s.v.seeks - seeks, 'one jump a press').toBe(2);
    expect(Math.max(...s.rates), `speeds ${s.rates.join(', ')}`).toBeLessThanOrEqual(1.5 + 1e-9);
    expect(Math.min(...s.rates), `speeds ${s.rates.join(', ')}`).toBeGreaterThanOrEqual(0.5 - 1e-9);
    expect(Math.abs(s.offset()), 'in step').toBeLessThan(2 / 30);
    expect(s.v.playbackRate, 'at its own speed once in step').toBe(1);
    s.stop();
  });
});
