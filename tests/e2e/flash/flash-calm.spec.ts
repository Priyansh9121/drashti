import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { chosen, failuresOf, flashLowerThirds, keep, templateItems, type Results } from './flash';
import { lowerThirdsOfEachKind } from './flash-picks';

/*
 * The flash check (flash.ts: at most 3 swings of light a second, over the frame and each quarter, and of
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

/*
 * A template taken over by a tiered lower third, itself taken over by another 120 ms into its 250 ms in (a rapid
 * Take): the handover into the third runs while the template is held under the second (sc-trproof's review of
 * 2967c73d3f, finding 4). A Pro template and a Standard one, each by a native Pro animation of the whole box.
 */
test('flash safety, alpha.29, Calm: a template taken over by a tiered lower third, taken over again 120 ms into its in, over a bright picture on the hall and black on the stream, at most 3 swings a second', async () => {
  const tiered = (lines: readonly string[]) =>
    lowerThirdInputSchema.parse({
      lines: lines.slice(0, 2),
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'both',
      animation: 'slide-left-steady',
    });
  const templates = TEMPLATE_DESIGNS_29.filter((d) =>
    ['lt29-orthogonal-weave', 'lt29-open-interval'].includes(d.id),
  );
  expect(templates, 'the two templates').toHaveLength(2);
  const items = chosen(
    templateItems(templates).map((item) => ({
      ...item,
      id: `${item.id}-then-tiered-twice`,
      next: tiered,
      againAfterMs: 120,
    })),
    (i) => i.id,
  );
  test.setTimeout(120_000 + items.length * 8_000);
  const results: Results = {};
  try {
    await flashLowerThirds(items, results, { movement: 'calm', behind: 'bright' });
  } finally {
    keep('calm, a template then a rapid Take of tiered ones', items.length, results);
  }
  expect(Object.keys(results), 'lower thirds recorded').toHaveLength(items.length);
  expect(failuresOf(results)).toEqual([]);
});
