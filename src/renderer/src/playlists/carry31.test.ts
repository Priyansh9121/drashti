import { expect, it } from 'vitest';
import { edgeStep31 } from './carry31';

it('a list goes on under a hand near its edge, faster the nearer, and never by more than 20 px a frame', () => {
  const step = (at: number) => edgeStep31(at, 100, 500);
  expect([step(300), step(120), step(480)].every((by) => by === 0)).toBe(true);
  expect([step(119), step(105), step(100), step(40)]).toEqual([-1, -15, -20, -20]);
  expect([step(481), step(495), step(500), step(900)]).toEqual([1, 15, 20, 20]);
});
