import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { dawn, riverTime } from './river';

/*
 * Diyas on a river at dawn (alpha.32): the morning only comes on while the time falls, without a leap; the sun is over the
 * bank only after zero, and comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'river', label },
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

describe('Diyas on the river', () => {
  it('has the morning come on while the time falls, the sun up only after zero, and stand still at last', () => {
    let was = dawn(at(TOTAL - 16)).day;
    expect(was).toBeLessThan(0.1);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const { day } = dawn(at(left));
      expect(day, String(left)).toBeGreaterThanOrEqual(was - 1e-9);
      expect(day - was, String(left)).toBeLessThan(0.015);
      if (left > 0) expect(day, String(left)).toBeLessThanOrEqual(1);
      was = day;
    }
    expect(was).toBe(2);
    expect(dawn(at(-END_MS)).day).toBe(dawn(at(-END_MS - 100)).day);
  });

  it('has the time in the sky, under the lowest line of a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = riverTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.47 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
