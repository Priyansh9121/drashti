import { describe, expect, it } from 'vitest';
import type { ShowFrame } from '../frame';
import { wayAt } from './flight-way';

const [W, H] = [1920, 1080];
/** `gone` of the time, as a share, of a timer of `total` ms that went up as it started. */
const at = (gone: number, total = 300_000, own: Partial<ShowFrame> = {}): ShowFrame => ({
  w: W,
  h: H,
  numbers: { x: 0, y: 0, w: W, h: H },
  text: '1:00',
  was: '1:01',
  since: 500,
  left: total * (1 - gone),
  counted: null,
  share: 1 - gone,
  t: total * gone,
  past: null,
  message: false,
  color: null,
  warn: null,
  font: 'sans-serif',
  ...own,
});
const STEPS = Array.from({ length: 301 }, (_, i) => i / 300);

describe('the flight to sunrise', () => {
  it('tells the whole of its story in one minute as in one hour', () => {
    for (const gone of STEPS) {
      const [short, long] = [wayAt(at(gone, 60_000)), wayAt(at(gone, 3_600_000))];
      expect(short.dawn).toBe(long.dawn);
      // But for the breath it moves with all the time.
      expect(Math.abs(short.up - long.up)).toBeLessThan(0.11);
      expect(Math.abs(short.horizon - long.horizon)).toBeLessThan(0.009 * H);
    }
    expect(wayAt(at(0)).dawn).toBe(0);
    expect(wayAt(at(1)).dawn).toBe(1);
  });

  it('goes down out of the clouds and never up again, and the day never goes back', () => {
    let before = wayAt(at(0));
    for (const gone of STEPS.slice(1)) {
      const now = wayAt(at(gone));
      expect(now.up).toBeLessThan(before.up + 0.03);
      expect(now.dawn).toBeGreaterThanOrEqual(before.dawn);
      expect(now.along).toBeGreaterThan(before.along);
      before = now;
    }
  });

  it('has its horizon in the picture, never so high that the floor has no room on its sheet', () => {
    for (const gone of STEPS)
      for (const total of [10_000, 300_000, 7_200_000]) {
        const { horizon } = wayAt(at(gone, total));
        expect(horizon).toBeGreaterThan(0.36 * H);
        expect(horizon).toBeLessThan(0.76 * H);
      }
  });

  it('flies on before dawn with a clock or a count up, for they have no end', () => {
    for (const t of [0, 60_000, 86_400_000, 60 * 86_400_000]) {
      const { dawn, up, horizon } = wayAt(at(0, 300_000, { left: null, share: 1, t }));
      expect(dawn).toBeGreaterThan(0.5);
      expect(dawn).toBeLessThan(0.8);
      expect(up).toBeLessThan(4);
      expect(Number.isFinite(horizon)).toBe(true);
    }
  });
});
