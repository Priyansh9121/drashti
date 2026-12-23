import { describe, expect, it } from 'vitest';
import { atEnd31, past31, pulledFrame31 } from './rubber31';

describe('what is pulled past its end gives a little (the owner’s nine rules, 4)', () => {
  it('gives a third of the pull and 24 px at most, and nothing within its limits', () => {
    expect(past31(120, 100, 300)).toBe(0);
    expect(past31(100, 100, 300)).toBe(0);
    expect(past31(330, 100, 300)).toBeCloseTo(10);
    expect(past31(70, 100, 300)).toBeCloseTo(-10);
    expect(past31(5000, 100, 300)).toBe(24);
    expect(past31(-5000, 100, 300)).toBe(-24);
  });

  it('is asked only of a list that is longer than its place and stands at that end', () => {
    const list = { view: 400, whole: 1000 };
    expect(atEnd31({ ...list, at: 0 }, -40)).toBe(-1);
    expect(atEnd31({ ...list, at: 0 }, 40)).toBe(0);
    expect(atEnd31({ ...list, at: 300 }, 40)).toBe(0);
    expect(atEnd31({ ...list, at: 600 }, 40)).toBe(1);
    expect(atEnd31({ ...list, at: 599.4 }, 40)).toBe(1);
    expect(atEnd31({ at: 0, view: 400, whole: 400 }, 40)).toBe(0);
  });

  it('never draws a list outside its own place', () => {
    // Pulled up at its end: what leaves over the top is cut. Pulled down at its start: over the bottom.
    expect(pulledFrame31('y', -12)).toEqual({
      transform: 'translateY(-12px)',
      clipPath: 'inset(12px 0px 0px 0px)',
    });
    expect(pulledFrame31('y', 12).clipPath).toBe('inset(0px 0px 12px 0px)');
    expect(pulledFrame31('x', -8).clipPath).toBe('inset(0px 0px 0px 8px)');
    expect(pulledFrame31('x', 8).clipPath).toBe('inset(0px 8px 0px 0px)');
  });
});
