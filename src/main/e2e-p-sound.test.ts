import { describe, expect, it } from 'vitest';
import { soundAsksValues } from '../../tests/e2e/p-sound';

describe('P10’s evidence: Main’s count of the opening sound’s requests, as values only (P_EVIDENCE_V1)', () => {
  it('keeps the count, Main’s clock and each request’s time, wait and status', () => {
    expect(
      soundAsksValues({
        n: 2,
        now: 9123.4,
        asks: [
          [8000.2, 3, 206],
          [8100, null, null],
        ],
      }),
    ).toEqual({
      n: 2,
      now: 9123,
      asks: [
        [8000, 3, 206],
        [8100, null, null],
      ],
    });
    expect(soundAsksValues({ n: 0, now: 5, asks: [] })).toEqual({ n: 0, now: 5, asks: [] });
  });

  it('carries six requests at most, and nothing but numbers', () => {
    const asks = Array.from({ length: 9 }, (_, i) => [i, 'x', { a: 1 }]);
    const read = soundAsksValues({ n: 9, now: 1, asks: [...asks, 'not a request'] });
    expect(read).not.toBe('bad');
    if (read === 'bad') return;
    expect(read.asks).toHaveLength(6);
    expect(read.asks[0]).toEqual([0, null, null]);
    expect(soundAsksValues({ n: 1, now: 1, asks: ['x'] })).toEqual({
      n: 1,
      now: 1,
      asks: [[null, null, null]],
    });
  });

  it('anything else is "bad"', () => {
    expect(soundAsksValues(null)).toBe('bad');
    expect(soundAsksValues('none')).toBe('bad');
    expect(soundAsksValues({ n: -1, now: 1, asks: [] })).toBe('bad');
    expect(soundAsksValues({ n: 1, now: Number.NaN, asks: [] })).toBe('bad');
    expect(soundAsksValues({ n: 1, now: 1, asks: 'x' })).toBe('bad');
  });
});
