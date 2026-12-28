import type { ShowFrame } from '../frame';
import { chance, mix, resting, smooth, unit } from '../kit';

/*
 * The fireflies of the night forest (alpha.32): where each of them is at a moment, how it glows, and how much light they
 * give to the places about them. Metres in the scene, as our render has them (night.py): x to the right, y away from us.
 */
export const FLIES = 560;
/** What is told of each: its place in the picture, that of its mirror image in the brook, how far it is, its size, its glow, its own number. */
export const TOLD = 8;
/** Everything comes round to itself in this many seconds. */
export const ROUND = 60;
const TURN = (2 * Math.PI) / ROUND;

/** The render's camera: where it stands, its three ways (forward, right, up), and half of what it sees a metre before it. */
const AT = { x: 0.6, y: -8.4, z: 1.25 };
const LONG = Math.hypot(0.1, 11.4, 1.1);
const GO = { x: -0.1 / LONG, y: 11.4 / LONG, z: 1.1 / LONG };
const FLAT = Math.hypot(GO.x, GO.y);
const RIGHT = { x: GO.y / FLAT, y: -GO.x / FLAT };
const UP = { x: GO.z * RIGHT.y, y: -GO.z * RIGHT.x, z: FLAT };
const HALF = { x: 18 / 26, y: (18 / 26) * (9 / 16) };
/** Where the brook's water stands. */
const WATER = -0.22;

/** The places the render tells the light of, one after the other, on the ground; a fly lights what is a few metres about it. */
export const PLACES = [
  [-3.2, -4.2],
  [3.8, -4.2],
  [-5, 1.6],
  [5.2, 1.4],
  [0.4, 1],
  [-2.6, 9.5],
  [3.4, 9.5],
] as const;
const near = ([px, py]: readonly [number, number], x: number, y: number): number =>
  Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 11);

/** A fly's own ways. */
interface Fly {
  /** Where it is at home. */
  x: number;
  y: number;
  z: number;
  /** How it goes its large and its small way about there, in a second, and glows; and where in each it begins. */
  large: number;
  small: number;
  glows: number;
  from: readonly [large: number, small: number, aside: number, glow: number];
  /** Its turn to wake, 0 to 1, and its size. */
  wakes: number;
  size: number;
  /** Whether it flies about the last numbers: when it sets out, ms before zero, and its place in that ring and after it. */
  ring: { sets: number; turn: number; wide: number; far: number; high: number; waits: number } | null;
}
const bell = (i: number, k: number): number =>
  Math.sqrt(-2 * Math.log(1 - 0.999 * chance(i, k))) * Math.cos(2 * Math.PI * chance(i, k + 1));
const ALL: readonly Fly[] = Array.from({ length: FLIES }, (_, i) => {
  // A few are close to us, at the sides; most are low over the brook and the ferns.
  const close = i % 47 === 5;
  const y = close ? mix(-7.2, -5.8, chance(i, 1)) : -4.6 + 24 * chance(i, 1) ** 1.35;
  const x = close
    ? AT.x + (y - AT.y) * (i % 2 ? 1 : -1) * mix(0.3, 0.66, chance(i, 2))
    : 0.5 + bell(i, 2) * (1.6 + 0.2 * (y + 5));
  return {
    x,
    y,
    z: close
      ? AT.z + (y - AT.y) * mix(-0.1, 0.4, chance(i, 4))
      : 0.12 + 0.04 * Math.max(0, Math.abs(x) - 2) ** 1.35 - 1.15 * Math.log(1 - 0.97 * chance(i, 4)),
    large: TURN * (3 + Math.floor(5 * chance(i, 5))),
    small: TURN * (9 + Math.floor(9 * chance(i, 6))),
    glows: (8 + Math.floor(6 * chance(i, 7))) / ROUND,
    from: [6.283 * chance(i, 8), 6.283 * chance(i, 9), 6.283 * chance(i, 10), chance(i, 11)],
    wakes: chance(i, 12),
    size: close ? 0.007 : mix(0.01, 0.018, chance(i, 14)),
    ring:
      close || i % 4 > 0
        ? null
        : {
            sets: mix(8600, 10_800, chance(i, 13)),
            turn: 2.39996 * (i / 4), // evenly round it, and never two beside one another alike
            wide: 1 + 0.045 * bell(i, 16),
            far: 8.6 + 1.5 * Math.sin(6.283 * chance(i, 18)),
            high: chance(i, 17),
            waits: 120 + 480 * chance(i, 15),
          },
  };
});
/** The light of each place when all glow at home. */
const FULL = PLACES.map((place) => ALL.reduce((sum, { x, y }) => sum + near(place, x, y), 0));

/** How a fly glows by itself, `part` (0 to 1) of the way from one glow to its next: soon bright, slowly dark again. */
const glowing = (part: number): number => smooth(unit(part / 0.1)) * (1 - smooth(unit((part - 0.17) / 0.42)));

/** How all of them glow together with a number that came `since` ms ago. */
export const together = (since: number): number =>
  smooth(unit(since / 170)) * (1 - smooth(unit((since - 280) / 680)));

/** The ring they fly round the last numbers: its middle and half its size, in the picture, -1 to 1. */
export type Ring = readonly [x: number, y: number, across: number, up: number];

/**
 * Tells of every fly (TOLD numbers each, `into`), and gives how much light each of the PLACES has: 1 when all about it
 * glow. More of them wake as the time goes; at zero all glow, and those of the ring rise to the moon. It is asked sixty
 * times a second: nothing but numbers in its loop.
 */
export function fliesNow(f: ShowFrame, ring: Ring, into: Float32Array): number[] {
  const past = f.past === null ? null : resting(f.past);
  const s = (f.t - (f.past ?? 0) + (past ?? 0)) / 1000;
  const left = past === null ? (f.left ?? Infinity) : -past;
  const awake = f.left === null ? 1.05 : mix(0.4, 1.05, unit(1 - f.share));
  const joined = smooth(unit((11_200 - left) / 1900));
  const beat = joined === 0 || past !== null ? 0 : together(1000 - (left % 1000 || 1000));
  const end = past === null ? 0 : smooth(unit(past / 420));
  const all = mix(mix(0.2, 1, beat), 1, end);
  const light = PLACES.map(() => 0);
  for (let i = 0; i < FLIES; i++) {
    const fly = ALL[i];
    if (!fly) break;
    const [large, small] = [fly.large * s + fly.from[0], fly.small * s + fly.from[1]];
    let x = fly.x + 0.34 * Math.sin(large) + 0.12 * Math.sin(small);
    let y = fly.y + 0.34 * Math.cos(large + fly.from[2]) + 0.1 * Math.cos(small);
    let z = fly.z + 0.13 * Math.sin(large * 2 + fly.from[2]) + 0.06 * Math.sin(small + 1);
    const goes = fly.ring ? smooth(unit((fly.ring.sets - left) / 2700)) : 0;
    // All that stayed at home lift a little when the time is over.
    if (past !== null) z += (0.35 + 1.5 * fly.wakes) * smooth(unit((past - 150) / 2100));
    if (fly.ring && goes > 0) {
      // Round the number, each on a ring of its own; from zero on up the glade, turning, to the moon.
      const { wide, far, high, waits } = fly.ring;
      const rise = past === null ? 0 : smooth(unit((past - waits) / 1650));
      const turn = fly.ring.turn + TURN * 5 * s + rise * 2.4;
      const out = mix(far, mix(7.5, 15, high), rise);
      const own = wide + 0.02 * Math.sin(large);
      const [c, r] = [Math.cos(turn), Math.sin(turn)];
      const a = HALF.x * out * mix(ring[0] + ring[2] * own * c, 0.075 + mix(0.34, 0.1, high) * c, rise);
      const b = HALF.y * out * mix(ring[1] + ring[3] * own * r, mix(-0.34, 0.9, high) + 0.06 * r, rise);
      x = mix(x, AT.x + GO.x * out + RIGHT.x * a + UP.x * b, goes);
      y = mix(y, AT.y + GO.y * out + RIGHT.y * a + UP.y * b, goes);
      z = mix(z, AT.z + GO.z * out + UP.z * b, goes);
    }
    const part = fly.glows * s + fly.from[3];
    const glow =
      smooth(unit((awake - fly.wakes) / 0.05)) *
      mix(mix(0.06, 1, glowing(part - Math.floor(part))), all * (fly.ring ? 1 : 0.8), joined);
    for (let k = 0; k < PLACES.length; k++) {
      const place = PLACES[k];
      if (place) light[k] = (light[k] ?? 0) + near(place, x, y) * glow;
    }
    const [dx, dy, dz, mz] = [x - AT.x, y - AT.y, z - AT.z, 2 * WATER - z - AT.z];
    const far = Math.max(0.3, dx * GO.x + dy * GO.y + dz * GO.z);
    const under = Math.max(0.3, dx * GO.x + dy * GO.y + mz * GO.z);
    const [aside, up] = [dx * RIGHT.x + dy * RIGHT.y, dx * UP.x + dy * UP.y];
    const at = i * TOLD;
    into[at] = 0.5 + aside / (2 * HALF.x * far);
    into[at + 1] = 0.5 + (up + dz * UP.z) / (2 * HALF.y * far);
    into[at + 2] = 0.5 + aside / (2 * HALF.x * under);
    into[at + 3] = 0.5 + (up + mz * UP.z) / (2 * HALF.y * under);
    into[at + 4] = far;
    into[at + 5] = fly.size;
    into[at + 6] = glow;
    into[at + 7] = i;
  }
  return light.map((much, k) => much / (FULL[k] ?? 1));
}
