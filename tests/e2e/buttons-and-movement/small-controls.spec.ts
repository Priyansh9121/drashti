import { expect, test } from '@playwright/test';
import { openLibrary, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { compactHit30 } from './compact-hit';
test('small controls:97% private press, invisible targets and warm tooltip without motion', async () => {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s58'));
    const help = win.getByTestId('help-toggle');
    const visible = await help.boundingBox();
    if (!visible) throw new Error('No Help');
    // A1 replaces injected children with CSS-only targets on the named controls.
    const area = await compactHit30(help);
    expect(area.height).toBeGreaterThanOrEqual(32);
    expect(area.width).toBeGreaterThanOrEqual(visible.width);
    expect(await help.boundingBox()).toEqual(visible);
    await win.mouse.click(visible.x + visible.width / 2, area.y + 1);
    await expect(help).toHaveAttribute('aria-pressed', 'true');
    await help.click();
    const small = win.getByTestId('sound-mute-audio');
    await expect(small).toBeVisible();
    const smallBox = await small.boundingBox(),
      smallArea = await compactHit30(small);
    if (!smallBox) throw new Error('No compact native target');
    expect(smallArea.width).toBeGreaterThanOrEqual(smallBox.width);
    expect(smallArea.height).toBeGreaterThanOrEqual(smallBox.height);
    expect(await win.locator('[data-hit-area30]').count()).toBe(0);
    expect(
      await small.evaluate((n) => [n.scrollWidth <= n.clientWidth, n.scrollHeight <= n.clientHeight]),
    ).toEqual([true, true]);
    const sheet = await openLibrary(win),
      button = sheet.getByRole('button', { name: 'Import…', exact: true });
    await sheet.evaluate(async (n) => {
      await Promise.all(
        n
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      );
    });
    await expect(win.locator('html')).toHaveCSS('--a30-press-scale', '0.97');
    await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
    const box = await button.boundingBox();
    if (!box) throw new Error('No Import');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await win.mouse.down();
    await expect(button).toHaveJSProperty('disabled', false);
    expect(await button.evaluate((n) => n.matches(':active'))).toBe(true);
    const label = button
      .locator(':scope > [data-console-work-label30],:scope > [data-console-label30]')
      .first();
    await expect
      .poll(() => label.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a))
      .toBeCloseTo(0.97, 2);
    expect(await button.boundingBox()).toEqual(box);
    await win.mouse.move(1, 1);
    await win.mouse.up();
    const tips = sheet.locator('span[data-tip-words]').filter({ has: win.locator('button:enabled') });
    expect(await tips.count()).toBeGreaterThanOrEqual(2);
    await tips.nth(0).hover();
    await expect(win.locator('[role="tooltip"]')).toBeVisible();
    await expect(win.locator('[role="tooltip"]')).not.toHaveAttribute('data-tooltip-instant30', '');
    await tips.nth(1).hover();
    const tip = win.locator('[role="tooltip"]');
    await expect(tip).toHaveAttribute('data-tooltip-instant30', '');
    expect(await tip.evaluate((n) => n.getAnimations({ subtree: true }).length)).toBe(0);
    await win.screenshot({ path: test.info().outputPath('small-controls.png') });
    await win.keyboard.press('Tab');
    await expect.poll(() => label.evaluate((n) => getComputedStyle(n).transform)).toBe('none');
    expect(await win.locator('[data-show-control] [data-hit-area30]').count()).toBe(0);
  } finally {
    await app.close();
  }
});
