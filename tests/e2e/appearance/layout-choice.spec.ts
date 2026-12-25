import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  chooseMenuItem,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from '../helpers/helpers';

/*
 * The Layout: Saral, the only one since alpha.30, said on <html> as data-layout from the first frame. The Appearance
 * window offers no other, and one kept by an older Drashti (Ek or Rekha, with an arrangement of alpha.29's) opens in it.
 */
test('the Layout: Saral, the Appearance window offers no other, and one an older Drashti kept opens in it', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const html = win.locator('html');
  await expect(html).toHaveAttribute('data-layout', 'saral');

  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  const section = dialog.getByTestId('appearance-arrangement');
  await expect(section).toBeVisible();
  await expect(dialog.getByTestId('appearance-layout')).toHaveCount(0);
  expect(
    await section
      .locator('[data-arrangement-choice]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-arrangement-choice'))),
  ).toEqual(['console']);
  await expect(section.getByRole('radiogroup')).toHaveCount(1);
  const consoleChoice = section.getByTestId('arrangement-choice-console');
  await expect(consoleChoice).toHaveAttribute('aria-checked', 'true');
  await consoleChoice.press('ArrowRight');
  await expect(consoleChoice).toBeFocused();
  await expect(html).toHaveAttribute('data-arrangement', 'console');
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'))).toMatchObject({
    ok: true,
  });
  await expect(win.getByTestId('simple-mode')).toHaveCount(1);
  await expect(html).toHaveAttribute('data-layout', 'saral');
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'))).toMatchObject({
    ok: true,
  });
  await app.close();

  // A saved retired layout opens safely in Console after the upgrade.
  writeFileSync(
    join(userData, 'drashti-appearance.json'),
    JSON.stringify({ version: 1, choice: 'white', motion: 'calm', layout: 'rekha', arrangement: 'night' }),
  );
  // Started again: Console from the first frame (the preload says it as the page's <html> is made).
  const again = await relaunchApp(userData);
  try {
    const next = await operatorPage(again.app);
    await expect(next.locator('html')).toHaveAttribute('data-layout', 'saral');
    await operatorReady(next);
    await expect(next.locator('html')).toHaveAttribute('data-layout', 'saral');
  } finally {
    await again.app.close();
  }
});
