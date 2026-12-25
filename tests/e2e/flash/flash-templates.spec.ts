import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { chosen, failuresOf, flashTemplates, keep, type Results } from './flash';

/*
 * The flash check (flash-pixels.spec.ts's measure: at most 3 swings of light a second, over the frame and each
 * quarter, and of saturated red) for every alpha.29 template, Bold, the chip on, with a logo: in, the loop's active
 * part, the takeover, out, on the hall and the stream, in real time (flash.ts). No trace or screenshots while it
 * records: they would take frames.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29: every template, Bold, the chip on, with a logo, in, the loop, the takeover and out, at most 3 swings a second on the hall and the stream', async () => {
  const designs = chosen(TEMPLATE_DESIGNS_29, (d) => d.id);
  test.setTimeout(120_000 + designs.length * 12_000);
  const results: Results = {};
  try {
    await flashTemplates(designs, results);
  } finally {
    keep('templates', designs.length, results);
  }
  expect(Object.keys(results), 'templates recorded').toHaveLength(designs.length);
  expect(failuresOf(results)).toEqual([]);
});
