import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSeek } from '../../../../shared/video-and-sound/media';
import { PICTURE_LIMITS, playbackOffset, playbackPosition } from '../../../../shared/video-and-sound/media';
import { startPlayback } from './playback';

/*
 * s60-video4k2: an operator window preview's copy of a large picture (LIVE, a Screens card) is held still while one of
 * this computer's screens shows it, so the screen has the decoder to itself (render/video/still-copy.ts). Here, the playback
 * half (render/video/playback.ts `still`): once it has its first frame it is paused and decodes nothing more, not even a loop
 * going round; a move the engine sends shows once; let go, it is back with the clock and plays on.
 *
 * The stand-in plays on the test's clock (fake timers), as playback-seek-cost.test.ts's does; a seek lands after
 * `landMs`. `playingMs` counts how long it played (decoding), `seeks` how often it was put somewhere.
 */

class StillMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  seeks = 0;
  plays = 0;
  playingMs = 0;
  private source: string | null = null;
  private rate = 1;
  private base = 0;
  private since = 0;
  private stopped = true;

  constructor(
    private readonly length: number,
    private readonly landMs = 100,
  ) {
    super();
  }

  private running(): number {
    return this.base + (Math.max(0, Date.now() - this.since) / 1000) * this.rate;
  }

  /** Called every ms by the test: how long it has played, decoding. */
  tick(): void {
    if (!this.paused && !this.seeking) this.playingMs++;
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
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now();
      this.dispatchEvent(new Event('seeked'));
    }, this.landMs);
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
    this.plays++;
    if (this.paused) {
      this.since = Date.now();
      this.stopped = false;
      if (this.readyState < 2)
        setTimeout(() => {
          this.readyState = 4;
          this.dispatchEvent(new Event('canplay'));
        }, 20);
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

describe("an operator preview's copy of a large picture, held still (s60-video4k2)", () => {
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

  /** A picture playing from the top; `held` says whether it is held still now (left out: never asked). */
  const played = (v: StillMedia, held?: { on: boolean }, loop = false) => {
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'download-4k',
      startedAt,
      limits: PICTURE_LIMITS,
      timing: () => timing,
      ...(held ? { still: () => held.on } : {}),
    });
    const length = v.duration > 0 ? v.duration : 120;
    return {
      stop: playback,
      expected: () => playbackPosition({ startedAt, ...timing }, length, Date.now()),
      offset: () =>
        playbackOffset(
          v.currentTime,
          playbackPosition({ startedAt, ...timing }, length, Date.now()),
          length,
          timing.loop,
        ),
      sendTo: (toMs: number, paused = false) => {
        timing.seek = { at: Date.now(), toMs, ...(paused ? { paused: true } : {}) };
        playback.resync();
      },
    };
  };

  const run = (v: StillMedia, ms: number) => {
    for (let i = 0; i < ms; i++) {
      vi.advanceTimersByTime(1);
      v.tick();
    }
  };

  it('paused within a check of its first frame, then decodes nothing more for 20 s', () => {
    const v = new StillMedia(120);
    const s = played(v, { on: true });
    run(v, 300);
    expect(v.readyState, 'its first frame in').toBe(4);
    expect(v.paused, 'paused at its first check').toBe(true);
    const at = v.currentTime;
    const before = { seeks: v.seeks, playing: v.playingMs };
    run(v, 20_000);
    expect(v.paused).toBe(true);
    expect(v.currentTime, 'the same frame').toBe(at);
    expect(v.seeks - before.seeks, 'no seek').toBe(0);
    expect(v.playingMs - before.playing, 'no decoding').toBe(0);
    s.stop();
  });

  it('a looping file held still never goes round (no seek at its end)', () => {
    const v = new StillMedia(12);
    const s = played(v, { on: true }, true);
    run(v, 300);
    const seeks = v.seeks;
    run(v, 30_000);
    expect(v.seeks - seeks, 'no wrap past 12 s, 24 s').toBe(0);
    expect(v.paused).toBe(true);
    s.stop();
  });

  it('sent somewhere new by the engine: shown there once, and still again', () => {
    const v = new StillMedia(120);
    const s = played(v, { on: true });
    run(v, 2000);
    const seeks = v.seeks;
    s.sendTo(32_500);
    run(v, 1000);
    expect(v.seeks - seeks, 'one seek for the move').toBe(1);
    expect(v.currentTime, 'where the engine sent it').toBeCloseTo(32.5, 1);
    expect(v.paused).toBe(true);
    const playing = v.playingMs;
    run(v, 10_000);
    expect(v.seeks - seeks, 'and no more').toBe(1);
    expect(v.playingMs - playing, 'no decoding after it').toBe(0);
    s.stop();
  });

  it('paused on the time bar while held: held where the time bar waits, as any picture is', () => {
    const v = new StillMedia(120);
    const s = played(v, { on: true });
    run(v, 2000);
    s.sendTo(50_000, true);
    run(v, 1000);
    expect(v.currentTime).toBeCloseTo(50, 2);
    expect(v.paused).toBe(true);
    s.stop();
  });

  it('held no longer (the screen closed): back with the clock by one jump, and plays on', () => {
    const v = new StillMedia(120);
    const held = { on: true };
    const s = played(v, held);
    run(v, 10_000);
    expect(Math.abs(s.offset()), 'about 10 s behind while held').toBeGreaterThan(9);
    held.on = false;
    run(v, 300);
    expect(v.seeking || v.seeks > 0, 'jumped').toBe(true);
    run(v, 3000);
    expect(v.paused, 'plays on').toBe(false);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 3.3 s after`).toBeLessThan(2 / 30);
    s.stop();
  });

  it('held no longer after Chromium let its idle player go (no data where it is): played, so it comes back', () => {
    const v = new StillMedia(120);
    const held = { on: true };
    const s = played(v, held);
    run(v, 20_000);
    expect(v.paused, 'held').toBe(true);
    // Paused and idle 15 s: its decoder let go, no frame data where it is.
    v.readyState = 1;
    held.on = false;
    run(v, 300);
    expect(v.paused, 'played').toBe(false);
    run(v, 3000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off`).toBeLessThan(2 / 30);
    s.stop();
  });

  it('held within a moment of a jump landing, then let go: one jump back, aimed by its seek alone (mount S4)', () => {
    const v = new StillMedia(120);
    const held = { on: false };
    const s = played(v, held);
    run(v, 2000);
    s.sendTo(30_000);
    // Landed (100 ms), not yet played on long enough to be measured (300 ms): then held.
    run(v, 110);
    held.on = true;
    run(v, 10_000);
    expect(v.paused, 'held').toBe(true);
    const seeks = v.seeks;
    held.on = false;
    run(v, 400);
    expect(v.seeks - seeks, 'one jump back').toBe(1);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off as it lands`).toBeLessThan(0.15);
    run(v, 3000);
    expect(v.seeks - seeks, 'not aimed again').toBe(1);
    expect(Math.abs(s.offset())).toBeLessThan(2 / 30);
    s.stop();
  });

  it('never asked (every other copy and every screen): plays on and stays in step, as before', () => {
    const v = new StillMedia(120);
    const s = played(v);
    run(v, 10_000);
    expect(v.paused).toBe(false);
    expect(v.playingMs, 'decoding all the while').toBeGreaterThan(9500);
    expect(Math.abs(s.offset())).toBeLessThan(2 / 30);
    s.stop();
  });

  it('a copy not (yet) held: plays as before until it is, then still', () => {
    const v = new StillMedia(120);
    const held = { on: false };
    const s = played(v, held);
    run(v, 5000);
    expect(v.paused).toBe(false);
    held.on = true;
    run(v, 300);
    expect(v.paused, 'still from its next check').toBe(true);
    const playing = v.playingMs;
    run(v, 5000);
    expect(v.playingMs - playing).toBe(0);
    s.stop();
  });
});
