import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance } from '../../../../../shared/words/contrast';
import { darkFor, GOLD, lightFor, lit, MORNING_GLASS, NIGHT_GLASS, RAYS, raysAt, riseAt } from './circle';
import { END_MS } from '../frame';

/* Circle of light: its ring closes evenly, its sun comes up in the last minute, and the time is read on both. */

/** Its own metal, and colours that a timer may have. */
const COLOURS = [
  null,
  '#ffffff',
  '#ffe600',
  '#00ff00',
  '#7fa6ff',
  '#f5a524',
  '#ff5a3c',
  '#ff8800',
  '#000000',
];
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

  it('breaks the day while the time says 1:00, and has the sun up from 0:59 to 0:10, evenly and once', () => {
    expect(riseAt(600_000)).toEqual({ day: 0, up: 0 });
    expect(riseAt(60_000)).toEqual({ day: 0, up: 0 });
    expect(riseAt(59_000)).toEqual({ day: 1, up: 0 });
    for (const left of [10_000, 4000, 0, -END_MS, null]) expect(riseAt(left)).toEqual({ day: 1, up: 1 });
    for (let left = 58_000; left >= 10_000; left -= 1000)
      expect(riseAt(left).up - riseAt(left + 1000).up).toBeCloseTo(1 / 49, 6);
  });

  it('is never dark in its middle while there are rays round it: those are the sun’s', () => {
    // The light of the rays where they are strongest, over the light of the middle of the ring.
    const darker = (left: number | null): { rays: number; by: number } => {
      const { day, up } = riseAt(left);
      const rays = Math.max(...ROUND.map((at) => raysAt(at, up)));
      // The sun's brightest place is above its middle: there it is between its first two golds.
      const sun = 0.38 * luminance(GOLD[0][1]) + 0.62 * luminance(GOLD[1][1]);
      const sky = luminance((day < 1 ? NIGHT_GLASS[2] : MORNING_GLASS[1])[1]);
      const middle = up < 0.5 ? sky : sun;
      return { rays, by: rays * luminance(RAYS) - middle };
    };
    const atTen = darker(600_000);
    expect(atTen.rays).toBe(0);
    for (let left = 600_000; left >= -END_MS; left -= 50) {
      const { rays, by } = darker(left);
      if (rays > 0) expect(by, `${String(left)} ms`).toBeLessThanOrEqual(atTen.by);
      if (left >= 59_000) expect(rays, `${String(left)} ms`).toBe(0);
    }
    expect(darker(null).by).toBeLessThanOrEqual(atTen.by);
  });

  it('has rays only where the sun has come to the ring, and no stronger than it is high', () => {
    for (let up = 0; up <= 1; up += 0.05) {
      for (const at of ROUND) expect(raysAt(at, up)).toBeLessThanOrEqual(up);
      expect(raysAt(0.5, up)).toBeCloseTo(up, 6);
      if (up < 0.8) expect(raysAt(0, up)).toBe(0);
    }
    for (const at of ROUND) expect(raysAt(at, 1)).toBeCloseTo(1, 6);
  });

  it('writes the time on the night at 7 to 1 or more too, in every colour', () => {
    for (const color of COLOURS) {
      const [top, low, middle, foot] = lightFor({ color, warn: null });
      for (const ink of [top, low, middle])
        expect(contrastRatio(ink, NIGHT_GLASS[1][1]), `${String(color)}: ${ink}`).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(foot, NIGHT_GLASS[2][1]), `${String(color)}: ${foot}`).toBeGreaterThanOrEqual(7);
    }
  });

  it('writes the time on the morning and the sun at 7 to 1 or more, in its own metal and in every colour', () => {
    for (const color of COLOURS)
      for (const ink of darkFor({ color, warn: null }))
        for (const [, ground] of [...MORNING_GLASS, ...GOLD])
          expect(contrastRatio(ink, ground), `${String(color)}: ${ink} on ${ground}`).toBeGreaterThanOrEqual(
            7,
          );
    expect(darkFor({ color: '#ffffff', warn: '#ff5a3c' })).toEqual(darkFor({ color: '#ff5a3c', warn: null }));
  });
});
