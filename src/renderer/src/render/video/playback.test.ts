import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaybackClip, PlaybackSeek } from '../../../../shared/video-and-sound/media';
import {
  FADE_SOUND_LIMITS,
  mediaUrl,
  PICTURE_LIMITS,
  playbackOffset,
  playbackPosition,
  SOUND_LIMITS,
} from '../../../../shared/video-and-sound/media';
import { type SilentGraph, StreamPictureClock } from './start/cue-clock';
import { holdClock, pauseClock } from '../timer/clock';
import { catchUpLeftMs, type PlaybackCatchUp, setPictureClock, startPlayback } from './playback';
import { RESEEK_STEP_S } from './start/cue-presentation';
import { GO_HOLD_PAGE } from './start/schedule-go-check';

/*
 * A file played once with an end point stops there (Session 15): within two
 * frames of it, whatever the quarter-second checks are doing. A file that
 * loops goes round in step, and a sound that starts late is brought into step
 * at once (Sessions 31–36). A sound the engine sends somewhere new (a skip or a
 * jump to a marker) lands in step there, and is aimed again if it lands off
 * (Session 51), and so does a screen's picture (Session 52). The first jump
 * of either, aimed again, lands in step, not as far ahead as it landed behind
 * (Session 52). A stand-in media element plays on the test's clock (fake
 * timers drive Date.now, performance.now and the timers alike); at its own
 * end it pauses and is `ended`, as a real one is (Session 51).
 */

const FRAME = 1 / 60;

class FakeMedia extends EventTarget {
  duration = NaN;
  seeking = false;
  readyState = 0;
  loop = false;
  muted = false;
  /** How many seeks it has been sent (Session 52: how many times it was aimed). */
  seeks = 0;
  sourceAssignments = 0;
  private source: string | null = null;
  private rate = 1;
  /** Where it was at `since` (Date.now()). */
  private base = 0;
  private since = 0;
  /** Paused by pause(), or by playing to its own end (Session 51: as a real element is, there). */
  private stopped = true;

  /**
   * `restart`: its own loop comes round this late (seconds), as a real element's does. `startLate`: it
   * plays this long (ms) after play() is called, as a busy computer's sound device does. `landOff`: each
   * seek in turn lands this far from where it was aimed (seconds, + ahead), as CI's Mac's sometimes do.
   * `seekMs`: how long a seek takes to land (5 ms when left out; about 0.1 s for CI's Windows's sound).
   */
  constructor(
    private readonly length: number,
    private readonly lags: { restart?: number; startLate?: number; landOff?: number[]; seekMs?: number } = {},
  ) {
    super();
  }

  /** Where it plays on to from `base`, before its own end stops it. */
  private running(): number {
    return this.base + (Math.max(0, Date.now() - this.since) / 1000) * this.rate;
  }

  /** Played on to its own end, not looping: stopped there, as a real element is the moment it gets there. */
  private stopAtEnd(): void {
    if (!this.stopped && !this.seeking && !this.loop && this.running() >= this.length) {
      this.base = this.length;
      this.stopped = true;
    }
  }

  /** A real element playing once to its own end pauses there, and stays paused after a seek away. */
  get paused(): boolean {
    this.stopAtEnd();
    return this.stopped;
  }

  /** At its own end, played once: a seek away clears it at once (Chromium's position is the seek's). */
  get ended(): boolean {
    return !this.loop && this.readyState >= 1 && this.currentTime >= this.length;
  }

  get currentTime(): number {
    if (this.paused || this.seeking) return this.base;
    const at = this.running();
    if (!this.loop || at < this.length) return Math.min(this.length, at);
    // Its own loop: back to the start, `restart` late each time round.
    const late = this.lags.restart ?? 0;
    const lap = this.length + late;
    const into = (at - this.length) % lap;
    return into < late ? 0 : into - late;
  }

  set currentTime(value: number) {
    // A seek finds it as it is: stopped at its own end if it got there meanwhile (and it stays paused).
    this.stopAtEnd();
    this.seeks++;
    this.base = Math.max(0, Math.min(this.length, value + (this.lags.landOff?.shift() ?? 0)));
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.since = Date.now();
      this.dispatchEvent(new Event('seeked'));
    }, this.lags.seekMs ?? 5);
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
    this.sourceAssignments++;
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
      // At its own end, a real element starts again from the top.
      if (this.ended) this.currentTime = 0;
      this.since = Date.now() + (this.lags.startLate ?? 0);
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

  /** Letting go of the file: nothing to let go of here. */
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

/** Run the clock on in 1 ms steps, noting the furthest the file got. */
function runFor(v: FakeMedia, ms: number): number {
  let furthest = 0;
  for (let i = 0; i < ms; i++) {
    vi.advanceTimersByTime(1);
    furthest = Math.max(furthest, v.currentTime);
  }
  return furthest;
}

describe('a file played once to an end point', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const play = (v: FakeMedia, timing: { clip: PlaybackClip; seek?: PlaybackSeek }) =>
    startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'clip',
      startedAt: Date.now(),
      timing: () => ({ loop: false, ...timing }),
    });

  it('schedules LIVE’s Go check, opted in, as an abortable user-blocking task', () => {
    const tasks: { run: () => void; options: { delay: number; priority: string; signal: AbortSignal } }[] =
      [];
    vi.stubGlobal('scheduler', {
      postTask: (run: () => void, options: { delay: number; priority: string; signal: AbortSignal }) => {
        tasks.push({ run, options });
        return Promise.resolve();
      },
    });
    const v = new FakeMedia(8);
    const timing = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      prioritizeScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      timing.seek = { at: Date.now() + 120, toMs: 1000, paused: false };
      stop.resync();
      expect(tasks).toHaveLength(1);
      const task = tasks[0];
      if (!task) throw new Error('LIVE did not schedule its Go check');
      expect(task.options.priority).toBe('user-blocking');
      expect(task.options.delay).toBe(120);
      expect(v.playbackRate).toBe(0);
      vi.setSystemTime(timing.seek.at);
      task.run();
      expect(v.playbackRate).toBe(1);
    } finally {
      stop();
    }
  });

  // a24-cuelive-mac5 (CI's Mac, video-cue-crossfade.spec.ts:306): the stream page's Go check, an ordinary timer due at
  // Go, ran 62 ms after it, behind a rendering step at +33 and the page's own work for the moment; its 30 fps frames
  // then showed the first moving frame a frame later, and the stream started 87 ms late. Every page's cued picture and
  // sound (the hall, the stream, the Screens previews, the sound window, the stream's own sound) asks for its Go check
  // as LIVE's does: a task ahead of the page's ordinary ones, never a timer that waits behind them.
  for (const page of [
    { what: 'a hall’s or the stream’s cued picture', audible: false, limits: PICTURE_LIMITS },
    { what: 'a cued sound (the sound window, the stream’s own sound)', audible: true, limits: SOUND_LIMITS },
  ])
    it(`schedules ${page.what}'s Go check as an abortable user-blocking task, without LIVE's opt-in`, () => {
      const tasks: { run: () => void; options: { delay: number; priority: string; signal: AbortSignal } }[] =
        [];
      vi.stubGlobal('scheduler', {
        postTask: (run: () => void, options: { delay: number; priority: string; signal: AbortSignal }) => {
          tasks.push({ run, options });
          return Promise.resolve();
        },
      });
      const v = new FakeMedia(8);
      const timing = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'cued',
        startedAt: Date.now(),
        prepareScheduledStart: true,
        audible: page.audible,
        limits: page.limits,
        timing: () => timing,
      });
      try {
        vi.advanceTimersByTime(20);
        timing.seek = { at: Date.now() + 120, toMs: 1000, paused: false };
        stop.resync();
        expect(tasks, `${page.what}: its Go check is a prioritised task`).toHaveLength(1);
        const task = tasks[0];
        if (!task) throw new Error('No Go check was scheduled as a task');
        expect(task.options.priority).toBe('user-blocking');
        expect(task.options.delay).toBe(120);
        expect(v.playbackRate).toBe(0);
        vi.setSystemTime(timing.seek.at);
        task.run();
        expect(v.playbackRate).toBe(1);
      } finally {
        stop();
      }
    });

  it('keeps a later start that is no cue (a deck’s clip a moment after its click) on its ordinary timer', () => {
    const postTask = vi.fn(() => Promise.resolve());
    vi.stubGlobal('scheduler', { postTask });
    const v = new FakeMedia(8);
    const startsAt = Date.now() + 1400;
    const seek: PlaybackSeek = { at: startsAt, toMs: 2000 };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'later',
      startedAt: Date.now() - 5000,
      timing: () => ({ loop: false, seek }),
    });
    try {
      vi.advanceTimersByTime(1390);
      expect(v.paused).toBe(true);
      vi.advanceTimersByTime(20);
      expect(v.paused, 'its own timer started it').toBe(false);
      expect(postTask).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  // a24-review-cuelive3 SHOULD-1: a Go less than a ms ahead of a clock that stands still (the GPU warm-up's pause, a
  // test's hold) asked again at once for as long as it stood, now as user-blocking tasks, which a delay under 1 ms (cut
  // to 0 by postTask) never spaces out, ahead of the page's rendering and frame reads. A whole ms at least: a 1 ms poll
  // at worst, and never early by Date.now's whole ms.
  for (const still of [
    { what: 'the warm-up’s pause', stand: pauseClock },
    { what: 'a test’s hold', stand: holdClock },
  ])
    it(`asks a cue's Go check less than a ms ahead no sooner than in a whole ms while the clock stands still (${still.what})`, () => {
      const delays: number[] = [];
      const runs: (() => void)[] = [];
      vi.stubGlobal('scheduler', {
        postTask: (run: () => void, options: { delay: number }) => {
          delays.push(options.delay);
          runs.push(run);
          return Promise.resolve();
        },
      });
      const v = new FakeMedia(8);
      const timing = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'cued',
        startedAt: Date.now(),
        prepareScheduledStart: true,
        timing: () => timing,
      });
      try {
        vi.advanceTimersByTime(20);
        still.stand(Date.now());
        timing.seek = { at: Date.now() + 0.5, toMs: 1000, paused: false };
        stop.resync();
        expect(delays, `${still.what}: one check asked`).toHaveLength(1);
        // The clock still stands: that check finds Go still ahead and asks again.
        runs[0]?.();
        expect(delays, `${still.what}: asked again`).toHaveLength(2);
        for (const delay of delays) {
          expect(Number.isInteger(delay), `${still.what}: ${String(delay)} ms is a whole ms`).toBe(true);
          expect(delay, `${still.what}: never 0 ms`).toBeGreaterThanOrEqual(1);
        }
        expect(v.playbackRate, `${still.what}: no start before Go`).toBe(0);
      } finally {
        still.stand(null);
        stop();
      }
    });

  it('arms a cued decoder silently at zero rate before Go and releases it at the shared moment', () => {
    const v = new FakeMedia(8, { startLate: 80 });
    const timing: { loop: boolean; seek: PlaybackSeek } = {
      loop: false,
      seek: { at: Date.now(), toMs: 1000, paused: true },
    };
    const options = {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    };
    const stop = startPlayback(v as unknown as HTMLMediaElement, options);
    try {
      vi.advanceTimersByTime(20);
      expect(v.paused).toBe(true);
      expect(v.currentTime).toBe(1);
      const at = Date.now() + 120;
      timing.seek = { at, toMs: 1000 };
      stop.resync();
      expect(v.paused, 'the decoder starts during the already silent lead').toBe(false);
      expect(v.playbackRate).toBe(0);
      vi.advanceTimersByTime(119);
      expect(v.currentTime, 'no motion before Go').toBe(1);
      vi.advanceTimersByTime(2);
      expect(v.playbackRate).toBe(1);
      expect(v.currentTime, 'the first motion has no cold play delay').toBeCloseTo(1.001, 3);
      expect(v.sourceAssignments).toBe(1);
    } finally {
      stop();
    }
  });

  it("arms a cued decoder that its cue's one more seek left 2 µs past its trim without seeking it back at Go", () => {
    // a22-review-cueprime M2: render/video/start/cue-presentation.ts's one more seek holds the trimmed frame at its trim plus
    // RESEEK_STEP_S; at Go only the rate changes, as for any held cue (a seek in the lead could land after Go).
    const v = new FakeMedia(8);
    const timing: { loop: boolean; seek: PlaybackSeek } = {
      loop: false,
      seek: { at: Date.now(), toMs: 1000, paused: true },
    };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      v.currentTime = 1 + RESEEK_STEP_S;
      vi.advanceTimersByTime(300);
      const seeks = v.seeks;
      expect(v.currentTime, 'held where the one more seek put it').toBe(1 + RESEEK_STEP_S);
      const at = Date.now() + 120;
      timing.seek = { at, toMs: 1000 };
      stop.resync();
      expect(v.seeks, 'no seek back at Go').toBe(seeks);
      expect(v.paused, 'the decoder starts during the already silent lead').toBe(false);
      expect(v.playbackRate).toBe(0);
      vi.advanceTimersByTime(119);
      expect(v.seeks).toBe(seeks);
      expect(v.playbackRate).toBe(0);
      vi.advanceTimersByTime(2);
      expect(v.playbackRate).toBe(1);
      expect(v.seeks).toBe(seeks);
    } finally {
      stop();
    }
  });

  // goearly (a24-bgblack-crossfade303.md): on CI's Mac a page busy at Go set its cued picture's rate 22-138 ms late, its
  // Go check waiting behind the task in hand. A visible page's cue Go is checked 25 ms early too, and that check holds
  // the page until Go and starts it there: nothing begun in those last 25 ms comes before the start.
  it("starts a visible page's cued Go in a check asked 25 ms early, held to the moment", () => {
    const tasks: { run: () => void; options: { delay: number; priority: string; signal: AbortSignal } }[] =
      [];
    vi.stubGlobal('scheduler', {
      postTask: (run: () => void, options: { delay: number; priority: string; signal: AbortSignal }) => {
        tasks.push({ run, options });
        return Promise.resolve();
      },
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    const v = new FakeMedia(8);
    const timing = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      const at = Date.now() + 120;
      timing.seek = { at, toMs: 1000, paused: false };
      stop.resync();
      const early = tasks.find((task) => task.options.delay === 95);
      expect(early, 'a check asked 25 ms before Go').toBeDefined();
      expect(early?.options.priority).toBe('user-blocking');
      vi.advanceTimersByTime(95);
      expect(v.playbackRate, 'not before Go').toBe(0);
      // The page's clock runs on while that check holds the page (a ms at each look, here).
      const look = () => {
        vi.setSystemTime(Date.now() + 1);
        return Date.now();
      };
      vi.spyOn(GO_HOLD_PAGE, 'now').mockImplementation(look);
      vi.spyOn(GO_HOLD_PAGE, 'realNow').mockImplementation(look);
      early?.run();
      expect(Date.now() - at, 'held to Go').toBeGreaterThanOrEqual(0);
      expect(Date.now() - at, 'and no longer').toBeLessThanOrEqual(1);
      expect(v.playbackRate, 'started at Go, in that check').toBe(1);
    } finally {
      vi.restoreAllMocks();
      // The same Go moment comes again in the next test (each begins at the same set time): never left marked as held.
      GO_HOLD_PAGE.lastGo = null;
      stop();
    }
  });

  // a24-review-goearly MUST-1: only a cue's Go is checked early. LIVE's ordinary later start (a time-bar start, asked to
  // go first but no cue: prioritizeScheduledStart alone) keeps its one check at its moment, even on a visible page.
  it("asks a visible page's later start that is no cue's Go (LIVE's own, put first) for its one check at its moment, none early", () => {
    const tasks: { run: () => void; options: { delay: number; priority: string; signal: AbortSignal } }[] =
      [];
    vi.stubGlobal('scheduler', {
      postTask: (run: () => void, options: { delay: number; priority: string; signal: AbortSignal }) => {
        tasks.push({ run, options });
        return Promise.resolve();
      },
    });
    vi.stubGlobal('document', { visibilityState: 'visible' });
    const v = new FakeMedia(8);
    const timing = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'later',
      startedAt: Date.now(),
      prioritizeScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      timing.seek = { at: Date.now() + 120, toMs: 1000, paused: false };
      stop.resync();
      expect(tasks, 'one check, at its moment').toHaveLength(1);
      expect(tasks[0]?.options.delay).toBe(120);
      expect(tasks[0]?.options.priority).toBe('user-blocking');
      expect(GO_HOLD_PAGE.lastGo, 'never held').toBeNull();
    } finally {
      stop();
    }
  });

  it("starts a cued decoder at its own speed when the page's check for Go comes late, and brings it into step after", () => {
    // a22-cue CI runs 113329-24953 and 144129-21154: a cued start whose first rate was 1.024-1.033 (its check 12-16 ms
    // after Go, behind by more than the 12 ms in step) began its clock 13-32 ms after that rate (median 24: Chromium's
    // time-stretch fills first) and the hall and LIVE started up to 43 ms after Go; at a first rate of 1, 2 ms (44 starts).
    const v = new FakeMedia(8);
    const timing: { loop: boolean; seek: PlaybackSeek } = {
      loop: false,
      seek: { at: Date.now(), toMs: 1000, paused: true },
    };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      const at = Date.now() + 120;
      timing.seek = { at, toMs: 1000 };
      stop.resync();
      expect(v.playbackRate).toBe(0);
      vi.advanceTimersByTime(110);
      // The page is busy: its check for Go, due 10 ms on, runs 16 ms after Go.
      vi.setSystemTime(Date.now() + 16);
      vi.advanceTimersByTime(10);
      expect(Date.now() - at).toBe(16);
      expect(v.playbackRate, 'the cued start at its own speed').toBe(1);
      // Playing, it is brought into step by speed at its next check, as every picture is.
      vi.advanceTimersByTime(250);
      expect(v.playbackRate).toBeGreaterThan(1);
    } finally {
      stop();
    }
  });

  /** A stand-in element that notes each play(): when, and at what rate. */
  const notingPlays = (v: FakeMedia) => {
    const plays: { at: number; rate: number }[] = [];
    const play = v.play.bind(v);
    v.play = () => {
      plays.push({ at: Date.now(), rate: v.playbackRate });
      return play();
    };
    return plays;
  };

  it('keeps a cue held over half a minute awake: woken at least every 10 s at rate 0, its frame never moved, its rate back for Go', () => {
    // a24-cue306 (video-cue-crossfade.spec.ts:306 on CI's Mac): Chromium lets go of a paused player's decoder once it
    // has been idle 15 s (looked at every 5 s), unless its video fills most of its page. LIVE's preview does not, nor
    // does the sound window's audio, so Go had to rebuild them inside its 120 ms lead (LIVE 55-207 ms late). A play and
    // a pause in one task, at rate 0, tells Chromium it is not idle; nothing moves or sounds.
    const v = new FakeMedia(8);
    const plays = notingPlays(v);
    const heldFrom = Date.now();
    const timing: { loop: boolean; seek: PlaybackSeek } = {
      loop: false,
      seek: { at: Date.now(), toMs: 1000, paused: true },
    };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(20);
      const seeks = v.seeks;
      const moved: number[] = [];
      for (let ms = 0; ms < 35_000; ms++) {
        vi.advanceTimersByTime(1);
        // After every task: paused, on its trimmed frame.
        if (!v.paused || v.currentTime !== 1) moved.push(Date.now() - heldFrom);
      }
      expect(moved, 'never playing or moved at the end of a task while it is held').toEqual([]);
      const woken = plays.map((p) => p.at);
      const times = [heldFrom, ...woken, Date.now()];
      const gaps = times.slice(1).map((t, i) => t - (times[i] ?? t));
      expect(woken.length, 'woken while it is held').toBeGreaterThanOrEqual(3);
      expect(Math.max(...gaps), 'never 10 s without a wake').toBeLessThanOrEqual(10_000);
      expect(
        plays.every((p) => p.rate === 0),
        'each wake plays at rate 0',
      ).toBe(true);
      expect(v.seeks, 'no seek while it is held').toBe(seeks);
      expect(v.playbackRate, 'its own rate again, as Go expects it').toBe(1);
      // Go, as for a cue held a moment: its lead warms it at rate 0, and at Go only its rate changes.
      const at = Date.now() + 120;
      timing.seek = { at, toMs: 1000 };
      stop.resync();
      expect(v.paused).toBe(false);
      expect(v.playbackRate).toBe(0);
      vi.advanceTimersByTime(119);
      expect(v.currentTime, 'no motion before Go').toBe(1);
      vi.advanceTimersByTime(2);
      expect(v.playbackRate).toBe(1);
      expect(v.currentTime).toBeCloseTo(1.001, 3);
      expect(v.seeks).toBe(seeks);
    } finally {
      stop();
    }
  });

  it("takes a held cue's wakes for no start: one whose Go comes late and whose sound starts late is aimed again after a long hold, as after a short one", () => {
    // Its start is measured from its 'playing' (Sessions 31-36). A wake's comes with the element paused again: were it
    // taken as the start, the real one after Go would go unmeasured and 0.2 s late be left to 2% a second.
    const seeksAfterGo = (holdMs: number) => {
      const v = new FakeMedia(8, { startLate: 200 });
      const timing: { loop: boolean; seek: PlaybackSeek } = {
        loop: false,
        seek: { at: Date.now(), toMs: 1000, paused: true },
      };
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'cued',
        startedAt: Date.now(),
        prepareScheduledStart: true,
        audible: true,
        limits: SOUND_LIMITS,
        timing: () => timing,
      });
      try {
        vi.advanceTimersByTime(holdMs);
        // This page hears of Go 40 ms after it: no lead, it plays from where it is held.
        timing.seek = { at: Date.now() - 40, toMs: 1000 };
        stop.resync();
        const seeks = v.seeks;
        vi.advanceTimersByTime(1000);
        return v.seeks - seeks;
      } finally {
        stop();
      }
    };
    const short = seeksAfterGo(1000);
    expect(short, 'a start 0.2 s late is aimed again').toBeGreaterThan(0);
    expect(seeksAfterGo(35_000), 'after a long hold, the same').toBe(short);
  });

  it('wakes only a cue held before its Go: not a played cue the time bar paused, nor any other paused file', () => {
    // A file that is no cue, paused half a minute.
    const other = new FakeMedia(60);
    const otherPlays = notingPlays(other);
    const paused = { loop: false, seek: { at: Date.now(), toMs: 1000, paused: true } };
    const stopOther = startPlayback(other as unknown as HTMLMediaElement, {
      mediaId: 'other',
      startedAt: Date.now(),
      timing: () => paused,
    });
    try {
      vi.advanceTimersByTime(35_000);
      expect(otherPlays).toEqual([]);
    } finally {
      stopOther();
    }
    // A cue that went at its Go, then paused by the time bar half a minute.
    const v = new FakeMedia(60);
    const plays = notingPlays(v);
    const timing: { loop: boolean; seek: PlaybackSeek } = {
      loop: false,
      seek: { at: Date.now(), toMs: 1000, paused: true },
    };
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'cued',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      vi.advanceTimersByTime(1000);
      timing.seek = { at: Date.now(), toMs: 1000 };
      stop.resync();
      vi.advanceTimersByTime(1000);
      expect(v.paused).toBe(false);
      timing.seek = { at: Date.now(), toMs: 2000, paused: true };
      stop.resync();
      const before = plays.length;
      vi.advanceTimersByTime(35_000);
      expect(plays.length - before, 'not woken while the time bar holds it').toBe(0);
      expect(v.paused).toBe(true);
    } finally {
      stop();
    }
  });

  it('uses an already decoded frame immediately only when the caller opts in', () => {
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
    for (const reuseLoadedSource of [true, false]) {
      const v = new FakeMedia(6);
      v.src = mediaUrl('clip');
      vi.advanceTimersByTime(10);
      expect(v.paused).toBe(true);
      const onFrame = vi.fn();
      const options = { mediaId: 'clip', startedAt: Date.now(), reuseLoadedSource, onFrame };
      const stop = startPlayback(v as unknown as HTMLMediaElement, options);
      try {
        expect(v.sourceAssignments).toBe(reuseLoadedSource ? 1 : 2);
        expect(onFrame).toHaveBeenCalledTimes(reuseLoadedSource ? 1 : 0);
        expect(v.paused).toBe(!reuseLoadedSource);
      } finally {
        stop();
      }
    }
  });

  it('opted in, plays a file already decoded at the frame its clock starts it from, from there at once: no seek (C3, Session 58)', () => {
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
    // A deck slide's first clip loaded ahead where a click on its row starts it (0.4 s in, past the deck's own
    // transition), its frame decoded; the slide comes up on time, or a moment late (30 ms).
    for (const lateMs of [0, 30]) {
      const v = new FakeMedia(6);
      v.src = mediaUrl('clip');
      vi.advanceTimersByTime(10);
      v.currentTime = 0.4;
      vi.advanceTimersByTime(10);
      const seeksBefore = v.seeks;
      const onFrame = vi.fn();
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'clip',
        startedAt: Date.now() - 400 - lateMs,
        reuseLoadedSource: true,
        onFrame,
      });
      try {
        expect(v.seeks, `${String(lateMs)} ms late: seeks`).toBe(seeksBefore);
        expect(onFrame, `${String(lateMs)} ms late: its frame at once`).toHaveBeenCalledTimes(1);
        expect(v.paused).toBe(false);
        expect(v.currentTime).toBeCloseTo(0.4, 3);
      } finally {
        stop();
      }
    }
  });

  it('opted in, takes a file still loading as it comes, and loads afresh another file or one that failed', () => {
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
    const options = (onFrame = vi.fn()) => ({
      mediaId: 'clip',
      startedAt: Date.now(),
      reuseLoadedSource: true,
      onFrame,
    });
    // Next pressed before the next click's clip had loaded: no second load; its first frame as it comes, then it plays.
    const loading = new FakeMedia(6);
    loading.src = mediaUrl('clip');
    const onFrame = vi.fn();
    const stopLoading = startPlayback(loading as unknown as HTMLMediaElement, options(onFrame));
    try {
      expect(loading.sourceAssignments).toBe(1);
      expect(onFrame).not.toHaveBeenCalled();
      vi.advanceTimersByTime(10);
      expect(onFrame).toHaveBeenCalledTimes(1);
      expect(loading.paused).toBe(false);
      expect(loading.sourceAssignments).toBe(1);
    } finally {
      stopLoading();
    }
    // Another file in the element, or this one failed: loaded again, as without the option.
    const other = new FakeMedia(6);
    other.src = mediaUrl('another clip');
    const failed = Object.assign(new FakeMedia(6), { error: { code: 4 } });
    failed.src = mediaUrl('clip');
    vi.advanceTimersByTime(10);
    for (const v of [other, failed]) {
      const stop = startPlayback(v as unknown as HTMLMediaElement, options());
      try {
        expect(v.sourceAssignments).toBe(2);
      } finally {
        stop();
      }
    }
  });

  it('stops within a frame of its end point, between the checks', () => {
    // 2.137 s falls between two quarter-second checks: the next one would come 0.11 s past it.
    const v = new FakeMedia(6);
    const stop = play(v, { clip: { startMs: 0, endMs: 2137 } });
    const furthest = runFor(v, 3000);
    expect(furthest).toBeLessThanOrEqual(2.137 + 2 * FRAME);
    expect(v.paused).toBe(true);
    expect(Math.abs(v.currentTime - 2.137)).toBeLessThanOrEqual(FRAME);
    stop();
  });

  it('holds there while the clock catches up, and plays again after a jump back', () => {
    const v = new FakeMedia(6);
    const timing: { clip: PlaybackClip; seek?: PlaybackSeek } = { clip: { startMs: 0, endMs: 1630 } };
    const stop = play(v, timing);
    expect(runFor(v, 2500)).toBeLessThanOrEqual(1.63 + 2 * FRAME);
    expect(v.paused).toBe(true);
    // A jump to a marker at 1.0 s: it plays from there and stops at the end point again.
    timing.seek = { at: Date.now(), toMs: 1000 };
    stop.resync();
    runFor(v, 300);
    expect(v.paused).toBe(false);
    expect(v.currentTime).toBeGreaterThan(1.0);
    expect(v.currentTime).toBeLessThan(1.5);
    expect(runFor(v, 1500)).toBeLessThanOrEqual(1.63 + 2 * FRAME);
    expect(v.paused).toBe(true);
    expect(Math.abs(v.currentTime - 1.63)).toBeLessThanOrEqual(FRAME);
    stop();
  });

  it('held at its end point, a sound or a picture sent a little way back plays that last stretch, in step', () => {
    // Session 51: a marker 0.3 s before its end point. Short of the 0.5 s that makes a sound jump, it was taken for
    // one that got to its end point a moment before the clock, and held there: silent while the clock played on.
    // Session 52: a screen's picture too, 0.2 s back (short of its quarter of a second), held frozen meanwhile.
    for (const [what, limits, backMs] of [
      ['a sound', SOUND_LIMITS, 300],
      ['a picture', undefined, 200],
    ] as const) {
      const v = new FakeMedia(30);
      const timing: { clip: PlaybackClip; seek?: PlaybackSeek } = { clip: { startMs: 0, endMs: 10_000 } };
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'clip',
        startedAt: Date.now(),
        audible: limits !== undefined,
        ...(limits ? { limits } : {}),
        timing: () => ({ loop: false, ...timing }),
      });
      runFor(v, 11_000);
      expect(v.paused, `${what}: held at its end point`).toBe(true);
      const back = { at: Date.now(), toMs: 10_000 - backMs };
      timing.seek = back;
      stop.resync();
      runFor(v, 150);
      const off = v.currentTime - (back.toMs + Date.now() - back.at) / 1000;
      expect(v.paused, `${what}: playing its last ${String(backMs / 1000)} s`).toBe(false);
      expect(Math.abs(off), `${what}: ${off.toFixed(3)} s off the clock`).toBeLessThan(2 / 30);
      // And held at its end point again.
      runFor(v, 500);
      expect(v.paused, what).toBe(true);
      expect(Math.abs(v.currentTime - 10), what).toBeLessThanOrEqual(FRAME);
      stop();
    }
  });

  it('starts held when it joins after the end point', () => {
    const v = new FakeMedia(6);
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'clip',
      startedAt: Date.now() - 4000,
      timing: () => ({ loop: false, clip: { startMs: 0, endMs: 1500 } }),
    });
    expect(runFor(v, 600)).toBeLessThanOrEqual(1.5 + FRAME);
    expect(v.paused).toBe(true);
    expect(Math.abs(v.currentTime - 1.5)).toBeLessThanOrEqual(FRAME);
    stop();
  });

  it('goes straight to its own end when a jump takes it there, holds it, and plays again from a jump back', () => {
    // Session 50: Forward 15 s within the last 15 s of a 30 s sound, 2 s in; then Back 15 s from the end.
    for (const limits of [undefined, SOUND_LIMITS]) {
      const v = new FakeMedia(30);
      const timing: { seek?: PlaybackSeek } = {};
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'once',
        startedAt: Date.now(),
        audible: limits !== undefined,
        ...(limits ? { limits } : {}),
        timing: () => ({ loop: false, ...timing }),
      });
      runFor(v, 2000);
      timing.seek = { at: Date.now(), toMs: 30_000 };
      stop.resync();
      runFor(v, 300);
      expect(Math.abs(v.currentTime - 30), 'at its end at once, not playing on to it').toBeLessThanOrEqual(
        FRAME,
      );
      expect(runFor(v, 2000)).toBeLessThanOrEqual(30);
      expect(Math.abs(v.currentTime - 30)).toBeLessThanOrEqual(FRAME);
      timing.seek = { at: Date.now(), toMs: 15_000 };
      stop.resync();
      runFor(v, 600);
      expect(v.paused).toBe(false);
      expect(v.currentTime).toBeGreaterThan(15.2);
      expect(v.currentTime).toBeLessThan(16);
      stop();
    }
  });

  it('held at its own end, plays again from a jump back in step from the moment it lands, not a check later', () => {
    // Session 51 (S6-1): held at its own end, a real element is `ended`, and play() there starts it again from
    // the top, so it waited for the next quarter-second check: it froze up to a quarter of a second more, at a
    // different moment on each screen, and then had to catch up.
    for (const limits of [undefined, SOUND_LIMITS])
      for (const how of ['played to its end', 'Forward 15 s to its end'] as const) {
        const what = `${limits ? 'a sound' : 'a picture'}, ${how}`;
        const v = new FakeMedia(20);
        const timing: { seek?: PlaybackSeek } = {};
        const stop = startPlayback(v as unknown as HTMLMediaElement, {
          mediaId: 'once',
          startedAt: Date.now(),
          audible: limits !== undefined,
          ...(limits ? { limits } : {}),
          timing: () => ({ loop: false, ...timing }),
        });
        if (how === 'played to its end') runFor(v, 21_000);
        else {
          runFor(v, 2000);
          timing.seek = { at: Date.now(), toMs: 20_000 };
          stop.resync();
          runFor(v, 1000);
        }
        expect(v.paused && v.ended, `${what}: held there`).toBe(true);
        // Back 15 s: to 0:05, from now. A seek takes 5 ms here; from then on it is where the clock says.
        const back = { at: Date.now(), toMs: 5000 };
        timing.seek = back;
        stop.resync();
        vi.advanceTimersByTime(10);
        let furthest = 0;
        for (let i = 0; i < 1500; i++) {
          vi.advanceTimersByTime(1);
          const clock = (back.toMs + Date.now() - back.at) / 1000;
          furthest = Math.max(furthest, Math.abs(v.currentTime - clock));
        }
        expect(furthest, `${what}: furthest from the clock after Back (s)`).toBeLessThan(1 / 30);
        expect(v.paused, what).toBe(false);
        stop();
      }
  });
});

describe('a file that does not say how long it is (a recording cut off, or made by a browser)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  /** Chromium says Infinity for it until it has played to its end once. */
  const unsaid = (length: number): FakeMedia => {
    const v = new FakeMedia(length);
    v.addEventListener('loadedmetadata', () => {
      v.duration = Infinity;
    });
    return v;
  };
  for (const audible of [false, true])
    it(`plays from its start, never sent back there (${audible ? 'its sound' : 'its picture'})`, () => {
      for (const loop of [false, true]) {
        const v = unsaid(60);
        const stop = startPlayback(v as unknown as HTMLMediaElement, {
          mediaId: 'placeholder',
          startedAt: Date.now(),
          audible,
          limits: audible ? SOUND_LIMITS : PICTURE_LIMITS,
          timing: () => ({ loop }),
        });
        vi.advanceTimersByTime(5000);
        expect(v.currentTime).toBeGreaterThan(4.9);
        expect(v.seeks).toBe(0);
        stop();
      }
    });
  it('waits where it is told to wait, and plays once it is played', () => {
    const v = unsaid(60);
    let seek: PlaybackSeek | undefined = { at: 0, toMs: 0, paused: true };
    const play = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'placeholder',
      startedAt: Date.now(),
      timing: () => ({ loop: false, seek }),
    });
    vi.advanceTimersByTime(2000);
    expect(v.currentTime).toBe(0);
    seek = { at: Date.now(), toMs: 0 };
    play.resync();
    vi.advanceTimersByTime(2000);
    expect(v.currentTime).toBeGreaterThan(1.9);
    play();
  });
});

describe('a file that loops, and a sound that starts late', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** How far it is from where the clock says (seconds, + ahead), a loop's end and start being near. */
  const offset = (v: FakeMedia, startedAt: number, length: number, loop: boolean) =>
    playbackOffset(
      v.currentTime,
      loop ? ((Date.now() - startedAt) / 1000) % length : (Date.now() - startedAt) / 1000,
      length,
      loop,
    );

  it('a looping sound goes round in step each time: by a jump aimed from the clock, not its own loop, which comes round late', () => {
    // A 2 s file whose element's own loop comes round 0.25 s late (a sound, on a Mac: 0.2 to 0.3 s).
    const v = new FakeMedia(2, { restart: 0.25 });
    v.loop = true;
    const startedAt = Date.now();
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'loop',
      startedAt,
      audible: true,
      limits: SOUND_LIMITS,
      timing: () => ({ loop: true }),
    });
    runFor(v, 1000);
    // Half a second after each of three times round: within two frames of the clock.
    const seen: number[] = [];
    for (let turn = 0; turn < 3; turn++) {
      runFor(v, 2000);
      seen.push(offset(v, startedAt, 2, true));
    }
    expect(
      seen.every((o) => Math.abs(o) < 2 / 30),
      `offsets after each loop: ${seen.map((o) => o.toFixed(3)).join(' ')}`,
    ).toBe(true);
    stop();
  });

  it('a loop that lands off is aimed again, whatever the landings before it used up', () => {
    // A 2 s sound already 0.5 s in: its first landing and the two aimed again after it all land 0.2 s ahead,
    // and the loop comes round before the last of them is measured; that loop's landing is 0.2 s ahead too.
    const v = new FakeMedia(2, { landOff: [0.2, 0.2, 0.2, 0.2] });
    v.loop = true;
    const startedAt = Date.now() - 500;
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'lands-off',
      startedAt,
      audible: true,
      limits: SOUND_LIMITS,
      timing: () => ({ loop: true }),
    });
    runFor(v, 2600);
    // About 1.3 s after it went round: in step, not left 0.2 s off to come back at 2% a second.
    const off = offset(v, startedAt, 2, true);
    expect(Math.abs(off), `${off.toFixed(3)} s off the clock after the loop`).toBeLessThan(2 / 30);
    stop();
  });

  it('a sound that starts 0.3 s late is in step within a second, not left to catch up at 2% a second', () => {
    const v = new FakeMedia(30, { startLate: 300 });
    const startedAt = Date.now();
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'late',
      startedAt,
      audible: true,
      limits: SOUND_LIMITS,
      timing: () => ({ loop: false }),
    });
    runFor(v, 1500);
    const off = offset(v, startedAt, 30, false);
    expect(Math.abs(off), `${off.toFixed(3)} s off the clock`).toBeLessThan(2 / 30);
    stop();
  });

  it('a sound that starts 0.3 s late, its seeks taking 0.1 s, is aimed again into step: not as far ahead as its first jump landed behind', () => {
    // Session 52: the first jump that put it right, aimed by nothing learned yet, landed a seek's time behind, and
    // that time was learned twice, as the seek's own and as how far off it then played: aimed again, it landed as
    // far ahead, with both its re-aims used, and was left to come back at 2% a second (0.09 s took 4.5 s).
    const v = new FakeMedia(30, { startLate: 300, seekMs: 100 });
    const startedAt = Date.now();
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'late-slow-seeks',
      startedAt,
      audible: true,
      limits: SOUND_LIMITS,
      timing: () => ({ loop: false }),
    });
    runFor(v, 1500);
    const off = offset(v, startedAt, 30, false);
    expect(Math.abs(off), `${off.toFixed(3)} s off the clock`).toBeLessThan(2 / 30);
    stop();
  });

  it('a loop to the file’s own end whose turn round comes late plays on from its start at once, not a check later', () => {
    // Session 51: with start and end points the element's own loop is off, so a turn round held up past the
    // file's own end (a busy moment) found it stopped there, and its jump left it paused until the next check:
    // up to a quarter of a second frozen, and silent in the audio player.
    for (const limits of [undefined, SOUND_LIMITS]) {
      const what = limits ? 'a sound' : 'a picture';
      const v = new FakeMedia(4);
      v.loop = true;
      const startedAt = Date.now();
      const clip = { startMs: 1000, endMs: null };
      const stop = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'loop-to-its-end',
        startedAt,
        audible: limits !== undefined,
        ...(limits ? { limits } : {}),
        timing: () => ({ loop: true, clip }),
      });
      // A moment before the file's own end (0:04), its turn round waiting.
      for (let i = 0; i < 10_000 && v.currentTime < 3.98; i++) vi.advanceTimersByTime(1);
      // Busy for 40 ms: the turn round comes once the file has stopped at its end.
      vi.setSystemTime(Date.now() + 40);
      vi.advanceTimersByTime(30);
      let furthest = 0;
      for (let i = 0; i < 400; i++) {
        vi.advanceTimersByTime(1);
        const clock = playbackPosition({ startedAt, loop: true, clip }, 4, Date.now());
        furthest = Math.max(furthest, Math.abs(playbackOffset(v.currentTime, clock, 3, true)));
      }
      expect(furthest, `${what}: furthest from the clock after its turn round (s)`).toBeLessThan(1 / 30);
      expect(v.paused, what).toBe(false);
      stop();
    }
  });
});

describe('a sound or a picture the engine sends somewhere new: a skip or a jump to a marker (Sessions 51 and 52)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** In step: within two frames (at 30 a second) of the clock. */
  const IN_STEP = 2 / 30;

  /**
   * The audio player's sound, and a screen's picture (Session 52: it was left as it was, after a quick skip up to
   * 0.45 s ahead for a moment, or a seek's time behind, easing back). `shortMs`: a jump less far than the one that
   * makes it jump (half a second for a sound, a quarter for a picture).
   */
  const KINDS = [
    { what: 'a sound', audible: true, limits: SOUND_LIMITS, shortMs: 300 },
    { what: 'a picture', audible: false, limits: PICTURE_LIMITS, shortMs: 200 },
  ] as const;
  type Kind = (typeof KINDS)[number];

  /** A 40 s file played once, which the engine sends somewhere new as a skip or a jump to a marker does. */
  const played = (v: FakeMedia, kind: Kind) => {
    const timing: { seek?: PlaybackSeek } = {};
    const startedAt = Date.now();
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'skipped',
      startedAt,
      audible: kind.audible,
      limits: kind.limits,
      timing: () => ({ loop: false, ...timing }),
    });
    /** Where the clock says it is (ms into it). */
    const clockMs = () => playbackPosition({ startedAt, loop: false, ...timing }, 40, Date.now()) * 1000;
    return {
      stop: playback,
      clockMs,
      /** How far it is from the clock (seconds, + ahead). */
      offset: () => v.currentTime - clockMs() / 1000,
      /**
       * The engine sends it to `toMs` from now, and its window checks it at once (as audio/main.ts does for a
       * sound, and BackgroundMedia.tsx for a screen's video).
       */
      jumpTo: (toMs: number) => {
        timing.seek = { at: Date.now(), toMs };
        playback.resync();
      },
    };
  };

  it('a skip pressed a moment after the last one landed lands in step, not 0.4 s ahead (the skips spec on Windows)', () => {
    // Its seeks take 0.1 s to land. Pressed as quickly as CI pressed them, each skip came before the last landing
    // was measured (300 ms after it), which was then measured from the new place: 15 or 30 s off, a lead learned
    // from that reached its 0.5 s cap, and the next jump landed 0.4 s ahead, a sound eased back at 2% a second
    // (Session 51), a picture aimed again at its next check (Session 52).
    for (const kind of KINDS) {
      const v = new FakeMedia(40, { seekMs: 100 });
      const s = played(v, kind);
      runFor(v, 2000);
      // Back 15 s to the start, a jump to 0:30 (a marker's; Last 10 s's before alpha.21), Back 15 s and Forward 15 s,
      // as far apart as CI's trace has them (ms).
      const skips: [string, (ms: number) => number, number][] = [
        ['Back 15 s', (ms) => Math.max(0, ms - 15_000), 472],
        ['a jump to 0:30', () => 30_000, 888],
        ['Back 15 s', (ms) => Math.max(0, ms - 15_000), 464],
        ['Forward 15 s', (ms) => ms + 15_000, 1500],
      ];
      const landed: number[] = [];
      const seen: string[] = [];
      for (const [name, to, apart] of skips) {
        s.jumpTo(to(s.clockMs()));
        // Landed, and not yet measured or aimed again.
        runFor(v, 250);
        const off = s.offset();
        landed.push(off);
        seen.push(`${name} ${off.toFixed(3)}`);
        runFor(v, apart - 250);
      }
      // The first, aimed by nothing learned yet, lands a seek's time behind; each after it lands in step.
      expect(
        landed.slice(1).every((o) => Math.abs(o) < IN_STEP),
        `${kind.what}: offsets as each landed: ${seen.join(', ')}`,
      ).toBe(true);
      const off = s.offset();
      expect(
        Math.abs(off),
        `${kind.what}: ${off.toFixed(3)} s off the clock 1.5 s after Forward 15 s`,
      ).toBeLessThan(IN_STEP);
      s.stop();
    }
  });

  it('a skip that lands off is aimed again, whatever the landings before it used up', () => {
    // Every landing until the fifth is 0.2 s ahead of where it was aimed: a jump to a marker at 0:20 and the two
    // aimed again after it (as many as there are in a row), then Back 15 s, pressed before the last of those was
    // measured. Its own landing, 0.2 s off too, is aimed again, not left to come back at 2% a second (a sound) or
    // 5% (a picture, Session 52).
    for (const kind of KINDS) {
      const v = new FakeMedia(40, { landOff: [0.2, 0.2, 0.2, 0.2] });
      const s = played(v, kind);
      runFor(v, 2000);
      s.jumpTo(20_000);
      runFor(v, 1100);
      s.jumpTo(s.clockMs() - 15_000);
      runFor(v, 1500);
      const off = s.offset();
      expect(
        Math.abs(off),
        `${kind.what}: ${off.toFixed(3)} s off the clock 1.5 s after Back 15 s`,
      ).toBeLessThan(IN_STEP);
      s.stop();
    }
  });

  it('a skip pressed again while its seek is still landing lands in step: that landing is not measured', () => {
    // Its seeks take 0.1 s to land, which a skip a while before has taught it. Forward 15 s pressed twice, 50 ms
    // apart: the first one's seek lands after the second press, aimed at the place before it. Measured from the
    // new place, 15 s off, it taught a lead at its 0.5 s cap, and the second jump landed 0.4 s ahead.
    for (const kind of KINDS) {
      const v = new FakeMedia(40, { seekMs: 100 });
      const s = played(v, kind);
      runFor(v, 2000);
      s.jumpTo(0);
      runFor(v, 2000);
      s.jumpTo(s.clockMs() + 15_000);
      runFor(v, 50);
      s.jumpTo(s.clockMs() + 15_000);
      // Both seeks landed (the second made at the next check), and not yet measured or aimed again.
      runFor(v, 400);
      const off = s.offset();
      expect(Math.abs(off), `${kind.what}: ${off.toFixed(3)} s off the clock as it landed`).toBeLessThan(
        IN_STEP,
      );
      s.stop();
    }
  });

  for (const kind of KINDS) {
    for (const [direction, jumpMs] of [
      ['Back', -15_000],
      ['Forward', 15_000],
    ] as const) {
      it(`${kind.what}: pending ${direction} 15 s starts as the previous seek lands, without an interval wait or a source reload`, () => {
        const v = new FakeMedia(40, { seekMs: 100 });
        const s = played(v, kind);
        try {
          runFor(v, 2000);
          // As in the existing overlapping-skip control, a prior jump teaches its 100 ms landing.
          s.jumpTo(0);
          runFor(v, 2000);
          const before = v.seeks;
          s.jumpTo(s.clockMs() + 15_000);
          expect(v.seeks, 'the first Forward 15 s started').toBe(before + 1);
          runFor(v, 50);
          s.jumpTo(s.clockMs() + jumpMs);
          expect(v.seeks, 'no currentTime write while the first seek is still landing').toBe(before + 1);
          runFor(v, 49);
          expect(v.seeking, 'the first seek has not landed').toBe(true);
          expect(v.seeks, 'the pending jump has not interrupted its landing').toBe(before + 1);
          // The existing FakeMedia dispatches seeked here. The next 250 ms check is still 150 ms away.
          runFor(v, 1);
          expect(v.seeks, 'the latest pending jump began in the landing event').toBe(before + 2);
          expect(v.seeking, 'the pending jump is now landing').toBe(true);
          runFor(v, 100);
          expect(v.seeking, 'its own landing completed').toBe(false);
          expect(v.seeks, 'its own seeked event did not start another seek').toBe(before + 2);
          expect(
            Math.abs(s.offset()),
            'the latest requested position, in the original sync margin',
          ).toBeLessThan(IN_STEP);
          runFor(v, 300);
          expect(v.seeks, 'no repeated seek after that landing').toBe(before + 2);
          expect(Math.abs(s.offset()), 'still in step').toBeLessThan(IN_STEP);
          expect(v.sourceAssignments, 'the same loaded player').toBe(1);
        } finally {
          s.stop();
        }
      });
    }
  }

  for (const mode of [
    { what: 'a paused sound', kind: KINDS[0], loop: false, toMs: 5000, paused: true },
    { what: 'a picture sent to its file end', kind: KINDS[1], loop: false, toMs: 40_000 },
    {
      what: 'a picture sent to its clip end',
      kind: KINDS[1],
      loop: false,
      clip: { startMs: 1000, endMs: 25_000 },
      toMs: 25_000,
    },
    {
      what: 'a clipped loop sent across its end',
      kind: KINDS[1],
      loop: true,
      clip: { startMs: 0, endMs: 30_000 },
      toMs: 29_975,
    },
  ]) {
    it(`${mode.what}: a pending move takes its ordinary pause, end or loop branch when the earlier seek lands`, () => {
      const v = new FakeMedia(40, { seekMs: 100 });
      const startedAt = Date.now();
      const timing: { loop: boolean; clip?: PlaybackClip; seek?: PlaybackSeek } = {
        loop: mode.loop,
        ...('clip' in mode ? { clip: mode.clip } : {}),
      };
      const playback = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'pending-bounds',
        startedAt,
        audible: mode.kind.audible,
        limits: mode.kind.limits,
        timing: () => timing,
      });
      try {
        runFor(v, 2000);
        timing.seek = { at: Date.now(), toMs: 20_000 };
        playback.resync();
        const first = v.seeks;
        runFor(v, 50);
        timing.seek = {
          at: Date.now(),
          toMs: mode.toMs,
          ...('paused' in mode ? { paused: mode.paused } : {}),
        };
        playback.resync();
        expect(v.seeks, 'no interruption while seeking').toBe(first);
        runFor(v, 50);
        expect(v.seeks, 'one move from the landing event').toBe(first + 1);
        const at = playbackPosition({ startedAt, ...timing }, 40, Date.now());
        expect(v.currentTime, 'the ordinary bound or wrapped target').toBeCloseTo(at, 5);
        expect(v.paused, 'paused at an end or explicit pause, playing through a loop').toBe(!mode.loop);
        runFor(v, 100);
        expect(v.seeks, 'no repeat from that move’s own landing').toBe(first + 1);
        if (!mode.loop) {
          runFor(v, 1000);
          expect(v.paused, 'held there afterwards').toBe(true);
          expect(v.currentTime, 'still at the same bound').toBeCloseTo(mode.toMs / 1000, 5);
          expect(v.seeks, 'no extra hold seek').toBe(first + 1);
        } else {
          runFor(v, 1000);
          const clock = playbackPosition({ startedAt, ...timing }, 40, Date.now());
          expect(Math.abs(playbackOffset(v.currentTime, clock, 30, true)), 'loop still in step').toBeLessThan(
            IN_STEP,
          );
          expect(v.currentTime, 'inside the clip').toBeGreaterThanOrEqual(0);
          expect(v.currentTime, 'before the clip end').toBeLessThan(30);
        }
        expect(v.sourceAssignments, 'no reload').toBe(1);
      } finally {
        playback();
      }
    });
  }

  it('a future cued move pending behind a seek stays at zero rate until its own Go', () => {
    const v = new FakeMedia(40, { seekMs: 100 });
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'pending-cue',
      startedAt: Date.now(),
      prepareScheduledStart: true,
      timing: () => timing,
    });
    try {
      runFor(v, 2000);
      timing.seek = { at: Date.now(), toMs: 20_000 };
      playback.resync();
      const first = v.seeks;
      runFor(v, 50);
      const go = Date.now() + 500;
      timing.seek = { at: go, toMs: 5000 };
      playback.resync();
      expect(v.seeks, 'the previous seek is still landing').toBe(first);
      runFor(v, 50);
      expect(v.seeks, 'the future position is prepared at that landing').toBe(first + 1);
      expect(v.currentTime, 'its held cue frame').toBe(5);
      expect(v.playbackRate, 'warmed without moving').toBe(0);
      runFor(v, 449);
      expect(Date.now(), 'still before the existing Go moment').toBe(go - 1);
      expect(v.currentTime, 'never moved before Go').toBe(5);
      expect(v.playbackRate, 'still held').toBe(0);
      expect(v.seeks, 'its own landing added no seek').toBe(first + 1);
      runFor(v, 2);
      expect(v.playbackRate, 'started at its own speed by the existing Go check').toBe(1);
      expect(
        Math.abs(v.currentTime - (5 + (Date.now() - go) / 1000)),
        'in the original sync margin',
      ).toBeLessThan(IN_STEP);
      expect(v.sourceAssignments).toBe(1);
    } finally {
      playback();
    }
  });

  it('a pending jump cannot use an earlier seeked event after its playback stopped or repeat its first-frame callback', () => {
    const v = new FakeMedia(40, { seekMs: 100 });
    const timing: { loop: boolean; seek?: PlaybackSeek } = { loop: false };
    const onFrame = vi.fn();
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'stopped-pending',
      startedAt: Date.now(),
      timing: () => timing,
      onFrame,
    });
    runFor(v, 2000);
    expect(onFrame).toHaveBeenCalledTimes(1);
    timing.seek = { at: Date.now(), toMs: 20_000 };
    playback.resync();
    const first = v.seeks;
    runFor(v, 50);
    timing.seek = { at: Date.now(), toMs: 5000 };
    playback.resync();
    expect(v.seeks).toBe(first);
    playback();
    // Let the existing FakeMedia's actual in-flight seeked timer fire after listener cleanup.
    runFor(v, 300);
    expect(v.seeks, 'the stopped generation did no more work').toBe(first);
    expect(onFrame, 'first-frame notification stays one-shot').toHaveBeenCalledTimes(1);
    expect(v.getAttribute('src'), 'the old source remains released').toBeNull();
    expect(v.paused).toBe(true);
    expect(v.sourceAssignments).toBe(1);
  });

  it('a jump shorter than the one that makes it jump lands by a jump too, not eased at 2% a second (or 5%)', () => {
    // A jump to a marker 0.3 s before where a sound plays: short of the 0.5 s that makes a sound jump, it was left
    // to come back at 2% a second, 15 s. A picture 0.2 s (short of its quarter of a second, Session 52): 4 s at 5%.
    for (const kind of KINDS) {
      const v = new FakeMedia(40);
      const s = played(v, kind);
      runFor(v, 2000);
      s.jumpTo(s.clockMs() - kind.shortMs);
      runFor(v, 1000);
      const off = s.offset();
      expect(
        Math.abs(off),
        `${kind.what}: ${off.toFixed(3)} s off the clock a second after the jump`,
      ).toBeLessThan(IN_STEP);
      s.stop();
    }
  });

  it('a start point moved while it plays: asked at once, a sound lands there by a jump with its picture', () => {
    // Session 52: a play-once video whose start point moves 0.2 s on while it plays. Every screen asks its picture
    // (BackgroundMedia.tsx, SlideView.tsx), and now the audio player and the stream ask its sound too (soundMoved,
    // audio/sounds.ts): each lands there by a jump. Not asked, the sound stayed 0.2 s behind, easing at 2% a second.
    for (const kind of KINDS) {
      const v = new FakeMedia(40);
      const startedAt = Date.now();
      let clip: PlaybackClip = { startMs: 1000, endMs: null };
      const playback = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'new-points',
        startedAt,
        audible: kind.audible,
        limits: kind.limits,
        timing: () => ({ loop: false, clip }),
      });
      runFor(v, 2000);
      clip = { startMs: 1200, endMs: null };
      playback.resync();
      runFor(v, 1000);
      const off = v.currentTime - playbackPosition({ startedAt, loop: false, clip }, 40, Date.now());
      expect(
        Math.abs(off),
        `${kind.what}: ${off.toFixed(3)} s off the clock a second after its start point moved`,
      ).toBeLessThan(IN_STEP);
      playback();
    }
  });

  it('the first jump, aimed again, lands in step: not as far ahead as it landed behind (Session 52)', () => {
    // Its seeks take 0.1 s to land. Aimed by nothing learned yet, the first jump lands a seek's time behind, and that
    // time was learned twice, as the seek's own and as how far off it then played: aimed again, it landed about as
    // far ahead (0.09 s), and only the third landing was in step.
    for (const kind of KINDS) {
      const v = new FakeMedia(40, { seekMs: 100 });
      const s = played(v, kind);
      runFor(v, 2000);
      // Where each landing puts it, the moment it lands.
      const landings: number[] = [];
      v.addEventListener('seeked', () => landings.push(s.offset()));
      s.jumpTo(20_000);
      runFor(v, 2000);
      const seen = `${kind.what}: offsets as each landed: ${landings.map((o) => o.toFixed(3)).join(' ')}`;
      expect(landings[0], seen).toBeCloseTo(-0.1, 2);
      expect(landings.length, seen).toBeGreaterThan(1);
      expect(
        landings.slice(1).every((o) => Math.abs(o) < IN_STEP),
        seen,
      ).toBe(true);
      s.stop();
    }
  });

  it('asked to check before its first frame (as a screen’s video asks as it mounts), it starts just as it would have', () => {
    // Session 52: what a jump starts afresh (its re-aims, a short jump landed by a jump) is not for a file still
    // loading: its start is aimed by the clock and measured as a start is, on every screen, whenever it mounts
    // (BackgroundMedia.tsx's and SlideView.tsx's videos ask then).
    for (const kind of KINDS) {
      const landings = [false, true].map((asked) => {
        // Joined 2 s in (a screen that opens late): it starts by a seek there, which takes 0.1 s.
        const v = new FakeMedia(40, { seekMs: 100 });
        const startedAt = Date.now();
        const playback = startPlayback(v as unknown as HTMLMediaElement, {
          mediaId: 'joined',
          startedAt: startedAt - 2000,
          audible: kind.audible,
          limits: kind.limits,
          timing: () => ({ loop: false }),
        });
        if (asked) playback.resync();
        // When each seek lands (ms), and where.
        const seen: string[] = [];
        v.addEventListener('seeked', () => {
          seen.push(`${String(Date.now() - startedAt)} ${v.currentTime.toFixed(3)}`);
        });
        runFor(v, 2000);
        playback();
        return seen;
      });
      expect(landings[1], `${kind.what}: its landings, asked and not`).toEqual(landings[0]);
    }
  });

  it('a picture whose seeks land 0.15 s off, either way, stops jumping a moment after a skip: no hunting', () => {
    // Sessions 31–36: CI's Mac, short of time, landed its seeks 0.1 to 0.2 s off either way, and aiming a picture
    // again whenever it drifted made a loop test worse. A skip (Session 52) lands by a jump and may be aimed again
    // twice in a row, as a start and each time round a loop may; past those, it jumps only when it is more than a
    // quarter of a second off, as a picture always does, and is otherwise left to its speed, however far off it is.
    const v = new FakeMedia(40, {
      landOff: Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 0.15 : -0.15)),
    });
    const s = played(v, KINDS[1]);
    runFor(v, 2000);
    const before = v.seeks;
    s.jumpTo(20_000);
    runFor(v, 2000);
    const jumped = v.seeks - before;
    runFor(v, 3000);
    expect(jumped, 'seeks in the 2 s after the skip').toBeLessThanOrEqual(4);
    expect(v.seeks - before - jumped, 'seeks from then on, for 3 s').toBe(0);
    s.stop();
  });
});

describe('the time bar’s Pause and Play, and its moves (Session 54)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** In step: within two frames (at 30 a second) of the clock. */
  const IN_STEP = 2 / 30;

  for (const kind of [
    { what: 'a picture', audible: false, limits: PICTURE_LIMITS, loop: false },
    { what: 'a sound', audible: true, limits: SOUND_LIMITS, loop: false },
    { what: 'a looping picture', audible: false, limits: PICTURE_LIMITS, loop: true },
  ]) {
    it(`${kind.what} paused waits where the pause put it, moved while paused waits at its new point, and played on goes on from there in step`, () => {
      const v = new FakeMedia(12);
      const timing: { seek?: PlaybackSeek } = {};
      const startedAt = Date.now();
      const playback = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'paused',
        startedAt,
        audible: kind.audible,
        limits: kind.limits,
        timing: () => ({ loop: kind.loop, ...timing }),
      });
      const clock = () => playbackPosition({ startedAt, loop: kind.loop, ...timing }, 12, Date.now());
      runFor(v, 3000);
      // Paused 3 s in: held there, frame after frame, however long it waits.
      timing.seek = { at: Date.now(), toMs: 3000, paused: true };
      playback.resync();
      runFor(v, 100);
      expect(v.paused, kind.what).toBe(true);
      expect(Math.abs(v.currentTime - 3), kind.what).toBeLessThanOrEqual(FRAME);
      runFor(v, 15_000);
      expect(v.paused, `${kind.what}: still paused 15 s on, past its end`).toBe(true);
      expect(Math.abs(v.currentTime - 3), kind.what).toBeLessThanOrEqual(FRAME);
      // Moved while paused: it waits at its new point.
      timing.seek = { at: Date.now(), toMs: 7500, paused: true };
      playback.resync();
      runFor(v, 300);
      expect(v.paused, kind.what).toBe(true);
      expect(Math.abs(v.currentTime - 7.5), kind.what).toBeLessThanOrEqual(FRAME);
      // Played on: from there, in step with the clock.
      timing.seek = { at: Date.now(), toMs: 7500 };
      playback.resync();
      runFor(v, 600);
      expect(v.paused, kind.what).toBe(false);
      expect(Math.abs(v.currentTime - clock()), `${kind.what}: off the clock`).toBeLessThan(IN_STEP);
      playback();
    });
  }

  it('a file that joins paused (a screen opened, or put back after a restart) shows where it waits and never plays', () => {
    const v = new FakeMedia(30);
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'joined',
      startedAt: Date.now() - 60_000,
      timing: () => ({ loop: true, seek: { at: Date.now() - 20_000, toMs: 9000, paused: true } }),
    });
    runFor(v, 2000);
    expect(v.paused).toBe(true);
    expect(Math.abs(v.currentTime - 9)).toBeLessThanOrEqual(FRAME);
    stop();
  });
});

describe('a start still to come (Session 54, C2)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-27T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** In step: within two frames (at 30 a second) of the clock. */
  const IN_STEP = 2 / 30;

  for (const kind of [
    {
      what: 'a deck’s video starting 1.4 s after its click',
      audible: false,
      limits: PICTURE_LIMITS,
      seek: true,
    },
    {
      what: 'a deck’s sound starting 1.4 s after its click',
      audible: true,
      limits: SOUND_LIMITS,
      seek: true,
    },
    { what: 'a step’s hold starting as its clip ends', audible: false, limits: PICTURE_LIMITS, seek: false },
  ]) {
    it(`${kind.what} waits at its point until then, then plays from there in step at once`, () => {
      const v = new FakeMedia(8);
      const startsAt = Date.now() + 1400;
      const seek: PlaybackSeek | undefined = kind.seek ? { at: startsAt, toMs: 2000 } : undefined;
      const playback = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'later',
        startedAt: kind.seek ? Date.now() - 5000 : startsAt,
        audible: kind.audible,
        limits: kind.limits,
        timing: () => ({ loop: false, ...(seek ? { seek } : {}) }),
      });
      const from = kind.seek ? 2 : 0;
      // Never ahead of its start meanwhile: it waits there, paused.
      const furthest = runFor(v, 1390);
      expect(furthest, kind.what).toBeLessThanOrEqual(from + FRAME);
      expect(v.paused, kind.what).toBe(true);
      // Just after its start it plays, from its point, in step: not a quarter-second check later.
      runFor(v, 110);
      expect(v.paused, kind.what).toBe(false);
      const clock = () => from + (Date.now() - startsAt) / 1000;
      expect(Math.abs(v.currentTime - clock()), `${kind.what}: off the clock`).toBeLessThan(IN_STEP);
      runFor(v, 1000);
      expect(Math.abs(v.currentTime - clock()), `${kind.what}: off the clock a second on`).toBeLessThan(
        IN_STEP,
      );
      playback();
    });
  }
});

describe('a deck’s video not ready to play at its click (Session 58, deck-show.spec.ts:504)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts the moment it can play, not at the next quarter-second check', () => {
    const v = new FakeMedia(8);
    // Its click 1260 ms on: just after a quarter-second check (they come every 250 ms from its start).
    const startsAt = Date.now() + 1260;
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'not-ready',
      startedAt: Date.now() - 5000,
      audible: false,
      limits: PICTURE_LIMITS,
      timing: () => ({ loop: false, seek: { at: startsAt, toMs: 2000 } }),
    });
    // Loaded ahead, waiting at its point; just before its click its data is not in (readyState below 2).
    runFor(v, 1250);
    expect(v.paused).toBe(true);
    v.readyState = 1;
    // Its click comes while it can't play yet; 10 ms later it says it can.
    runFor(v, 20);
    expect(v.paused).toBe(true);
    v.readyState = 4;
    v.dispatchEvent(new Event('canplay'));
    // It plays at once, in step: not 230 ms later at the next check.
    runFor(v, 15);
    expect(v.paused).toBe(false);
    const clock = 2 + (Date.now() - startsAt) / 1000;
    expect(Math.abs(v.currentTime - clock)).toBeLessThan(2 / 30);
    playback();
  });

  it('a video already able to play at its click starts as it always did', () => {
    const v = new FakeMedia(8);
    const startsAt = Date.now() + 1260;
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'ready',
      startedAt: Date.now() - 5000,
      audible: false,
      limits: PICTURE_LIMITS,
      timing: () => ({ loop: false, seek: { at: startsAt, toMs: 2000 } }),
    });
    runFor(v, 1250);
    expect(v.paused).toBe(true);
    runFor(v, 30);
    expect(v.paused).toBe(false);
    playback();
  });
});

describe('a deck’s first clip whose first frame came in late, caught up on the engine’s time (Session 57, C3’s review M1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-11-13T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** In step: within two frames (at 30 a second) of the clock. */
  const IN_STEP = 2 / 30;
  /** The fastest a late start plays: a tenth faster. */
  const MAX_RATE = 1.1;
  /** A slide's first clip come to by a jump starts past PowerPoint's own transition: 0.4 s in. */
  const FROM_MS = 400;

  /**
   * A slide's first clip come to by a jump, as render/deck/DeckStep.tsx's FirstClip plays it cold: its file in `comesMs`
   * after the slide was shown, held paused at its first usable frame until that frame is in, then played from that
   * frame (painted first, a frame later), saying how late it is.
   */
  function coldFirstClip(lengthS: number, comesMs: number) {
    const v = new FakeMedia(lengthS);
    const shownAt = Date.now();
    const clipAt = shownAt - FROM_MS;
    const timing: { loop: boolean; seek?: PlaybackSeek; catchUp?: PlaybackCatchUp } = {
      loop: false,
      seek: { at: shownAt, toMs: FROM_MS, paused: true },
    };
    vi.advanceTimersByTime(comesMs);
    const first = { at: 0, seeks: 0 };
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'first-clip',
      startedAt: clipAt,
      catchesUp: true,
      timing: () => timing,
      onFrame: () => {
        const at = Date.now();
        first.at = at;
        first.seeks = v.seeks;
        timing.seek = { at, toMs: FROM_MS };
        timing.catchUp = { at, lateMs: at - shownAt, maxRate: MAX_RATE };
        setTimeout(() => void v.play(), 16);
      },
    });
    /** How far it is from where the engine's time has the clip (seconds, + ahead). */
    const off = () => v.currentTime - (Date.now() - clipAt) / 1000;
    return { v, playback, shownAt, first, off };
  }

  it('one whose first frame came 0.44 s late plays from it whole, never faster than 1.1x, on the engine’s time within its length, then at 1x', () => {
    // 6 s long, 5.6 s of it to come from its first usable frame: time enough to make up 0.44 s a tenth faster (4.4 s).
    const { v, playback, shownAt, first, off } = coldFirstClip(6, 420);
    const endsAt = shownAt + 6000 - FROM_MS;
    let fastest = 0;
    let furthestAtEnd = 0;
    while (Date.now() < endsAt - 10) {
      vi.advanceTimersByTime(1);
      if (first.at === 0) continue;
      fastest = Math.max(fastest, v.playbackRate);
      // Its last 0.8 s by the engine's time: on the engine's time.
      if (Date.now() >= endsAt - 800) furthestAtEnd = Math.max(furthestAtEnd, Math.abs(off()));
    }
    expect(first.at - shownAt, 'its first frame came late').toBeGreaterThanOrEqual(420);
    expect(v.seeks, 'nothing skipped after its first frame: no jump').toBe(first.seeks);
    expect(fastest, 'never faster than a tenth').toBeLessThanOrEqual(MAX_RATE);
    expect(
      furthestAtEnd,
      `${furthestAtEnd.toFixed(3)} s off the engine’s time in its last 0.8 s`,
    ).toBeLessThan(IN_STEP);
    expect(v.playbackRate, 'at 1x once on the engine’s time').toBe(1);
    playback();
  });

  it('one too short to make it all up ends only as late as it has not made up: its step’s last frame and hold wait that long', () => {
    // deck-show.spec.ts's stand-in: a 1.5 s clip, 1.1 s of it to come past PowerPoint's transition, 0.45 s late. A
    // tenth faster it makes up 0.1 s, and ends 0.35 s after the engine's time, not 0.45 s.
    expect(catchUpLeftMs(450, 1100, MAX_RATE)).toBeCloseTo(350, 6);
    expect(catchUpLeftMs(440, 5600, MAX_RATE), 'time enough to make it all up').toBe(0);
    expect(catchUpLeftMs(0, 1100, MAX_RATE), 'on time').toBe(0);
    const { v, playback, shownAt, first } = coldFirstClip(1.5, 435);
    let endedAt = 0;
    while (endedAt === 0 && Date.now() < shownAt + 3000) {
      vi.advanceTimersByTime(1);
      if (first.at > 0 && v.currentTime >= 1.5 - 1e-9) endedAt = Date.now();
    }
    const lateEnd = catchUpLeftMs(first.at - shownAt, 1100, MAX_RATE);
    expect(first.at - shownAt, 'its first frame came late').toBe(450);
    expect(
      Math.abs(endedAt - (shownAt + 1100 + lateEnd)),
      `ended ${String(endedAt - shownAt - 1100)} ms after the engine’s time, ${lateEnd.toFixed(0)} ms said`,
    ).toBeLessThanOrEqual(2 * 1000 * FRAME);
    playback();
  });

  it('one on time plays at 1x, on the engine’s time throughout', () => {
    const v = new FakeMedia(6);
    const shownAt = Date.now();
    const clipAt = shownAt - FROM_MS;
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'first-clip-on-time',
      startedAt: clipAt,
      catchesUp: true,
      timing: () => ({ loop: false, catchUp: { at: shownAt, lateMs: 0, maxRate: MAX_RATE } }),
    });
    const rates = new Set<number>();
    let furthest = 0;
    for (let i = 0; i < 5000; i++) {
      vi.advanceTimersByTime(1);
      rates.add(v.playbackRate);
      if (Date.now() - shownAt >= 100)
        furthest = Math.max(furthest, Math.abs(v.currentTime - (Date.now() - clipAt) / 1000));
    }
    expect([...rates]).toEqual([1]);
    expect(furthest, `${furthest.toFixed(3)} s off the engine’s time`).toBeLessThan(IN_STEP);
    playback();
  });

  it('a step’s hold, starting as such a clip ends a little late, makes up the rest going round, never faster than 1.1x', () => {
    // A 1.5 s clip 0.45 s late, 1.1 s of it to come: a tenth faster it makes up 0.1 s, and ends 0.35 s late.
    const v = new FakeMedia(1);
    v.loop = true;
    const clipEndsAt = Date.now() + 200;
    const late = 350;
    const startsAt = clipEndsAt + late;
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'hold',
      startedAt: startsAt,
      catchesUp: true,
      timing: () => ({ loop: true, catchUp: { at: startsAt, lateMs: late, maxRate: MAX_RATE } }),
    });
    // Where the engine's time has it going round: from the clip's end by the engine's time.
    const off = () => playbackOffset(v.currentTime, ((Date.now() - clipEndsAt) / 1000) % 1, 1, true);
    let fastest = 0;
    let furthestLater = 0;
    while (Date.now() < startsAt + 5000) {
      vi.advanceTimersByTime(1);
      fastest = Math.max(fastest, v.playbackRate);
      // 0.35 s takes 3.5 s to make up: from 4 s on, on the engine's time.
      if (Date.now() >= startsAt + 4000) furthestLater = Math.max(furthestLater, Math.abs(off()));
    }
    expect(fastest, 'never faster than a tenth').toBeLessThanOrEqual(MAX_RATE);
    expect(furthestLater, `${furthestLater.toFixed(3)} s off the engine’s time going round`).toBeLessThan(
      IN_STEP,
    );
    playback();
  });

  it('sets its pace from its first moving frame only when its caller says it catches up (C3T-1)', () => {
    // A late start, as a deck's first clip has it: 0.3 s behind from now. Its first moving frame comes before any
    // check. Opted in, it plays faster from that frame; any other playback is left as it was until the check.
    vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1, HAVE_CURRENT_DATA: 2 });
    for (const catchesUp of [true, false]) {
      const v = new FakeMedia(6);
      v.src = mediaUrl('clip');
      vi.advanceTimersByTime(10);
      const at = Date.now();
      const playback = startPlayback(v as unknown as HTMLMediaElement, {
        mediaId: 'clip',
        startedAt: at,
        reuseLoadedSource: true,
        catchesUp,
        timing: () => ({ loop: false, catchUp: { at, lateMs: 300, maxRate: MAX_RATE } }),
      });
      try {
        // Its 'playing' comes at once (a task later); the first check, a quarter of a second later.
        vi.advanceTimersByTime(5);
        expect(v.playbackRate > 1, `catchesUp ${String(catchesUp)}`).toBe(catchesUp);
      } finally {
        playback();
      }
    }
  });
});

describe('the stream’s own sound in a crossfade: brought back by speed, not a jump (QA22-FADE-1, alpha.23)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /**
   * A sound `length` s long, as the stream's sound page plays a fade's two sounds (SOUND_LIMITS), eased while
   * `fading` says so (program/sound.ts: while the sound carries its crossfade envelope). Every speed it is given is
   * kept, and where the engine sends it.
   */
  const fadePlayed = (v: FakeMedia, fading: { now: boolean }, length = 30, loop = false) => {
    const timing: { seek?: PlaybackSeek } = {};
    const startedAt = Date.now();
    const rates: number[] = [];
    v.addEventListener('ratechange', () => rates.push(v.playbackRate));
    const playback = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'fading',
      startedAt,
      audible: true,
      limits: SOUND_LIMITS,
      ease: () => (fading.now ? FADE_SOUND_LIMITS : null),
      timing: () => ({ loop, ...timing }),
    });
    return {
      stop: playback,
      rates,
      /** How far it is from the clock (seconds, + ahead). */
      offset: () =>
        playbackOffset(
          v.currentTime,
          playbackPosition({ startedAt, loop, ...timing }, length, Date.now()),
          length,
          loop,
        ),
      /** The engine sends it to `toMs` from now, and its page checks it at once (as program/sound.ts does). */
      jumpTo: (toMs: number) => {
        timing.seek = { at: Date.now(), toMs };
        playback.resync();
      },
    };
  };
  const pitchKept = (v: FakeMedia) => (v as FakeMedia & { preservesPitch?: boolean }).preservesPitch;

  it('one that starts 0.1 s late in a fade is never jumped: up to 8% faster, its pitch kept, within 50 ms in about a second, in step by 1.5 s', () => {
    // CI's Windows (a22-cue-1124-023605-8880): the incoming sound started late and was aimed again at its start
    // measurement; the jump took 1.87 s to land, silent all that time, and the fade's two tones never overlapped.
    const v = new FakeMedia(30, { startLate: 100, seekMs: 1870 });
    const s = fadePlayed(v, { now: true });
    runFor(v, 1250);
    expect(v.seeks, 'no jump at its start or after it').toBe(0);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 1.25 s in`).toBeLessThan(0.05);
    runFor(v, 250);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 1.5 s in`).toBeLessThan(0.02);
    expect(Math.max(...s.rates), 'faster than the 2% a sound eases by outside a fade').toBeGreaterThan(1.02);
    expect(s.rates.every((r) => r === 0 || Math.abs(r - 1) <= FADE_SOUND_LIMITS.maxRateChange + 1e-9)).toBe(
      true,
    );
    expect(pitchKept(v), 'its pitch kept while it plays faster').toBe(true);
    runFor(v, 1000);
    expect(v.playbackRate, 'back at 1x once in step').toBe(1);
    expect(v.seeks).toBe(0);
    s.stop();
  });

  it('one that lands a jump 0.08 s behind just before the fade is not aimed again inside it: eased back', () => {
    // CI's Mac (a22-cue-1124-030305-96378): the outgoing sound was sent somewhere new 0.36 s before the fade, landed
    // about 0.08 s behind, and its landing's measurement aimed it again 30 ms into the fade.
    const v = new FakeMedia(30, { landOff: [-0.08] });
    const fading = { now: false };
    const s = fadePlayed(v, fading);
    runFor(v, 2000);
    const before = v.seeks;
    s.jumpTo(5000);
    runFor(v, 60);
    fading.now = true;
    runFor(v, 1500);
    expect(v.seeks - before, 'only the jump the engine asked, none after its landing').toBe(1);
    expect(Math.abs(s.offset()), `${s.offset().toFixed(3)} s off 1.5 s into the fade`).toBeLessThan(0.02);
    s.stop();
  });

  it('a small move the engine sends in a fade is eased, not jumped; past half a second it still jumps', () => {
    const v = new FakeMedia(30);
    const s = fadePlayed(v, { now: true });
    runFor(v, 2000);
    // 0.2 s back from where it plays (2 s in).
    s.jumpTo(1800);
    runFor(v, 300);
    expect(v.seeks, '0.2 s: by speed').toBe(0);
    s.jumpTo(10_000);
    runFor(v, 300);
    expect(v.seeks, '8 s on: a jump').toBe(1);
    runFor(v, 1000);
    expect(Math.abs(s.offset())).toBeLessThan(2 / 30);
    s.stop();
  });

  it('a loop still goes round by its jump in a fade', () => {
    const v = new FakeMedia(2, { restart: 0.25 });
    v.loop = true;
    const s = fadePlayed(v, { now: true }, 2, true);
    runFor(v, 2600);
    expect(v.seeks, 'round once, by a jump aimed from the clock').toBeGreaterThanOrEqual(1);
    expect(Math.abs(s.offset())).toBeLessThan(2 / 30);
    s.stop();
  });

  it('out of a fade (no ease), a sound that starts 0.3 s late is aimed again at once, as before', () => {
    const v = new FakeMedia(30, { startLate: 300 });
    const s = fadePlayed(v, { now: false });
    runFor(v, 1500);
    expect(v.seeks).toBeGreaterThanOrEqual(1);
    expect(Math.abs(s.offset())).toBeLessThan(2 / 30);
    expect(Math.max(...s.rates.filter((r) => r > 0)), 'eased by at most 2%').toBeLessThanOrEqual(1.02);
    s.stop();
  });
});

describe("a page's clock for its pictures (a22-x86sync, QA23-X86SYNC-1: only the stream's picture page sets one)", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    setPictureClock(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is given each muted picture once, already muted, and lets it go only after its file is let go', () => {
    const seen: string[] = [];
    setPictureClock((el) => {
      seen.push(`take, muted ${String(el.muted)}`);
      return () => {
        seen.push(`let go, file ${String(el.getAttribute('src'))}`);
      };
    });
    const v = new FakeMedia(10);
    const stop = startPlayback(v as unknown as HTMLMediaElement, { mediaId: 'clip', startedAt: Date.now() });
    runFor(v, 600);
    expect(seen).toEqual(['take, muted true']);
    stop();
    // The picture stopped and its file let go first, so its sound is let go of a picture that no longer plays.
    expect(seen).toEqual(['take, muted true', 'let go, file null']);
  });

  it('is never given a sound that is heard (the audio player, the stream’s sound page)', () => {
    const seen: string[] = [];
    setPictureClock(() => {
      seen.push('take');
      return () => {
        seen.push('let go');
      };
    });
    const v = new FakeMedia(10);
    const stop = startPlayback(v as unknown as HTMLMediaElement, {
      mediaId: 'clip',
      startedAt: Date.now(),
      audible: true,
    });
    runFor(v, 600);
    stop();
    expect(seen).toEqual([]);
  });

  it('changes nothing where none is set: the hall’s screens, LIVE and every other page play as before (condition 3)', () => {
    const v = new FakeMedia(10);
    const stop = startPlayback(v as unknown as HTMLMediaElement, { mediaId: 'clip', startedAt: Date.now() });
    const at = runFor(v, 1000);
    expect(v.muted).toBe(true);
    expect(at).toBeGreaterThan(0.9);
    stop();
  });
});

describe("the stream's picture page: a slide's video played again on the same element (a22-review-x86sync, SlideView's retry)", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    vi.setSystemTime(new Date('2026-10-06T10:00:00Z'));
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
  });
  afterEach(() => {
    setPictureClock(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A slide's video element, as the page's picture clock marks it. */
  class SlideVideo extends FakeMedia {
    dataset: Record<string, string> = {};
  }

  /** The page's silent graph: each source it makes, and where that source goes; it runs a moment after it is asked. */
  function silentGraph() {
    const sink = { name: 'silent sink' };
    const made: { to: unknown[] }[] = [];
    const context = Object.assign(new EventTarget(), {
      state: 'running',
      suspended: 0,
      createMediaElementSource() {
        const source = {
          to: [] as unknown[],
          connect(node: unknown) {
            source.to.push(node);
            return node;
          },
          disconnect() {
            source.to = [];
          },
        };
        made.push(source);
        return source;
      },
      suspend() {
        context.suspended++;
        context.state = 'suspended';
        return Promise.resolve();
      },
      resume() {
        setTimeout(() => {
          context.state = 'running';
          context.dispatchEvent(new Event('statechange'));
        }, 20);
        return Promise.resolve();
      },
    });
    const graph = { context: context as unknown as AudioContext, sink: sink as unknown as AudioNode };
    return { sink, made, context, graph: (): SilentGraph => graph };
  }

  it('is taken again at each new try, while the stream records and after it stops, through its one source', () => {
    const g = silentGraph();
    const clock = new StreamPictureClock(g.graph);
    setPictureClock((el) => clock.take(el));
    clock.setCapturing(true);
    const v = new SlideVideo(10);
    const play = (attempt: number) =>
      startPlayback(v as unknown as HTMLMediaElement, { mediaId: 'clip', attempt, startedAt: Date.now() });
    // Its first try, while recording: pulled by the graph.
    let stop = play(0);
    runFor(v, 300);
    expect(v.muted).toBe(false);
    expect(v.dataset['cueClock']).toBe('stream');
    // A try again on the same element (SlideView.tsx: a GPU process restart, or its file landing).
    stop();
    expect(v.muted).toBe(true);
    stop = play(1);
    runFor(v, 300);
    expect(v.muted).toBe(false);
    expect(g.made[0]?.to).toEqual([g.sink]);
    stop();
    // The recording stops; another try: still pulled, never left on the graph's idle pace.
    clock.setCapturing(false);
    stop = play(2);
    runFor(v, 300);
    expect(v.muted).toBe(false);
    expect(v.dataset['cueClock']).toBe('stream');
    expect(g.made).toHaveLength(1);
    expect(v.currentTime).toBeGreaterThan(0.2);
    stop();
    expect(v.muted).toBe(true);
    expect(clock.holding).toBe(0);
    expect(g.context.state).toBe('suspended');
  });
});
