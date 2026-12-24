import type { Figure, Ink } from './iso';
import { arc, drawing, plane, X, Z } from './iso';

/** A shelf of playlists, in binders: one of them comes forward. */
const BINDERS: readonly [wide: number, high: number][] = [
  [12, 52],
  [9, 46],
  [13, 56],
  [11, 50],
  [9, 43],
  [12, 53],
];
const CHOSEN = 3;

export const figure: Figure = (t) => {
  const pen = drawing();
  pen.block([-46, -4, -4], 92, 46, 4);
  pen.block([-46, -4, 0], 4, 42, 62);
  let x = -40;
  BINDERS.forEach(([wide, high], i) => {
    const out = i === CHOSEN ? 3 + 17 * t : 0;
    pen.block([x, out, 0], wide, 32, high);
    const back = plane([x, out + 32, 0], X, Z);
    const words: Ink = i === CHOSEN ? 'gold' : 'low';
    const middle = wide / 2;
    pen.line([back(middle, high - 8), back(middle, high - 26)], words);
    pen.line(arc(back, middle, 9, 2.6, 0, 360, 16), i === CHOSEN ? 'mid' : 'low');
    x += wide + 1.5;
  });
  return pen.strokes;
};
