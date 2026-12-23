/*
 * Whether anything grows in the longest sabha (alpha.31, hard testing): a line fitted through what was measured after
 * the first twenty minutes, its growth an hour, and where that line stands after eight hours. Pure: no window needed.
 */

/** [hours, value]. */
export type Point = readonly [number, number];

export interface Growth {
  /** What the line says at the first and at the last of its points. */
  from: number;
  to: number;
  perHour: number;
  /** How far the growth an hour may be from the truth, two standard errors, runs of like values counted as one. */
  unsure: number;
  /** Where the line stands at the hour asked about. */
  then: number;
  /** The highest seen, before the line's first point too. */
  most: number;
  points: number;
}

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** The line through `points` from hour `after` on, and where it stands at hour `at`. */
export function fitted(points: readonly Point[], after: number, at: number): Growth | null {
  const p = points.filter(([h]) => h >= after);
  const first = p[0];
  const last = p.at(-1);
  if (!first || !last || p.length < 3 || last[0] <= first[0]) return null;
  const mx = mean(p.map(([x]) => x));
  const my = mean(p.map(([, y]) => y));
  const sxx = p.reduce((s, [x]) => s + (x - mx) ** 2, 0);
  const perHour = p.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / sxx;
  const line = (x: number): number => my + perHour * (x - mx);
  const off = p.map(([x, y]) => y - line(x));
  const all = off.reduce((s, r) => s + r * r, 0);
  // Memory goes up and down in long waves: neighbours say the same thing twice, so they count for less than two.
  const next = off.slice(1).reduce((s, r, i) => s + r * (off[i] ?? 0), 0);
  const alike = all === 0 ? 0 : Math.min(0.95, Math.max(0, next / all));
  const own = Math.max(3, (p.length * (1 - alike)) / (1 + alike));
  const unsure = 2 * Math.sqrt(all / p.length / Math.max(1, own - 2) / (sxx / p.length));
  return {
    from: line(first[0]),
    to: line(last[0]),
    perHour,
    unsure,
    then: line(Math.max(at, last[0])),
    most: Math.max(...points.map(([, y]) => y)),
    points: p.length,
  };
}

export interface Judged extends Growth {
  name: string;
  unit: string;
  limit: number;
  /** It reaches its limit within the eight hours, or did already. */
  red: boolean;
  /** It grows for certain, and by a tenth or more in the eight hours, but stays under its limit. */
  grows: boolean;
}

/** A measure against its limit: red when it was reached, or when what surely grows reaches it by hour `at`. */
export function judged(
  name: string,
  unit: string,
  points: readonly Point[],
  limit: number,
  after: number,
  at: number,
): Judged | null {
  const g = fitted(points, after, at);
  if (!g) return null;
  const sure = g.perHour > g.unsure;
  return {
    ...g,
    name,
    unit,
    limit,
    red: g.most >= limit || (sure && g.then >= limit),
    grows: sure && g.then - g.from >= 0.1 * Math.max(1, Math.abs(g.from)),
  };
}

/** From which hour of a run of `hours` its line is fitted: past the first twenty minutes, or a third of a short run. */
export const warmed = (hours: number): number => Math.min(1 / 3, hours / 3);

/** "1234M", "980K", "1.2G" as `top` writes them, in MB. */
export function topMb(word: string): number {
  const [, n = '0', unit = 'B'] = /^([\d.]+)([BKMG]?)/u.exec(word) ?? [];
  return Number(n) * ({ B: 1 / 1024 ** 2, K: 1 / 1024, M: 1, G: 1024 }[unit] ?? 1);
}
