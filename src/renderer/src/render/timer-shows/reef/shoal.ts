import type { ShowFrame } from '../frame';
import { chance, mix, resting, smooth, unit } from '../kit';

/*
 * Where every fish of the reef swims (alpha.32), told in the points of the picture of 1920 by 1080 and in metres before us.
 * Each shoal goes round and round at its own place; with each of the last ten numbers one of them comes and swims in the
 * ring round it, and after zero the ring opens. All is told round the middle of the numbers, in ways of the ring: 1 is on
 * it, less is within, where no fish ever is.
 */

/** Everything in the water comes round to itself in this many seconds. */
export const ROUND = 60;

/** The kinds, in the order they are drawn: the farthest first. */
export const KINDS = ['silver', 'yellow', 'orange', 'green'] as const;
type Kind = (typeof KINDS)[number];

/** A shoal's place, on a wide screen and on a tall one; how wide, high and deep it goes round, how fast, how far apart. */
interface Home {
  wide: readonly [x: number, y: number];
  tall: readonly [x: number, y: number];
  round: readonly [x: number, y: number, z: number];
  seconds: number;
  apart: readonly [x: number, y: number, along: number];
  /** Metres before us, there and in the ring; its length in metres, there and in the ring. */
  far: readonly [home: number, ring: number];
  long: readonly [home: number, ring: number];
  /** Which way it comes from, when it is first seen. */
  from: readonly [x: number, y: number];
  /** Where it is seen from the numbers' middle, as an angle from the top. */
  side: number;
}
const HOMES: Readonly<Record<Kind, Home>> = {
  silver: {
    wide: [-0.12, -1.16],
    tall: [0, -1],
    round: [0.92, 0.035, 1.9],
    seconds: 44,
    apart: [0.34, 0.2, 1.7],
    far: [6.2, 4.7],
    long: [0.29, 0.27],
    from: [-0.6, -0.75],
    side: 0,
  },
  yellow: {
    wide: [1.02, 0.52],
    tall: [0.5, 0.92],
    round: [0.16, 0.01, 0.3],
    seconds: 31,
    apart: [0.04, 0.05, 1.6],
    far: [3.1, 2.9],
    long: [0.17, 0.165],
    from: [1.1, 0.1],
    side: Math.PI / 2,
  },
  orange: {
    wide: [1.24, -0.06],
    tall: [0.52, 0.88],
    round: [0.22, 0.025, 0.6],
    seconds: 27,
    apart: [0.15, 0.17, 1.5],
    far: [2.9, 2.7],
    long: [0.115, 0.125],
    from: [1, -0.15],
    side: Math.PI / 2,
  },
  green: {
    wide: [-1.2, 0.36],
    tall: [-0.52, 0.94],
    round: [0.2, 0.025, 0.5],
    seconds: 23,
    apart: [0.13, 0.15, 1.5],
    far: [2.8, 2.3],
    long: [0.082, 0.088],
    from: [-1, 0],
    side: (3 * Math.PI) / 2,
  },
};

/** Who comes with each number, and which tenth of the ring is theirs: the one that is before them as they come. */
const COMING: readonly (readonly [number: number, tenth: number, kinds: readonly Kind[]])[] = [
  [10, 1, ['orange']],
  [9, 5, ['green']],
  [8, 6, ['silver']],
  [7, 8, ['orange', 'orange', 'yellow']],
  [6, 7, ['orange']],
  [5, 2, ['green']],
  [4, 3, ['silver']],
  [3, 4, ['orange']],
  [2, 9, ['green']],
  [1, 0, ['silver']],
];
const EACH = 9;

interface Fish {
  kind: Kind;
  home: Home;
  /** The number it comes with, and its place in the ring. */
  comes: number;
  slot: number;
  lane: number;
  /** Its share of chance: about its place in the shoal, its size, its way of swimming. */
  apart: readonly [x: number, y: number, along: number];
  size: number;
  beat: number;
  own: number;
  /** When it first comes, 0 (there from the start) to 1 (the last before the ring). */
  first: number;
}
/** Chance that is mostly about the middle, -1 to 1. */
const about = (n: number, salt: number): number => chance(n, salt) + chance(n, salt + 1) - 1;
const TENTH = (2 * Math.PI) / 10;
const made = COMING.flatMap(([comes, tenth, kinds], g) =>
  Array.from({ length: EACH }, (_, j): Fish => {
    const n = g * EACH + j;
    const kind = kinds[j % kinds.length] ?? 'orange';
    const home = HOMES[kind];
    const early = chance(n, 41);
    return {
      kind,
      home,
      comes: comes + 0.62 - 0.05 * j,
      slot: (tenth + (j + 0.5 + 0.7 * about(n, 13)) / EACH) * TENTH,
      lane: ((j * 4) % EACH) / (EACH - 1) - 0.5 + 0.35 * about(n, 15),
      apart: [about(n, 1), about(n, 3), about(n, 5)],
      size: mix(0.88, 1.14, chance(n, 7)),
      beat: mix(1.35, 1.9, chance(n, 9)),
      own: chance(n, 11),
      first: early < 0.42 ? 0 : (early - 0.42) / 0.58,
    };
  }),
);
/** Every fish, kind after kind. */
export const SHOAL: readonly Fish[] = KINDS.flatMap((kind) => made.filter((one) => one.kind === kind));
export const MANY: readonly number[] = KINDS.map((kind) => made.filter((one) => one.kind === kind).length);
/** So many numbers are told of each: its place and length; the way it looks and its beat; how much of it is there. */
export const TOLD = 12;

/** The ring on a screen: its middle and how far it reaches, in points of the picture; how tall the screen is, 0 to 1. */
export interface Ring {
  x: number;
  y: number;
  across: number;
  up: number;
  tall: number;
  /** How far down a label reaches, 0 where none stands, and how far to each side. */
  label: number;
  aside: number;
}

/** The ring turns so far in a second, with the clock. */
const TURNS = (33 * Math.PI) / 180;
/** Seconds that a fish is on its way to it. */
const JOINS = 1.7;
/** Seconds it takes to come from beside the picture. */
const ARRIVES = 7;
/** Seconds before zero at which nobody thinks of the ring yet. */
const LONG_AWAY = 1000;
/** Points of the picture for a metre, a metre before us. */
const LENS = (1920 * 25) / 36;

/** An angle, by whole turns as near to another as can be. */
const near = (a: number, to: number): number => a - 2 * Math.PI * Math.round((a - to) / (2 * Math.PI));

/** Where one is: in points of the picture, metres before us, its length, how much of it is there, and how far its back leans out of the ring. Used again and again. */
const at = new Float64Array(6);
function place(fish: Fish, t: number, left: number, gone: number, total: number, ring: Ring): void {
  const { home, own, apart } = fish;
  // At home: round and round with its shoal, each a little for itself.
  const turn = (2 * Math.PI * t) / home.seconds + apart[2] * home.apart[2] + own * 0.3;
  // In a short time all are there from the start.
  const since = fish.first === 0 || total < 30 ? ARRIVES : (gone - fish.first * (1 - 16 / total)) * total;
  const shy = 1 - smooth(unit(since / ARRIVES));
  const x =
    mix(home.wide[0], home.tall[0], ring.tall) +
    mix(1, 0.6, ring.tall) * (home.round[0] * Math.sin(turn) + home.apart[0] * apart[0]) +
    0.02 * Math.sin(t * (0.5 + 0.3 * own) + own * 40) +
    shy * home.from[0];
  const y =
    mix(home.wide[1], home.tall[1], ring.tall) +
    home.round[1] * Math.sin(turn + 1) +
    home.apart[1] * apart[1] +
    0.025 * Math.sin(t * (0.4 + 0.3 * own) + own * 70) +
    shy * home.from[1];
  const r = Math.hypot(x, y);
  // Never within the ring, where the numbers stand.
  const homeR = 0.5 * (r + 1.06 + Math.sqrt((r - 1.06) ** 2 + 0.012));
  const homeA = near(Math.atan2(x, -y), home.side);
  const homeZ = home.far[0] + home.round[2] * Math.cos(turn) + 0.5 * apart[0];
  // In the ring: it turns with the seconds, and all draw close for a moment with each number.
  const join = smooth(unit((fish.comes - left) / JOINS));
  const came = fish.comes - 1.7;
  const ringA = near(fish.slot - TURNS * came, home.side) + TURNS * (came - left);
  const beat = left > 0 ? left % 1 : 1;
  const breath = beat > 0.3 ? 0.028 * Math.sin((Math.PI * (1 - beat)) / 0.7) ** 2 : 0;
  const lanes = mix(0.24, 0.14, smooth(unit((1.6 - left) / 1.6)));
  const wave = 0.012 * Math.sin(t * 1.3 + own * 50);
  const ringR = 1.03 + lanes * fish.lane + wave - (left < 10 ? breath : 0);
  let a = mix(homeA, ringA, join);
  let far = mix(homeR, ringR, join);
  let z = mix(homeZ, home.far[1] * (1 + 0.1 * (own - 0.5)), join);
  if (left < 0) {
    // After zero it opens, wider above, and goes away into the light.
    const open = smooth(unit(-left / 2.4));
    a += 0.55 * open;
    far *= 1 + open * (0.16 + 0.42 * own + 0.3 * Math.max(0, Math.cos(a)));
    z *= 1 + open * (0.1 + 1.1 * own * (0.6 + 0.4 * Math.cos(a)));
  }
  at[0] = ring.x + ring.across * far * Math.sin(a);
  at[1] = ring.y - ring.up * far * Math.cos(a);
  at[2] = z;
  at[3] = mix(home.long[0], home.long[1], join) * fish.size * mix(1, 0.72, ring.tall);
  // Behind a label's words they are hardly seen.
  const behind =
    ring.label > 0
      ? smooth(unit((ring.label + 60 - at[1]) / 90)) *
        smooth(unit((ring.aside + 90 - Math.abs(at[0] - ring.x)) / 180))
      : 0;
  at[4] = (1 - smooth(unit((shy - 0.8) / 0.2))) * (1 - 0.86 * behind);
  at[5] = 0.9 * join * Math.sin(a);
}

/** Looks so far ahead (seconds) for the way a fish is swimming. */
const AHEAD = 0.06;
/** The way it swims: to the right, up, away from us. */
const way = new Float64Array(3);
function look(fish: Fish, t: number, left: number, gone: number, total: number, ring: Ring): void {
  place(fish, t + AHEAD, left - AHEAD, gone, total, ring);
  const x2 = at[0] ?? 0;
  const y2 = at[1] ?? 0;
  const z2 = at[2] ?? 1;
  place(fish, t, left, gone, total, ring);
  const z = at[2] ?? 1;
  const dx = ((x2 - (at[0] ?? 0)) * z) / LENS;
  const dy = (((at[1] ?? 0) - y2) * z) / LENS;
  const dz = z2 - z;
  const speed = Math.max(1e-6, Math.hypot(dx, dy, dz));
  way[0] = dx / speed;
  way[1] = dy / speed;
  way[2] = dz / speed;
}

/** Tells of every fish at a moment, into `to`: TOLD numbers for each. */
export function shoalNow(f: ShowFrame, ring: Ring, to: Float32Array): void {
  const past = resting(f.past ?? 0) / 1000;
  const t = f.t / 1000 - (f.past ?? 0) / 1000 + past;
  const left = f.left === null ? LONG_AWAY : f.past === null ? f.left / 1000 : -past;
  // A clock and a count up have most of them, and no ring.
  const total = f.left === null || f.share <= 0 ? 60 : Math.max(1, f.left / 1000 / f.share);
  const gone = f.left === null ? 0.7 : f.past === null ? 1 - f.share : 1;
  for (let i = 0; i < SHOAL.length; i++) {
    const fish = SHOAL[i];
    if (!fish) continue;
    // One that leaves for the ring turns about gently, by way of the blue behind it.
    const turned = smooth(unit((fish.comes - left) / (0.42 * JOINS)));
    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (turned < 1) {
      look(fish, t, LONG_AWAY, gone, total, ring);
      dx = (way[0] ?? 0) * (1 - turned);
      dy = (way[1] ?? 0) * (1 - turned);
      dz = (way[2] ?? 0) * (1 - turned) + 0.8 * Math.sin(Math.PI * turned);
    }
    look(fish, t, left, gone, total, ring);
    dx += (way[0] ?? 0) * turned;
    dy += (way[1] ?? 0) * turned;
    dz += (way[2] ?? 0) * turned;
    const o = i * TOLD;
    to[o] = at[0] ?? 0;
    to[o + 1] = at[1] ?? 0;
    to[o + 2] = at[2] ?? 1;
    to[o + 3] = at[3] ?? 0;
    to[o + 4] = dx;
    to[o + 5] = dz;
    to[o + 6] = dy;
    to[o + 7] = (fish.own * 6 - fish.beat * 2 * Math.PI * t) % (2 * Math.PI);
    to[o + 8] = at[4] ?? 0;
    to[o + 9] = fish.own;
    to[o + 10] = at[5] ?? 0;
    to[o + 11] = 0;
  }
}
