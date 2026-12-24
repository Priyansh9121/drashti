import type { Figure, P, Plane } from './iso';
import { drawing, mix, part } from './iso';

/** An open book of slides: a leaf of it turns. */
const DEEP = 66;
const WIDE = 48;
const STEPS = 9;
/** How high a page's paper lies, `s` of the way out from the back of the book. */
const swell = (s: number) => 5 + 5 * Math.sin(Math.PI * Math.min(1, s * 1.25) ** 0.55) * (1 - s * 0.55);
const along = (from: number, to: number) =>
  Array.from({ length: STEPS + 1 }, (_, i) => mix(from, to, i / STEPS));

export const figure: Figure = (t) => {
  const pen = drawing();
  /** A slide drawn on paper that is not flat: `on` takes shares of its width and its depth. */
  const slide = (on: Plane, title: 'gold' | 'mid') => {
    const across = (b: number, a0: number, a1: number) => along(a0, a1).map((a) => on(a, b));
    pen.line([...across(0.16, 0.16, 0.86), ...across(0.56, 0.86, 0.16), on(0.16, 0.16)], 'mid');
    pen.line(across(0.28, 0.27, 0.62), title);
    pen.line(across(0.38, 0.27, 0.75), 'low');
    pen.line(across(0.46, 0.27, 0.68), 'low');
    pen.line(across(0.68, 0.16, 0.86), 'low');
    pen.line(across(0.78, 0.16, 0.7), 'low');
  };
  pen.block([-WIDE - 3, -3, 0], 2 * WIDE + 6, DEEP + 6, 3);
  for (const side of [-1, 1]) {
    const on: Plane = (a, b) => [side * a * WIDE, b * DEEP, 3 + swell(a)];
    const edge = (b: number) => along(0, 1).map((a) => on(a, b));
    if (side === 1) pen.face([[WIDE, 0, 3], [WIDE, DEEP, 3], on(1, 1), on(1, 0)], 'right');
    pen.face([[0, DEEP, 3], ...edge(1), [side * WIDE, DEEP, 3]], 'left');
    pen.face([...edge(0), ...edge(1).reverse()], 'up', 'edge');
    if (side === -1) slide((a, b) => on(1 - a, b), 'mid');
    else slide(on, 'mid');
  }
  // The leaf bends as it is lifted, most half-way.
  const lift = mix(16, 74, t);
  const bend = 26 + 30 * Math.sin(Math.PI * part(t, 0, 1.25));
  const leaf: P[] = [];
  let x = 0;
  let z = 3 + swell(0);
  for (let i = 0; i <= STEPS; i++) {
    leaf.push([x, 0, z]);
    const turn = ((lift + bend * (1 - i / STEPS) - bend * 0.35) * Math.PI) / 180;
    x += ((WIDE - 1) / STEPS) * Math.cos(turn);
    z += ((WIDE - 1) / STEPS) * Math.sin(turn);
  }
  const paper: Plane = (a, b) => {
    const at = Math.min(STEPS - 1e-6, Math.max(0, a * STEPS));
    const from = leaf[Math.floor(at)] ?? leaf[0] ?? [0, 0, 0];
    const to = leaf[Math.floor(at) + 1] ?? from;
    return [mix(from[0], to[0], at % 1), b * DEEP, mix(from[2], to[2], at % 1)];
  };
  pen.face([...along(0, 1).map((a) => paper(a, 0)), ...along(1, 0).map((a) => paper(a, 1))], 'up', 'edge');
  slide(paper, 'gold');
  return pen.strokes;
};
