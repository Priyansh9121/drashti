import type { Figure, P } from './iso';
import { arc, drawing, mix, plane, rect, X, Z } from './iso';

/** A cable and its socket: the plug comes up to it. */
const SHAPE: readonly (readonly [a: number, b: number])[] = [
  [-13, 5],
  [13, 5],
  [13, -1],
  [9, -5],
  [-9, -5],
  [-13, -1],
];

export const figure: Figure = (t) => {
  const pen = drawing();
  const wall = plane([-34, -30, 14], X, Z);
  pen.slab(rect(wall, 60, 44, 5), [0, -5, 0], 'left', 'right', 'edge');
  // Two sockets, one over the other; the lower one is free.
  const mouth = (b: number, by: number) => SHAPE.map(([x, z]) => wall(30 + x * by, b + z * by));
  for (const b of [32, 13]) {
    pen.face(mouth(b, 1.12), 'up', 'mid');
    pen.face(mouth(b, 0.86), 'right', 'low');
  }
  const y = mix(26, -14, t);
  const at = (from: number, by: number) => SHAPE.map(([x, z]): P => [-4 + x * by, y + from, 27 + z * by]);
  pen.solid([...at(-12, 0.84), ...at(0, 0.84)], 'up', 'mid');
  const body = (from: number, grown = 0) =>
    rect(plane([-21 - grown, y + from, 18.5 - grown], X, Z), 34 + 2 * grown, 17 + 2 * grown, 4);
  pen.solid([...body(0), ...body(17)], 'up');
  pen.face(body(17), 'left', 'edge');
  const ring = (from: number, r: number) => arc(plane([-4, y + from, 27], X, Z), 0, 0, r, 0, 360, 18);
  pen.solid([...ring(17, 5), ...ring(26, 3.2)], 'left', 'mid');
  pen.face(ring(26, 3.2), 'left');
  // The cable hangs from the plug to the floor, and goes away along it.
  pen.line(
    Array.from({ length: 29 }, (_, i): P => {
      const s = i / 28;
      const drop = Math.min(1, s * 1.6);
      return [
        -4 + 62 * s ** 2.2,
        mix(y + 26, 66, Math.sin((Math.PI / 2) * Math.min(1, s * 1.35))) - 16 * s ** 4,
        27 * (1 - drop * drop * (3 - 2 * drop)),
      ];
    }),
    'gold',
  );
  return pen.strokes;
};
