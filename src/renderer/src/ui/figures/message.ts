import type { Figure } from './iso';
import { drawing, mix, plane, rect, X, Z } from './iso';

/** A letter in its envelope: it comes up to be read. */
const [WIDE, HIGH] = [84, 52];

export const figure: Figure = (t) => {
  const pen = drawing();
  const at = (y: number) => plane([-WIDE / 2, y, 0], X, Z);
  const back = at(-7);
  pen.slab(rect(back, WIDE, HIGH), [0, -1.5, 0], 'right', 'right', 'edge');
  // The flap stands open behind it.
  pen.face([back(0, HIGH), back(WIDE, HIGH), back(WIDE / 2, HIGH + 30)], 'left', 'edge');
  const sheet = plane(at(-3)(7, mix(5, 27, t)), X, Z);
  pen.slab(rect(sheet, WIDE - 14, 54, 1.5), [0, -1, 0], 'up', 'right', 'edge');
  pen.line([sheet(9, 44), sheet(35, 44)], 'gold');
  for (const [b, to] of [
    [36, 61],
    [30, 57],
    [24, 61],
    [18, 48],
  ] as const)
    pen.line([sheet(9, b), sheet(to, b)], 'low');
  // The pocket: its two sides, then the part that is folded up over them.
  const front = at(0);
  const middle = front(WIDE / 2, 22);
  pen.face([front(WIDE, 0), at(-8.5)(WIDE, 0), at(-8.5)(WIDE, HIGH), front(WIDE, HIGH)], 'right', 'mid');
  pen.face([front(0, 0), middle, front(0, HIGH)], 'left', 'mid');
  pen.face([front(WIDE, 0), middle, front(WIDE, HIGH)], 'left', 'mid');
  pen.face([front(0, 0), front(WIDE, 0), front(WIDE / 2, 29)], 'left', 'edge');
  pen.line([front(0, HIGH), front(0, 0), front(WIDE, 0), front(WIDE, HIGH)], 'edge');
  return pen.strokes;
};
