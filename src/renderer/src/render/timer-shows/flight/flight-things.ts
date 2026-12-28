import { chance, mix, smooth, unit } from '../kit';
import type { Way } from './flight-way';

/*
 * What stands in the flight to sunrise and passes by: the hills, the banks of cloud, the cranes and the deodars. Each is
 * a part of one of the pictures at a place, written as numbers for the chip (flight-shaders.ts, THING_NET).
 */

/** Things of one kind for one drawing, far to near. */
export interface Things {
  many: number;
  readonly place: Float32Array;
  readonly part: Float32Array;
  readonly more: Float32Array;
}
export const things = (most: number): Things => ({
  many: 0,
  place: new Float32Array(4 * most),
  part: new Float32Array(4 * most),
  more: new Float32Array(4 * most),
});
/** Writes four numbers of thing `n`. */
function four(to: Float32Array, n: number, a: number, b: number, c: number, d: number): void {
  to[4 * n] = a;
  to[4 * n + 1] = b;
  to[4 * n + 2] = c;
  to[4 * n + 3] = d;
}

/** The spurs of the hills: how far after zero, which side, which of the three, how large. They come again after ROUND. */
const SPURS = [
  [17, 1, 2, 0.6],
  [31, -1, 0, 1],
  [46, 1, 1, 1],
  [70, -1, 2, 1.35],
  [98, 1, 0, 1.45],
  [130, -1, 1, 1.15],
  [160, 1, 2, 1.1],
  [192, -1, 0, 1.4],
  [226, 1, 1, 1.2],
] as const;
const ROUND = 256;
/** How far from the valley's middle each picture begins, and how wide and how low it is, in lengths. */
const [BEGINS, WIDE, LOW] = [[9, 10, 11], [26, 31, 38], -0.4];
/** How far away a hill comes out of the haze, and how near it goes out in the mist. */
const [FROM, FULL, FADES, GONE] = [250, 205, 21, 12];

/** The hills before us; `half`: half the width of the view, one length away. */
export function hillsAt(on: Things, way: Way, half: number): void {
  on.many = 0;
  const round = Math.floor(way.along / ROUND);
  for (let k = 2 * SPURS.length - 1; k >= 0; k--) {
    const spur = SPURS[k % SPURS.length];
    if (!spur) continue;
    const [at, side, which, size] = spur;
    const far = at + ROUND * (round + Math.floor(k / SPURS.length)) - way.along;
    if (far <= GONE || far >= FROM) continue;
    const large = size * (1 + far / 420);
    const wide = (WIDE[which] ?? 1) * large;
    const from = (BEGINS[which] ?? 9) * mix(1, large, 0.5);
    const reach = (half + 0.5) * 1.35 * far;
    const one = on.many++;
    four(on.place, one, side * from, side * (from + reach), LOW, LOW + 0.44 * wide);
    four(on.part, one, 0, reach / wide, (which + 1) / 3, which / 3);
    four(
      on.more,
      one,
      far,
      smooth(unit((FROM - far) / (FROM - FULL))) * smooth(unit((far - GONE) / (FADES - GONE))),
      0,
      0,
    );
  }
}

/** The range at the end of the valley, told 100 away: as wide as its camera saw it, and beyond that as in a glass. */
export function rangeAt(on: Things, way: Way, half: number): void {
  const wide = 100 * Math.max(1.02, (half + 0.2) * 1.3);
  on.many = 1;
  four(on.place, 0, -wide, wide, way.up - 5.8, way.up + 10.2);
  four(on.part, 0, (1.02 - wide / 100) / 2, (1.02 + wide / 100) / 2, 1, 0);
  four(on.more, 0, 100, 1, 0, 0);
}

/** One bank of the sea of cloud after another: how far apart, how wide its picture is and how high, in lengths. */
const [GAP, BANK, HIGH] = [6.5, 43.7, 6.55];
/** So high in that picture are the tops from which the eye's height is told. */
export const TOPS = 4.2;
export function banksAt(on: Things, way: Way, half: number, most: number): void {
  on.many = 0;
  const first = Math.floor(way.along / GAP);
  for (let k = most; k > 0; k--) {
    const n = first + k;
    const far = n * GAP - way.along;
    const large = 1 + far / 110;
    const [left, right] = [-(half + 0.5) * 1.25 * far, (half + 0.35) * 1.25 * far];
    const own = chance(n, 3);
    // Every other one is seen from behind, as in a glass.
    const turned = chance(n, 4) < 0.5 ? -1 : 1;
    const one = on.many++;
    // The far ones rise, so that they reach the horizon.
    const low = TOPS * (1 - large) + 0.5 * chance(n, 5) + 0.72 * way.over * smooth(unit(far / (most * GAP)));
    // What the next one hides is not drawn: only as far down as one sees between the two.
    const eye = TOPS + way.over;
    const seen = far > GAP + 1 ? eye - ((eye - low - 1.6 * large) * far) / (far - GAP) : low - 1;
    const foot = Math.max(low - 1, Math.min(low + 2.4, seen));
    four(on.place, one, left, right, foot, low + HIGH * large);
    four(
      on.part,
      one,
      own + (turned * left) / (BANK * large),
      own + (turned * right) / (BANK * large),
      1 - (foot - low) / (HIGH * large),
      0,
    );
    four(
      on.more,
      one,
      far,
      smooth(unit((most * GAP - far) / (3 * GAP))) * smooth(unit((far - 1.5) / 3)),
      0,
      0,
    );
  }
}

/** The cranes: where each flies, from the horizon and one length away, and how far away it is. */
const CRANES = [
  [0.153, -0.085, 0.36],
  [0.087, -0.111, 0.31],
  [0.234, -0.1, 0.31],
  [0.325, -0.122, 0.262],
  [0.001, -0.146, 0.262],
  [0.439, -0.158, 0.215],
] as const;
/** Their strokes on the sheet, and how long one takes, ms. */
const [ACROSS, DOWN] = [6, 4];
const STROKE = 1750;
export function cranesAt(on: Things, way: Way, t: number, half: number): void {
  on.many = 0;
  if (way.cranes <= 0) return;
  for (const [i, [x, y, far]] of CRANES.entries()) {
    const late = smooth(unit(way.cranes * 1.6 - 0.12 * i));
    const away = smooth(unit(way.gone * 1.25 - 0.05 * i));
    const wide = (0.0362 / far) * mix(1.7, 1, late) * mix(1, 0.3, away);
    // They come from the right, from beside us; at zero they rise and turn to the sun.
    const ax = Math.min(x, half * 0.72) + 0.006 * Math.sin(t / 2900 + i * 2.1) + (1 - late) * (half + 0.1);
    const ay = y + 0.005 * Math.sin(t / 2300 + i * 1.3) - 0.1 * (1 - late);
    const px = mix(ax, 0.17 + 0.026 * i, away);
    const py = mix(ay, 0.022 + 0.011 * ((i * 2) % 5), away) + 0.05 * Math.sin(Math.PI * away);
    const all = ACROSS * DOWN;
    const at = ((t / (STROKE * (1 + 0.07 * chance(i, 2))) + chance(i, 1)) % 1) * all;
    const n = Math.floor(at);
    const next = (n + 1) % all;
    const [u, v] = [(n % ACROSS) / ACROSS, Math.floor(n / ACROSS) / DOWN];
    const high = (wide * 1.28) / 2.36;
    const one = on.many++;
    four(on.place, one, px - wide / 2, px + wide / 2, py - high / 2, py + high / 2);
    four(on.part, one, u, u + 1 / ACROSS, v + 1 / DOWN, v);
    four(on.more, one, 0, smooth(unit(late * 5)), next, at - n);
  }
}

/** The deodars under us: how far in from the side of the view (left below zero), their tops, how tall, which of the two. */
const FIRS = [
  [-0.284, -0.253, 0.286, 1],
  [0.083, -0.278, 0.3, 0],
  [-0.206, -0.135, 0.367, 1],
  [0.014, -0.16, 0.41, 1],
  [-0.104, -0.014, 0.517, 0],
  [-0.161, -0.253, 0.37, 1],
  [-0.008, -0.092, 0.54, 0],
] as const;
export function firsAt(on: Things, way: Way, half: number, foot: number): void {
  on.many = 0;
  if (way.firs <= 0) return;
  const less = Math.min(1, half / 0.6);
  for (const [i, [x, y, tall, which]] of FIRS.entries()) {
    // They come up as we come down, the nearest from deepest; after zero we leave them behind.
    const low = (1 - way.firs) * (0.35 + 0.8 * tall) + 0.05 * way.gone * tall;
    const mid = x < 0 ? -half - x * less : half - x * less;
    const wide = 0.62 * tall * less;
    // Their feet are never seen.
    const top = Math.min(y, 0.84 * tall * less - foot - 0.02) - low;
    const flip = i % 2 === 0 ? 1 : -1;
    const one = on.many++;
    four(on.place, one, mid - (flip * wide) / 2, mid + (flip * wide) / 2, top - 0.84 * tall * less, top);
    four(on.part, one, which / 2, (which + 1) / 2, 1, 0);
    four(on.more, one, 0, 1, 0, 0);
  }
}
