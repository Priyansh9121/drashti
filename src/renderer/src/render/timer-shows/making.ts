import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from './frame';
import { madeHere } from './paint';

/*
 * The pictures of an animated timer that is up, made while nobody waits for them (alpha.31). Where none were made ahead
 * (ShowsAhead.tsx: a timer put up as soon as it is made), those of its first moment come first, a few at a time, and its
 * time stands alone until then; and without a graphics chip those of its next seconds after that, so that no picture is
 * made in the frame that is to have it: the lotus with one more petal open held an old computer for half a second.
 */

export interface Making {
  /** Until when, by the engine's clock, all of them are made; -Infinity: not even those of its first moment. */
  readonly to: number;
  /** What it was at that time: a timer paused, set or shown otherwise since then is another. */
  readonly was: string;
  /** The moment they are being made for, and when it is. */
  readonly of: ShowFrame | null;
  readonly at: number;
}
export const NONE_MADE: Making = { to: -Infinity, was: '', of: null, at: 0 };

/** This far ahead, a second after the other. */
const AHEAD_MS = 8000;
const STEP_MS = 1000;

/** What a moment's pictures are made from; not what only moves. */
const madeFrom = (f: ShowFrame): string =>
  [f.w, f.h, f.font, f.color, f.warn, f.text, Math.round((f.left ?? f.counted ?? 0) / 10)].join('|');

/** Makes a few more on the timer's own canvas, which is to be drawn on anew after that, or none where enough are made. */
export function makeMore(
  its: Making,
  ctx: CanvasRenderingContext2D,
  show: TimerShow,
  now: number,
  momentAt: (at: number) => ShowFrame,
): Making {
  const to = its.to > now && madeFrom(momentAt(its.to)) !== its.was ? now : its.to;
  // One moment until all of its pictures are made, the first however long it takes: the next ones may want others.
  const goes =
    its.of !== null &&
    (its.to === -Infinity || its.at >= now - STEP_MS) &&
    madeFrom(momentAt(its.at)) === madeFrom(its.of);
  const at = goes ? its.at : Math.max(now, to + STEP_MS);
  if (at > now + AHEAD_MS) return { ...its, to };
  const of = goes ? its.of : momentAt(at);
  return madeHere(ctx, show, of) ? { to: at, was: madeFrom(of), of: null, at } : { to, was: its.was, of, at };
}
