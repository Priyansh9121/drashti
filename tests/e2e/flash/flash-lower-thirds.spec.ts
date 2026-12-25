import { expect, test } from '@playwright/test';
import { ltMotionIds29 } from '../../../src/shared/lower-thirds/motion/kit';
import { chosen, failuresOf, flashMotions, keep, type Results } from './flash';

/*
 * The flash check (flash-pixels.spec.ts's measure: at most 3 swings of light a second, over the frame and each
 * quarter, and of saturated red) for every reviewed alpha.29 lower-third motion, Bold, the chip on (Max draws its GPU
 * faces): in, on air, a takeover, out, on the hall and the stream, in real time (flash.ts). No trace or screenshots
 * while it records: they would take frames.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29: every lower-third motion, Bold, the chip on, in, on air, a takeover and out, at most 3 swings a second on the hall and the stream', async () => {
  const ids = chosen(ltMotionIds29(), (id) => id);
  test.setTimeout(120_000 + ids.length * 15_000);
  const results: Results = {};
  try {
    await flashMotions(ids, results);
  } finally {
    keep('motions', ids.length, results);
  }
  expect(Object.keys(results), 'motions recorded').toHaveLength(ids.length);
  expect(failuresOf(results)).toEqual([]);
});
