import { SHOW_END_MS } from '../../../../shared/messages-and-timers/audience-timer';

/*
 * What an animated timer draws from (alpha.31): one moment of it. A show is a pure function of this and nothing else, so
 * every screen, a node and a phone's picture draw the same frame, a test can hold any moment, and a show keeps nothing
 * from the frame before (pictures made once and kept by their size and colours are fine).
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ShowFrame {
  /** The canvas, in its own pixels. */
  w: number;
  h: number;
  /** Where the numbers stand: read from the back of the hall, nothing brighter over them. */
  numbers: Box;
  /** The time as it is written, and as it was before it last changed. Empty at zero, where no time stands. */
  text: string;
  was: string;
  /** Milliseconds since it last changed; Infinity when it is not changing. */
  since: number;
  /** Milliseconds to zero, below zero past it; null for a clock or a count up, which have no end. */
  left: number | null;
  /** Milliseconds a count up has counted, still while it is paused; null for any other timer. */
  counted: number | null;
  /** The time left, 1 to 0; 1 for a timer with no end. */
  share: number;
  /** Milliseconds since it went up: for what moves all the time. */
  t: number;
  /** Milliseconds since zero, for the show's end (END_MS long, then it stands still); null before zero. */
  past: number | null;
  /** A message stands in its middle at zero: what is behind the words stays calm. */
  message: boolean;
  /** The time's colour when the operator chose one; null for the show's own. */
  color: string | null;
  /** The warning's colour, while the timer is in its warning; else null. */
  warn: string | null;
  /** The font families of the look, for `ctx.font`. */
  font: string;
}

/** Draws one moment on a cleared, see-through canvas. */
export type DrawShow = (ctx: CanvasRenderingContext2D, frame: ShowFrame) => void;

/** How tall the numbers of a panel in a corner are, as a share of it: on the whole screen they never are just this. */
export const CORNER_NUMBERS = 0.52;

/** How long a show's end at zero plays. */
export const END_MS = SHOW_END_MS;
