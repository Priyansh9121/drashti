/*
 * How often an animated timer is drawn on this page, and how large (alpha.31): it gives way before anything else does, a
 * playing video first of all. What the graphics chip does is in no clock of the script's, so the page's own frames are
 * watched: while they come slowly it is drawn smaller, seen as large as before; when that is not enough, half as often;
 * and at last it stands, drawn as its time changes. Each is decided once, over about a second, and it never grows again;
 * but one that stands is tried again after a minute, for what held the page may be long over (a heavy slide that loaded).
 * A pure function of the frames so far.
 */

export interface Pace {
  /** Drawn every frame of the page, every second one, or only as the time changes (0). */
  readonly every: 0 | 1 | 2;
  /** Drawn no larger than a slow page can (paint.ts, canvasSize), for good. */
  readonly small: boolean;
  /** Half as often for a moment, at its full size: whether it is the timer that is slow, or the screen. */
  readonly asks: boolean;
  /** Seen not to be ours to mend: a screen of 30 pictures a second. It is drawn every frame, and asked no more. */
  readonly slowScreen: boolean;
  /** How many times it has stood, and how often it was drawn before the last. */
  readonly stood: number;
  readonly before: 1 | 2;
  /** How long this pace has been going (ms), and since it settled: how many frames, how long they took, how many came quickly. */
  readonly waited: number;
  readonly frames: number;
  readonly time: number;
  readonly quick: number;
  /** What our own drawing took in them (ms). */
  readonly drawing: number;
  /** Null, or after a frame that took longer than AWAY_MS: how long the ones like it since then took, each soon after the last. */
  readonly held: number | null;
}

const AFRESH = { waited: 0, frames: 0, time: 0, quick: 0, drawing: 0, held: null };
export const FULL_PACE: Pace = {
  every: 1,
  small: false,
  asks: false,
  slowScreen: false,
  stood: 0,
  before: 1,
  ...AFRESH,
};
/** One that stands is drawn small too: each second's drawing holds the page for as long as it takes. */
const stands = (pace: Pace, before: 1 | 2): Pace => ({
  ...pace,
  ...AFRESH,
  every: 0,
  small: true,
  asks: false,
  stood: pace.stood + 1,
  before,
});
/**
 * It is tried again, as often as before and small, once it has stood this long; and where that is too much again, after
 * twice as long each time: a computer that cannot draw it is slow for a second or two at every try.
 */
const AGAIN_MS = 60_000;

/** The start, and each change of pace, settles this long before it is judged; then it is, over this long. */
const SETTLE_MS = 500;
const LOOK_MS = 1000;
/** The same while it asks: a few frames with it and a few without tell. */
const ASK_SETTLE_MS = 100;
const ASK_MS = 300;
/**
 * Longer than this between two frames is a page that was hidden or held up, not a slow one: once. Those straight after it
 * are a computer that cannot draw it at all, and half as often helps nobody there. None counts for more than half of what
 * is looked at, or a page hidden twice would be slow.
 */
const AWAY_MS = 250;
const MOST_OF_ONE_MS = LOOK_MS / 2;
/** The page's frames this far apart on average are slow (60 a second are 16.7), or, at half the pace too, too slow. */
const SLOW_MS = 24;
const TOO_SLOW_MS = 45;
/** What one drawing may take of the script's time, on average. */
const DEAR_MS = 10;

/**
 * The pace after one more frame of the page: `gap` since the frame before, `drawing` what ours took in it (0: none), and
 * whether it is `large`, so that it would be any smaller drawn small. One that is not gives way in its pace alone.
 */
export function paceAfter(pace: Pace, gap: number, drawing: number, large: boolean): Pace {
  if (pace.every === 0) {
    const waited = pace.waited + gap;
    return waited < AGAIN_MS * 2 ** (pace.stood - 1)
      ? { ...pace, waited }
      : { ...pace, ...AFRESH, every: pace.before };
  }
  if (gap > AWAY_MS) {
    const before = pace.waited < SETTLE_MS ? pace.held : null;
    const held = before === null ? 0 : before + Math.min(gap, MOST_OF_ONE_MS);
    return held < LOOK_MS ? { ...pace, ...AFRESH, held } : stands(pace, pace.every);
  }
  if (pace.waited < (pace.asks ? ASK_SETTLE_MS : SETTLE_MS)) return { ...pace, waited: pace.waited + gap };
  const looked = {
    ...pace,
    frames: pace.frames + 1,
    time: pace.time + gap,
    quick: pace.quick + (gap < SLOW_MS ? 1 : 0),
    drawing: pace.drawing + drawing,
  };
  if (looked.time < (pace.asks ? ASK_MS : LOOK_MS)) return looked;
  const apart = looked.time / looked.frames;
  const dear = (looked.drawing / looked.frames) * pace.every;
  // Not one quick frame among those nothing of ours was drawn in: it is the screen that is slow, not the page.
  const screen = !pace.slowScreen && looked.quick === 0;
  const afresh: Pace = { ...pace, ...AFRESH, asks: false };
  const smaller: Pace = { ...afresh, small: true };
  if (pace.asks)
    return screen && apart <= TOO_SLOW_MS
      ? { ...afresh, every: 1, slowScreen: true }
      : { ...smaller, every: 1 };
  const shrinks = large && !pace.small;
  if (pace.every === 1) {
    if (apart <= (pace.slowScreen ? TOO_SLOW_MS : SLOW_MS) && dear <= DEAR_MS) return afresh;
    if (!shrinks) return { ...afresh, every: 2 };
    // As slow as a screen of 30 pictures a second, and it may be one: asked first, as nothing is won there.
    const asks = dear <= DEAR_MS && !pace.slowScreen && apart <= TOO_SLOW_MS;
    return asks ? { ...afresh, every: 2, asks } : smaller;
  }
  if (apart > TOO_SLOW_MS || dear > 2 * DEAR_MS) return shrinks ? smaller : stands(pace, 2);
  return screen ? { ...afresh, every: 1, slowScreen: true } : afresh;
}
