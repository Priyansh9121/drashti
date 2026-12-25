import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import { expect, test } from '@playwright/test';
import { killApp, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * sc-secrev (alpha.29): a built Drashti starts from the bundled colour catalogues the build checked (sc-pstart:
 * electron.vite.config.ts gives Main their digest; main/appearance/catalogue-texts.ts reads texts with that digest as
 * checked). Its appearances are listed, and the catalogues' core Black and White are drawn when chosen, as when Main
 * checked every catalogue in full at start.
 */
test('a built Drashti starts from its build-checked colour catalogues, and draws Black and White', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const view = await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.view());
    expect(view.list.length).toBeGreaterThan(1);
    for (const [id, base] of [
      [DEFAULT_LIGHT.id, 'light'],
      [DEFAULT_DARK.id, 'dark'],
    ] as const) {
      expect(
        await win.evaluate((choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice), id),
      ).toMatchObject({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      await expect(win.locator('html')).toHaveAttribute('data-base', base);
    }
  } finally {
    await killApp(app);
  }
});
