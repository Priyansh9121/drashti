import type { Box, ShowFrame } from '../frame';
import { chance, labelled, mix, smooth, underLabel, unit } from '../kit';

/*
 * The way of the flight to sunrise (alpha.31): where the eye is at each moment, and where a place of the land or a cloud
 * is then seen. Lengths are the land's own: the valley is 16 across and comes again after 24.
 */

/** What there is of the way at a moment. */
export interface Way {
  /** From the night (0) to the last of the dawn before the sun (1). */
  dawn: number;
  /** How high the eye is, how far along the valley, and how far from its middle. */
  up: number;
  along: number;
  aside: number;
  /** Where the horizon stands, px from the top; and how it leans, in turns' own measure. */
  horizon: number;
  lean: number;
  /** How many px one length is, one length away. */
  near: number;
  w: number;
  h: number;
}

/** [the time gone, how high, the horizon as a share of the height, the dawn]. */
const STEPS = [
  [0, 8.6, 0.6, 0],
  [0.14, 8.0, 0.57, 0.03],
  [0.27, 6.5, 0.47, 0.1],
  [0.38, 4.9, 0.4, 0.2],
  [0.52, 4.0, 0.41, 0.38],
  [0.7, 3.2, 0.5, 0.6],
  [0.86, 2.6, 0.62, 0.84],
  [1, 2.3, 0.735, 1],
] as const;
/** A value of the steps at `s`, with no corner where one goes over into the next. */
function step(s: number, which: 1 | 2 | 3): number {
  const i = Math.max(
    0,
    STEPS.findLastIndex(([at]) => at <= s),
  );
  const at = (k: number): readonly number[] => STEPS[Math.max(0, Math.min(STEPS.length - 1, k))] ?? STEPS[0];
  const [a, b] = [at(i), at(i + 1)];
  const [x0 = 0, x1 = 1] = [a[0], b[0]];
  if (x1 <= x0) return a[which] ?? 0;
  const slope = (k: number): number => {
    const [p, n] = [at(k - 1), at(k + 1)];
    return ((n[which] ?? 0) - (p[which] ?? 0)) / Math.max(1e-6, (n[0] ?? 0) - (p[0] ?? 0));
  };
  const long = x1 - x0;
  const q = (s - x0) / long;
  const [y0, y1] = [a[which] ?? 0, b[which] ?? 0];
  const [k0, k1] = [slope(i) * long, slope(i + 1) * long];
  return y0 + q * (k0 + q * (3 * (y1 - y0) - 2 * k0 - k1 + q * (2 * (y0 - y1) + k0 + k1)));
}

/** The river's middle, across the valley. */
export function river(along: number): number {
  const a = (2 * Math.PI * along) / LONG;
  return 2.1 * Math.sin(a + 0.3) + 0.8 * Math.sin(2 * a + 1.9) + 0.35 * Math.sin(3 * a + 0.7);
}
/** The valley comes again after so much, and is so wide. */
export const LONG = 24;
export const WIDE = 16;
/** A clock and a count up have no end: they fly on along the river before dawn. */
const ENDLESS = 0.74;
/** How fast it goes, lengths in a second. */
const PACE = 0.42;

export function wayAt(f: ShowFrame): Way {
  const { w, h, t } = f;
  const s = f.past !== null ? 1 : f.left === null ? ENDLESS : unit(1 - f.share);
  const along = (t / 1000) * PACE + 14 * s;
  // It follows the river from far behind, and leans into its bends.
  const aside = 0.42 * river(along + 9) + 0.25 * Math.sin(t / 11_000);
  const low = smooth(unit((s - 0.3) / 0.3));
  const bend = river(along + 11) - river(along + 8);
  return {
    dawn: unit(step(s, 3)),
    up: step(s, 1) + 0.05 * Math.sin(t / 5200),
    along,
    aside,
    horizon: h * (step(s, 2) + 0.004 * Math.sin(t / 4100)),
    lean: 0.012 * low * bend + 0.007 * Math.sin(t / 8300),
    near: w > h ? Math.max(1.02 * h, 0.5 * w) : 0.62 * h,
    w,
    h,
  };
}

/** Where the time stands: over the horizon, where the sky is deep to the end; no larger than leaves the valley to be seen. */
export function flightTime(f: ShowFrame, ctx: CanvasRenderingContext2D): Box {
  const n = f.numbers;
  const middle = labelled(f) ? 0.445 : 0.42;
  const own = 0.85 * Math.min(n.h, f.h * (labelled(f) ? 0.46 : 0.6));
  const { y, h } = underLabel(ctx, f, { y: middle * f.h, h: own });
  return { x: n.x, w: n.w, y: y - h / 2, h };
}

/** A thing of a kind that comes again and again as one flies: how far away it is now, and its own number. */
export function* coming(
  many: number,
  every: number,
  along: number,
  seed: number,
): Generator<{ far: number; n: number }> {
  // Far to near, so that what is near lies over it.
  const gap = every / many;
  const at = (i: number): number => i * gap + 0.7 * gap * (chance(i, seed) - 0.5);
  const first = Math.floor(along / gap);
  for (let k = many; k >= -1; k--) {
    const i = (((first + k) % many) + many) % many;
    const round = Math.floor((first + k) / many);
    yield { far: at(i) + round * every - along, n: i };
  }
}

const parts = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour between those of a row, each at its own moment, `a` strong. */
export function hueAt(row: readonly (readonly [number, string])[], v: number, a = 1): string {
  const i = Math.max(
    0,
    row.findLastIndex(([at]) => at <= v),
  );
  const from = row[i] ?? ([0, '#000000'] as const);
  const to = row[i + 1] ?? from;
  const p = to[0] > from[0] ? unit((v - from[0]) / (to[0] - from[0])) : 0;
  const [x, y] = [parts(from[1]), parts(to[1])];
  return `rgba(${x.map((c, k) => Math.round(mix(c, y[k] ?? c, p))).join(', ')}, ${String(unit(a))})`;
}
