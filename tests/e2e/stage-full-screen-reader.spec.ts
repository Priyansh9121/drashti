import { chromium, devices, expect, test } from '@playwright/test';
import { NETWORK_ENV, networkOn, pairByQr, pairingCode, TABLET } from './devices';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { setUpPlaceholderShow } from './placeholder-show';

/*
 * The stage display's Full screen button, out of the way, is still there for a screen reader (alpha.27, a-hidden23;
 * ui-flows12's sweep, item 2). A screen reader on a phone or a tablet (VoiceOver, TalkBack) moves by swipes, which the
 * page never hears: once the button had stepped aside it was hidden from such a reader too, and Full screen could not
 * be found until a tap somewhere brought it back. Now out of the way is faded where it is and taking no tap, still a
 * button in the page's list of buttons and in Chrome's own accessibility tree (TalkBack's), and in its place, clear of
 * the notch as phone-notch.spec measures it. stage-full-screen.spec keeps the rest: there as the page opens, at a
 * touch and with the keyboard's focus, and a tap on the clock reaching the stage.
 */

test.use({ actionTimeout: 20_000 });

test('the stage display’s Full screen button, out of the way of the stage’s clock, is still a button a screen reader finds: faded in its place, not hidden', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const browser = await chromium.launch();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const { base } = await networkOn(win);
    const size = { width: 1024, height: 768 };
    const context = await browser.newContext({ ...devices[TABLET], viewport: size });
    const p = await context.newPage();
    await pairByQr(p, base, await pairingCode(win, 'stage', 'Placeholder stage tablet'), '/stage');
    const button = p.getByTestId('stage-full-screen');
    await expect(p.getByRole('button', { name: 'Full screen' })).toBeVisible();

    // A few seconds on, out of the way: faded.
    await expect(button).toHaveAttribute('data-shown', 'false', { timeout: 15_000 });
    await expect(button).toHaveCSS('opacity', '0');
    // Still a button a screen reader finds, by its name, and not hidden from it.
    await expect(p.getByRole('button', { name: 'Full screen' })).toHaveCount(1);
    const exposed = await button.evaluate((b) => ({
      visibility: getComputedStyle(b).visibility,
      display: getComputedStyle(b).display,
      ariaHidden: b.closest('[aria-hidden="true"]') !== null,
      inert: b.closest('[inert]') !== null,
    }));
    expect(exposed, 'out of the way, not hidden').toEqual({
      visibility: 'visible',
      display: 'block',
      ariaHidden: false,
      inert: false,
    });
    // In Chrome's own accessibility tree (what TalkBack reads), not left out of it.
    const cdp = await context.newCDPSession(p);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const inTree = nodes
      .filter((n) => n.role?.value === 'button' && n.name?.value === 'Full screen')
      .map((n) => (n.ignored ? 'left out' : 'there'));
    expect(inTree, 'in Chrome’s accessibility tree').toEqual(['there']);
    // Taking no tap, and in its place: on the page, in its corner.
    await expect(button).toHaveCSS('pointer-events', 'none');
    const box = await button.boundingBox();
    expect(box, 'its place').not.toBeNull();
    if (box) {
      expect(box.y, 'its top on the page').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, 'its right on the page').toBeLessThanOrEqual(size.width);
      expect(box.x + box.width, 'in the right-hand corner').toBeGreaterThan(size.width / 2);
    }
    await context.close();
  } finally {
    await browser.close();
    await app.close();
  }
});
