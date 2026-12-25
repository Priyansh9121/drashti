import { expect, test } from '@playwright/test';
import { TRANSITION_KINDS } from '../../../src/shared/slides/model';
import { chosen, failuresOf, flashTransitions, keep, type Results } from './flash';

/*
 * The flash check (flash-pixels.spec.ts's measure: at most 3 swings of light a second, over the frame and each
 * quarter, and of saturated red) for every transition as alpha.29 draws it, on the hall and the stream (flash.ts).
 * flash-pixels.spec.ts holds each kind to alpha.28's own lengths; alpha.29's policy draws its kinds at other lengths
 * (Calm and Bold), measured here in real time. No trace or screenshots while it records: they would take frames.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29: every transition at its shortest, Calm and Bold, dark to bright and red to grey, at most 3 swings a second on the hall and the stream', async () => {
  const kinds = chosen(
    TRANSITION_KINDS.filter((k) => k !== 'cut'),
    (k) => k,
  );
  test.setTimeout(120_000 + kinds.length * 16_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results);
  } finally {
    keep('transitions', kinds.length, results);
  }
  expect(Object.keys(results), 'transitions recorded').toHaveLength(kinds.length * 4);
  expect(failuresOf(results)).toEqual([]);
});
