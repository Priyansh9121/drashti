import { expect, type Page, test } from '@playwright/test';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';

/*
 * A hall screen loaded again (sc-warm; GitHub's Mac, screen-keeps-failing:85: black 9.1 s against the 8 s allowed).
 * Main's watchdog loads a screen's page again when it crashed, hung or kept failing as it drew. That page warmed its
 * GPU up again before drawing the show, black meanwhile: up to the warm-up's 8-s cap and settle on a slow computer.
 * The drawing pipelines the screen's first warm-up made are kept by the GPU process, so a page loaded again draws the
 * show at once, with no warm-up of its own. A graphics chip as Chromium says, so the first one warms up.
 */

const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

const warmUpMarks = (page: Page) =>
  page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((m) => m.name)
      .filter((n) => n.startsWith('drashti-warm-up:')),
  );

test('a hall screen loaded again draws the show without warming up again', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const out = await outputPage(app);
    await outputReady(out);
    // Its first warm-up, begun and ended: beside the show since alpha.33, in small lots, 28 to 42 s of them on this Mac.
    await expect.poll(() => warmUpMarks(out), { timeout: 90_000 }).toContain('drashti-warm-up:output-end');
    expect(await warmUpMarks(out)).toContain('drashti-warm-up:output');
    // Loaded again, as Main's watchdog loads a failing screen again: drawn with no warm-up begun.
    await out.reload();
    await outputReady(out);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-warm-up', 'done');
    expect(await warmUpMarks(out), 'the warm-up marks once loaded again').toEqual([]);
    await expect(out.locator('[data-testid="output-root"] [data-warm-up]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
