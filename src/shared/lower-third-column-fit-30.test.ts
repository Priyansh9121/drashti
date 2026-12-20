import { expect, it } from 'vitest';
import { columnFitScale30 } from './lower-third-column-fit-30';
it('preserves authored two-line groups that already fit', () => {
  expect(columnFitScale30(130, [50, 30], [0, 8])).toBe(1);
});
it('fits name and multiline role as a combined column, including spacing', () => {
  const scale = columnFitScale30(130, [73, 75], [0, 8]);
  expect(scale).toBeCloseTo(128 / 156, 12);
  expect((73 + 75 + 8) * scale).toBeLessThanOrEqual(130);
});
it('does not resize empty or unmeasured groups', () => {
  expect(columnFitScale30(0, [], [])).toBe(1);
});
