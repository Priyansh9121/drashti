import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/*
 * The Keys sheet's first focus (alpha.28 UI pass, P6; a28-review-ui #7, the lead's call): its list of keys, the sheet's
 * first real control, where Space only scrolls. Never Close (Space closed it) and never the Single-letter keys switch
 * (Space would flip the show's keys).
 */
test('the Keys sheet opens on its list of keys: a Space there scrolls, and never flips the single-letter keys', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await chooseMenuItem(app, 'keyboard-shortcuts');
  const sheet = win.getByTestId('keys-sheet');
  await expect(sheet).toBeVisible();
  const single = sheet.getByTestId('keys-single');
  const before = await single.getAttribute('aria-checked');
  const list = sheet.getByRole('region', { name: 'Keyboard shortcuts' });
  await expect(list).toBeFocused();
  await win.keyboard.press('Space');
  await expect(sheet).toBeVisible();
  await expect(single).toHaveAttribute('aria-checked', before ?? 'false');
  await app.close();
});
