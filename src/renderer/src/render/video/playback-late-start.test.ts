import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackSeek } from '../../../../shared/video-and-sound/media';
import { SOUND_LIMITS } from '../../../../shared/video-and-sound/media';
import { startPlayback } from './playback';

/*
 * A video put up on a busy or an older computer (alpha.33): its first frame is on the screens, and it plays on from
 * there a little late. Until then it was put right by a jump, and stood still again until that landed.
 */

/** Plays on the test's clock, `lateMs` after it is asked to; every jump takes `landMs`. */
class LateMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  seeks = 0;
  fastest = 1;
  private rate = 1;
  private base = 0;
  private since = 0;
  paused = true;
  readonly ended = false;
  constructor(
    private readonly lateMs: number,
    private readonly landMs: number,
    readonly videoWidth = 1920,
    readonly videoHeight = 1080,
  ) {
    super();
  }
  get currentTime(): number {
    if (this.paused || this.seeking) return this.base;
    return this.base + (Math.max(0, Date.now() - this.since) / 1000) * this.rate;
  }
  set currentTime(to: number) {
    this.seeks++;
    this.base = to;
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
  set playbackRate(to: number) {
    this.base = this.currentTime;
    this.since = Math.max(this.since, Date.now());
    this.rate = to;
    this.fastest = Math.max(this.fastest, to);
  }
  set src(_url: string) {
    setTimeout(() => {
      this.duration = 60;
      this.readyState = 4;
      this.dispatchEvent(new Event('loadedmetadata'));
    }, 10);
  }
  play(): Promise<void> {
    if (this.paused) {
      this.paused = false;
      this.since = Date.now() + this.lateMs;
      setTimeout(() => this.dispatchEvent(new Event('playing')), this.lateMs);
    }
    return Promise.resolve();
  }
  pause(): void {
    this.base = this.currentTime;
    this.paused = true;
  }
  load(): void {
    this.readyState = 0;
  }
  getAttribute(): null {
    return null;
  }
  removeAttribute(): void {
    this.duration = NaN;
  }
}

describe('a video that begins a little late', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.stubGlobal('performance', { now: () => Date.now() });
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const begun = (v: LateMedia, options: { audible?: boolean; prepareScheduledStart?: boolean } = {}) => {
    const from = Date.now();
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'clip',
      startedAt: from,
      timing: () => timing,
      ...(options.audible ? { limits: SOUND_LIMITS } : {}),
      ...options,
    });
    return {
      playback,
      timing,
      /** How late it is (s) after so long (ms) more. */
      after: (ms: number) => {
        for (let i = 0; i < ms; i++) vi.advanceTimersByTime(1);
        const { seek } = timing;
        const due = seek ? seek.toMs + Date.now() - seek.at : Date.now() - from;
        return due / 1000 - v.currentTime;
      },
    };
  };

  it('is never jumped for it: it plays on, a little faster, and is in step within a second', () => {
    const v = new LateMedia(180, 400);
    const s = begun(v);
    s.after(300);
    expect(v.fastest, 'nothing said yet').toBeLessThanOrEqual(1.05);
    expect(Math.abs(s.after(1000))).toBeLessThan(2 / 30);
    expect(v.seeks).toBe(0);
    expect(v.fastest).toBeGreaterThan(1.05);
    expect(v.fastest).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.after(2000))).toBeLessThan(0.02);
    expect(v.playbackRate, 'at its own speed again').toBeLessThanOrEqual(1.05);
    expect(v.seeks).toBe(0);
    s.playback();
  });
  it('a larger picture than 1080p by a quarter at most: its decoder has less to spare', () => {
    const v = new LateMedia(200, 400, 3840, 2160);
    const s = begun(v);
    expect(Math.abs(s.after(2000))).toBeLessThan(2 / 30);
    expect(v.seeks).toBe(0);
    expect(v.fastest).toBeLessThanOrEqual(1.25);
    s.playback();
  });
  it('sent somewhere new as it makes it up, it goes there by a jump, at its own speed', () => {
    const v = new LateMedia(180, 60);
    const s = begun(v);
    s.after(600);
    expect(v.playbackRate).toBeGreaterThan(1.05);
    s.timing.seek = { at: Date.now(), toMs: 20_000 };
    s.playback.resync();
    expect(v.seeks).toBe(1);
    expect(v.playbackRate).toBe(1);
    expect(Math.abs(s.after(1200))).toBeLessThan(2 / 30);
    s.playback();
  });
  it('later than its jump point, it is jumped as before', () => {
    const v = new LateMedia(400, 60);
    const s = begun(v);
    expect(Math.abs(s.after(1500))).toBeLessThan(2 / 30);
    expect(v.seeks).toBeGreaterThan(0);
    s.playback();
  });
  it('a sound and a cue’s picture are aimed again as before', () => {
    for (const options of [{ audible: true }, { prepareScheduledStart: true }]) {
      const v = new LateMedia(180, 20);
      const s = begun(v, options);
      s.after(1000);
      expect(v.seeks, JSON.stringify(options)).toBeGreaterThan(0);
      s.playback();
    }
  });
});
