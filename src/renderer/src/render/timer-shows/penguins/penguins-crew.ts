import type { Cell } from '../kit';
import { between, chance, mix, settle, smooth, unit } from '../kit';
import { type Part, PARTS, type PartName } from './penguins-atlas';
import { OF_SPLASH, type Seen, SPLASHES } from './penguins-gl';
import { KIND, MOST, TOLD } from './penguins-shaders';
import { NEAR, type Spot } from './penguins-snow';

/*
 * The ten penguins of the slide: who they are, when each goes, and how each of their pictures is laid (alpha.32). Everything
 * is worked out from `c`, the seconds that are left (below nought after zero), in the points of the render.
 */

/** Who they are, in the order they go. */
export const CLIMBER = 0;
export const RINGED = 2;
export const SKIER = 3;
export const SLEEPER = 4;
export const PARASOL = 5;
export const LARGE = 6;
export const SHY = 7;
export const BUILDER = 8;
export const CHICK = 9;

/** The seconds left as each goes in, and so as it sets out: a push, the slide, and the flight. */
export const wetAt = (i: number): number => 9 - i;
export const RUN = 2.55;
export const PUSH = 0.42;
export const FLY = 0.95;
export const goAt = (i: number): number => wetAt(i) + RUN;
/** From here on nobody goes back to the end any more. */
export const CALM = 14;

/** The queue: the first stands here, the others behind it; and here one looks over the edge. */
export const FIRST = 640;
export const EDGE = 684;
const SLOT = 94;
export const slotX = (n: number): number => FIRST - SLOT * n;
export const groundAt = (x: number): number => 460 + 19 * smooth(between(x, 560, 690));
/** How far from us each stands there, so that they stand before and behind each other. */
export const FAR_OFF = [7.6, 7.74, 7.62, 7.86, 7.9, 7.5, 8.06, 7.66, 7.7];
/** The slide's lip, and where they go in. */
export const LIP = { x: 1458, y: 752 };
export const POOL = 972;
export const landsAt = (i: number): number => 1698 + 50 * (chance(i, 61) - 0.5);
/** Their places in the water, one beside the other along the foot of the picture. */
export const rowX = (i: number): number => 112 + 188 * i;
export const ROW = 1046;
/** Points of a unit there, and how much of one is under water. */
export const ROW_UNIT = 262;
export const sunk = (i: number): number => (i === CHICK ? 0.16 : i === LARGE ? 0.6 : 0.53);
/** A slow wave that runs along the row. */
export const swell = (t: number, i: number): number => 5 * Math.sin(t / 560 - i * 0.75);

/** One moment, and what is laid down for it. */
export interface Scene {
  c: number;
  t: number;
  seen: Seen;
}

export const newSeen = (): Seen => ({
  ...{ seconds: 0, dusk: 0, water: 1200, heave: 0, snow: 1, many: 0, row: 0, thrown: 0 },
  crew: new Float32Array(MOST * TOLD),
  splashes: new Float32Array(SPLASHES * OF_SPLASH),
});

/** How a picture is laid: `unit` points for one unit of it; its other numbers are what is usual unless told. */
export interface Lay {
  turn?: number;
  /** Across and up, as shares; below nought it looks the other way. */
  wide?: number;
  tall?: number;
  /** How far away it is, where something nearer may hide it. */
  far?: number;
  /** The height of the water it stands in. */
  wet?: number;
  a?: number;
  /** How far over its feet it turns, in units. */
  about?: number;
}
const put = (
  seen: Seen,
  kind: number,
  part: readonly [number, number, number, number, number, number, ...number[]],
  x: number,
  y: number,
  size: number,
  { turn = 0, wide = 1, tall = 1, far = 0, wet = 0, a = 1 }: Lay,
  about = 0,
): void => {
  if (a <= 0.003 || seen.many >= MOST) return;
  const { crew } = seen;
  const n = seen.many++ * TOLD;
  crew[n] = x;
  crew[n + 1] = y;
  crew[n + 2] = turn;
  crew[n + 3] = kind;
  for (let i = 0; i < 6; i++) crew[n + 4 + i] = part[i] ?? 0;
  crew[n + 10] = size * wide;
  crew[n + 11] = size * tall;
  crew[n + 12] = far;
  crew[n + 13] = wet;
  crew[n + 14] = unit(a);
  crew[n + 15] = about;
};
const SIDE_ON = 0.6;
/** Lays one of the pictures with its feet at a place. */
export function lay(
  { seen }: Scene,
  name: PartName,
  x: number,
  y: number,
  size: number,
  how: Lay = {},
): void {
  const part: Part = PARTS[name];
  const about = (how.about ?? 0) * part[6];
  const { wide = 1, a = 1 } = how;
  if (Math.abs(wide) >= SIDE_ON) {
    put(seen, KIND.bird, part, x, y, size / part[6], how, about);
    return;
  }
  // As it turns round it is never thinner than this: it goes over into itself, seen from its other side.
  const to = between(wide, -0.24, 0.24);
  const [left, right] = [1 - unit(to * 2 - 1), unit(to * 2)];
  put(seen, KIND.bird, part, x, y, size / part[6], { ...how, wide: -SIDE_ON, a: a * left }, about);
  put(seen, KIND.bird, part, x, y, size / part[6], { ...how, wide: SIDE_ON, a: a * right }, about);
}
const DISC = [0, 0, 2, 2, 1, 1] as const;
/** Something round without a picture: a shade, a ring, a puff of snow, the water about a swimmer. */
export function round(
  { seen }: Scene,
  kind: Exclude<keyof typeof KIND, 'bird'>,
  x: number,
  y: number,
  wide: number,
  high: number,
  a: number,
  how: Lay = {},
): void {
  put(seen, KIND[kind], DISC, x, y, 1, { ...how, wide, tall: high, a });
}
/** The shade under one that stands, longer on the side away from the sun. */
export const shade = (s: Scene, x: number, y: number, size: number, far = 0, a = 0.62): void => {
  round(s, 'shade', x - 0.07 * size, y - 0.015 * size, 0.36 * size, 0.075 * size, a, { far });
};
/** The moments of its flight a splash is rendered at, 0 to 1, and how wide and high it is then. */
const MOMENTS = [0.06, 0.15, 0.28, 0.44, 0.64, 0.86] as const;
const broad = (a: number): number => 0.17 + 0.72 * a;
const tallAt = (a: number): number => Math.max(0.05, 4 * a * (1 - a));
/** How long a splash flies, seconds: a higher one longer. */
const flight = (high: number): number => Math.sqrt(high / 420);
/** Water thrown up at a place, `age` seconds ago: `high` as it goes, its crown, and drops and spray told beside it. */
export function splash(
  s: Scene,
  x: number,
  y: number,
  high: number,
  age: number,
  salt: number,
  before = false,
): void {
  const { seen } = s;
  const a = age / flight(high);
  if (a <= 0 || a > 1.4 || seen.thrown >= SPLASHES) return;
  const n = seen.thrown++ * OF_SPLASH;
  const { splashes } = seen;
  splashes[n] = x;
  splashes[n + 1] = y;
  splashes[n + 2] = high;
  splashes[n + 3] = age;
  splashes[n + 4] = salt;
  splashes[n + 5] = 1;
  splashes[n + 6] = before ? 1 : 0;
  if (a > 1.06) return;
  // From one of its pictures to the next: each is stretched to where the water is just then.
  let i = 0;
  while (i < MOMENTS.length - 2 && (MOMENTS[i + 1] ?? 1) < a) i++;
  const [m0, m1] = [MOMENTS[i] ?? 0.06, MOMENTS[i + 1] ?? 0.86];
  const w = smooth(between(a, m0, m1));
  const gone = smooth(unit(a / 0.05)) * (1 - smooth(between(a, 0.74, 1.04)));
  const side = salt % 2 ? 1 : -1;
  const now = Math.min(a, 0.95);
  for (const [k, m, has] of [
    [i, m0, 1 - unit(w * 2 - 1)],
    [i + 1, m1, unit(w * 2)],
  ] as const)
    lay(s, `splash${String(k)}` as PartName, x, y, high, {
      wide: (side * broad(a)) / broad(m),
      tall: tallAt(now) / tallAt(m),
      a: has * gone,
    });
}
/** Rings that run out from where something went in, `age` seconds ago. */
export function rings(s: Scene, x: number, y: number, age: number, size: number): void {
  for (let i = 0; i < 2; i++) {
    const q = (age - 0.28 * i) / 1.7;
    if (q <= 0 || q >= 1) continue;
    const r = size * (0.25 + 1.3 * settle(q));
    round(s, 'ring', x, y, r, r * 0.25, smooth(unit(q * 8)) * (1 - q) ** 1.3, { wet: i });
  }
}
/** Loose snow thrown up `age` seconds ago. */
export function powder(
  s: Scene,
  x: number,
  y: number,
  age: number,
  size: number,
  salt: number,
  far = 0,
): void {
  const q = age / 0.75;
  if (q <= 0 || q >= 1) return;
  for (let i = 0; i < 6; i++) {
    const side = chance(i, salt) * 2 - 1;
    const r = size * (0.16 + 0.2 * chance(i, salt + 1)) * (0.7 + 0.9 * q);
    const px = x + side * size * (0.25 + 0.8 * Math.sqrt(q));
    const py = y - size * (0.15 + 0.9 * chance(i, salt + 2)) * 2.6 * q * (1.1 - q);
    round(s, 'puff', px, py, r, r, 0.62 * smooth(unit(q * 8)) * (1 - q) ** 1.2, {
      wet: i + salt * 0.37,
      far,
    });
  }
}

/** Points of a unit, so far away. */
export const sized = (far: number): number => NEAR / far;
/** Walking as penguins do: from side to side. `step` counts its steps. */
export const waddle = (step: number, how = 1): number => 0.11 * Math.sin(step * Math.PI) * how;
export const lifted = (step: number): number => 7 * Math.abs(Math.sin(step * Math.PI));
export const hop = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));
/** Breathing, a little out of step with each other. */
export const breath = (t: number, i: number): number => 1 + 0.008 * Math.sin(t / 520 + i * 1.9);
/** How far one's eyes are shut: a blink now and then, each in its own time. */
export function blink(t: number, i: number): number {
  const every = 3300 + 2300 * chance(i, 11);
  const at = (t + 9000 * chance(i, 12)) % every;
  return at > 230 ? 0 : smooth(unit(at / 60)) * smooth(unit((230 - at) / 80));
}
/** One of them with its eyes: open, or shut over them. */
export function alive(
  s: Scene,
  name: PartName & `${'stand' | 'climb' | 'chick' | 'build'}${string}`,
  i: number,
  x: number,
  y: number,
  size: number,
  how: Lay = {},
  shut = blink(s.t, i),
): void {
  lay(s, name, x, y, size, how);
  const lids = `shut_${name}`;
  if (shut > 0 && lids in PARTS) lay(s, lids as PartName, x, y, size, { ...how, a: shut * (how.a ?? 1) });
}

/** How one who lies or sits on the slide is turned as it goes there; it turns about where the way does. */
export function along({ dx, dy }: Spot, how = 1): Lay {
  const wide = dx / Math.hypot(dx, 0.22);
  return { wide, turn: Math.atan2(dy, Math.max(0.45, Math.abs(dx))) * wide * Math.abs(wide) * how };
}
export const slid = (a: number): number => {
  const p = between(a, PUSH, RUN - FLY);
  return 0.105 + 0.895 * (0.34 * p + 0.66 * p ** 2.1);
};
/** Its middle as it flies from the lip into the water, 0 to 1. */
const [UP, FALL] = [820, 2150];
export const flightX = (i: number, q: number): number => mix(LIP.x, landsAt(i), q);
export const flightY = (q: number): number => {
  const s = q * FLY;
  const [from, to] = [LIP.y - 110, POOL - 10];
  return from - UP * s + (FALL * s * s) / 2 + (to - from + UP * FLY - (FALL * FLY * FLY) / 2) * q;
};
/** Where the smallest sits: on the upper dot of the time's colon. */
export function colonOf(cells: readonly Cell[]): Cell | null {
  return cells.find((cell) => cell.ch === ':') ?? null;
}
