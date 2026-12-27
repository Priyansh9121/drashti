import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { himalayaTime, morning } from './himalaya';

/*
 * Sunrise over the Himalaya (alpha.32): the sun only rises while the time falls, without a leap, reaches the summits before
 * the clouds, and comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'himalaya', label },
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

describe('Sunrise over the Himalaya', () => {
  it('has the sun rise while the time falls, a little faster at the end, and stand still at last', () => {
    let was = morning(at(TOTAL - 16)).sun;
    expect(was).toBeLessThan(-1);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const { sun } = morning(at(left));
      expect(sun, String(left)).toBeGreaterThanOrEqual(was - 1e-9);
      expect(sun - was, String(left)).toBeLessThan(0.06);
      was = sun;
    }
    expect(morning(at(-END_MS)).sun).toBe(morning(at(-END_MS - 100)).sun);
  });

  it('has its light on the highest summit while the time still falls, and on the clouds only at zero', () => {
    // The summit sees the sun from about 0 degrees, the clouds from 5.
    expect(morning(at(TOTAL * 0.4)).sun).toBeGreaterThan(0.5);
    expect(morning(at(100)).sun).toBeLessThan(5);
    expect(morning(at(-2500)).sun).toBeGreaterThan(7);
  });

  it('has the time in the sky, under the lowest line of a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = himalayaTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.5 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
