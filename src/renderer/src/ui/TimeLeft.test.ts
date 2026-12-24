import { expect, it } from 'vitest';
import { NOT_SEEN, reckon } from './TimeLeft';

const MIN = 60_000;
/** The time left after the work was seen so far on, one time after another. */
const left = (...seen: [now: number, done: number | null][]) =>
  seen.reduce((was, [now, done]) => reckon(was, { now, done }), NOT_SEEN).left;

it('says nothing until it can be told: too soon, hardly begun, not moving, done or not known', () => {
  expect(left([0, 0])).toBeNull();
  expect(left([0, 0], [7000, 0.5])).toBeNull();
  expect(left([0, 0], [MIN, 0.02])).toBeNull();
  expect(left([0, 0.4], [MIN, 0.4])).toBeNull();
  expect(left([0, 0], [MIN, 1])).toBeNull();
  expect(left([0, 0], [MIN, 0.5], [2 * MIN, null])).toBeNull();
});

it('reckons the rest at the pace since this window first saw it', () => {
  expect(left([0, 0], [MIN, 0.5])).toBeCloseTo(MIN);
  expect(left([0, 0], [MIN, 0.25])).toBeCloseTo(3 * MIN);
  expect(left([5000, 0.4], [2 * MIN + 5000, 0.6])).toBeCloseTo(4 * MIN);
});

it('begins again for other work in the same place', () => {
  expect(left([0, 0], [MIN, 0.9], [MIN + 1000, 0.1])).toBeNull();
  expect(left([0, 0], [MIN, 0.9], [MIN, 0.1], [2 * MIN, 0.55])).toBeCloseTo(MIN);
});
