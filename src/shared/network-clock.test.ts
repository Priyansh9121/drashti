import { describe, expect, it } from 'vitest';
import { clockOffset } from './network';

/** One round trip of `rtt` ms, asked at `t0` of this device's clock, the engine's clock `ahead` of it. */
const trip = (t0: number, rtt: number, ahead: number) => ({ t0, t1: t0 + rtt, server: t0 + rtt / 2 + ahead });
const HOUR = 3_600_000;

describe('how far the engine’s clock is from this device’s', () => {
  it('is what the shortest round trip says', () => {
    expect(clockOffset([])).toBeNull();
    expect(clockOffset([trip(0, 80, 500), trip(1000, 4, 510), trip(2000, 300, 420)])).toBe(510);
  });

  it('forgets what it learned before one of the two clocks was set, however quick those answers were (alpha.31)', () => {
    const before = [1, 2, 3, 4, 5].map((i) => trip(i * 1000, 2, 40));
    expect(clockOffset([...before, trip(9000, 60, 40 - HOUR)])).toBe(40 - HOUR);
    expect(clockOffset([...before, trip(9000, 60, 40 + 2000)])).toBe(2040);
    // Then the shortest of those since.
    expect(clockOffset([...before, trip(9000, 60, 5000), trip(9900, 6, 5010), trip(12_000, 30, 5000)])).toBe(
      5010,
    );
  });

  it('a slow answer, one way of it far slower than the other, is no clock set to another time', () => {
    // 900 ms there and none back: it says 450 ms, and may be as much out.
    const slow = { t0: 5000, t1: 5900, server: 5900 };
    expect(clockOffset([trip(1000, 4, 0), slow])).toBe(0);
  });

  it('an answer that a step fell into the middle of counts for nothing', () => {
    expect(clockOffset([trip(1000, 4, 7), { t0: 9000, t1: 9000 - HOUR, server: 9000 }])).toBe(7);
  });
});
