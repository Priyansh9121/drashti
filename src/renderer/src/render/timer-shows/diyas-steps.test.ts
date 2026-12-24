import { describe, expect, it } from 'vitest';
import { diyasLit, LIGHTS, ROWS, SCENE } from './diyas-steps';

const { lamps, whole } = diyasLit();

describe('the thousand diyas', () => {
  it('are a thousand, in every row, each on its own step and in the picture', () => {
    // The time is spread over as many (diyas.ts, LAMPS).
    expect(lamps).toHaveLength(1000);
    expect(new Set(lamps.map(({ row }) => row)).size).toBe(ROWS);
    expect(new Set(lamps.map(({ step }) => step)).size).toBe(LIGHTS.length);
    for (const { x, y } of lamps) {
      expect(Math.abs(x - SCENE.wide / 2)).toBeLessThan(SCENE.wide * 0.52);
      expect(y).toBeGreaterThan(SCENE.top - 20);
      expect(y).toBeLessThan(SCENE.water + 80);
    }
  });

  it('are lit from the water up: no lamp long before those in front of it', () => {
    let highest = 0;
    for (const { row } of lamps) {
      highest = Math.max(highest, row);
      expect(highest - row).toBeLessThanOrEqual(6);
    }
    expect(lamps.slice(0, 40).every(({ row }) => row <= 3)).toBe(true);
    expect(lamps.slice(-40).every(({ row }) => row >= ROWS - 5)).toBe(true);
  });

  it('are each lit from one that burns already and stands near', () => {
    lamps.forEach(({ x, metre, from }, i) => {
      if (i === 0) return;
      expect(from, `lamp ${String(i)}`).toBeLessThan(i);
      // The first few have the whole of the lowest step between them.
      if (i > 40) expect(Math.abs((lamps[from]?.x ?? Infinity) - x), `lamp ${String(i)}`).toBeLessThan(metre);
    });
  });

  it('say of each row the last of it that is lit', () => {
    whole.forEach((last, row) => {
      expect(lamps[last]?.row).toBe(row);
      expect(lamps.slice(last + 1).some((d) => d.row === row)).toBe(false);
    });
  });
});
