import { mix, smooth, unit } from '../kit';
import { type Ink, type Polar, type Shape, SHAPES } from './rangoli-design';

/*
 * When each part of the rangoli is strewn, and where its streams of powder come down: the same reckoning that rangoli.py
 * makes the map `when` with, so that the powder grows where a stream falls.
 */
const TURN = 2 * Math.PI;
/** The scene leaves a wider middle than the design: from here on, and the rings beyond a little closer. */
export const MIDDLE = 0.632;
const wider = (r: number): number =>
  MIDDLE + 0.012 + ((r - 0.508) * (1.036 - MIDDLE - 0.012)) / (1.036 - 0.508);

const sizeOf = (path: readonly Polar[]): number =>
  Math.abs(
    path.reduce((sum, [r, a], i) => {
      const [r1, a1] = path[(i + 1) % path.length] ?? [r, a];
      return sum + (r * r1 * Math.sin(a - a1)) / 2;
    }, 0),
  );
/** How long a part takes: its lines' length, its fields' size, its dots' number, once for all its folds together. */
function workOf(shape: Shape): number {
  switch (shape.kind) {
    case 'line':
      return shape.path.reduce((sum, [r, a], i) => {
        const [r0, a0] = shape.path[i - 1] ?? [r, a];
        return sum + Math.hypot(r - r0, r * (a - a0));
      }, 0.05);
    case 'field':
      return 0.05 + 42 * shape.paths.reduce((sum, path, i) => sum + sizeOf(path) * (i === 0 ? 1 : -1), 0);
    case 'band':
      return 0.05 + (42 * Math.PI * (shape.to ** 2 - shape.from ** 2)) / shape.folds;
    case 'dots':
      return 0.03 + 0.03 * shape.at.length;
  }
}

/** A part as it is strewn: from when to when (0 to 1), and how many of its folds lie beside each other and wait their turn. */
export interface Strewn {
  shape: Shape;
  from: number;
  to: number;
  turns: number;
  /** Where its one stream goes, in STEPS steps of a turn: from the middle, and about it from the fold's own middle. */
  way: Float32Array;
}
const STEPS = 160;

function wayOf(shape: Shape): (q: number) => Polar {
  switch (shape.kind) {
    case 'line': {
      const path = shape.path.map(([r, a]): Polar => [wider(r), a]);
      let long = 0;
      const lengths = path.map(([r, a], i) => {
        const [r0, a0] = path[i - 1] ?? [r, a];
        return (long += Math.hypot(r * Math.cos(a) - r0 * Math.cos(a0), r * Math.sin(a) - r0 * Math.sin(a0)));
      });
      return (q) => {
        const next = Math.max(
          1,
          lengths.findIndex((l) => l >= q * long),
        );
        const [[r0, a0], [r1, a1]] = [path[next - 1] ?? [1, 0], path[next] ?? [1, 0]];
        const [l0, l1] = [lengths[next - 1] ?? 0, lengths[next] ?? 1];
        const on = l1 > l0 ? unit((q * long - l0) / (l1 - l0)) : 1;
        return [mix(r0, r1, on), mix(a0, a1, on)];
      };
    }
    case 'field': {
      // From its inner end outwards, the stream going to and fro across it.
      const [first = []] = shape.paths;
      const path = first.map(([r, a]): Polar => [wider(r), a]);
      const far = shape.paths.flat().map(([r]) => wider(r));
      const [low, high] = [Math.min(...far), Math.max(...far)];
      return (q) => {
        const front = mix(low, high, q);
        const edges = path.flatMap(([r, a], i) => {
          const [r0, a0] = path[i - 1] ?? path.at(-1) ?? [r, a];
          return (r0 - front) * (r - front) <= 0 && r !== r0 ? [mix(a0, a, (front - r0) / (r - r0))] : [];
        });
        const swing = 0.5 + 0.4 * Math.sin(q * 9 * Math.PI);
        return [front, edges.length > 0 ? mix(Math.min(...edges), Math.max(...edges), swing) : 0];
      };
    }
    case 'band':
      return (q) => [
        wider(mix(shape.from, shape.to, 0.5 + 0.35 * Math.sin(q * 11 * Math.PI))),
        (q - 0.5) * (TURN / shape.folds),
      ];
    case 'dots':
      return (q) => {
        // From one dot to the next, in the last third of its time.
        const many = shape.at.length;
        const n = Math.min(many - 1, Math.floor(q * many));
        const [r, a] = shape.at[n] ?? [1, 0];
        const [r1, a1] = shape.at[n + 1] ?? [r, a];
        const on = unit((q * many - n - 0.72) / 0.28);
        return [mix(wider(r), wider(r1), on), mix(a, a1, on)];
      };
  }
}

const stepsOf = (way: (q: number) => Polar): Float32Array =>
  Float32Array.from({ length: 2 * STEPS + 2 }, (_, i) => way((i >> 1) / STEPS)[i % 2] ?? 0);

/** All of it, in its order: none has a hole before the next. */
export const STREWN: readonly Strewn[] = (() => {
  const works = SHAPES.map(workOf);
  const all = works.reduce((sum, own) => sum + own, 0);
  let done = 0;
  return SHAPES.map((shape, i) => {
    const from = done / all;
    done += works[i] ?? 0;
    return { shape, from, to: done / all, turns: shape.folds === 48 ? 3 : 1, way: stepsOf(wayOf(shape)) };
  });
})();

/** The most streams that fall at once. */
export const MOST = 24;
/** Where the streams come down when `lies` (0 to 1) of all is strewn. */
export interface Falling {
  ink: Ink;
  many: number;
  /** For each stream its distance from the middle and its angle about it. */
  at: Float32Array;
  /** How strong they are: they thin out where one part ends and the next begins. */
  strong: number;
}
/** Writes into `to` where the streams are; whether there are any. */
export function falling(lies: number, to: Falling): boolean {
  if (lies >= 1) return false;
  const part = STREWN.find((one) => one.to > lies);
  if (!part) return false;
  const { shape, turns } = part;
  const q = unit((lies - part.from) / (part.to - part.from));
  const turn = Math.min(turns - 1, Math.floor(q * turns));
  const own = q * turns - turn;
  const step = Math.min(STEPS - 1, Math.floor(own * STEPS));
  const on = own * STEPS - step;
  const r = mix(part.way[2 * step] ?? 0, part.way[2 * step + 2] ?? 0, on);
  const a = mix(part.way[2 * step + 1] ?? 0, part.way[2 * step + 3] ?? 0, on);
  to.ink = shape.ink;
  to.many = shape.folds / turns;
  to.strong = smooth(unit(own * 10)) * smooth(unit((1 - own) * 10));
  for (let i = 0; i < to.many; i++) {
    to.at[2 * i] = r;
    to.at[2 * i + 1] = a + ((i * turns + turn) / shape.folds) * TURN;
  }
  return true;
}
