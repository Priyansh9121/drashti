import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSeek } from '../../../shared/media';
import { PICTURE_LIMITS, playbackOffset, playbackPosition, SOUND_LIMITS } from '../../../shared/media';
import { startPlayback } from './playback';

/*
 * Seek S1 + S4 (alpha.27, rc1's full native run #1, the representative 1080p case): every Back target was already
 * inside a buffered span, yet CI's Windows took 2.3 s to land there (Forward 1.5-1.8 s; Black Back 1.3-1.7 s against
 * Forward 0.5-0.7 s; a Mac about half a second either way). A jump was aimed at most half a second ahead (playback.ts,
 * the seek's own time and the lead it needed once it played on, each capped at 0.5 s), so Back landed 1.7 s behind and
 * was brought back by speed, at most a quarter faster: about 4 s for every second, 9.2-9.5 s in all before it matched.
 * Now a picture's jump is aimed by the time its own jumps that way took (Back and Forward learned apart), at most 2.5 s
 * ahead; one landing slower than that alone (an outlier, V02) teaches no more than the half second it did, and a sound
 * keeps its one lead of at most half a second. The catching-up speed is as it was (S2, a visible trade, was not taken).
 *
 * The stand-in plays on the test's clock (fake timers), as playback-landing-outlier.test.ts's does; a seek back from
 * where it is lands after `backMs`, one forward after `forwardMs`, and it then stands still `playOnMs` before it plays
 * on.
 */

/** A seek that lands in a frame or so, as each of these starts does. */
const QUICK_MS = 40;
const LENGTH = 120;

class DirectedMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  seeks = 0;
  /** How long (ms) a seek back from where it is takes to land. */
  backMs = QUICK_MS;
  /** How long (ms) a seek forward from where it is takes to land. */
  forwardMs = QUICK_MS;
  /** How long (ms) it stands still once landed before it plays on. */
  playOnMs = 0;
  private source: string | null = null;
  private rate = 1;
  private base = 0;
  private since = 0;
  private stopped = true;

  constructor(private readonly length: number) {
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
    const landingMs = value < this.currentTime ? this.backMs : this.forwardMs;
    this.seeks++;
    this.base = Math.max(0, Math.min(this.length, value));
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now() + this.playOnMs;
      this.dispatchEvent(new Event('seeked'));
    }, landingMs);
  }

  get playbackRate(): number {
    return this.rate;
  }

  set playbackRate(value: number) {
    this.base = this.currentTime;
    // A new speed does not end its standing still after a landing.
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

describe('a jump aimed by how long its own jumps that way take (Seek S1 + S4, rc1 full native #1)', () => {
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

  /** A picture (or, `audible`, a sound) playing from the top, which the engine can send somewhere new. */
  const played = (v: DirectedMedia, audible = false) => {
    const startedAt = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'representative-1080p',
      startedAt,
      audible,
      limits: audible ? SOUND_LIMITS : PICTURE_LIMITS,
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
      stop: playback,
      offset,
      /** Sent to `toMs` (Back or Forward 15 s): how far ahead of there it jumped (s), the aim. */
      move: (toMs: number) => {
        timing.seek = { at: Date.now(), toMs };
        playback.resync();
        expect(v.seeking, `jumped at once when sent to ${String(toMs / 1000)} s`).toBe(true);
        return v.currentTime - toMs / 1000;
      },
      /** How far off it is (s) the moment that jump lands. */
      landing: () => {
        for (let i = 0; i < 10_000 && v.seeking; i++) vi.advanceTimersByTime(1);
        return offset();
      },
    };
  };

  const run = (ms: number) => {
    for (let i = 0; i < ms; i++) vi.advanceTimersByTime(1);
  };

  it('CI’s Windows (Forward lands in 1.6 s, Back in 2.3 s): the next Back is aimed by Back’s own 2.3 s and lands in step', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v);
    run(3000);
    expect(Math.abs(s.offset()), 'in step before').toBeLessThan(2 / 30);
    v.forwardMs = 1600;
    v.backMs = 2300;
    // Forward 15 s, then Back 15 s, as the representative case's pair: each brought back in step before the next.
    s.move(18_000);
    run(10_000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 10 s after Forward`).toBeLessThan(2 / 30);
    const firstBack = s.move(13_000);
    const firstLanding = s.landing();
    run(12_000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 12 s after Back`).toBeLessThan(2 / 30);
    // The first Back, nothing learned going back yet: aimed by what Forward learned (1.5 s), not half a second.
    expect(firstBack, 'the first Back’s aim (s), by Forward’s learned time').toBeGreaterThan(1.3);
    expect(
      firstLanding,
      'the first Back’s landing (s off): within a second (CI: 1.65-1.76 s behind)',
    ).toBeGreaterThan(-1);
    // Back again: aimed by Back's own learned time.
    const secondBack = s.move(10_000);
    expect(
      secondBack,
      'the second Back’s aim (s): Back’s own 2.3 s, under the 2.5 s ceiling',
    ).toBeGreaterThan(2.1);
    expect(secondBack, 'the second Back’s aim (s)').toBeLessThanOrEqual(2.5);
    const secondLanding = s.landing();
    expect(
      Math.abs(secondLanding),
      `${secondLanding.toFixed(3)} s off as the second Back lands`,
    ).toBeLessThan(0.25);
    run(3000 - 2300);
    expect(
      Math.abs(s.offset()),
      `${s.offset().toFixed(3)} s off 3 s after the second Back (CI: matched after 9.2-9.5 s)`,
    ).toBeLessThan(2 / 30);
    run(1000);
    expect(Math.abs(s.offset()), 'and stays in step').toBeLessThan(2 / 30);
    s.stop();
  });

  it('Back and Forward learned apart: a quick Forward is not aimed by a slow Back, nor a slow Back by a quick Forward', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v);
    run(3000);
    v.forwardMs = 300;
    v.backMs = 1500;
    s.move(18_000);
    run(8000);
    s.move(11_000);
    run(8000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off before the second pair`).toBeLessThan(
      2 / 30,
    );
    const forward = s.move(34_000);
    expect(
      forward,
      'the second Forward’s aim (s): Forward’s own, about 0.3 s (before: Back’s, at its 0.5 s cap)',
    ).toBeLessThan(0.35);
    expect(forward, 'the second Forward’s aim (s)').toBeGreaterThan(0.15);
    const forwardLanding = s.landing();
    expect(Math.abs(forwardLanding), `${forwardLanding.toFixed(3)} s off as Forward lands`).toBeLessThan(0.1);
    run(8000);
    const back = s.move(27_000);
    expect(back, 'the second Back’s aim (s): Back’s own, about 1.5 s (before: Forward’s)').toBeGreaterThan(
      1.35,
    );
    expect(back, 'the second Back’s aim (s)').toBeLessThanOrEqual(1.5);
    const backLanding = s.landing();
    expect(Math.abs(backLanding), `${backLanding.toFixed(3)} s off as Back lands`).toBeLessThan(0.15);
    s.stop();
  });

  it('never aimed more than 2.5 s ahead: a Back that lands in 2.45 s and stands still 0.4 s more is aimed 2.5 s, not 2.85', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v);
    run(3000);
    v.backMs = 2450;
    v.playOnMs = 400;
    s.move(18_000);
    run(8000);
    s.move(11_000);
    run(18_000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off before the second Back`).toBeLessThan(
      2 / 30,
    );
    const back = s.move(12_000);
    expect(back, 'the second Back’s aim (s): its 2.8 s need, at the ceiling').toBeGreaterThan(2.45);
    expect(back, 'the second Back’s aim (s): never past the ceiling').toBeLessThanOrEqual(2.5 + 1e-9);
    s.stop();
  });

  it('one Back slower than 2.5 s alone (an outlier, V02) teaches no more than the half second it did', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v);
    run(3000);
    v.backMs = 4000;
    s.move(18_000);
    run(8000);
    s.move(11_000);
    run(20_000);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off before the second Back`).toBeLessThan(
      2 / 30,
    );
    v.backMs = QUICK_MS;
    const back = s.move(14_000);
    expect(back, 'the second Back’s aim (s): no more than half a second, as before').toBeLessThanOrEqual(
      0.5 + 1e-9,
    );
    s.stop();
  });

  it('a picture whose jumps land in half a second or less (a Mac’s) is aimed by them, as before', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v);
    run(3000);
    v.forwardMs = 450;
    v.backMs = 450;
    const aims: number[] = [];
    for (const toMs of [18_000, 11_000, 26_000, 19_000]) {
      aims.push(s.move(toMs));
      const landing = s.landing();
      run(6000);
      expect(
        Math.abs(s.offset()),
        `${s.offset().toFixed(3)} s off 6 s after a move (${String(landing)})`,
      ).toBeLessThan(2 / 30);
    }
    for (const aim of aims.slice(1)) {
      expect(aim, `aims (s) after the first: ${aims.map((a) => a.toFixed(3)).join(', ')}`).toBeGreaterThan(
        0.3,
      );
      expect(aim, 'never past the half second it lands in').toBeLessThanOrEqual(0.45 + 1e-9);
    }
    s.stop();
  });

  it('a sound is as before: aimed at most half a second ahead, however slowly it lands', () => {
    const v = new DirectedMedia(LENGTH);
    const s = played(v, true);
    run(3000);
    v.forwardMs = 300;
    v.backMs = 2300;
    const aims: number[] = [];
    for (const toMs of [18_000, 11_000, 26_000, 19_000]) {
      aims.push(s.move(toMs));
      run(8000);
    }
    expect(
      Math.max(...aims),
      `a sound's aims (s): ${aims.map((a) => a.toFixed(3)).join(', ')}`,
    ).toBeLessThanOrEqual(0.5 + 1e-9);
    s.stop();
  });
});
