import { expect, test } from '@playwright/test';
import { settled } from './a11y';
import { chooseMenuItem } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';
test('private arrows nudge2px with stationary buttons; Help underline200ms, keyboard and Reduced still', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    for (const id of ['bar-lower-thirds', 'open-pip']) {
      const button = win.getByTestId(id),
        arrow = button.locator('[data-opens-window]');
      const box = await button.boundingBox();
      await button.hover();
      await expect(arrow).toHaveCSS('translate', '2px -2px');
      expect(await button.boundingBox()).toEqual(box);
    }
    await win.screenshot({ path: test.info().outputPath('arrow-nudge.png') });
    await chooseMenuItem(app, 'manual');
    const dialog = win.getByRole('dialog', { name: 'Drashti Manual', exact: true });
    await expect(dialog).toBeVisible();
    // It grows to its size as it opens, its links with it: their places are read once it is there.
    await settled(win);
    const link = dialog.locator('nav button[data-help-text-link30]').first(),
      words = link.locator('[data-help-link-words30]');
    const box = await link.boundingBox();
    await link.hover();
    await expect
      .poll(() => words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a))
      .toBe(1);
    expect(await link.boundingBox()).toEqual(box);
    expect(await words.evaluate((n) => getComputedStyle(n, '::after').transitionDuration)).toBe('0.2s');
    await win.screenshot({ path: test.info().outputPath('help-underline.png') });
    await win.keyboard.press('Tab');
    expect(await words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a)).toBe(0);
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await link.hover();
    expect(await words.evaluate((n) => new DOMMatrix(getComputedStyle(n, '::after').transform).a)).toBe(0);
  } finally {
    await app.close();
  }
});
