import { describe, expect, it } from 'vitest';
import data from '../../__fixtures__/transition-word-entry-18-r2.json';
import { TRANSITION_REWORKS } from '../../../../../shared/slides/transition-reworks';
import { catalogueFrame } from '../catalogue-paint';
import {
  reworkRevealMode,
  reworkWordAlpha,
  reworkWordCue,
  reworkWordProgress,
  reworkWordRootCue,
  type ReworkWordMetric,
} from './transition-rework-word-entry';

const grid: ReworkWordMetric[] = Array.from({ length: 10 }, (_, index) => ({
  index,
  x: 0.1 + 0.2 * (index % 5),
  y: index < 5 ? 0.2 : 0.8,
  row: index < 5 ? 0 : 1,
  rows: 2,
}));
describe('owner-directed structure-specific word entries', () => {
  it.each(TRANSITION_REWORKS)(
    'has the authored overview window/curve for $kind, not the common old fade',
    ({ kind }) => {
      const expected = data.items.find((item) => item.id === kind);
      expect(expected).toBeDefined();
      expect(reworkWordRootCue(kind)).toEqual({
        start: expected?.rootWindow[0],
        end: expected?.rootWindow[1],
        curve: expected?.curve,
      });
    },
  );
  it('routes16 distinct native word envelopes into the real catalogue frame', () => {
    const traces = TRANSITION_REWORKS.map(({ kind }) =>
      JSON.stringify(
        Array.from(
          { length: 49 },
          (_, i) => catalogueFrame(kind, i / 100, { width: 1280, height: 720 }).words.in.opacity,
        ),
      ),
    );
    expect(new Set(traces).size).toBe(16);
  });
  it('has16 different timed/ordered spatial signatures, rather than renaming a common cascade', () => {
    const signatures = TRANSITION_REWORKS.map(({ kind }) =>
      JSON.stringify(grid.map((unit) => reworkWordCue(kind, unit))),
    );
    expect(new Set(signatures).size).toBe(16);
  });
  it('gives the reference native layout16 distinct ordered cohorts, including simultaneous structure-led groups', () => {
    const sequences = TRANSITION_REWORKS.map(({ kind }) => {
      const groups = new Map<number, number[]>();
      for (const metric of grid) {
        const cue = reworkWordCue(kind, metric);
        const at = Number(cue.start.toFixed(4));
        const group = groups.get(at) ?? [];
        group.push(metric.index);
        groups.set(at, group);
      }
      return JSON.stringify([...groups].sort((a, b) => a[0] - b[0]).map(([, indices]) => indices));
    });
    expect(new Set(sequences).size).toBe(16);
  });
  it('orders the actual structure: shelf bottom-up, roll top-down, bridge middle first and tabs before release', () => {
    const top = grid[0],
      bottom = grid[5],
      centre = grid[2],
      outer = grid[0];
    if (!top || !bottom || !centre || !outer)
      throw new Error('The reference layout must contain all test positions');
    expect(reworkWordCue('dip-colour', bottom).start).toBeLessThan(reworkWordCue('dip-colour', top).start);
    expect(reworkWordCue('slide-up', top).start).toBeLessThan(reworkWordCue('slide-up', bottom).start);
    expect(reworkWordCue('slide-settle', centre).start).toBeLessThan(
      reworkWordCue('slide-settle', outer).start,
    );
    expect(reworkWordCue('words-drift', outer).end).toBeLessThan(0.25);
  });
  it('uses whole native line cohorts on kirtans and whole-word paint faces elsewhere', () => {
    expect(reworkRevealMode(true)).toBe('rework-lines');
    expect(reworkRevealMode(false)).toBe('rework-words');
  });
  it.each(TRANSITION_REWORKS)(
    'is deterministic, monotone, static by the half/600ms deadline for $kind',
    ({ kind, durationMs }) => {
      for (let index = 0; index < 200; index++) {
        const metric = {
          index,
          x: ((index % 20) + 0.5) / 20,
          y: Math.floor(index / 20) / 9,
          row: Math.floor(index / 20),
          rows: 10,
        };
        const cue = reworkWordCue(kind, metric);
        expect(cue).toEqual(reworkWordCue(kind, metric));
        expect(cue.start).toBeGreaterThanOrEqual(0);
        expect(cue.end).toBeGreaterThan(cue.start);
        expect(cue.end).toBeLessThanOrEqual(0.5);
        expect(reworkWordAlpha(cue, 0)).toBe(0);
        let previous = 0;
        for (let tick = 1; tick <= 50; tick++) {
          const alpha = reworkWordAlpha(cue, tick / 100);
          expect(alpha).toBeGreaterThanOrEqual(previous);
          expect(alpha).toBeLessThanOrEqual(1);
          previous = alpha;
        }
        for (const ms of [Math.round(durationMs * 0.6), durationMs, 1500])
          expect(reworkWordAlpha(cue, reworkWordProgress(Math.min(0.5, 600 / ms), ms))).toBe(1);
      }
    },
  );
});
