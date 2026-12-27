import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { bloom, padmaTime } from './padma';

/*
 * Lotus at dawn (alpha.32): the flower only ever opens while the time falls, without a leap; it is wide open, in the sun, only
 * after zero, and then comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'padma', label },
      timer: {
        id: 't',
        name: '',
        kind: 'countdown',
        durationMs: TOTAL,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        pausedAt: null,
        elapsedMs: 0,
        running: true,
        status: 'running',
        pausedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    } as unknown as Parameters<typeof showMoment>[0],
    T0 + TOTAL - left,
    W,
    H,
  );

describe('Lotus at dawn', () => {
  it('opens while the time falls, is in the full sun only after zero, and stands still at last', () => {
    let was = bloom(at(TOTAL - 16));
    expect(was.open).toBeLessThan(0.05);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const now = bloom(at(left));
      expect(now.open, String(left)).toBeGreaterThanOrEqual(was.open - 1e-9);
      expect(now.sun, String(left)).toBeGreaterThanOrEqual(was.sun - 1e-9);
      expect(now.open - was.open, String(left)).toBeLessThan(0.01);
      expect(now.sun - was.sun, String(left)).toBeLessThan(0.02);
      expect(Math.abs(now.sky - was.sky), String(left)).toBeLessThan(0.02);
      if (left > 0) expect(now.sun, String(left)).toBeLessThanOrEqual(0.12);
      was = now;
    }
    expect(was).toMatchObject({ open: 1, sun: 1 });
    const [rest, later] = [bloom(at(-END_MS)), bloom(at(-END_MS - 100))];
    expect([later.open, later.sun, later.sky]).toEqual([rest.open, rest.sun, rest.sky]);
  });

  it('has the time above the flower, under the lowest line of a label, and a smaller flower there', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = padmaTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.47 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
      expect(bloom(at(74_400, label)).size).toBe(label ? 0.84 : 1);
    }
  });
});
