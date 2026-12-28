import type { ShowFrame } from '../frame';
import { mix, smooth, unit } from '../kit';
import { CLOSING, CURVE, FLOWERS } from './places';

/*
 * The thread of the garland (alpha.32): when each flower joins it, and how it hangs, sways and gives where one has just
 * come. All in the points of our render, in which a small flower is about a hundred wide.
 */

/** The small flowers, half of them from each end; the lotuses close what is left of it in the middle. */
export const MANY = FLOWERS.length;
export const LOTUSES = CLOSING.length;
/** The small ones are all on it when the last ten seconds begin. */
const DONE_MS = 10_400;
/** So long before the end of its second a lotus is on the thread, and so long it is on its way there. */
const CLOSED_MS = 640;
export const LOTUS_FLIES = 1150;

/** When each is on the thread, by the time left: ms since it joined, below zero while it is to come. */
export interface Plan {
  landed: (i: number) => number;
  closed: (k: number) => number;
  /** How long a small flower is on its way, and from one to the next. */
  flies: number;
  gap: number;
}
/** A clock has the whole of it from the first; a count up threads one flower every three seconds. */
export function planOf({ left, share, counted }: ShowFrame): Plan {
  if (left === null) {
    const gap = 3000;
    const since = (n: number): number => (counted === null ? Infinity : counted - (n + 1) * gap);
    return { landed: since, closed: (k) => since(MANY + k), flies: 5000, gap };
  }
  const whole = share > 0 ? left / share : 0;
  const gap = Math.max(0, whole - DONE_MS) / MANY;
  return {
    landed: (i) => DONE_MS + (MANY - 1 - i) * gap - left,
    closed: (k) => (LOTUSES - k) * 1000 - left - CLOSED_MS,
    flies: Math.min(9000, Math.max(1500, gap * 1.7)),
    gap,
  };
}

const at = (n: number, i: 0 | 1): number => CURVE[Math.min(CURVE.length - 1, Math.max(0, n))]?.[i] ?? 0;
/** Where a share of the thread (0 to 1 from the left) is at rest: across (0) or down (1). */
export function along(share: number, i: 0 | 1): number {
  const n = unit(share) * (CURVE.length - 1);
  const first = Math.min(CURVE.length - 2, Math.floor(n));
  return mix(at(first, i), at(first + 1, i), n - first);
}

/** How it hangs at a moment. */
export interface Sway {
  t: number;
  swing: number;
  plan: Plan;
}
/** It is held at its ends. */
export const free = (share: number): number => Math.sin(Math.PI * unit(share));

/** How a weight that came `since` ms ago pulls it down and lets it rise again, 1 at the most. */
const pull = (since: number): number =>
  since <= 0 || since > 2600
    ? 0
    : 1.5 * Math.exp(-since / 480) * Math.sin(since / 135) * unit((2600 - since) / 400);

/** So far it is from its rest there, down. */
export function given(share: number, { t, swing, plan }: Sway): number {
  let give = 0;
  // Only those that have just come are felt: a few at the most.
  for (let i = 0; i < MANY; i++) {
    const p = pull(plan.landed(i));
    if (p !== 0) give += 13 * p * Math.exp(-(((share - (FLOWERS[i]?.[6] ?? 0) / 1000) / 0.075) ** 2));
  }
  for (let k = 0; k < LOTUSES; k++) {
    const p = pull(plan.closed(k));
    if (p !== 0) give += 26 * p * Math.exp(-(((share - lotusShare(k)) / 0.1) ** 2));
  }
  return (give + 3 * Math.sin(t / 1900 + share * 6) - 60 * Math.abs(swing)) * free(share);
}
/** And so far to the right. */
export const swayed = (share: number, { t, swing }: Sway): number =>
  swing * (along(share, 1) - along(0, 1)) + 2 * Math.sin(t / 1500 + share * 9) * free(share);

/** Where a lotus is on it: from what is open outside to the middle; the last hangs under it. */
export const lotusShare = (k: number): number =>
  k === LOTUSES - 1 ? 0.5 : 0.5 + ((k % 2 === 0 ? -1 : 1) * (4 - Math.floor(k / 2)) * 0.33) / 9.4;

/** How much of the others' shade is on a small flower: more as those after it come. */
export const shadeOf = (since: number, { flies, gap }: Plan): number =>
  since === Infinity
    ? 1
    : 0.35 * smooth(unit(1 + since / (0.2 * flies))) + 0.65 * smooth(unit(since / (5 * gap + 600)));
