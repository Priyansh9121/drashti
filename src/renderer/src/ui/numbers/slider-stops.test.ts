import { expect, it } from 'vitest';
import { pulled, usualStops } from './slider-stops';

it('nothing to all has its quarters; either side of nothing has its middle', () => {
  expect(Object.keys(usualStops(0, 100))).toEqual(['25', '50', '75']);
  expect(Object.keys(usualStops(1, 100))).toEqual(['25', '50', '75']);
  expect(usualStops(-50, 50)).toEqual({ 0: 'As it was' });
  expect(usualStops(100, 400)).toEqual({});
});

it('is drawn to a stop only when right beside it', () => {
  const at = (value: number) => pulled(value, usualStops(0, 100), 0, 100);
  expect([47, 48, 49, 50, 51, 52, 53].map(at)).toEqual([47, 48, 50, 50, 50, 52, 53]);
  expect([0, 1, 99, 100].map(at)).toEqual([0, 1, 99, 100]);
  expect(pulled(-1, usualStops(-100, 100), -100, 100)).toBe(0);
  expect(pulled(-4, usualStops(-100, 100), -100, 100)).toBe(-4);
});
