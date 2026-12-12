import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  chooseMenuItem,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from './helpers';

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
  const section = win.getByTestId('appearance-dialog').getByTestId('appearance-layout');
  await expect(section).toBeVisible();
  expect(
    await section
      .locator('[data-layout-choice]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-layout-choice'))),
  ).toEqual(['saral', 'ek', 'rekha']);
  await expect(section.getByRole('radiogroup')).toHaveCount(1);
  await expect(section.getByTestId('layout-choice-saral')).toHaveAttribute('aria-checked', 'true');
  await expect(section.locator('[data-layout-preview]')).toHaveCount(3);
  for (const preview of await section.locator('[data-layout-preview]').all()) {
    await expect(preview).toHaveAttribute('aria-hidden', 'true');
    expect(await preview.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  }

  await section.getByTestId('layout-choice-ek').click();
  await expect(html).toHaveAttribute('data-layout', 'ek');
  await expect(section.getByTestId('layout-choice-ek')).toHaveAttribute('aria-checked', 'true');
  await expect(section.getByTestId('layout-choice-saral')).toHaveAttribute('aria-checked', 'false');
  // The arrow keys move the choice, as in every radio group.
  await section.getByTestId('layout-choice-ek').press('ArrowRight');
  await expect(html).toHaveAttribute('data-layout', 'rekha');
  await expect(section.getByTestId('layout-choice-rekha')).toBeFocused();
  await expect
    .poll(
      () =>
        (JSON.parse(readFileSync(join(userData, 'drashti-appearance.json'), 'utf8')) as { layout?: string })
          .layout,
    )
    .toBe('rekha');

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
  await expect(html).toHaveAttribute('data-layout', 'rekha');
  expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'))).toMatchObject({
    ok: true,
  });
  await app.close();

  // Started again: Rekha from the first frame (the preload says it as the page's <html> is made).
  const again = await relaunchApp(userData);
  try {
    const next = await operatorPage(again.app);
    await expect(next.locator('html')).toHaveAttribute('data-layout', 'rekha');
    await operatorReady(next);
    await expect(next.locator('html')).toHaveAttribute('data-layout', 'rekha');
  } finally {
    await again.app.close();
  }
});
