import { expect, it } from 'vitest';
import { dismissSheet30, sheetDistance30 } from './sheet-drag30';
it('closes only beyond one third or on a deliberate downward flick', () => {
  expect(dismissSheet30(100, 300, 0)).toBe(false);
  expect(dismissSheet30(101, 300, 0)).toBe(true);
  expect(dismissSheet30(30, 800, 0.8)).toBe(true);
  expect(dismissSheet30(10, 800, 3)).toBe(false);
  expect(dismissSheet30(100, 800, -1)).toBe(false);
});
it('follows direct input in whole pixels, bounds upward travel and resumes a half-settled drag', () => {
  expect(sheetDistance30(50, 80.6, 0, 800)).toBe(31);
  expect(sheetDistance30(50, 40, 0, 800)).toBe(0);
  expect(sheetDistance30(50, 80, 40, 800)).toBe(70);
  expect(sheetDistance30(50, 1000, 0, 800)).toBe(800);
});
