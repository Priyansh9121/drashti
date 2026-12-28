import type { Box, ShowFrame } from '../frame';
import { type Cell, cells, LABEL_FOOT, labelled, unit } from '../kit';

/*
 * How the country of “Tortoise and hare” lies on a screen of any shape, and where the time stands over it. All is told in
 * the points of its picture, 1920 by 1080, from its upper left corner.
 */

/** The part of the picture that is seen, in its points, and how many of the screen's pixels one of them has. */
export interface Ground {
  x: number;
  y: number;
  w: number;
  h: number;
  one: number;
}
export const [WIDE, HIGH] = [1920, 1080];
/** On a wide screen as many points are seen from above to below at least; on a narrow one from side to side. */
const [LOW, NARROW] = [860, 1240];

/**
 * All of the picture at 16:9. A wide screen sees less of its sky, and on its left the meadow goes on; a narrow one sees the
 * side with the bed and the gate, and over it the wood goes on.
 */
export function groundOf(f: ShowFrame): Ground {
  const shape = f.w / f.h;
  const wide = shape >= WIDE / HIGH;
  const w = wide ? Math.max(WIDE, LOW * shape) : Math.max(HIGH * shape, NARROW);
  const h = w / shape;
  const aside = wide ? 0 : 30 * unit((WIDE - w) / (WIDE - NARROW));
  return { x: WIDE - w - aside, y: HIGH - h, w, h, one: f.w / w };
}

/** A box of the middle, between the label's foot (or the screen's top) and `foot`, a height of the picture. */
function boxOver(f: ShowFrame, tall: number, foot: number): Box {
  const g = groundOf(f);
  const top = f.h * (labelled(f) ? LABEL_FOOT + 0.01 : 0.045);
  const room = (foot - g.y) * g.one - top;
  const h = Math.min(tall * f.h, room);
  const w = Math.min(f.w * 0.84, h * 4.2);
  // Where there is much room it stands nearer to the middle.
  const middle = top + Math.max(h / 2, room * (f.h > f.w ? 0.46 : 0.32));
  return { x: (f.w - w) / 2, y: middle - h / 2, w, h };
}
/** The time stands before the dark of the wood, over the sleeper. */
export const raceTime = (f: ShowFrame): Box => boxOver(f, 0.3, 585);
/** Each of the last numbers stands there too, large. */
export const raceNumber = (f: ShowFrame): Box => boxOver(f, 0.46, 610);
/** Each character of the time in its place, no farther to the right than `until`. */
export function numbersOn(f: ShowFrame, _: Ground, until: number): Cell[] {
  const box = raceTime(f);
  return cells(f, { ...box, w: Math.min(box.w, until - box.x) });
}
