import { expect, test } from '@playwright/test';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../../../src/shared/lower-thirds/templates/lower-third-templates';
import { chosen, failuresOf, flashLowerThirds, keep, savedItems, type Results } from './flash';

/*
 * The flash check (flash.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) for each of the 108 templates saved before alpha.29, as alpha.29 draws them (each resolved to its
 * tier: Standard's fade, Pro's and Max's motion), Bold, the chip on, with a logo: in, on air, a takeover, out; over a
 * bright picture on the hall (light about 0.8) and over black on the stream.
 *
 * A long sweep (about 17 min on a Mac), so not in the default suite: run it with its input, after electron-vite build:
 * UI29_FLASH_SAVED=1 playwright test tests/e2e/flash/flash-saved.spec.ts (playwright.config.ts).
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('flash safety, alpha.29: every template saved before alpha.29, Bold, the chip on, with a logo, in, on air, a takeover and out, over a bright picture on the hall and black on the stream, at most 3 swings a second', async () => {
  const items = chosen(savedItems(LEGACY_LOWER_THIRD_TEMPLATES), (i) => i.id);
  test.setTimeout(120_000 + items.length * 12_000);
  const results: Results = {};
  try {
    await flashLowerThirds(items, results, { behind: 'bright' });
  } finally {
    keep('saved templates', items.length, results);
  }
  expect(Object.keys(results), 'saved templates recorded').toHaveLength(items.length);
  expect(failuresOf(results)).toEqual([]);
});
