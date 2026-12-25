import { describe, expect, it } from 'vitest';
import {
  CHANGES,
  combinations,
  LIVE_STATES,
  mayGoDark,
  MODES,
  MOTIONS,
  OUTPUT_SETS,
  pairsOf,
  partOf,
  SIZES,
} from '../../../tests/e2e/every-colour/combinations';
import { APPROVED_COLOURS_30 } from '../appearance/colours/approved-look';

const colours = APPROVED_COLOURS_30.map((c) => c.id);
const cases = combinations(colours);

describe('alpha.31 all combinations: the cases', () => {
  it('makes every change on every live state with every set of screens', () => {
    const made = new Set(cases.map((c) => `${c.change}|${c.live}|${String(c.outputs)}`));
    expect(made.size).toBe(CHANGES.length * LIVE_STATES.length * OUTPUT_SETS.length);
  });

  it('brings every two values of any two axes together at least once', () => {
    const sizes = [
      CHANGES.length,
      LIVE_STATES.length,
      OUTPUT_SETS.length,
      colours.length,
      MODES.length,
      SIZES.length,
      MOTIONS.length,
    ];
    let wanted = 0;
    sizes.forEach((a, i) => sizes.slice(i + 1).forEach((b) => (wanted += a * b)));
    expect(pairsOf(cases).size).toBe(wanted);
  });

  it('names every case once, and the same seed makes the same cases', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(combinations(colours)).toEqual(cases);
    expect(combinations(colours, 32)).not.toEqual(cases);
  });

  it('stays small enough for one night: at most 1600 cases', () => {
    expect(cases.length).toBeLessThanOrEqual(1600);
  });

  it('splits into parts that hold every case once', () => {
    const parts = [1, 2, 3, 4, 5, 6, 7].flatMap((p) => partOf(cases, p, 7));
    expect(parts).toEqual(cases);
  });

  it('lets a screen go dark only for Black-out, or a clear with no wallpaper behind it', () => {
    const dark = cases.filter(mayGoDark);
    expect(new Set(dark.map((c) => c.change))).toEqual(new Set(['blackout', 'clear']));
    expect(mayGoDark({ change: 'clear', live: 'wallpaper' })).toBe(false);
  });
});
