import type { Figure, P } from './iso';
import { arc, drawing, lean, mix, plane, rect, X, Y, Z } from './iso';

/** A calendar on a desk: its leaf is lifted, and the next month is under it. */
const [WIDE, HIGH] = [76, 56];

export const figure: Figure = (t) => {
  const pen = drawing();
  const month = (turn: number, day: 'gold' | 'low') => {
    // Every leaf hangs from the rings: the farther it is turned up, the more it bends back.
    const on = (a: number, b: number): P => {
      const s = 1 - b / HIGH;
      const down = lean(Y, Z, -66 + turn * mix(0.55, 1, s));
      return [-WIDE / 2 + a, top[1] + down[1] * s * HIGH, top[2] + down[2] * s * HIGH];
    };
    const side = (a: number, b0: number, b1: number) =>
      Array.from({ length: 7 }, (_, i) => on(a, mix(b0, b1, i / 6)));
    pen.face([...side(0, 0, HIGH), ...side(WIDE, HIGH, 0)], turn === 0 ? 'left' : 'up', 'edge');
    pen.line([on(8, 46), on(34, 46)], day === 'gold' ? 'mid' : 'low');
    for (let i = 0; i <= 3; i++) pen.line([on(8, 6 + i * 11), on(68, 6 + i * 11)], 'low');
    for (let i = 0; i <= 5; i++) pen.line(side(8 + i * 12, 6, 39), 'low');
    pen.face([on(44, 17), on(56, 17), on(56, 28), on(44, 28)], 'up', day);
  };
  const top: P = [0, 4, HIGH * Math.sin((66 * Math.PI) / 180) + 2];
  const back = plane([-WIDE / 2, top[1], top[2]], X, lean(Y, Z, -114));
  // The tent's far side, its floor, and its near side.
  pen.face([back(0, 0), back(WIDE, 0), back(WIDE, HIGH), back(0, HIGH)], 'right', 'mid');
  const foot = plane([-WIDE / 2 - 2, -22, 0], X, Y);
  pen.slab(rect(foot, WIDE + 4, 52, 2), [0, 0, -2.5], 'up', 'left', 'mid');
  pen.face([[WIDE / 2, top[1], top[2]], back(WIDE, HIGH), [WIDE / 2, 27, 2]], 'right', 'mid');
  month(0, 'low');
  month(mix(3, 46, t), 'gold');
  for (let i = 0; i < 8; i++) {
    const ring = plane([-WIDE / 2 + 6 + i * 9.15, top[1], top[2]], Y, Z);
    pen.line(arc(ring, 0, 0, 3.4, -70, 215, 14), 'mid');
  }
  return pen.strokes;
};
