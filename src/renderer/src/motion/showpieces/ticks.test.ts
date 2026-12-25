import { expect, it } from 'vitest';
import { drawnParts31, drawnPlan31 } from '../answers/answers';

/* The ticks' own movement: its ends are the ones styles/ticks.css draws (tests/rules/look/colours-and-movement/ticks.test.ts holds that side). */
it('both parts end as they are drawn', () => {
  for (const radio of [false, true]) {
    const parts = drawnParts31(radio);
    expect(parts['::before']).toEqual([
      { clipPath: 'circle(0% at 50% 50%)' },
      { clipPath: 'circle(75% at 50% 50%)' },
    ]);
    expect(parts['::after']).toEqual(
      radio ? [{ scale: '0' }, { scale: '1' }] : [{ maskPosition: '100% 0' }, { maskPosition: '0 0' }],
    );
  }
});

it('fills from its middle, then draws its tick, in about a quarter of a second', () => {
  const ends = (o: KeyframeAnimationOptions) => Number(o.delay) + Number(o.duration);
  const on = drawnPlan31(true);
  expect(on['::before'].delay).toBe(0);
  expect(Number(on['::after'].delay)).toBeGreaterThanOrEqual(100);
  expect(Number(on['::after'].duration)).toBeGreaterThanOrEqual(120);
  expect(ends(on['::after'])).toBeCloseTo(280, 5);
  // Back: the tick first, the colour after it.
  const off = drawnPlan31(false);
  expect(off['::after'].delay).toBe(0);
  expect(Number(off['::before'].delay)).toBeGreaterThan(0);
  expect(ends(off['::before'])).toBeLessThanOrEqual(280);
});
