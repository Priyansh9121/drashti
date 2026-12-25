/*
 * What the line figures are drawn with (alpha.31; ui/drawing/LineFigure.tsx): solids of true points in space, seen from the
 * front right and above, every length on the three axes alike. A solid is opaque, and is drawn after what stands behind
 * it: so its hidden lines are hidden, as on a workshop drawing. x goes to the right, y to the left, both toward the
 * eye; z goes up.
 */
export type P = readonly [x: number, y: number, z: number];
/** A line's strength: a silhouette, an edge within it, what recedes; and the one line in the set's metal. */
export type Ink = 'edge' | 'mid' | 'low' | 'gold';
/** How a face stands to the light, which falls from above on the left: up, to the left, to the right. */
export type Tone = 'up' | 'left' | 'right' | 'bare';
export interface Stroke {
  d: string;
  ink: Ink;
  tone: Tone;
}
/** A figure `t` of the way into its answer (0 at rest, 1 answered). It has as many strokes at every `t`. */
export type Figure = (t: number) => Stroke[];

const COS = Math.cos(Math.PI / 6);
type Flat = readonly [number, number];
export const seen = ([x, y, z]: P): Flat => [(x - y) * COS, (x + y) / 2 - z];
const say = (v: number): string => String(Math.round(v * 10) / 10);
const path = (points: readonly Flat[], shut: boolean): string =>
  points.length === 0 ? '' : `M${points.map(([x, y]) => `${say(x)} ${say(y)}`).join('L')}${shut ? 'Z' : ''}`;

export const mix = (from: number, to: number, at: number): number => from + (to - from) * at;
/** The part of an answer that lies between two of its moments, 0 to 1. */
export const part = (t: number, from: number, to: number): number =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

/** The part of the paper a figure is seen on, as large for every one: its middle, at rest and answered, in the middle. */
export function viewOf(figure: Figure, wide = 176, high = 150): string {
  const numbers = [0, 0.5, 1].flatMap((t) =>
    figure(t).flatMap(({ d }) => (d.match(/-?\d+(?:\.\d+)?/gu) ?? []).map(Number)),
  );
  const middle = (axis: 0 | 1) => {
    const all = numbers.filter((_, i) => i % 2 === axis);
    return (all.reduce((a, b) => Math.min(a, b)) + all.reduce((a, b) => Math.max(a, b))) / 2;
  };
  return `${say(middle(0) - wide / 2)} ${say(middle(1) - high / 2)} ${String(wide)} ${String(high)}`;
}

/** The outline round points on the paper (Andrew's monotone chain). */
function round(points: readonly Flat[]): Flat[] {
  const all = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: readonly Flat[]) => {
    const kept: Flat[] = [];
    for (const p of from) {
      for (;;) {
        const b = kept.at(-1);
        const a = kept.at(-2);
        if (!a || !b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(all), ...half(all.reverse())];
}

/** A place in space for a drawing on a plane: `a` and `b` along two of its directions, from a corner. */
export type Plane = (a: number, b: number) => P;
export const plane =
  (from: P, u: P, v: P): Plane =>
  (a, b) => [from[0] + a * u[0] + b * v[0], from[1] + a * u[1] + b * v[1], from[2] + a * u[2] + b * v[2]];
export const X: P = [1, 0, 0];
export const Y: P = [0, 1, 0];
export const Z: P = [0, 0, 1];
/** A direction in the plane of two others, turned from the first toward the second. */
export const lean = (u: P, v: P, degrees: number): P => {
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
};

/** A rectangle with round corners on a plane. */
export function rect(on: Plane, w: number, h: number, r = 0): P[] {
  if (r === 0) return [on(0, 0), on(w, 0), on(w, h), on(0, h)];
  const corners: [number, number, number][] = [
    [w - r, h - r, 0],
    [r, h - r, 90],
    [r, r, 180],
    [w - r, r, 270],
  ];
  return corners.flatMap(([a, b, from]) => arc(on, a, b, r, from, from + 90, 5));
}
/** An arc round a point of a plane, in degrees. */
export function arc(on: Plane, a: number, b: number, r: number, from = 0, to = 360, steps = 40): P[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const turn = (mix(from, to, i / steps) * Math.PI) / 180;
    return on(a + r * Math.cos(turn), b + r * Math.sin(turn));
  });
}

/** Draws a figure: each thing over those before it, so what is behind is drawn first. */
export function drawing() {
  const strokes: Stroke[] = [];
  const put = (d: string, ink: Ink, tone: Tone) => {
    strokes.push({ d, ink, tone });
  };
  const pen = {
    strokes,
    line(points: readonly P[], ink: Ink = 'mid') {
      put(path(points.map(seen), false), ink, 'bare');
    },
    face(points: readonly P[], tone: Tone, ink: Ink = 'mid') {
      put(path(points.map(seen), true), ink, tone);
    },
    /** What lies between all of these, as one solid: its silhouette. */
    solid(points: readonly P[], tone: Tone, ink: Ink = 'edge') {
      put(path(round(points.map(seen)), true), ink, tone);
    },
    /** A flat thing with a thickness: `face` is the side that is seen, and it goes away from the eye by `back`. */
    slab(face: readonly P[], back: P, tone: Tone, side: Tone, ink: Ink = 'mid') {
      const behind = face.map((p): P => [p[0] + back[0], p[1] + back[1], p[2] + back[2]]);
      pen.solid([...face, ...behind], side);
      pen.face(face, tone, ink);
    },
    /** A block, by its corner that is farthest from the eye on the floor, and its three lengths. */
    block([x, y, z]: P, w: number, d: number, h: number) {
      const p = (i: number, j: number, k: number): P => [x + i * w, y + j * d, z + k * h];
      pen.face([p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)], 'left', 'mid');
      pen.face([p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)], 'right', 'mid');
      pen.face([p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], 'up', 'mid');
      put(
        path(round([p(0, 1, 0), p(1, 1, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), p(0, 1, 1)].map(seen)), true),
        'edge',
        'bare',
      );
    },
  };
  return pen;
}
