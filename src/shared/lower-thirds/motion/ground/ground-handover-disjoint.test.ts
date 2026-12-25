import { describe, expect, it } from 'vitest';
import type { LtRect29 } from '../kit/contract';
import { ltDisjoint29 } from './ground-handover';

/*
 * sc-band, SC-SECREV-REPORT-20 P1: ltDisjoint29 takes one sweep down the slabs (plate-iris's Bold out drew 700 and more
 * rectangles a frame, each slab read all of them and each span all the parts so far). It must give the very parts it
 * gave: the same values (-0 too) in the same order, as the pass prints them into clips. `slabsOf` is the one it had.
 */
interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}
function slabsOf(rects: readonly LtRect29[]): Part[] {
  const ys = [...new Set(rects.flatMap((r) => [r.y, r.y + r.height]))].sort((a, b) => a - b);
  const out: Part[] = [];
  for (let k = 0; k + 1 < ys.length; k += 1) {
    const y0 = ys[k] ?? 0;
    const y1 = ys[k + 1] ?? y0;
    if (y1 <= y0) continue;
    const spans: (readonly [number, number])[] = rects
      .filter((r) => r.y <= y0 && r.y + r.height >= y1)
      .map((r): readonly [number, number] => [r.x, r.x + r.width])
      .sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [a, b] of spans) {
      const last = merged.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) {
      const above = out.find((r) => r.x === a && r.x + r.width === b && r.y + r.height === y0);
      if (above) above.height = y1 - above.y;
      else out.push({ x: a, y: y0, width: b - a, height: y1 - y0 });
    }
  }
  return out;
}

/** Every value as it is (Object.is: -0 is not 0), in order. */
const exact = (parts: readonly Part[]): string[] =>
  parts.map((p) => [p.x, p.y, p.width, p.height].map((v) => (Object.is(v, -0) ? '-0' : String(v))).join(' '));

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sets of rectangles the pass meets and odder ones: on a grid, in thirds and tenths, strips, -0, empty, upside down. */
function setsOf(seed: number): LtRect29[][] {
  const r = random(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const sets: LtRect29[][] = [];
  const grids = [1, 2, 0.5, 1 / 3, 0.1, 7.25];
  for (let n = 0; n < 160; n += 1) {
    const step = pick(grids);
    const count = 1 + Math.floor(r() * pick([4, 12, 40, 120]));
    const set: LtRect29[] = [];
    for (let i = 0; i < count; i += 1) {
      const q = (v: number) => Math.round(v / step) * step;
      const x = q(r() * 60 - 10);
      const y = q(r() * 60 - 10);
      const width = pick([q(r() * 30), q(r() * 30), 0, -q(r() * 5), step]);
      const height = pick([q(r() * 30), q(r() * 30), 0, -q(r() * 5), step]);
      set.push({ x: r() < 0.05 ? -0 : x, y: r() < 0.05 ? -0 : y, width, height });
    }
    // Some again, and some again at -0 where they lay at 0.
    for (let i = 0; i < count / 4; i += 1) {
      const again = pick(set);
      set.push({ ...again, x: again.x === 0 ? -0 : again.x });
    }
    sets.push(set);
  }
  // Strips of a disc and of a slope, as a fold's strips lie (2 px each, in order).
  for (const [count, slope] of [
    [726, 0],
    [300, 0.37],
    [120, -1.1],
  ] as const)
    sets.push(
      Array.from({ length: count }, (_, k) => {
        const half = Math.sqrt(Math.max(0, count * count - (k - count / 2) ** 2 * 4)) / 2;
        return { x: 900 - half + slope * k, y: 0.1 * 3 + k * 2, width: 2 * half, height: 2 };
      }),
    );
  // Columns over many rows: long lists over each slab.
  sets.push(
    Array.from({ length: 400 }, (_, k) => ({
      x: (k % 40) * 3.3,
      y: Math.floor(k / 40) * 0.7,
      width: 3.3,
      height: 2.1,
    })),
  );
  return sets;
}

describe('ltDisjoint29: one sweep, the parts it gave', () => {
  it('gives the same parts, value for value and in order, as each slab read on its own', () => {
    let parts = 0;
    for (const seed of [1, 29, 108, 116, 2026]) {
      for (const set of setsOf(seed)) {
        const want = exact(slabsOf(set));
        expect(exact(ltDisjoint29(set))).toEqual(want);
        parts += want.length;
      }
    }
    expect(parts).toBeGreaterThan(10_000);
  });

  it('gives the same where a value is not finite', () => {
    const odd: LtRect29[][] = [
      [
        { x: 0, y: 0, width: 10, height: 10 },
        { x: Number.NaN, y: 2, width: 4, height: 4 },
      ],
      [
        { x: 0, y: Number.NaN, width: 10, height: 10 },
        { x: 5, y: 2, width: 4, height: 4 },
      ],
      [
        { x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 10 },
        { x: 5, y: 2, width: 4, height: Number.POSITIVE_INFINITY },
        { x: Number.NEGATIVE_INFINITY, y: 3, width: 4, height: 4 },
      ],
      // A bottom that is no number (-Infinity + Infinity) is one of the ys: only each slab's own pass reads it so
      // (sc-rvmaxk, SC-SECREV-REPORT-21 T1).
      [
        { x: 0, y: Number.NEGATIVE_INFINITY, width: 5, height: Number.POSITIVE_INFINITY },
        { x: 0, y: 0, width: 10, height: 10 },
      ],
    ];
    for (const set of odd) expect(exact(ltDisjoint29(set))).toEqual(exact(slabsOf(set)));
  });
});
