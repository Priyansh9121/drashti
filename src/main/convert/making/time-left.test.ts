import { expect, it } from 'vitest';
import { TimeLeft } from './time-left';

it('knows about how long is left from the first second, better as it goes, and the next one from the start', () => {
  let now = 0;
  const time = new TimeLeft(100, () => now);
  expect(time.left(0, 1000)).toBeNull();
  time.begin(0);
  // Nothing done yet: by the pace a usual computer has.
  expect(time.left(0, 1000)).toBe(10_000);
  // It goes twice as quick as thought: after 4 s half way there, after 400 s all but known.
  now = 4000;
  expect(time.left(800, 4000)).toBeCloseTo(21_333, 0);
  now = 400_000;
  expect(time.left(80_000, 100_000)).toBeCloseTo(100_498, -1);
  time.end(80_000);
  time.begin(0);
  expect(time.left(0, 1000)).toBe(5000);
  // Going on after a wait: what was done before counts as done, not as this moment's pace.
  time.begin(500);
  expect(time.left(500, 1000)).toBe(2500);
});
