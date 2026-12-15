import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';

/*
 * The top bar's More menu (alpha.29; SC-SCOPE row 4, 15 Dec 2026): its menu never opens by itself. Open it, widen the
 * window past the fold (More goes) and narrow it again (More comes back), and the menu stays shut.
 * Console, the arrangement a new start has, keeps its tools in the top bar.
 */

async function start(width: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width, height: 720 });
  await operatorReady(win);
  const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(toolbar.locator('..')).toHaveAttribute('data-tool-placement', 'topbar');
  return { app, win, toolbar };
}

test('the More menu, open as the window widens past the fold and narrows again, stays shut', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  await more.click();
  await expect(menu).toBeVisible();
  await win.setViewportSize({ width: 1500, height: 720 });
  await expect(more).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await win.setViewportSize({ width: 1100, height: 720 });
  await expect(more).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeHidden();
  await app.close();
});
