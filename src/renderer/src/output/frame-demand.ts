/*
 * The output's late-frame count without a frame loop of its own (sc-pout, alpha.29). The count (output/main.tsx, for
 * the screens dashboard, the performance check and the soak test) looked at every frame, so the window asked Chromium
 * for a frame at every refresh even with a still picture up: its page, its compositor and the GPU process woke 60
 * times a second for nothing. Now it counts only while frames are wanted: while anything on the page asks for one
 * (every motion here is drawn frame by frame from the engine's clock, by requestAnimationFrame) or a new revision of
 * the show has come; a few frames after the last such ask it sleeps, and the next ask wakes it. A still picture draws
 * no frame, so it can show no late one: what is counted is unchanged wherever anything moves.
 */

/** Frames with no ask before the counter sleeps (its last look at the frames the motion drew). */
export const FRAMES_BEFORE_SLEEP = 3;

/** Where frames come from: the page's own, unwrapped (a test's in a unit test). */
export interface FrameSource {
  request(tick: FrameRequestCallback): number;
  cancel(id: number): void;
  /** The frames' clock (performance.now() on a page). */
  now(): number;
}

export interface LateFrameCounter {
  /** Something wants frames (an ask, a new revision): the counter looks until they stop. */
  wake(): void;
  /** Stop for good (the page's effect cleaned up). */
  stop(): void;
  /** Asleep: no frame of its own asked for. */
  asleep(): boolean;
}

/**
 * Count frames that come more than one and a half frame times after the one before, while frames are wanted. A gap
 * of a second or more is not counted (a window nobody can see draws few frames). The first frame after a wake is
 * timed from the wake: a revision that took long to draw counts as it did when the loop never slept.
 */
export function lateFrameCounter(
  source: FrameSource,
  frameMs: number,
  onLate: (at: number) => void,
): LateFrameCounter {
  let asleep = true;
  let stopped = false;
  let asked = false;
  let idle = 0;
  let last = 0;
  let frame = 0;
  const tick = (t: number) => {
    frame = 0;
    const gap = t - last;
    last = t;
    if (gap > frameMs * 1.5 && gap < 1000) onLate(t);
    if (asked) {
      asked = false;
      idle = 0;
    } else idle++;
    if (idle >= FRAMES_BEFORE_SLEEP) {
      asleep = true;
      return;
    }
    frame = source.request(tick);
  };
  return {
    wake() {
      if (stopped) return;
      asked = true;
      if (!asleep) return;
      asleep = false;
      idle = 0;
      last = source.now();
      frame = source.request(tick);
    },
    stop() {
      stopped = true;
      asleep = true;
      if (frame !== 0) source.cancel(frame);
      frame = 0;
    },
    asleep: () => asleep,
  };
}

type FrameAsker = (tick: FrameRequestCallback) => number;

/**
 * Hear every ask for a frame on this page (`target`: the window), before it is passed on as it was: `heard` runs
 * first. Returns the page's own, unwrapped, for the counter (whose asks are not heard).
 */
export function hearFrameAsks(
  target: { requestAnimationFrame: FrameAsker },
  heard: () => void,
): { own: FrameAsker; undo: () => void } {
  const own = target.requestAnimationFrame;
  const call = own.bind(target);
  const wrapped: FrameAsker = (tick) => {
    heard();
    return call(tick);
  };
  target.requestAnimationFrame = wrapped;
  return {
    own: call,
    undo: () => {
      if (target.requestAnimationFrame === wrapped) target.requestAnimationFrame = own;
    },
  };
}
