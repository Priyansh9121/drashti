import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { relaunchApp } from '../pictures/opening-folder';
import { holdOpeningFromItsStart } from '../pictures/opening-hold';

/*
 * No press is lost once a control is drawn (alpha.31: a press on Phones 0.7 s after the start opened nothing). Until the
 * page is first idle the window is still opening (ui/movement/motion.ts), and the first press ends that: every button then draws
 * its words and icon anew, under the pointer, between that press's pointerdown and its mousedown.
 */

/** A page kept busy since its start, as on an older Intel Mac: it is never idle, so only a press opens the window. */
async function stillOpening(): Promise<{ win: Page; close: () => Promise<void> }> {
  const { app } = await launchApp({ DRASHTI_TEST_NETWORK_LOCAL: '1' });
  await app.context().addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  const win = await operatorPage(app);
  return { win, close: () => app.close() };
}

for (const { id, part, opens } of [
  { id: 'open-network', part: 'words', opens: 'network-panel' },
  { id: 'open-stream', part: 'icon', opens: 'stream-panel' },
] as const)
  test(`the first press on ${id}'s ${part} opens its panel while the window is still opening`, async () => {
    const { win, close } = await stillOpening();
    try {
      const button = win.getByTestId(id);
      const target = part === 'icon' ? button.locator('svg').first() : button;
      await expect(target).toBeVisible();
      await expect(win.locator('html')).not.toHaveAttribute('data-opened', '');
      await target.click();
      await expect(win.locator('html')).toHaveAttribute('data-opened', '');
      await expect(win.getByTestId(opens)).toBeVisible();
    } finally {
      await close();
    }
  });

test('the first press on Next’s arrow puts the slide up while the window is still opening', async () => {
  const { win, close } = await stillOpening();
  try {
    const next = win.getByTestId('show-next');
    await expect(next).toBeEnabled();
    await expect(win.locator('html')).not.toHaveAttribute('data-opened', '');
    await next.locator('svg').first().click();
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers.slide
            ?.slideIndex,
      )
      .toBe(0);
  } finally {
    await close();
  }
});

test('the press after the one that ended the opening acts, however soon it comes', async () => {
  const once = await launchApp();
  await operatorReady(await operatorPage(once.app));
  await once.app.close();
  const { app } = await relaunchApp(once.userData, {
    DRASHTI_TEST_OPENING: '1',
    DRASHTI_TEST_NETWORK_LOCAL: '1',
  });
  try {
    // Held from its first frame: on a busy computer it was over before the first answer from the page (7.7 s).
    await holdOpeningFromItsStart(app);
    const win = await operatorPage(app);
    // Drawn under the opening, which still plays.
    const box = await win.getByTestId('open-network').boundingBox();
    if (!box) throw new Error('no Phones button');
    await expect(win.getByTestId('opening-start')).toHaveAttribute('data-state', 'playing');
    const size = await win.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));
    await win.mouse.click(size.x, size.y);
    await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(win.getByTestId('network-panel')).toBeVisible();
  } finally {
    await app.close();
  }
});
