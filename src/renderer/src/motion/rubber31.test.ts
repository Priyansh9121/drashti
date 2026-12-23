import { describe, expect, it } from 'vitest';
import { atEnd31, notch31, past31, pulledFrame31 } from './rubber31';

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

  it('is a hand’s on a trackpad, never a notch of a mouse’s wheel, which would knock the list at every one', () => {
    for (const turned of [120, -120, 240, -360]) expect(notch31(turned), String(turned)).toBe(true);
    // A trackpad's turns, and a page that does not say.
    for (const turned of [3, -12, 150, -87, 0, undefined])
      expect(notch31(turned), String(turned)).toBe(false);
  });

  it('never draws a list outside its own place', () => {
    // Pulled up at its end: what leaves over the top is cut. Pulled down at its start: over the bottom.
    const list = { width: 200, height: 400 };
    expect(pulledFrame31('y', -12, list)).toEqual({
      transform: 'translateY(-12px)',
      clipPath: 'inset(3% 0% 0% 0%)',
    });
    expect(pulledFrame31('y', 12, list).clipPath).toBe('inset(0% 0% 3% 0%)');
    expect(pulledFrame31('x', -8, list).clipPath).toBe('inset(0% 0% 0% 4%)');
    expect(pulledFrame31('x', 8, list).clipPath).toBe('inset(0% 4% 0% 0%)');
  });
});
