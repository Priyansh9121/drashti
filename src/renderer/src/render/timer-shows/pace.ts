/*
 * How often an animated timer is drawn on this page (alpha.31): it gives way before anything else does, a playing video
 * first of all. What the graphics chip does is in no clock of the script's, so the page's own frames are watched: while
 * they come slowly it is drawn half as often, and when that is not enough it stands, drawn as its time changes. Each is
 * decided once, over about a second. A pure function of the frames so far.
 */

export interface Pace {
  /** Drawn every frame of the page, every second one, or only as the time changes (0). */
  readonly every: 0 | 1 | 2;
  /** Seen not to be ours to mend: a screen of 30 pictures a second. It is drawn every frame, and asked no more. */
  readonly slowScreen: boolean;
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
export const FULL_PACE: Pace = { every: 1, slowScreen: false, ...AFRESH };

/** The start, and each change of pace, settles this long before it is judged; then it is, over this long. */
const SETTLE_MS = 500;
const LOOK_MS = 1000;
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

/** The pace after one more frame of the page: `gap` since the frame before, `drawing` what ours took in it (0: none). */
export function paceAfter(pace: Pace, gap: number, drawing: number): Pace {
  if (pace.every === 0) return pace;
  if (gap > AWAY_MS) {
    const before = pace.waited < SETTLE_MS ? pace.held : null;
    const held = before === null ? 0 : before + Math.min(gap, MOST_OF_ONE_MS);
    return held < LOOK_MS ? { ...pace, ...AFRESH, held } : { ...pace, ...AFRESH, every: 0 };
  }
  if (pace.waited < SETTLE_MS) return { ...pace, waited: pace.waited + gap };
  const looked = {
    ...pace,
    frames: pace.frames + 1,
    time: pace.time + gap,
    quick: pace.quick + (gap < SLOW_MS ? 1 : 0),
    drawing: pace.drawing + drawing,
  };
  if (looked.time < LOOK_MS) return looked;
  const apart = looked.time / looked.frames;
  const dear = (looked.drawing / looked.frames) * pace.every;
  if (pace.every === 1) {
    const slow = apart > (pace.slowScreen ? TOO_SLOW_MS : SLOW_MS) || dear > DEAR_MS;
    return { ...pace, ...AFRESH, every: slow ? 2 : 1 };
  }
  if (apart > TOO_SLOW_MS || dear > 2 * DEAR_MS) return { ...pace, ...AFRESH, every: 0 };
  // Not one quick frame among those nothing of ours was drawn in: it is the screen that is slow, not the page.
  if (!pace.slowScreen && looked.quick === 0) return { ...pace, ...AFRESH, every: 1, slowScreen: true };
  return { ...pace, ...AFRESH };
}
