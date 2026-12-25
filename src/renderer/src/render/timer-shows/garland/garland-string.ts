import type { Box, ShowFrame } from '../frame';
import { type Flower, type Sheet, sheetOf } from './garland-cloth';
import { acrossOf, chance, mix } from '../kit';

/*
 * The string of the garland (alpha.31): the curve it hangs in, where each flower is on it and when it is there, and how
 * it gives where one has just joined it.
 */

/** The small flowers, half of them from each end; the lotuses close what is left of it in the middle. */
export const MANY = 96;
export const LOTUSES = 10;
/** So much of its length is the small flowers', on each side. */
export const EACH = 0.335;
/** They are all on it when the last ten seconds begin. */
const DONE_MS = 10_400;
/** How long a lotus is on its way, in the second it closes. */
export const COMES_MS = 640;

/** Where the `i`th small flower is on it, 0 to 1: from both ends by turns. */
export const shareOf = (i: number): number => {
  const s = ((Math.floor(i / 2) + 0.5) / (MANY / 2)) * EACH;
  return i % 2 === 0 ? s : 1 - s;
};
/** Where a lotus is: from what is open outside to the middle; the last hangs under it. */
export const lotusShare = (k: number): number =>
  k === LOTUSES - 1 ? 0.5 : 0.5 + ((k % 2 === 0 ? -1 : 1) * (4 - Math.floor(k / 2)) * (1 - 2 * EACH)) / 9.4;

/** When each is on the string, by the time left: ms since it joined, below zero while it is to come. */
export interface Plan {
  landed: (i: number) => number;
  closed: (k: number) => number;
  /** How long a small flower is on its way. */
  flies: number;
}
/** A clock and a count up have the whole of it from the first. */
export function planOf({ left, share }: ShowFrame): Plan {
  if (left === null) return { landed: () => Infinity, closed: () => Infinity, flies: 1 };
  const whole = share > 0 ? left / share : 0;
  const gap = Math.max(0, whole - DONE_MS) / MANY;
  return {
    landed: (i) => DONE_MS + (MANY - 1 - i) * gap - left,
    closed: (k) => (LOTUSES - k) * 1000 - left - COMES_MS,
    flies: Math.min(11_000, Math.max(1500, gap * 1.7)),
  };
}

/** A place on the string, and the way it runs there. */
export interface Place {
  x: number;
  y: number;
  slope: number;
}
export interface Rope {
  /** How large a small flower is. */
  size: number;
  ends: readonly (readonly [number, number])[];
  /** Where a share of its length from the left (0 to 1) is, as it hangs at this moment. */
  now: (share: number) => Place;
}

const STEPS = 80;
/** The string: a chain's own curve, swung by `swing` (turns' own measure), and what has just joined it. */
export function ropeOf({ w, h, t }: ShowFrame, plan: Plan, swing: number): Rope {
  const size = Math.min(0.092 * h, 0.066 * w);
  const [half, low] = [0.45 * w, 0.765 * h];
  // In a narrow picture its sides hang steeper: the numbers need the room between them.
  const bend = Math.min(2.7, Math.max(1.5, 1.5 + 5.5 * (h / w - 0.57)));
  const sag = Math.min(0.44 * h, 0.8 * w);
  const xs: number[] = [];
  const ys: number[] = [];
  const long: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const u = (2 * i) / STEPS - 1;
    xs.push(w / 2 + u * half);
    ys.push(low - (sag * (Math.cosh(bend * u) - 1)) / (Math.cosh(bend) - 1));
    long.push(
      i === 0 ? 0 : (long[i - 1] ?? 0) + Math.hypot(at(xs, i) - at(xs, i - 1), at(ys, i) - at(ys, i - 1)),
    );
  }
  const weights: { share: number; since: number; heavy: number }[] = [];
  const weigh = (share: number, since: number, heavy: number): void => {
    if (since >= 0 && since < 2200) weights.push({ share, since, heavy });
  };
  for (let i = 0; i < MANY; i++) weigh(shareOf(i), plan.landed(i), 0.16);
  for (let k = 0; k < LOTUSES; k++) weigh(lotusShare(k), plan.closed(k), 0.42);
  const top = at(ys, 0);
  return {
    size,
    ends: [
      [at(xs, 0), top],
      [at(xs, STEPS), top],
    ],
    now: (share) => {
      const to = share * at(long, STEPS);
      let i = Math.max(1, Math.round(share * STEPS));
      while (i > 1 && at(long, i - 1) > to) i--;
      while (i < STEPS && at(long, i) < to) i++;
      const p = (to - at(long, i - 1)) / Math.max(1e-6, at(long, i) - at(long, i - 1));
      const y = mix(at(ys, i - 1), at(ys, i), p);
      let give = 0;
      for (const one of weights)
        give +=
          one.heavy *
          Math.exp(-one.since / 460 - ((share - one.share) / 0.075) ** 2) *
          Math.sin(one.since / 105 + 0.5);
      // It hangs still at its ends.
      const free = Math.sin(Math.PI * share);
      return {
        slope: Math.atan2(at(ys, i) - at(ys, i - 1), at(xs, i) - at(xs, i - 1)),
        x:
          mix(at(xs, i - 1), at(xs, i), p) +
          swing * (y - top) +
          0.02 * size * Math.sin(t / 1500 + share * 9) * free,
        y: y + size * (give + (0.05 * Math.sin(t / 1900 + share * 6) - 0.12 * Math.abs(swing)) * free),
      };
    },
  };
}
const at = (row: readonly number[], i: number): number => row[i] ?? 0;

/** What follows what on the string. */
const ROW: readonly Flower[] = [
  'orange',
  'orange',
  'jasmine',
  'yellow',
  'yellow',
  'rose',
  'yellow',
  'jasmine',
  'orange',
  'orange',
  'rose',
  'orange',
];
const LARGE: Readonly<Partial<Record<Flower, number>>> = { jasmine: 1.08, rose: 1.12, orange: 1.02 };
/** How a small flower lies on it: three beside each other, so that the garland is round and full. */
export function lies(i: number, { now, size }: Rope) {
  const row = Math.floor(i / 2);
  const { x, y, slope } = now(shareOf(i));
  const across = ((row % 3) - 1) * 0.36 * size + 0.12 * size * (chance(i, 501) - 0.5);
  const name = ROW[row % ROW.length] ?? 'orange';
  return {
    name,
    x: x - Math.sin(slope) * across,
    y: y + Math.cos(slope) * across,
    size: size * (LARGE[name] ?? 1) * (0.94 + 0.14 * chance(i, 502)),
    turn: slope * 0.5 + 0.9 * (chance(i, 503) - 0.5),
    // At rest one of its pictures, never two half seen.
    side: Math.floor(3 * chance(i, 504)) / 7,
    flip: chance(i, 505) < 0.5,
  };
}

/**
 * So much silk stays free between the time and the flowers, a stem's width; how tall digits are in their place, and what
 * is empty in it beside them; and how far a flower's petals reach in its picture. All but the last are of their height.
 */
const STEM = 0.2;
const INK = 0.8;
const BESIDE = 0.03;
const REACHES = 0.45;
/** How tall `text` may be, at most `most`, to stand free of the whole garland; `top`: where its ink begins then. */
export function freeOf(f: ShowFrame, text: string, most: number, top: (h: number) => number): number {
  const rope = ropeOf({ ...f, t: 0 }, { landed: () => -1, closed: () => -1, flies: 1 }, 0);
  const flowers = Array.from({ length: MANY }, (_, i) => lies(i, rope));
  const half = acrossOf(text) / 2 - BESIDE;
  const free = (h: number): boolean =>
    flowers.every(({ x, y, size }) => {
      const [beside, under] = [Math.abs(x - f.w / 2) - half * h, y - top(h) - INK * h];
      return Math.hypot(Math.max(0, beside), Math.max(0, under)) > REACHES * size + STEM * h;
    });
  if (free(most)) return most;
  let [h, over] = [0, most];
  for (let i = 0; i < 10; i++) {
    const middle = (h + over) / 2;
    if (free(middle)) h = middle;
    else over = middle;
  }
  return h;
}
/**
 * The time's place, from the one it would have alone: as large as leaves it free, whatever the shape of the picture and
 * however long the time. It grows smaller from its foot, for there is more room above.
 */
export function clearOf(f: ShowFrame, box: Box): Box {
  const most = Math.min(box.h, box.w / acrossOf(f.text));
  const top = box.y + box.h / 2 - (INK / 2) * most;
  const h = freeOf(f, f.text, most, () => top);
  return { ...box, y: top + (INK / 2 - 0.5) * h, h };
}
/**
 * The place of the last ten numbers, and from where to where they reach: as large as leaves them free, ten itself no
 * wider than that.
 */
export function clearAlone(f: ShowFrame, top: number, most: number): readonly [Box, number, number] {
  const tall = freeOf(f, '9', (most - top) / INK, () => top);
  const foot = top + INK * tall;
  const ten = freeOf(f, '10', tall, (h) => (top + foot - INK * h) / 2);
  const w = acrossOf('10') * ten;
  return [{ x: (f.w - w) / 2, w, y: top, h: foot - top }, top, foot];
}

/** Every flower's pictures, for a garland of this size. */
export const sheetsFor = (size: number): Readonly<Record<Flower, Sheet>> => ({
  orange: sheetOf('orange', 1.6 * size),
  yellow: sheetOf('yellow', 1.6 * size),
  jasmine: sheetOf('jasmine', 1.6 * size),
  rose: sheetOf('rose', 1.6 * size),
  leaf: sheetOf('leaf', 1.6 * size),
  lotus: sheetOf('lotus', 2.7 * size),
  petals: sheetOf('petals', size),
});
