import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PICTURE_LIMITS, playbackOffset, playbackPosition } from '../../../../shared/video-and-sound/media';
import { startPlayback } from './playback';

/*
 * R13 (alpha.27, the 4K HEVC stall): every looping 4K background stood still for a moment each time round. A loop goes
 * round by a jump aimed from the clock (render/video/playback.ts, Sessions 31–36), as far ahead as its jumps have taken to
 * land, so a picture came round 0.32–0.6 s into its file; a seek decodes every frame from the keyframe before where it
 * lands, so each time round decoded that many frames before the next was shown. On CI's Mac (runs 47321605082,
 * 47614230553 and 48192382527, video4k-playback.spec.ts) that turn was the longest freeze of nearly every looping 4K
 * picture: HEVC 2160p30 on a screen 200–337 ms, H.264 2160p 454–578 ms, VP9 2160p 202–266 ms, AV1 229–768 ms.
 *
 * A file's own start is a keyframe, so a large picture whose loop starts there goes round to that frame itself, one
 * frame to decode, started as long before its end as that turn took to land last time, so it lands in step.
 *
 * The stand-in plays on the test's clock (fake timers), as playback-seek-cost.test.ts's GopMedia does: a seek lands after
 * `baseMs` plus `frameMs` for every frame from the keyframe before where it lands (one every `gop` seconds). Here
 * `baseMs` and `frameMs` are set from the HEVC screen's own loop landings on CI's Mac: 0.385 s in, 200 ms; 0.336 s,
 * 221 ms (run 47614230553); 0.433 s, 235 ms (run 47321605082).
 */

class LoopMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  /** Each seek: when (the test's clock, ms), where to (s), how long it took to land (ms). */
  readonly seekLog: { at: number; to: number; tookMs: number }[] = [];
  private source: string | null = null;
  private rate = 1;
  private base = 0;
  private since = 0;
  private stopped = true;

  constructor(
    private readonly length: number,
    private readonly cost: { fps: number; gop: number; frameMs: number; baseMs: number },
    readonly videoWidth: number,
    readonly videoHeight: number,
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
    this.base = Math.max(0, Math.min(this.length, value));
    this.seeking = true;
    const took = this.landingMs(this.base);
    this.seekLog.push({ at: Date.now(), to: this.base, tookMs: took });
    this.dispatchEvent(new Event('seeking'));
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now();
      this.dispatchEvent(new Event('seeked'));
    }, took);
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

/** HEVC 2160p30 decoded by CI Mac's VideoToolbox: keyframes 5 s apart (the spec's `-g`), set from its landings. */
const HEVC_4K_CI_MAC = { fps: 30, gop: 5, frameMs: 15, baseMs: 40 };
/** The spec's clips are 12 s long. */
const LENGTH = 12;
/** In step: within two frames (at 30 a second) of the clock. */
const IN_STEP = 2 / 30;

describe('a large looping picture goes round to its first frame (R13: the 4K stall at each loop)', () => {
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

  /**
   * A 4K background put up `lateMs` before this page loaded it (a screen opened on a playing background, or a busy
   * start): it lands there, is aimed again, and so has learned how long its jumps take, as on CI before each measured
   * window.
   */
  const looping = (v: LoopMedia, lateMs: number) => {
    const startedAt = Date.now() - lateMs;
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'hevc-2160p30',
      startedAt,
      limits: PICTURE_LIMITS,
      timing: () => ({ loop: true }),
    });
    const offset = () =>
      playbackOffset(
        v.currentTime,
        playbackPosition({ startedAt, loop: true }, LENGTH, Date.now()),
        LENGTH,
        true,
      );
    /** The test's clock when the engine's time is `s` into round `round` (0 first). */
    const when = (round: number, s: number) => startedAt + (round * LENGTH + s) * 1000;
    return { stop, offset, when };
  };

  /** Run the clock on to `until` (ms) in 1 ms steps: the worst |offset| (s) on the way. */
  const runTo = (until: number, offset: () => number) => {
    let worst = 0;
    while (Date.now() < until) {
      vi.advanceTimersByTime(1);
      worst = Math.max(worst, Math.abs(offset()));
    }
    return worst;
  };

  it('each time round: one landing on the keyframe at its start, standing still one frame’s decode, not every frame from there to where it was aimed', () => {
    const v = new LoopMedia(LENGTH, HEVC_4K_CI_MAC, 3840, 2160);
    const s = looping(v, 300);
    for (const round of [1, 2]) {
      runTo(s.when(round, 0) - 1000, s.offset);
      const before = v.seekLog.length;
      runTo(s.when(round, 1.5), s.offset);
      const turn = v.seekLog.slice(before);
      const said = turn.map((k) => `${k.to.toFixed(3)} s in ${String(k.tookMs)} ms`).join(', ');
      expect(turn.length, `round ${String(round)}: jumps going round (${said})`).toBe(1);
      expect(turn[0]?.to, `round ${String(round)}: lands at its first frame (${said})`).toBe(0);
      expect(turn[0]?.tookMs, `round ${String(round)}: stands still one frame's decode`).toBe(v.landingMs(0));
      expect(Math.abs(s.offset()), `round ${String(round)}: in step 1.5 s on`).toBeLessThan(IN_STEP);
    }
    s.stop();
  });

  it('its second time round is started as long before its end as the first took to land: in step as it lands, never jumping again', () => {
    const v = new LoopMedia(LENGTH, HEVC_4K_CI_MAC, 3840, 2160);
    const s = looping(v, 300);
    runTo(s.when(1, 4), s.offset);
    const before = v.seekLog.length;
    runTo(s.when(2, -0.5), s.offset);
    // From half a second before its second turn until 2 s after it, never further off than two frames.
    const worst = runTo(s.when(2, 2), s.offset);
    const turn = v.seekLog.slice(before);
    expect(turn.length, 'one jump: the turn').toBe(1);
    expect(worst, `${worst.toFixed(3)} s off at worst around the second turn`).toBeLessThan(IN_STEP);
    s.stop();
  });

  /**
   * review11 H1: a first time round is timed by nothing (no turn measured yet), so it lands as far behind as its first
   * frame took. A busier decoder than CI's, whose first frame alone takes longer than its jump point to land, and a
   * picture that started in step, so it never jumped before (no slow landing known): a jump to bring it back would land
   * mid-GOP, R13's own stall, on that first turn.
   */
  const SLOW_FIRST_FRAME = { ...HEVC_4K_CI_MAC, baseMs: 300 };

  it('a first time round timed by nothing yet, landing later than its jump point, is brought back by speed, never jumped mid-GOP; its next turn lands in step (H1)', () => {
    const v = new LoopMedia(LENGTH, SLOW_FIRST_FRAME, 3840, 2160);
    const s = looping(v, 0);
    runTo(s.when(1, -1), s.offset);
    expect(v.seekLog.length, 'started in step: never jumped before its first turn').toBe(0);
    runTo(s.when(1, 4), s.offset);
    const said = () => v.seekLog.map((k) => `${k.to.toFixed(3)} s in ${String(k.tookMs)} ms`).join(', ');
    expect(v.seekLog.length, `first turn: its one landing (${said()})`).toBe(1);
    expect(v.seekLog[0]?.to, `first turn: at its first frame (${said()})`).toBe(0);
    expect(Math.abs(s.offset()), 'in step 4 s after its first turn').toBeLessThan(IN_STEP);
    const before = v.seekLog.length;
    runTo(s.when(2, 0.1), s.offset);
    expect(
      Math.abs(s.offset()),
      'its second turn, started early by its jump point, lands in step',
    ).toBeLessThan(IN_STEP);
    const worst = runTo(s.when(2, 2), s.offset);
    expect(v.seekLog.length - before, `second turn: its one landing (${said()})`).toBe(1);
    expect(v.seekLog.at(-1)?.to, 'second turn: at its first frame').toBe(0);
    expect(worst, `${worst.toFixed(3)} s off at worst after its second turn`).toBeLessThan(IN_STEP);
    s.stop();
  });
});
