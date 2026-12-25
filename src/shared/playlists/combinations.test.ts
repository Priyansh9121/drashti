import { describe, expect, it } from 'vitest';
import {
  CHANGES,
  combinations,
  darkSpells,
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

describe('alpha.31 all combinations: what may be dark on a screen, and what may not', () => {
  const UNTIL = 900;
  const uncovered = { covered: false, slide: true };
  const covered = { covered: true, slide: true };
  /** Frames each 10 ms, dark from `from` to `to`, `lit` of their points standing out meanwhile. */
  const dark = (from: number, to: number, lit = 0) =>
    Array.from({ length: UNTIL / 10 }, (_, i) => i * 10).map((t) => ({
      t,
      dark: t >= from && t < to,
      lit: t >= from && t < to ? lit : 0.5,
    }));
  const faults = (...a: Parameters<typeof darkSpells>) => darkSpells(...a).faults.length;

  it('a key and fill pair keys nothing under Black-out and the Wallpaper: dark until the end, never for a while', () => {
    expect(darkSpells(dark(20, UNTIL), 'pair', covered, UNTIL)).toMatchObject({
      faults: [],
      pair: [{ from: 20 }],
    });
    expect(faults(dark(20, 60), 'pair', covered, UNTIL)).toBe(1);
    expect(faults(dark(20, UNTIL), 'pair', uncovered, UNTIL)).toBe(1);
    for (const screen of ['hall', 'stream', 'window'] as const)
      expect(faults(dark(20, UNTIL), screen, covered, UNTIL), screen).toBe(1);
  });

  it('a slide’s words fade in over nothing on a pair: their first three frames, no longer, and with a slide up', () => {
    expect(darkSpells(dark(20, 60), 'pair', uncovered, UNTIL)).toMatchObject({
      faults: [],
      pair: [{ from: 20 }],
    });
    expect(faults(dark(20, 80), 'pair', uncovered, UNTIL)).toBe(1);
    expect(faults(dark(20, 60), 'pair', { covered: false, slide: false }, UNTIL)).toBe(1);
    for (const screen of ['hall', 'stream', 'window'] as const)
      expect(faults(dark(20, 60), screen, uncovered, UNTIL), screen).toBe(1);
  });

  it('words still to be read are no black frame, on the hall’s screens and the stream; one frame without them is', () => {
    const words = dark(20, 200, 0.004);
    expect(darkSpells(words, 'hall', uncovered, UNTIL)).toMatchObject({ faults: [], words: [{ from: 20 }] });
    expect(faults(dark(20, 200, 0.0009), 'hall', uncovered, UNTIL)).toBe(1);
    const oneGone = words.map((f) => (f.t === 100 ? { ...f, lit: 0 } : f));
    expect(darkSpells(oneGone, 'hall', uncovered, UNTIL).faults).toMatchObject([
      { from: 100, to: 110, frames: 1 },
    ]);
    expect(faults(words, 'window', uncovered, UNTIL)).toBe(1);
  });
});
