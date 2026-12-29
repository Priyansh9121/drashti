import { expect, test } from '@playwright/test';
import { chooseMenuItem } from '../helpers/helpers';
import { withOpenings } from '../pictures/opening-folder';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { recordMomentHall } from '../transitions/big-moment-recording';
test('private disclosures flow open200/close150; keyboard and Reduced stay still', async () => {
  const { app, win } = await launchMotionApp(
    { DRASHTI_TEST_MOTION_AT_START: 'lively', DRASHTI_TEST_SEED_PLACEHOLDERS: '' },
    withOpenings,
  );
  try {
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await win.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
    await sizeOperatorWindow(app, win, { width: 1440, height: 810 });
    // The Opening window's "How it works" (the empty playlist list's "What's the difference?" until alpha.32).
    await chooseMenuItem(app, 'opening');
    const details = win.getByTestId('opening-dialog').locator('details').first(),
      summary = details.locator('summary');
    await expect(summary).toBeVisible();
    await summary.hover();
    await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
    await details.evaluate((n) => {
      const node = n.querySelector<HTMLElement>('[data-collapse-body]');
      if (!node) throw new Error('No disclosure body');
      const target = n as HTMLElement & { capture30: number[] };
      target.capture30 = [];
      const native = node.animate.bind(node);
      node.animate = (frames, options) => {
        const a = native(frames, options);
        target.capture30.push(Number(a.effect?.getTiming().duration));
        return a;
      };
    });
    const stop = await recordMomentHall(win, test.info().outputPath('collapse-recording'));
    for (let i = 0; i < 4; i++)
      for (const open of [true, false]) {
        await summary.click();
        await expect(summary).toHaveAttribute('aria-expanded', String(open));
        const timings = await details.evaluate((n) => (n as HTMLElement & { capture30: number[] }).capture30);
        expect(timings.at(-1)).toBe(open ? 200 : 150);
        await details.evaluate(async (n) => {
          await Promise.all(n.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
        });
        expect(await details.evaluate((n) => (n as HTMLDetailsElement).open)).toBe(open);
      }
    const recording = await stop();
    await test.info().attach('collapse recording', { path: recording.file, contentType: 'video/mp4' });
    await summary.click();
    await details.evaluate(async (n) => {
      await Promise.all(n.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
    });
    await summary.click();
    await win.keyboard.press('Tab');
    await expect.poll(() => details.evaluate((n) => (n as HTMLDetailsElement).open)).toBe(false);
    await summary.focus();
    await win.keyboard.press('Space');
    expect(await details.evaluate((n) => n.getAnimations({ subtree: true }).length)).toBe(0);
    await win.keyboard.press('Space');
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await summary.click();
    expect(await details.evaluate((n) => n.getAnimations({ subtree: true }).length)).toBe(0);
    await win.screenshot({ path: test.info().outputPath('collapse-settled.png') });
  } finally {
    await app.close();
  }
});
