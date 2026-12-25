import { describe, expect, it, vi } from 'vitest';
import {
  bootstrapDifference,
  compare,
  percentile,
  seeded,
  segmentValues,
  verdict,
} from '../../../scripts/perf-compare.mjs';
import type { RawChange } from '../../../scripts/perf-compare.mjs';

/*
 * The Performance check's comparer (Sessions 31–36, PERF-2): the head's segments against the base's, with
 * 95% bootstrap intervals from a fixed seed. The same changes say no change; changes 5 ms slower in the
 * main process say slower there and nowhere else. Made-up figures only.
 */

/** Changes whose segments vary a little around the given lengths (ms). */
function changes(n: number, keyToMain: number, mainToFrame: number, seed: number): RawChange[] {
  const random = seeded(seed);
  return Array.from({ length: n }, (_, i) => {
    const keyAt = 1_000_000 + i * 40;
    const mainAt = keyAt + keyToMain + random() * 2;
    const paintedAt = mainAt + mainToFrame + random() * 16;
    return { rev: i, keyAt, mainAt, paintedAt, nextAt: paintedAt + 16 + random() };
  });
}

describe('the Performance comparer', () => {
  it('ranks each bootstrap draw once for both percentiles, without a wall-clock budget', () => {
    const iterations = 5;
    const base = changes(64, 2, 9, 1);
    const head = changes(64, 7, 9, 2);
    const sort = vi.spyOn(Array.prototype, 'sort');
    let rankings: number;
    try {
      compare(base, head, { iterations });
      rankings = sort.mock.calls.length;
    } finally {
      sort.mockRestore();
    }
    // Four segments: rank the two inputs, each pair of draws, and the two difference distributions.
    expect(rankings).toBeLessThanOrEqual(4 * (2 + 2 * iterations + 2));
  });

  it.each([
    [0, 0],
    [0, 3],
    [3, 0],
    [1, 1],
    [17, 31],
    [200, 200],
  ])('keeps the independent seeded bootstrap result for %s / %s changes', (baseCount, headCount) => {
    const baseChanges = changes(baseCount, 2, 9, 1);
    const headChanges = changes(headCount, 7, 9, 2);
    const options = { iterations: 13, seed: 97 };
    const base = segmentValues(baseChanges);
    const head = segmentValues(headChanges);
    const ms = (v: number) => (Number.isFinite(v) ? `${(Math.round(v * 10) / 10).toFixed(1)} ms` : '-');
    const expected: string[] = [];
    for (const [segment, baseValues] of Object.entries(base)) {
      const headValues = head[segment];
      if (!headValues) throw new Error(`Missing head segment: ${segment}`);
      for (const [name, p] of [
        ['median', 0.5],
        ['p95', 0.95],
      ] as const) {
        const stat = (values: number[]) => percentile(values, p);
        const d = bootstrapDifference(baseValues, headValues, stat, options);
        expected.push(
          `${segment}, ${name}: base ${ms(stat(baseValues))} (n=${baseValues.length}), head ${ms(stat(headValues))} (n=${headValues.length}): ${d.diff >= 0 ? '+' : ''}${ms(d.diff)} [${ms(d.low)}, ${ms(d.high)}]: ${verdict(d)}`,
        );
      }
    }
    expect(compare(baseChanges, headChanges, options)).toEqual(expected);
  });

  it('says no change for the same changes, and the same each time', () => {
    const runs = changes(200, 2, 9, 1);
    const once = compare(runs, runs);
    expect(once).toEqual(compare(runs, runs));
    for (const line of once) expect(line).toMatch(/: no change$/u);
  });

  it('says slower where the head is 5 ms slower, and no change elsewhere', () => {
    const lines = compare(changes(200, 2, 9, 1), changes(200, 7, 9, 2));
    expect(lines.find((l) => l.startsWith('key to main, median'))).toMatch(/: slower$/u);
    expect(lines.find((l) => l.startsWith('frame to the next, median'))).toMatch(/: no change$/u);
  });

  it('gives an interval for the difference that holds the true one', () => {
    const base = Array.from({ length: 300 }, (_, i) => 10 + (i % 7));
    const head = base.map((v) => v + 3);
    const d = bootstrapDifference(base, head, (v) => percentile(v, 0.5));
    expect(d.diff).toBe(3);
    expect(d.low).toBeLessThanOrEqual(3);
    expect(d.high).toBeGreaterThanOrEqual(3);
    expect(verdict(d)).toBe('slower');
    expect(verdict(bootstrapDifference([], head, (v) => percentile(v, 0.5)))).toBe('too few to tell');
  });
});
