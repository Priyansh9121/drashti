import { expect, test } from '@playwright/test';
import { chosen, failuresOf, flashStudio, keep, type Results } from './flash-29';
import { studioPicksOfEachKind } from './flash-29-picks';

/*
 * The flash check (flash-29.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) on the Lower Thirds Studio's preview, recorded alone: a reviewed motion of each kind and tier, an
 * alpha.29 template and a saved one of each tier, each through a whole round of the preview (in, held, out, a gap,
 * then again), over its Dark and Light backdrops, Calm and Bold (Lively, the chip on).
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29, the Studio preview: a lower third of each kind and tier, a whole round, over Dark and Light, Calm and Bold, at most 3 swings a second', async () => {
  const picks = chosen(studioPicksOfEachKind(), (p) => ('motion' in p ? p.motion : p.template));
  // Each pick plays four rounds (Calm and Bold, over Dark and Light), about 11 s each on a busy machine.
  test.setTimeout(120_000 + picks.length * 4 * 25_000);
  const results: Results = {};
  try {
    await flashStudio(picks, results);
  } finally {
    keep('studio', picks.length, results);
  }
  expect(Object.keys(results), 'previews recorded').toHaveLength(picks.length * 4);
  expect(failuresOf(results)).toEqual([]);
});
