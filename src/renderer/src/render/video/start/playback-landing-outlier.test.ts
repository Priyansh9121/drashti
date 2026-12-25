import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSeek } from '../../../../../shared/video-and-sound/media';
import {
  PICTURE_LIMITS,
  playbackOffset,
  playbackPosition,
} from '../../../../../shared/video-and-sound/media';
import { startPlayback } from '../playback';

/*
 * V02 (alpha.27; review S1 of s60-video4k, n-review-s60-video4k.md:67): a picture whose jumps land slowly is brought back
 * by speed, and jumps again only when it is further off than its slowest latest landing (owner item 6, playback.ts
 * slowLanding). One landing far slower than the picture's own (a disk spinning up, a moment's load) set that jump point
 * by its full size: the picture then chased its sound by speed for as long as it was off by less, about 4 s for each
 * second, and made none of the jumps whose landings would let the outlier go. Here: an outlier counts for no more than
 * CI's slowest software 4K landing, and is gone within the landings kept; a computer whose every jump is that slow is
 * still brought back by speed, never jumping again and again.
 *
 * The stand-in plays on the test's clock (fake timers), as playback-seek-cost.test.ts's does; a seek lands after
 * `fastMs`, or after the next of `slow` when the test has queued one.
 */

class LandingMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  seeks = 0;
  /** The landings (ms) of the next seeks, in turn; then `fastMs` again. */
  readonly slow: number[] = [];
  private source: string | null = null;
  private rate = 1;
  private base = 0;
  private since = 0;
  private stopped = true;

  constructor(
    private readonly length: number,
    private readonly fastMs: number,
  ) {
    super();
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
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now();
      this.dispatchEvent(new Event('seeked'));
    }, this.slow.shift() ?? this.fastMs);
  }

  /** A busy moment: it stands still `ms` where it is (not seeking), whatever its speed meanwhile, then plays on. */
  stall(ms: number): void {
    this.base = this.currentTime;
    this.since = Date.now() + ms;
  }

  get playbackRate(): number {
    return this.rate;
  }

  set playbackRate(value: number) {
    this.base = this.currentTime;
    // A new speed does not end a busy moment (its decoder is still busy): only a seek's landing does.
    this.since = Math.max(Date.now(), this.since);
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

/** A 4K picture with a graphics chip's decoder: its seeks land in a frame or two. */
const FAST_MS = 40;
const LENGTH = 120;

describe('one landing far slower than the picture’s own (V02, review S1 of s60-video4k)', () => {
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

  /** A picture playing from the top, which the engine can send somewhere new. */
  const played = (v: LandingMedia) => {
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'download-4k',
      startedAt,
      limits: PICTURE_LIMITS,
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

  const run = (ms: number) => {
    for (let i = 0; i < ms; i++) vi.advanceTimersByTime(1);
  };

  it('a 3 s outlier, then normal landings: it stops driving the jump point (at once, and gone within three)', () => {
    const v = new LandingMedia(LENGTH, FAST_MS);
    const s = played(v);
    run(3000);
    expect(Math.abs(s.offset()), 'in step before').toBeLessThan(2 / 30);
    // The engine sends it on; this one seek lands in 3 s (the file's disk spinning up), so it lands 3 s behind.
    v.slow.push(3000);
    s.sendTo(32_500);
    run(3000);
    run(4000);
    expect(
      Math.abs(s.offset()),
      `${s.offset().toFixed(3)} s off 4 s after the outlier landed (chased by speed, about 12 s, before V02)`,
    ).toBeLessThan(2 / 30);
    // Three more moves, each landing as this picture's do: the outlier is no longer among the landings kept.
    for (const toMs of [50_000, 60_000, 70_000]) {
      s.sendTo(toMs);
      run(1500);
    }
    const seeks = v.seeks;
    v.stall(1000);
    run(1500);
    expect(
      v.seeks - seeks,
      'a second behind: jumped, as a picture whose seeks land quickly is',
    ).toBeGreaterThanOrEqual(1);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 1.5 s after a 1 s stall`).toBeLessThan(
      2 / 30,
    );
    s.stop();
  });

  it('a 6 s outlier, then a 3 s stall: each jumped, never eased by speed for 12 to 24 s (the review’s case)', () => {
    const v = new LandingMedia(LENGTH, FAST_MS);
    const s = played(v);
    run(3000);
    v.slow.push(6000);
    s.sendTo(32_500);
    run(6000);
    run(4000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the 6 s landing`).toBeLessThan(
      2 / 30,
    );
    const seeks = v.seeks;
    v.stall(3000);
    run(3000);
    run(2000);
    expect(v.seeks - seeks, 'the stall: jumped').toBeGreaterThanOrEqual(1);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 2 s after a 3 s stall`).toBeLessThan(2 / 30);
    s.stop();
  });

  it('a computer whose every jump lands in 4 s: at most two jumps, then speed (owner item 6, never again and again)', () => {
    const v = new LandingMedia(LENGTH, 4000);
    const s = played(v);
    const rates: number[] = [];
    v.addEventListener('ratechange', () => rates.push(v.playbackRate));
    run(3000);
    const seeks = v.seeks;
    s.sendTo(32_500);
    run(30_000);
    expect(v.seeks - seeks, `jumps in 30 s (each one 4 s still)`).toBeLessThanOrEqual(2);
    expect(Math.max(...rates), 'brought back faster, never past a quarter').toBeLessThanOrEqual(1.25);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 30 s after being sent`).toBeLessThan(2 / 30);
    s.stop();
  });

  /*
   * U15 (review3's N1 on V02): a computer whose jumps far from a keyframe land in 5 s (a 2160p60 picture decoded in
   * software, about twice CI's slowest) and near one at once. Two slow landings together have shown its jumps take so
   * long. Later, after quick landings, one slow landing alone counted for no more than 2.5 s: it jumped once more, stood
   * still 5 s again and landed as far behind, each time. Now it counts as it took, and speed brings it back.
   */
  it('a computer that has shown its slow jumps: a later slow landing alone is brought back by speed, not jumped again (U15)', () => {
    const v = new LandingMedia(LENGTH, FAST_MS);
    const s = played(v);
    run(3000);
    // Sent far from a keyframe: it lands in 5 s, and so does the jump after it (the two together: this computer is slow).
    v.slow.push(5000, 5000);
    s.sendTo(32_500);
    run(30_000);
    expect(
      Math.abs(s.offset()),
      `${s.offset().toFixed(3)} s off 30 s after the first slow landings`,
    ).toBeLessThan(2 / 30);
    // Three moves near a keyframe, each landing at once: the slow landings are no longer among the landings kept.
    for (const toMs of [20_000, 25_000, 30_000]) {
      s.sendTo(toMs);
      run(1500);
    }
    // Sent far from a keyframe again: it lands in 5 s, as a jump after it would.
    v.slow.push(5000, 5000);
    const seeks = v.seeks;
    s.sendTo(40_000);
    run(30_000);
    expect(v.seeks - seeks, 'the jump it was sent by, then speed (before U15: one more, 5 s still)').toBe(1);
    expect(
      Math.abs(s.offset()),
      `${s.offset().toFixed(3)} s off 30 s after the slow landing alone`,
    ).toBeLessThan(2 / 30);
    s.stop();
  });
});
