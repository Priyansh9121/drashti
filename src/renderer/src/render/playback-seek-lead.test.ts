import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CorrectionLimits, PlaybackSeek } from '../../../shared/media';
import { SOUND_LIMITS, STREAM_SOUND_LIMITS, playbackOffset, playbackPosition } from '../../../shared/media';
import { startPlayback } from './playback';

/*
 * seeklead (alpha.27; the lead's ruling on S5's settle overrun, run 47039700056 on a 9V74): how far ahead a sound's
 * next jump is aimed was learned from its last landing alone (playback.ts landed()), and what it needed past that
 * landing (its settling) was worked out against that learned lead. The outgoing's start on CI's two-core Windows
 * landed its four seeks in 391, 16, 710 and 13 ms: the 710 ms one aimed the next jump half a second ahead, that jump
 * landed in 13 ms, and the stream's sound ran 0.46 s ahead of its picture, closed at 8% (pitch kept) over 5.8 s; the
 * hall's sound, at 2%, would take about 23 s. Here: one landing far slower than those before it does not aim the next
 * jumps alone, and they land in step (rows 1, 2 and 6); a sound whose jumps turn slow, or land once quickly among slow
 * ones, is still brought into step by jumps (rows 3 to 5, as before).
 *
 * The stand-in plays on the test's clock (fake timers), as playback-landing-outlier.test.ts's does (copied: that file's
 * is not exported); a seek lands after `fastMs`, or after the next of `slow` when the test has queued one.
 *
 * The trace's engine moves are not recorded, so its start is built from moves the stand-in makes (named in each row):
 * a file in step with one 16 ms landing learned, sent on by the engine (a far send), whose landings then take the
 * trace's 391, 16 and 710 ms, then 13. Today that ends as the trace did: aimed again twice, its re-aims used, the
 * 710 ms landing aims the forced jump half a second ahead, it lands 0.49 s ahead and is closed by speed.
 */

class LandingSound extends EventTarget {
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
    private fastMs: number,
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

  preservesPitch = true;

  /** From now on, a seek lands after this (ms) unless `slow` holds one. */
  landIn(ms: number): void {
    this.fastMs = ms;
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

/** The file (s): long enough for every row. */
const LENGTH = 60;
/** In step: within two frames (at 30 a second) of the clock (playback.ts IN_STEP). */
const IN_STEP = 2 / 30;

describe('a sound’s next jump is aimed by how its jumps usually land, not by one slow landing (seeklead)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A sound the clock started `lateMs` ago (its start's own seek goes there), which the engine can send on. */
  const played = (v: LandingSound, limits: CorrectionLimits, lateMs = 144) => {
    const startedAt = Date.now() - lateMs;
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'outgoing-sweep',
      startedAt,
      audible: true,
      limits,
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
  /** Runs until the `n`th seek has landed (at most `most` ms). */
  const untilLanded = (v: LandingSound, n: number, most = 10_000) => {
    for (let ms = 0; (v.seeks < n || v.seeking) && ms < most; ms++) run(1);
  };
  /**
   * A sound in step three seconds in, its jumps landing in `landMs`. Its start's own seek (`startMs`) is not learned
   * from; landing behind, it is jumped once (aimed by nothing learned), and that landing is the first one learned.
   */
  const inStep = (limits: CorrectionLimits, landMs = 16, startMs = 200) => {
    const v = new LandingSound(LENGTH, landMs);
    v.slow.push(startMs);
    const s = played(v, limits);
    run(3000);
    expect(Math.abs(s.offset()), 'in step before the engine sends it on').toBeLessThan(IN_STEP);
    return { v, s, before: v.seeks };
  };

  for (const [name, limits, closes] of [
    ['the stream’s sound, closed at 8%', STREAM_SOUND_LIMITS, '5.8 s'],
    ['the hall’s sound, closed at 2%', SOUND_LIMITS, 'about 23 s'],
  ] as const)
    it(`${name}: the 9V74's landings (391, 16, 710, then 13 ms) after a far send end in step, not 0.49 s ahead for ${closes}`, () => {
      const { v, s, before } = inStep(limits);
      // Constructed (the trace's engine moves are not recorded): a 16 ms landing learned, then the engine sends it on
      // and its landings take the trace's times. Today: aimed again twice (its re-aims used), then forced by the 710.
      v.slow.push(391, 16, 710);
      v.landIn(13);
      s.sendTo(20_000);
      run(4000);
      expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the send`).toBeLessThan(IN_STEP);
      expect(v.seeks - before, 'jumps from the send on (today four too)').toBeLessThanOrEqual(4);
      s.stop();
    });

  it('a far send landing in 710 ms, then 13: its forced jump lands in step, not 0.49 s ahead and aimed again', () => {
    const { v, s, before } = inStep(STREAM_SOUND_LIMITS);
    v.slow.push(710);
    v.landIn(13);
    s.sendTo(20_000);
    untilLanded(v, before + 2);
    let off = 0;
    for (let ms = 0; ms < 1000; ms++) {
      run(1);
      off = Math.max(off, Math.abs(s.offset()));
    }
    expect(off, `${off.toFixed(3)} s off at most in the second after the forced jump landed`).toBeLessThan(
      IN_STEP,
    );
    expect(v.seeks - before, 'the send and the forced jump: none aimed again').toBe(2);
    s.stop();
  });

  it('a sound whose every jump takes 0.4 s aims 0.4 s ahead once one has landed: in step after its first jump, aimed again once', () => {
    const v = new LandingSound(LENGTH, 400);
    const s = played(v, STREAM_SOUND_LIMITS);
    // Its start's own seek (not learned from), its first jump (aimed by nothing learned), and one aimed again.
    untilLanded(v, 3);
    run(1000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off a second after its third seek`).toBeLessThan(
      IN_STEP,
    );
    expect(v.seeks, 'three seeks').toBe(3);
    s.stop();
  });

  it('the hall’s sound, its jumps turned slow (0.4 s from a far send on): back in step by jumps, at most three', () => {
    const { v, s, before } = inStep(SOUND_LIMITS);
    v.landIn(400);
    s.sendTo(20_000);
    run(4000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the send`).toBeLessThan(IN_STEP);
    expect(v.seeks - before, 'jumps from the send on').toBeLessThanOrEqual(3);
    s.stop();
  });

  it('the hall’s sound, every jump 0.4 s but one of 16 ms (data at hand): in step within three jumps of it, not left to 2%', () => {
    const { v, s, before } = inStep(SOUND_LIMITS, 400, 400);
    v.slow.push(16);
    s.sendTo(20_000);
    run(4000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the send`).toBeLessThan(IN_STEP);
    expect(v.seeks - before, 'jumps from the quick one on').toBeLessThanOrEqual(3);
    s.stop();
  });

  // reviewer27's held-out rows (written before any rule was run, not shaped to one), kept as guards for the rule the
  // lead picked (C′, 20:32). Their row (ii), landings that alternate 0.4 s and 16 ms, is no row here: no rule tried
  // keeps it with the rest, and it is C′'s named cost (playback.ts, seekLead's note).
  // (i) Landings that turn slow and STAY slow (about 0.3 s, varying by less than IN_STEP): the jump aimed after the
  // second slow landing lands in step, and the next far send lands in step at once.
  for (const [name, limits] of [
    ['the stream’s sound', STREAM_SOUND_LIMITS],
    ['the hall’s sound', SOUND_LIMITS],
  ] as const)
    it(`held out by reviewer27 (i), ${name}: its jumps turn slow and stay slow (0.29-0.33 s): in step by the jump after the second slow landing, and the next send at once`, () => {
      const { v, s, before } = inStep(limits);
      v.slow.push(300, 330, 290, 320);
      v.landIn(310);
      s.sendTo(20_000);
      untilLanded(v, before + 3);
      run(1000);
      expect(
        Math.abs(s.offset()),
        `${s.offset().toFixed(3)} s off a second after the third jump`,
      ).toBeLessThan(IN_STEP);
      run(3000);
      expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s on`).toBeLessThan(IN_STEP);
      expect(v.seeks - before, 'the send and two aimed again, no more').toBeLessThanOrEqual(3);
      const second = v.seeks;
      s.sendTo(40_000);
      run(4000);
      expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the second send`).toBeLessThan(
        IN_STEP,
      );
      expect(v.seeks - second, 'the second send lands in step: one jump').toBe(1);
      s.stop();
    });

  // (iii) Two slow landings in a row, the second slower (391, then 710 ms), then quick ones (13 ms): the jump after the
  // quick landing comes back is aimed by the quick ones, not by the first slow one, and never lands far ahead.
  it('held out by reviewer27 (iii), the stream’s sound: two slow landings in a row (391, then 710 ms), then 13 ms: in step by at most three jumps, never far ahead', () => {
    const { v, s, before } = inStep(STREAM_SOUND_LIMITS);
    v.slow.push(391, 710);
    v.landIn(13);
    s.sendTo(20_000);
    let ahead = 0;
    for (let ms = 0; ms < 4000; ms++) {
      run(1);
      if (!v.seeking) ahead = Math.max(ahead, s.offset());
    }
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 4 s after the send`).toBeLessThan(IN_STEP);
    expect(ahead, `${ahead.toFixed(3)} s ahead at most`).toBeLessThan(0.1);
    expect(v.seeks - before, 'jumps from the send on').toBeLessThanOrEqual(3);
    s.stop();
  });
});
