import { describe, expect, it } from 'vitest';
import { clockOffset } from '../phones/network';

/*
 * How far this computer's clock is from Main's, by a few round trips (alpha.31's hard tests): the shortest says the
 * most, but none from before either clock was put right.
 */

/** A round trip asked at `t0` by this computer's clock, Main's being `ahead` of it. */
const trip = (t0: number, rtt: number, ahead: number) => ({ t0, t1: t0 + rtt, server: t0 + rtt / 2 + ahead });

describe('the clock’s offset from Main’s', () => {
  it('is the shortest round trip’s, clocks minutes apart or not', () => {
    for (const ahead of [0, 7 * 60_000, -13 * 60_000])
      expect(clockOffset([trip(0, 300, ahead), trip(5000, 4, ahead), trip(10_000, 90, ahead)])).toBe(ahead);
  });

  it('follows a clock put right in the middle of a show at once, not a minute later', () => {
    const before = Array.from({ length: 11 }, (_, i) => trip(i * 5000, 2, 0));
    // Main's clock is put on by three minutes; the next round trip is a slow one.
    expect(clockOffset([...before, trip(55_000, 40, 180_000)])).toBe(180_000);
    // Put back, the same.
    expect(clockOffset([...before, trip(55_000, 40, -180_000)])).toBe(-180_000);
    // This computer's own clock put on in the middle of a round trip: that one says nothing, the next all.
    expect(
      clockOffset([...before, { t0: 55_000, t1: 235_020, server: 55_010 }, trip(240_000, 30, -180_000)]),
    ).toBe(-180_000);
  });

  it('keeps the best round trip through a slow Wi-Fi and the ordinary drift of two clocks', () => {
    expect(clockOffset([trip(0, 4, 1000), trip(5000, 900, 1003), trip(10_000, 700, 1005)])).toBe(1000);
    expect(clockOffset([trip(0, 2, 1000), trip(5000, 6, 1006), trip(10_000, 6, 1010)])).toBe(1000);
  });

  it('once followed, is the shortest since, and one way far slower than the other is no clock put right', () => {
    const before = [1, 2, 3, 4, 5].map((i) => trip(i * 1000, 2, 40));
    expect(clockOffset([...before, trip(9000, 60, 5000), trip(9900, 6, 5010), trip(12_000, 30, 5000)])).toBe(
      5010,
    );
    expect(clockOffset([trip(1000, 4, 0), { t0: 5000, t1: 5900, server: 5900 }])).toBe(0);
  });

  it('says nothing of no round trip, or of one that ended before it began', () => {
    expect(clockOffset([])).toBeNull();
    expect(clockOffset([{ t0: 10, t1: 5, server: 7 }])).toBeNull();
  });
});
