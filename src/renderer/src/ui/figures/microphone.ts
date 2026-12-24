import type { Figure, P } from './iso';
import { arc, drawing, lean, mix, plane, X, Y, Z } from './iso';

/** A microphone on its stand: it turns up to whoever speaks. */
const ACROSS: P = [-Math.SQRT1_2, Math.SQRT1_2, 0];
const TOWARD: P = [Math.SQRT1_2, Math.SQRT1_2, 0];
const JOINT: P = [0, 0, 50];

export const figure: Figure = (t) => {
  const pen = drawing();
  const floor = (z: number, r: number, steps = 40) => arc(plane([0, 0, z], X, Y), 0, 0, r, 0, 360, steps);
  pen.solid([...floor(0, 27), ...floor(4, 27)], 'left');
  pen.face(floor(4, 27), 'up');
  pen.line(floor(4, 20), 'low');
  pen.solid([...floor(4, 2.2, 12), ...floor(46, 2.2, 12)], 'left', 'mid');
  // It lies across the eye, to the left and up.
  const nod = mix(14, 44, t);
  const ahead = lean(ACROSS, Z, nod);
  const over = lean(ACROSS, Z, nod + 90);
  const along = plane(JOINT, ahead, over);
  const ring = (at: number, r: number, from = 0, to = 360) =>
    arc(plane(along(at, 0), TOWARD, over), 0, 0, r, from, to, 24);
  pen.solid([...ring(-36, 4.4), ...ring(12, 7.6)], 'left');
  pen.line(ring(-24, 5.3, -70, 110), 'low');
  pen.face([along(-8, 2), along(-2, 2), along(-2, -1), along(-8, -1)], 'up', 'mid');
  const [middle, r] = [24, 14];
  const grille = (degrees: number) => {
    const up = (degrees * Math.PI) / 180;
    return [middle + r * Math.sin(up), r * Math.cos(up)] as const;
  };
  pen.solid(Array.from({ length: 15 }, (_, i) => ring(...grille(-50 + i * 10))).flat(), 'up');
  // The wires of its head, on the side that is seen.
  for (const up of [24, 48, 70]) pen.line(ring(...grille(up), -72, 108), 'low');
  pen.solid([...ring(11, 9), ...ring(15, 10.6)], 'left', 'gold');
  pen.solid([...floor(46, 5, 16), ...floor(40, 3.4, 16)], 'left', 'mid');
  return pen.strokes;
};
