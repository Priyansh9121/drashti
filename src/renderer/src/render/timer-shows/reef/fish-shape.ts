import { KINDS } from './shoal';

/*
 * The shape of the reef's fish: the picture of each kind from the side (fish.webp), swelled as its body is. Points of a
 * grid for both sides: where on the picture's field, how thick there, and the way it looks.
 */

/** Where along the body its outline is told, from the nose; and how high and how thick it is there, of its most. */
const ALONG = [0, 0.03, 0.1, 0.22, 0.38, 0.54, 0.7, 0.86, 1];
const HIGH = [0.05, 0.22, 0.49, 0.85, 1, 0.91, 0.65, 0.37, 0.24];
const THICK = [0.08, 0.36, 0.7, 0.98, 1, 0.82, 0.54, 0.24, 0.08];
/** How deep each kind is for its length, and how large it lies in its field. */
const DEEP = { silver: 0.28, yellow: 0.66, orange: 0.34, green: 0.44 } as const;
const LAID = { silver: 1, yellow: 0.7, orange: 1, green: 1 } as const;
/** Its body is so long, from its nose at 0.45; and the field goes from the nose's side to the tail's. */
const BODY = 0.8;
const [NOSE, FRONT, BACK] = [0.45, 0.52, -0.7];
const [COLUMNS, ROWS] = [15, 8];

function told(by: readonly number[], at: number): number {
  if (at <= 0 || at >= 1) return 0;
  const i = ALONG.findIndex((one) => one > at);
  const [a = 0, b = 1] = [ALONG[i - 1], ALONG[i]];
  const p = (at - a) / (b - a);
  return (by[i - 1] ?? 0) * (1 - p) + (by[i] ?? 0) * p;
}

/** So many numbers for a point: x and height in its own lengths, thickness; its way outward. */
export const POINT = 6;
/** So many points draw one fish. */
export const POINTS = COLUMNS * ROWS * 12;

/** The points of every kind, one after the other, three for each triangle. */
export function fishShapes(): Float32Array {
  const all: number[] = [];
  for (const kind of KINDS) {
    const deep = DEEP[kind];
    const most = 0.21 * deep ** 0.6 * 0.42 * 1.35;
    const edge = 0.33 / LAID[kind];
    const point = (i: number, j: number, side: number): readonly number[] => {
      const x = FRONT + ((BACK - FRONT) * i) / COLUMNS;
      const s = (NOSE - x) / BODY;
      const high = Math.max(0.012, 0.5 * deep * told(HIGH, s));
      const thick = most * told(THICK, s);
      // The outer rows reach over the fins; those between lie on the body.
      const row = -Math.cos((Math.PI * Math.max(0, Math.min(ROWS - 2, j - 1))) / (ROWS - 2));
      const outer = j === 0 || j === ROWS;
      const z = outer ? Math.sign(j - 1) * edge : row * high;
      const round = outer ? 0 : Math.sqrt(Math.max(0, 1 - row * row));
      const lean = (told(THICK, s + 0.04) - told(THICK, s - 0.04)) * most * 10;
      const flat = thick < 1e-4 || outer;
      const n = flat ? [0, side, 0] : [lean * round, side * Math.max(0.06, round), row * 0.9];
      const size = Math.hypot(...n);
      return [x, z, side * thick * round, ...n.map((v) => v / size)];
    };
    for (const side of [-1, 1])
      for (let i = 0; i < COLUMNS; i++)
        for (let j = 0; j < ROWS; j++) {
          const [a, b, c, d] = [
            point(i, j, side),
            point(i + 1, j, side),
            point(i + 1, j + 1, side),
            point(i, j + 1, side),
          ];
          // The side that is seen goes round one way, on both.
          for (const one of side < 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) all.push(...one);
        }
  }
  return new Float32Array(all);
}
