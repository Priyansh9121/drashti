import { expect, test } from '@playwright/test';
import { chosen, failuresOf, flashLowerThirds, keep, type Results } from './flash-29';
import { lowerThirdsOfEachKind } from './flash-29-picks';

/*
 * The flash check (flash-29.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) for lower thirds at Calm: each draws its landed pose, faded in over 250 ms, taken over in 250, out
 * over 180, the same three fades for every lower third. A reviewed motion of each kind and tier, an alpha.29 template
 * and a saved one of each tier, each with a logo, over a bright picture on the hall (light about 0.8) and over black
 * on the stream.
 *
 * One of each tier, not every one (the lead's cut, 16 Dec 2026, to keep the run short): every landed pose is
 * checked at Bold, where it is reached by its own animation, over black (flash-29.spec.ts: every motion and alpha.29
 * template; flash-29-saved: every saved template, over the bright picture too).
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29, Calm: a lower third of each kind and tier, with a logo, over a bright picture on the hall and black on the stream, at most 3 swings a second', async () => {
  const items = chosen(lowerThirdsOfEachKind(), (i) => i.id);
  test.setTimeout(120_000 + items.length * 6_000);
  const results: Results = {};
  try {
    await flashLowerThirds(items, results, { movement: 'calm', behind: 'bright' });
  } finally {
    keep('calm lower thirds', items.length, results);
  }
  expect(Object.keys(results), 'lower thirds recorded').toHaveLength(items.length);
  expect(failuresOf(results)).toEqual([]);
});
