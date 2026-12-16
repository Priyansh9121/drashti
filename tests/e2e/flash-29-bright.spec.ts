import { expect, test } from '@playwright/test';
import { chosen, failuresOf, flashLowerThirds, keep, type Results } from './flash-29';
import { lowerThirdsOfEachKind } from './flash-29-picks';

/*
 * The flash check (flash-29.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) for lower thirds moving over a bright picture: a reviewed motion of each kind and tier, an alpha.29
 * template and a saved one of each tier, Bold, the chip on, with a logo, over a bright picture on the hall (light
 * about 0.8; a dark band then darkens it) and over black on the stream. The same over the bright picture at Calm
 * (flash-29-calm), and every saved one at Bold (flash-29-saved).
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29: a lower third of each kind and tier, Bold, over a bright picture on the hall and black on the stream, at most 3 swings a second', async () => {
  const items = chosen(lowerThirdsOfEachKind(), (i) => i.id);
  test.setTimeout(120_000 + items.length * 15_000);
  const results: Results = {};
  try {
    await flashLowerThirds(items, results, { behind: 'bright' });
  } finally {
    keep('bright lower thirds', items.length, results);
  }
  expect(Object.keys(results), 'lower thirds recorded').toHaveLength(items.length);
  expect(failuresOf(results)).toEqual([]);
});
