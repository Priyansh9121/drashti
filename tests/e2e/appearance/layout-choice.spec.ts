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
 * The Layout (alpha.28 UI pass; reports/ui29/build/P0-contract.md §1 and §4): Saral, Ek or Rekha, this computer's, as
 * the appearance is. Saral until chosen; chosen in the Appearance window (a click, or the arrow keys in its radio
 * group) it is said on <html> as data-layout at once, kept in drashti-appearance.json and there from the first frame
 * after a restart. Its miniatures are still. Simple Mode refuses a change, as it refuses every appearance change.
 */
test('the Layout: Saral until chosen, chosen in the Appearance window at once, kept over a restart, never changed in Simple Mode', async () => {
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
  for (const retired of ['ek', 'rekha'] as const) {
    expect(
      await win.evaluate(
        (layout) => (globalThis as PageGlobals).drashti.appearance.setLayout(layout),
        retired,
      ),
    ).toMatchObject({ ok: false });
  }
  // Simple Mode: no change, and an unknown Layout never.
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setLayout('grid' as 'saral')),
  ).toMatchObject({ ok: false });
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'))).toMatchObject({
    ok: true,
  });
  await expect(win.getByTestId('simple-mode')).toHaveCount(1);
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setLayout('ek')),
  ).toMatchObject({ ok: false });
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
