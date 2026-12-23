import { expect, it } from 'vitest';
import { inSight31 } from './in-sight31';

it('goes by the last word of a busy page, which says in one go all that has been', () => {
  expect(inSight31([{ isIntersecting: false }, { isIntersecting: true }])).toBe(true);
  expect(inSight31([{ isIntersecting: true }, { isIntersecting: false }])).toBe(false);
  expect(inSight31([])).toBe(false);
});
