import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { spaceTime, spaceView } from './space';

/*
 * Space flight (alpha.32): the ground never leaps under us, the Earth only rises while the time falls and never comes
 * onto the time beside it, and the end comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'space', label },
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

describe('the space flight', () => {
  it('has the Earth rise while the time falls, from behind the horizon, and never onto the time', () => {
    const first = spaceView(at(TOTAL - 100));
    expect(first.globe.y).toBeGreaterThan(first.flight.horizon);
    let was = first.globe.y;
    for (let left = TOTAL - 1000; left > -4000; left -= 500) {
      const { globe } = spaceView(at(left));
      expect(globe.y, String(left)).toBeLessThanOrEqual(was + 1e-9);
      was = globe.y;
      const time = spaceTime(at(left));
      expect(globe.x * W - globe.r * H, String(left)).toBeGreaterThan(time.x + time.w);
    }
  });

  it('has the time under the lowest line of a label, over the ground and beside the Earth', () => {
    const f = at(74_400, 'The sabha starts in');
    const time = spaceTime(f);
    const { flight, globe } = spaceView(f);
    expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    expect(time.y + time.h).toBeLessThan(flight.horizon * H);
    expect(globe.x * W - globe.r * H).toBeGreaterThan(time.x + time.w);
  });

  it('flies on evenly, and climbs without a leap', () => {
    let was = spaceView(at(12_000)).flight;
    for (let left = 11_984; left > -4000; left -= 16) {
      const { flight } = spaceView(at(left));
      expect(flight.along - was.along, String(left)).toBeGreaterThanOrEqual(-1e-9);
      expect(flight.along - was.along, String(left)).toBeLessThan(0.004);
      expect(Math.abs(flight.high - was.high), String(left)).toBeLessThan(0.006);
      expect(Math.abs(flight.horizon - was.horizon), String(left)).toBeLessThan(0.004);
      was = flight;
    }
  });
});
