import type { Figure, P } from './iso';
import { arc, drawing, lean, mix, plane, rect, X, Y, Z } from './iso';

/** A music stand with its sheet: the sheet comes up from the ledge. */
export const figure: Figure = (t) => {
  const pen = drawing();
  for (const [x, y] of [
    [-27, -8],
    [22, -22],
    [12, 26],
  ] as const)
    pen.line(
      [
        [0, 0, 16],
        [x, y, 0],
      ],
      'edge',
    );
  const post = (z: number, r: number) => arc(plane([0, 0, z], X, Y), 0, 0, r, 0, 360, 12);
  pen.solid([...post(6, 1.6), ...post(54, 1.6)], 'left', 'edge');
  pen.solid([...post(24, 2.8), ...post(29, 2.8)], 'left', 'mid');
  // The desk leans back from the reader.
  const up = lean(Y, Z, 114);
  const away = lean(Y, Z, 204);
  const desk = plane([-37, 10, 46], X, up);
  pen.slab(rect(desk, 74, 50, 3), [away[0] * 2, away[1] * 2, away[2] * 2], 'left', 'right', 'edge');
  const sheet = (from: number, rise: number, title: 'gold' | 'mid') => {
    const on = (a: number, b: number): P => desk(from + a, 1 + b + rise);
    pen.face(rect(on, 31, 42, 1), 'up', rise > 0 || title === 'gold' ? 'edge' : 'mid');
    pen.line([on(5, 36), on(19, 36)], title);
    for (const b of [30, 27, 24, 17, 14, 11]) pen.line([on(5, b), on(26, b)], 'low');
  };
  sheet(4, 0, 'mid');
  sheet(39, mix(0, 17, t), 'gold');
  const ledge = plane([-37, 10, 46], X, Y);
  pen.slab(rect(ledge, 74, 5), [0, 0, -2], 'up', 'left', 'edge');
  return pen.strokes;
};
