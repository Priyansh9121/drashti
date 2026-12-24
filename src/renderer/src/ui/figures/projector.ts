import type { Figure } from './iso';
import { arc, drawing, mix, plane, rect, X, Y, Z } from './iso';

/** A projector and its screen: its light opens on it. */
export const figure: Figure = (t) => {
  const pen = drawing();
  const wall = plane([-50, -34, 6], Y, Z);
  // The screen on its feet.
  pen.line([wall(12, 0), wall(12, -12)], 'mid');
  pen.line([wall(68, 0), wall(68, -12)], 'mid');
  pen.slab(rect(wall, 80, 52), [-2.5, 0, 0], 'right', 'left', 'edge');
  // The light, from a slit to the whole of the screen.
  const open = mix(0.16, 1, t);
  const [w, h] = [33 * mix(0.72, 1, t), 20 * open];
  const light = [wall(40 - w, 26 - h), wall(40 + w, 26 - h), wall(40 + w, 26 + h), wall(40 - w, 26 + h)];
  const lens = plane([28, 6, 13], Y, Z);
  const [a, b, c, d] = light;
  if (a && b && c && d) {
    pen.line([lens(-3, -3), a], 'low');
    pen.line([lens(-3, 3), d], 'low');
    pen.face(light, 'up', 'gold');
    pen.line([lens(3, 3), c], 'low');
    pen.line([lens(3, -3), b], 'low');
  }
  // The projector, from behind.
  pen.solid(
    [...arc(lens, 0, 0, 6, 0, 360, 24), ...arc(plane([34, 6, 13], Y, Z), 0, 0, 6, 0, 360, 24)],
    'left',
    'mid',
  );
  const floor = plane([32, -16, 22], X, Y);
  pen.slab(rect(floor, 34, 44, 6), [0, 0, -18], 'up', 'right', 'edge');
  pen.line(arc(floor, 11, 32, 5, 0, 360, 24), 'mid');
  pen.line([floor(24, 10), floor(24, 22)], 'mid');
  const back = plane([66, -16, 4], Y, Z);
  for (const y of [12, 17, 22, 27, 32]) pen.line([back(y, 5), back(y, 13)], 'low');
  return pen.strokes;
};
