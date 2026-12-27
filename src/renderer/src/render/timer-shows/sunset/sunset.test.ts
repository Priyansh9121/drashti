import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { evening, sunsetTime } from './sunset';

/*
 * Sea at sunset (alpha.32): the sun only sinks and the evening only comes on while the time falls, without a leap; its edge
 * touches the sea at zero, and it is gone, the star out, when all comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'sunset', label },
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

describe('Sea at sunset', () => {
  it('has the sun sink to the sea’s edge while the time falls, go down after zero, and stand still at last', () => {
    let was = evening(at(TOTAL - 16));
    expect(was.sun).toBeGreaterThan(0.12);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const now = evening(at(left));
      expect(now.sun, String(left)).toBeLessThanOrEqual(was.sun + 1e-9);
      expect(now.far, String(left)).toBeGreaterThanOrEqual(was.far - 1e-9);
      expect(was.sun - now.sun, String(left)).toBeLessThan(0.001);
      expect(now.far - was.far, String(left)).toBeLessThan(0.01);
      if (left > 0) expect([now.sun >= 0.0165, now.star], String(left)).toEqual([true, 0]);
      was = now;
    }
    expect(was).toMatchObject({ far: 1, star: 1 });
    expect(was.sun).toBeLessThan(-0.0165);
    const [rest, later] = [evening(at(-END_MS)), evening(at(-END_MS - 100))];
    expect([later.sun, later.far, later.star]).toEqual([rest.sun, rest.far, rest.star]);
  });

  it('has the time in the sky, under the lowest line of a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = sunsetTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.5 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
