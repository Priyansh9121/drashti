import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../../../shared/contrast';
import { darkFor, GOLD, lit } from './circle';

/* Circle of light: its ring closes evenly, and the time is read on the gold that has risen, in any colour. */

const ROUND = Array.from({ length: 200 }, (_, i) => i / 200);

describe('Circle of light', () => {
  it('has light where the ring has been and none where it has still to go, soft at both its ends', () => {
    for (const gone of [0.1, 0.35, 0.5, 0.8]) {
      expect(lit(gone / 2, gone)).toBe(1);
      expect(lit((1 + gone) / 2, gone)).toBe(0);
      for (const at of ROUND) expect(Math.abs(lit(at, gone) - lit((at + 0.005) % 1, gone))).toBeLessThan(0.2);
    }
  });

  it('closes: it never gives light back, and once whole it is the same all round', () => {
    for (const at of ROUND) {
      let before = 0;
      for (let gone = 0; gone <= 1; gone += 0.02) {
        const now = lit(at, gone);
        expect(now).toBeGreaterThanOrEqual(before - 1e-9);
        before = now;
      }
      expect(lit(at, 1)).toBeCloseTo(1, 6);
    }
  });

  it('writes the time on the gold at 7 to 1 or more, in its own metal and in every colour a timer may have', () => {
    for (const color of [null, '#ffffff', '#ffe600', '#00ff00', '#7fa6ff', '#ff5a3c', '#ff8800', '#000000'])
      for (const ink of darkFor({ color, warn: null }))
        for (const [, gold] of GOLD)
          expect(contrastRatio(ink, gold), `${String(color)}: ${ink} on ${gold}`).toBeGreaterThanOrEqual(7);
    expect(darkFor({ color: '#ffffff', warn: '#ff5a3c' })).toEqual(darkFor({ color: '#ff5a3c', warn: null }));
  });
});
