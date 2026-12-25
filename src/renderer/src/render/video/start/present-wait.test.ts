import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_FRAME_MS, SLOW_START_MS } from '../../../../../shared/screens/no-picture';
import { watchStart } from '../no-picture';
import {
  type EndOfWait,
  PRESENT_CAP_MS,
  PRESENT_WAIT_MS,
  quietEndOfWait,
  untilPresented,
  watchFirstFrame,
} from './present-wait';

/*
 * A background video drawn over the picture before (another background, the Wallpaper, black-out's cover) takes it
 * away only once a frame of it has been presented: never with nothing of its own to show (the owner's "never black").
 * CI's Mac (a22-cuelive-1127-024127-21311, video-cue-cost.spec.ts:104, 3 black encoded frames): the stream page drew
 * nothing for 222 ms while the new red background, playing but stalled, was sent on by its check's catch-up seek; the
 * 300 ms timer let the blue go mid-seek, with no frame of the red presented, and the stream was black until the seek
 * landed. A paused video presents no new frame, so it alone is let go by the timer (its frame is drawn already).
 * A stand-in element: its frame callbacks are called as the test presents a frame; fake timers drive the rest.
 *
 * Presented before its wait is not presented to it (alpha.28, a28-cut): Chromium runs a video's frame callbacks at the
 * page's next rendering step after it presents a frame, every callback asked by then included (Blink's
 * VideoFrameCallbackRequesterImpl), each told when that frame was presented (presentationTime, performance.now()'s
 * clock). Cuthold's watch of a load's first frame, asked as its file is set at opacity 0, has Chromium run its callbacks
 * at the load's first frame; the wait, asked as the video is drawn over the picture before, joined that run whenever
 * it came first, and let the picture before go at once for a frame presented before the video was drawn. Electron 44,
 * offscreen at 30 fps as the stream's page (scratch probe, 10 Dec): the blue went 22-27 ms before the first paint that
 * showed the red in 15 tries of 16, against about 250 ms after it as before cuthold. CI's Mac (S5's reset cut to a red
 * held still, video-cue-cost.spec.ts:301): 1-3 black frames 0.25-0.8 s after the cut in 2 of 11 and 3 of 12 tries,
 * none in 10 without cuthold. `presentLater` and `step` play that run.
 */

/** HTMLMediaElement's readiness values (no DOM here). */
const HAVE_METADATA = 1;
const HAVE_CURRENT_DATA = 2;
const HAVE_ENOUGH_DATA = 4;

class FakeVideo extends EventTarget {
  paused = false;
  ended = false;
  seeking = false;
  playbackRate = 1;
  readyState = HAVE_ENOUGH_DATA;
  private next = 1;
  private readonly callbacks = new Map<number, VideoFrameRequestCallback>();
  /** When the frame whose callbacks wait for the page's next rendering step was presented (presentLater). */
  private pending: number | null = null;

  requestVideoFrameCallback(callback: VideoFrameRequestCallback): number {
    const id = this.next++;
    this.callbacks.set(id, callback);
    return id;
  }

  cancelVideoFrameCallback(id: number): void {
    this.callbacks.delete(id);
  }

  /** How many frame callbacks are waiting. */
  get asked(): number {
    return this.callbacks.size;
  }

  /** Chromium presents a frame: the callbacks asked before it are called, once each. */
  present(): void {
    this.call(performance.now());
  }

  /**
   * Chromium presents a frame now; its callbacks run at the page's next rendering step (`step`), every one asked by
   * then too, each told when it was presented.
   */
  presentLater(): void {
    this.pending = performance.now();
  }

  /** The page's rendering step: the callbacks of a frame presented before it (presentLater), asked by now, once each. */
  step(): void {
    if (this.pending === null) return;
    const at = this.pending;
    this.pending = null;
    this.call(at);
  }

  private call(presentedAt: number): void {
    const called = [...this.callbacks.values()];
    this.callbacks.clear();
    for (const callback of called)
      callback(performance.now(), {
        mediaTime: 0,
        presentedFrames: 1,
        presentationTime: presentedAt,
        expectedDisplayTime: presentedAt + 16,
      } as VideoFrameCallbackMetadata);
  }

  /** A seek lands, with its frame presented (as Chromium does for a paused video sent somewhere new too). */
  land(): void {
    this.seeking = false;
    this.readyState = HAVE_ENOUGH_DATA;
    this.dispatchEvent(new Event('seeked'));
    this.present();
  }
}

/** A stand-in for the slot's no-first-frame watch (render/video/no-picture.ts watchStart): the test says when it gives up. */
class FakeWatch {
  private end: (() => void) | null = null;
  started = 0;
  stopped = 0;
  readonly start: EndOfWait = (end) => {
    this.started++;
    this.end = end;
    return () => {
      this.stopped++;
    };
  };

  giveUp(): void {
    this.end?.();
  }
}

/**
 * The wait, as BackgroundMedia.tsx's slot starts it once the video is drawn over the picture before, its first frame
 * watched from its load (watchFirstFrame). A video with a frame where it is, not seeking, had that frame presented
 * before the wait began (as Chromium presents a decoded frame on a page that draws), unless `starved` (its page drawing
 * nothing yet: CI 48221775238); `before`: a frame of its load was presented before the wait, whatever it has now.
 */
const wait = (
  video: FakeVideo,
  presented: () => void,
  watch = new FakeWatch(),
  shown: { starved?: boolean; before?: boolean } = {},
): (() => void) => {
  const first = watchFirstFrame(video);
  if (shown.before ?? (shown.starved !== true && video.readyState >= HAVE_CURRENT_DATA && !video.seeking))
    video.present();
  return untilPresented(video, presented, watch.start, first.presented);
};

describe('a background video drawn over the picture before (render/video/start/present-wait.ts)', () => {
  beforeEach(() => {
    // performance.now() too: when a frame was presented, against when the wait began.
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the picture before while a video held still has its frame decoded but not yet presented (CI 48221775238: its page starved of drawing)', () => {
    // CI's Windows, S5's reset cut from blue to red during a 7 s trace flush: the red held still with its frame decoded
    // (readyState 4), the timer let the blue go 300 ms on before Chromium had presented any frame of the red, and the
    // stream had one pure black frame between them (frame 1678, 0.38 s after the cut).
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    wait(video, presented, undefined, { starved: true });
    vi.advanceTimersByTime(PRESENT_CAP_MS - 1);
    expect(
      presented,
      'decoded, no frame of it presented yet: the picture before stays (up to the cap, below)',
    ).not.toHaveBeenCalled();
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture before after its seek lands, held there at rate 0, until a frame of it is presented', () => {
    // The same cut: sent to 0 by the reset's move as it loaded, its seek landed ahead and it was held there at rate 0
    // (render/video/playback.ts HOLD_AHEAD), its frame decoded, nothing of it presented yet.
    const video = new FakeVideo();
    video.seeking = true;
    video.readyState = HAVE_METADATA;
    const presented = vi.fn();
    wait(video, presented, undefined, { starved: true });
    video.seeking = false;
    video.readyState = HAVE_ENOUGH_DATA;
    video.playbackRate = 0;
    video.dispatchEvent(new Event('seeked'));
    video.dispatchEvent(new Event('ratechange'));
    vi.advanceTimersByTime(PRESENT_CAP_MS - 1);
    expect(
      presented,
      'landed and held, no frame of it presented yet: the picture before stays (up to the cap)',
    ).not.toHaveBeenCalled();
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('lets the picture before go at its first presented frame, once', () => {
    const video = new FakeVideo();
    const presented = vi.fn();
    wait(video, presented);
    expect(presented).not.toHaveBeenCalled();
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('lets a paused video, its frame drawn already and no new one to come, take the picture before’s place after PRESENT_WAIT_MS', () => {
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS - 1);
    expect(presented).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture before while a playing video has presented no frame (CI’s Mac: stalled, its page drawing nothing)', () => {
    const video = new FakeVideo();
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(
      presented,
      'no frame of the new video presented yet: the picture before stays',
    ).not.toHaveBeenCalled();
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture before while the new video is still seeking when the timer would let it go', () => {
    // CI's Mac: its check's catch-up seek ran from 11207 to 11386 ms, the timer came at about 11255.
    const video = new FakeVideo();
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS - 50);
    video.seeking = true;
    video.readyState = HAVE_METADATA;
    video.dispatchEvent(new Event('seeking'));
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(
      presented,
      'mid-seek, nothing of the new video presented: the picture before stays',
    ).not.toHaveBeenCalled();
    video.land();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture before while a paused video is seeking, until its seek lands with its frame', () => {
    // Paused, sent somewhere new (the time bar's move while paused): the timer is not its end while it seeks.
    const video = new FakeVideo();
    video.paused = true;
    video.seeking = true;
    video.readyState = HAVE_METADATA;
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(presented).not.toHaveBeenCalled();
    video.land();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the slot changes: nothing is said after', () => {
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    const stop = wait(video, presented);
    stop();
    expect(video.asked).toBe(0);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    video.present();
    expect(presented).not.toHaveBeenCalled();
  });

  it('ends the wait when the no-first-frame watch gives up: the picture before is never kept for ever', () => {
    const video = new FakeVideo();
    const presented = vi.fn();
    const watch = new FakeWatch();
    wait(video, presented, watch);
    expect(watch.started).toBe(1);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(presented).not.toHaveBeenCalled();
    watch.giveUp();
    expect(presented).toHaveBeenCalledTimes(1);
    expect(watch.stopped).toBe(1);
    expect(video.asked).toBe(0);
    video.present();
    watch.giveUp();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('stops the watch with the wait: at the first presented frame, and as the slot changes', () => {
    const video = new FakeVideo();
    const watch = new FakeWatch();
    wait(video, vi.fn(), watch);
    video.present();
    expect(watch.stopped).toBe(1);
    const other = new FakeWatch();
    const stop = wait(new FakeVideo(), vi.fn(), other);
    stop();
    expect(other.stopped).toBe(1);
  });

  it('lets go PRESENT_WAIT_MS after a playing video comes to hold still meanwhile (paused, or at its end)', () => {
    for (const how of ['pause', 'ended'] as const) {
      const video = new FakeVideo();
      const presented = vi.fn();
      wait(video, presented);
      vi.advanceTimersByTime(PRESENT_WAIT_MS * 2);
      expect(presented).not.toHaveBeenCalled();
      video.paused = true;
      if (how === 'ended') video.ended = true;
      video.dispatchEvent(new Event(how));
      vi.advanceTimersByTime(PRESENT_WAIT_MS - 1);
      expect(presented, how).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(presented, how).toHaveBeenCalledTimes(1);
    }
  });

  it('waits on for its frame when a paused video is played before the timer comes', () => {
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS / 2);
    video.paused = false;
    video.dispatchEvent(new Event('play'));
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(presented).not.toHaveBeenCalled();
    video.present();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('takes a video held at rate 0 (a cue’s Go lead) as holding still; sent on at its Go, it waits for its frame', () => {
    const held = new FakeVideo();
    held.playbackRate = 0;
    const heldDone = vi.fn();
    wait(held, heldDone);
    vi.advanceTimersByTime(PRESENT_WAIT_MS);
    expect(heldDone).toHaveBeenCalledTimes(1);
    const going = new FakeVideo();
    going.playbackRate = 0;
    const goingDone = vi.fn();
    wait(going, goingDone);
    vi.advanceTimersByTime(PRESENT_WAIT_MS / 2);
    going.playbackRate = 1;
    going.dispatchEvent(new Event('ratechange'));
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(goingDone).not.toHaveBeenCalled();
    going.present();
    expect(goingDone).toHaveBeenCalledTimes(1);
  });

  it('lets a paused video go PRESENT_WAIT_MS after its seek lands, should no frame callback come for it, a frame of its load presented before', () => {
    // Chromium presents no new frame for a seek to where a paused video is. With no frame of its load presented at all,
    // its seek's landing is not enough (CI 48221775238; above).
    const video = new FakeVideo();
    video.paused = true;
    video.seeking = true;
    video.readyState = HAVE_METADATA;
    const presented = vi.fn();
    wait(video, presented, undefined, { before: true });
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 3);
    video.seeking = false;
    video.readyState = HAVE_ENOUGH_DATA;
    video.dispatchEvent(new Event('seeked'));
    vi.advanceTimersByTime(PRESENT_WAIT_MS - 1);
    expect(presented).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('with the real no-first-frame watch: a playing video that never presents a frame is let go after FIRST_FRAME_MS with no progress', () => {
    // As BackgroundMedia.tsx starts it: no showing given (no words to Main), no bridge here (nothing sent asked).
    const video = Object.assign(new FakeVideo(), {
      buffered: { length: 0, start: () => 0, end: () => 0 },
      webkitDecodedFrameCount: 1,
    });
    const presented = vi.fn();
    untilPresented(
      video,
      presented,
      (end) => watchStart(video as unknown as HTMLVideoElement, 'placeholder-media', () => end()),
      watchFirstFrame(video).presented,
    );
    vi.advanceTimersByTime(FIRST_FRAME_MS - 1);
    expect(presented).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(presented).toHaveBeenCalledTimes(1);
  });
  it('keeps the picture before while a paused video seeks with its frame still in (readyState unchanged): its seek alone keeps it', () => {
    // a24-review-bgblack SHOULD-1: Chromium can leave readyState where it was for a seek to where a paused video is.
    const video = new FakeVideo();
    video.paused = true;
    video.seeking = true;
    const presented = vi.fn();
    wait(video, presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
    expect(presented, 'seeking: nothing new drawn yet').not.toHaveBeenCalled();
    video.land();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('keeps the picture before while a paused video has no frame where it is (not seeking); its data in, let go PRESENT_WAIT_MS after with a frame of its load presented, else at its frame', () => {
    // a24-review-bgblack SHOULD-1: the frame guard alone; its data coming in arms the timer ('loadeddata' or 'canplay').
    // Its data in with no frame of its load presented yet is decoded alone: its frame is waited for (CI 48221775238).
    for (const event of ['loadeddata', 'canplay'] as const) {
      for (const before of [true, false]) {
        const what = `${event}, a frame presented before: ${String(before)}`;
        const video = new FakeVideo();
        video.paused = true;
        video.readyState = HAVE_METADATA;
        const presented = vi.fn();
        wait(video, presented, undefined, { before });
        vi.advanceTimersByTime(PRESENT_WAIT_MS * 10);
        expect(presented, `${what}: no frame where it is`).not.toHaveBeenCalled();
        video.readyState = HAVE_ENOUGH_DATA;
        video.dispatchEvent(new Event(event));
        vi.advanceTimersByTime(PRESENT_WAIT_MS - 1);
        expect(presented, what).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        if (!before) {
          vi.advanceTimersByTime(PRESENT_CAP_MS - PRESENT_WAIT_MS - 2);
          expect(presented, `${what}: decoded, not presented (up to the cap)`).not.toHaveBeenCalled();
          video.present();
        }
        expect(presented, what).toHaveBeenCalledTimes(1);
      }
    }
  });

  it('watches the first frame of a load: presented only once Chromium presents one, asking nothing more once stopped', () => {
    const video = new FakeVideo();
    const first = watchFirstFrame(video);
    expect(first.presented()).toBe(false);
    expect(video.asked).toBe(1);
    video.present();
    expect(first.presented()).toBe(true);
    expect(video.asked).toBe(0);
    const stopped = new FakeVideo();
    const before = watchFirstFrame(stopped);
    before.stop();
    expect(stopped.asked).toBe(0);
    stopped.present();
    expect(before.presented(), 'stopped with its load: nothing more read').toBe(false);
  });

  /** As BackgroundMedia.tsx: the load's first frame watched at opacity 0; drawn over the picture before `drawnAfter` ms later. */
  const cut = (video: FakeVideo, presented: () => void, watch = new FakeWatch(), drawnAfter = 5) => {
    const first = watchFirstFrame(video);
    // Chromium presents the load's first frame out of sight (opacity 0); its callbacks wait for the next rendering step.
    video.presentLater();
    vi.advanceTimersByTime(drawnAfter);
    // The slot is drawn over the picture before ('loaded') and its wait asks for its frame, before that step.
    const stop = untilPresented(video, presented, watch.start, first.presented);
    video.step();
    return stop;
  };

  it('never lets a video held still go for a frame presented before its wait began, whose callbacks ran only after the wait asked (a28-cut, CI Mac S5:301)', () => {
    // S5's reset cut to the red, held still (paused, or at rate 0 by its hold ahead): cuthold's watch and the wait both
    // called at one rendering step for the frame presented out of sight, and the blue went before the red was on screen.
    for (const hold of ['paused', 'rate 0'] as const) {
      const video = new FakeVideo();
      if (hold === 'paused') video.paused = true;
      else video.playbackRate = 0;
      const presented = vi.fn();
      cut(video, presented);
      expect(
        presented,
        `${hold}: not let go at the rendering step, for a frame presented before it was drawn`,
      ).not.toHaveBeenCalled();
      expect(video.asked, `${hold}: its wait asks for a frame presented while it is drawn`).toBe(1);
      // Held still, a frame of its load presented: PRESENT_WAIT_MS on, as before cuthold, its frame long on screen then.
      vi.advanceTimersByTime(PRESENT_WAIT_MS - 1);
      expect(presented, hold).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(presented, hold).toHaveBeenCalledTimes(1);
      expect(video.asked, `${hold}: nothing asked once let go`).toBe(0);
    }
  });

  it('never lets a playing video go for a frame presented before its wait began; its next frame, presented while drawn, ends it', () => {
    const video = new FakeVideo();
    const presented = vi.fn();
    cut(video, presented);
    expect(
      presented,
      'not at the rendering step, for the frame presented out of sight',
    ).not.toHaveBeenCalled();
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 3);
    expect(presented, 'playing: no timer').not.toHaveBeenCalled();
    video.presentLater();
    video.step();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('lets a video held still go at its load’s first frame presented after its wait began (late: its page drawing again), as one that plays', () => {
    // CI 48221775238: its page drew nothing at the cut; the first frame of its load is presented while it is drawn.
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    const first = watchFirstFrame(video);
    untilPresented(video, presented, new FakeWatch().start, first.presented);
    vi.advanceTimersByTime(PRESENT_WAIT_MS * 2);
    expect(presented).not.toHaveBeenCalled();
    video.presentLater();
    vi.advanceTimersByTime(10);
    video.step();
    expect(presented).toHaveBeenCalledTimes(1);
  });

  it('lets a video held still with no frame of its load presented go PRESENT_CAP_MS after it began to hold still: a video that never paints holds the screen a short while only', () => {
    for (const hold of ['paused', 'rate 0'] as const) {
      const video = new FakeVideo();
      if (hold === 'paused') video.paused = true;
      else video.playbackRate = 0;
      const presented = vi.fn();
      const watch = new FakeWatch();
      wait(video, presented, watch, { starved: true });
      vi.advanceTimersByTime(PRESENT_CAP_MS - 1);
      expect(presented, hold).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(presented, `${hold}: let go at the cap, never presented`).toHaveBeenCalledTimes(1);
      expect(watch.stopped, hold).toBe(1);
      expect(
        video.asked,
        `${hold}: the wait asks nothing more (the first-frame watch's ask stops with its load)`,
      ).toBe(1);
    }
  });

  it('counts the cap from when it holds still: played meanwhile, its frame is waited for; held still again, the cap starts again', () => {
    const video = new FakeVideo();
    video.paused = true;
    const presented = vi.fn();
    wait(video, presented, undefined, { starved: true });
    vi.advanceTimersByTime(PRESENT_CAP_MS / 2);
    video.paused = false;
    video.dispatchEvent(new Event('play'));
    vi.advanceTimersByTime(PRESENT_CAP_MS * 2);
    expect(presented, 'playing, no frame presented: waited for (the watch its end)').not.toHaveBeenCalled();
    video.paused = true;
    video.dispatchEvent(new Event('pause'));
    vi.advanceTimersByTime(PRESENT_CAP_MS - 1);
    expect(presented).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(presented).toHaveBeenCalledTimes(1);
  });
});

/*
 * The end of the wait as BackgroundMedia.tsx gives it (a24-review-bgblack SHOULD-2): the no-first-frame watch, which
 * says nothing to Main when it gives up, whichever way. A stand-in bridge records every word a page could send.
 */
describe('the quiet end of a background video’s wait (render/video/start/present-wait.ts quietEndOfWait)', () => {
  const g = globalThis as { drashti?: unknown };
  let media: Record<
    'served' | 'cannotPlay' | 'starting' | 'playsHere' | 'noPicture',
    ReturnType<typeof vi.fn>
  >;
  beforeEach(() => {
    vi.useFakeTimers();
    media = {
      served: vi.fn(() => Promise.resolve(0)),
      cannotPlay: vi.fn(() => Promise.resolve()),
      starting: vi.fn(() => Promise.resolve()),
      playsHere: vi.fn(() => Promise.resolve()),
      noPicture: vi.fn(() => Promise.resolve()),
    };
    g.drashti = { media };
  });
  afterEach(() => {
    delete g.drashti;
    vi.useRealTimers();
  });

  /** A playing video that never presents a frame: `decoding`, whether it decodes on meanwhile (progress). */
  const never = (decoding: boolean) => {
    const video = Object.assign(new FakeVideo(), {
      buffered: { length: 0, start: () => 0, end: () => 0 },
      webkitDecodedFrameCount: 1,
    });
    const presented = vi.fn();
    untilPresented(
      video,
      presented,
      quietEndOfWait(video as unknown as HTMLVideoElement, 'placeholder-media'),
      watchFirstFrame(video).presented,
    );
    const step = (ms: number) => {
      for (let t = 0; t < ms; t += 500) {
        if (decoding) video.webkitDecodedFrameCount++;
        vi.advanceTimersByTime(Math.min(500, ms - t));
      }
    };
    return { presented, step };
  };

  const onlyServedAsked = () => {
    expect(media.served).toHaveBeenCalled();
    for (const word of ['cannotPlay', 'starting', 'playsHere', 'noPicture'] as const)
      expect(media[word], `${word}: nothing said to Main`).not.toHaveBeenCalled();
  };

  it('gives up when it makes no progress for FIRST_FRAME_MS (stalled), saying nothing to Main', async () => {
    const { presented, step } = never(false);
    step(FIRST_FRAME_MS - 500);
    expect(presented).not.toHaveBeenCalled();
    step(500);
    expect(presented).toHaveBeenCalledTimes(1);
    await vi.runOnlyPendingTimersAsync();
    onlyServedAsked();
  });

  it('gives up SLOW_START_MS after it began while it still decodes (slow), saying nothing to Main', async () => {
    const { presented, step } = never(true);
    step(SLOW_START_MS - 500);
    expect(presented).not.toHaveBeenCalled();
    step(500);
    expect(presented).toHaveBeenCalledTimes(1);
    await vi.runOnlyPendingTimersAsync();
    onlyServedAsked();
  });
});
