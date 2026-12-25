import { chromium, devices, expect, test } from '@playwright/test';
import { NETWORK_ENV, networkOn, pairByQr, pairingCode, TABLET } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * The stage display's Full screen button out of the way (alpha.27, the owner's "please fix all UI issues", ui-phones12).
 * It lies over the stage's own picture, in the corner where its layout's clock is: on a tablet on the stage that was
 * not made full screen, or a TV's browser, it covered the clock for good. Now it is there as the page opens and again
 * at a touch, then out of the way after a few seconds, nothing of it taking a tap meanwhile, and never while it has
 * the keyboard's focus. Chrome's engine, a tablet held sideways and a phone held sideways.
 */

test.use({ actionTimeout: 20_000 });

test('the stage display’s Full screen button is there as the page opens, at a touch and with the keyboard’s focus, then out of the way of the stage’s clock', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp(NETWORK_ENV);
  const browser = await chromium.launch();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const { base } = await networkOn(win);
    for (const size of [
      { width: 1024, height: 768 },
      { width: 844, height: 390 },
    ]) {
      const context = await browser.newContext({ ...devices[TABLET], viewport: size });
      const p = await context.newPage();
      const at = `${String(size.width)} × ${String(size.height)}`;
      await pairByQr(p, base, await pairingCode(win, 'stage', 'Placeholder stage tablet'), '/stage');
      // By its test id: once out of the way it is gone, from a screen reader's list of buttons too.
      const button = p.getByTestId('stage-full-screen');
      // As the page opens: there (held sideways, over the clock's corner; on a tablet, beside it or over it by layout).
      await expect(p.getByRole('button', { name: 'Full screen' }), at).toBeVisible();
      await expect(button, at).toHaveCSS('opacity', '1');
      await expect(p.getByTestId('stage-clock')).toBeVisible();
      // A few seconds on: out of the way, and a tap on the clock reaches the stage, not the button.
      await expect(button, at).toHaveCSS('opacity', '0', { timeout: 15_000 });
      const reached = await p.evaluate(() => {
        const r = document.querySelector('[data-testid="stage-clock"]')?.getBoundingClientRect();
        if (!r) return 'no clock';
        const hit = document.elementFromPoint(r.right - 4, (r.top + r.bottom) / 2);
        return hit?.closest('button')
          ? 'the button'
          : hit?.closest('[data-testid="stage-view"]')
            ? 'the stage'
            : 'else';
      });
      expect(reached, `${at}: a tap on the clock's corner`).toBe('the stage');
      // A touch brings it back.
      await p.mouse.click(size.width / 2, size.height / 2);
      await expect(button, at).toHaveCSS('opacity', '1');
      // With the keyboard's focus (a TV browser's arrows), it stays when the few seconds are up: not fading, nor gone.
      await p.keyboard.press('Tab');
      await expect(button, at).toBeFocused();
      await expect(button, at).toHaveAttribute('data-shown', 'false', { timeout: 15_000 });
      const focused = await button.evaluate((b) => {
        const s = getComputedStyle(b);
        return { opacity: s.opacity, visibility: s.visibility, fading: b.getAnimations().length };
      });
      expect(focused, `${at}: with the keyboard's focus`).toEqual({
        opacity: '1',
        visibility: 'visible',
        fading: 0,
      });
      await context.close();
    }
  } finally {
    await browser.close();
    await app.close();
  }
});
