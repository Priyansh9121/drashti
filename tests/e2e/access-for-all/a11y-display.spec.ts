import type { ElectronApplication, Page } from '@playwright/test';
import { chromium, expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import { NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import type { PageGlobals } from '../helpers/helpers';
import {
  closeLibrary,
  editorGroup,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slideEditorWindow,
} from '../helpers/helpers';
import { addPhoneDeck, DECK, putUpFromComputer } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { openPanel } from '../sabha-flow/sabha-flow';
import { livelyOnAChip, watchMovement } from '../helpers/seeing/watch-movement';

/*
 * Accessibility of what is seen (Session 15, WCAG 2.2 AA): the text made
 * larger (200%) loses no control, in Pro Mode (with the library or the
 * Sabha flow open too), Simple Mode and a dialog;
 * with the computer set to reduce motion, the interface's transitions stop
 * and the audience screens are not touched at all (Session 27);
 * and axe at 1280 x 720 on the screens other specs do not open (the words
 * editor, the slide editor's picture picker; Themes until Session 55), and on every tab of the
 * phone remote at 375 x 812 (axe's target-size check included).
 */

/** Zoom the operator window as View > Zoom In does (1 is 100%). */
async function zoom(app: ElectronApplication, factor: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, f) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(f);
  }, factor);
}

/**
 * Controls that cannot be reached: each one scrolled to (as the keyboard
 * would), then nothing else may be on top of it or cut it off.
 */
function unreachable(page: Page, within: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const out: string[] = [];
    const root = document.querySelector(selector) ?? document.body;
    const controls = [
      ...root.querySelectorAll<HTMLElement>(
        'button, select, input, textarea, [role="separator"][tabindex="0"]',
      ),
    ];
    for (const el of controls) {
      if (el.offsetParent === null || el.closest('[hidden], [aria-hidden="true"]')) continue;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(x, y);
      const reached =
        r.width > 0 && r.height > 0 && hit !== null && (el === hit || el.contains(hit) || hit.contains(el));
      if (!reached)
        out.push((el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/gu, ' ').slice(0, 50));
    }
    return out;
  }, within);
}

/** How wide the layout is in CSS pixels now (the window's width divided by the zoom). */
const cssWidth = (page: Page) => page.evaluate(() => window.innerWidth);

test('with the text at 200%, every control can still be reached: Pro Mode, a dialog, Simple Mode', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win);
  await win.reload();
  await operatorReady(win);
  await zoom(app, 2);
  await expect.poll(() => cssWidth(win)).toBeLessThanOrEqual(660);
  // The window scrolls rather than cutting the columns off.
  expect(await win.evaluate(() => document.documentElement.scrollWidth)).toBeGreaterThanOrEqual(960);
  expect(await unreachable(win, '#root'), 'Pro Mode at 200%').toEqual([]);
  await expectNoSeriousA11yIssues(win, 'Pro Mode at 200%');

  // The library, then the Sabha flow, over the playlists: what they cover is switched off (controls there, none of
  // them to be reached meanwhile; the warm-up's own switched-off copies are hidden from screen readers too), and every
  // control of theirs can be reached.
  const covered = win.locator('[data-left-column] [inert]:not([aria-hidden="true"]) button');
  await openLibrary(win);
  expect(await covered.count(), 'controls switched off under the library').toBeGreaterThan(0);
  expect(await unreachable(win, '[data-testid="library-sheet"]'), 'the library at 200%').toEqual([]);
  await closeLibrary(win);
  const flow = await openPanel(win);
  expect(await covered.count(), 'controls switched off under the Sabha flow').toBeGreaterThan(0);
  expect(await unreachable(win, '[data-testid="sabha-flow"]'), 'the Sabha flow at 200%').toEqual([]);
  await flow.getByTestId('sabha-flow-close').click();
  await expect(flow).toHaveCount(0);

  // A dialog: Screens, as large as the window allows, scrolling inside.
  await win.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  const dialog = win.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await unreachable(win, '[role="dialog"]'), 'the Screens dialog at 200%').toEqual([]);
  await win.getByRole('button', { name: 'Close screens' }).click();

  // Simple Mode.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  // The playlist slides in from the side (alpha.31's Pro / Simple): measured where it stands, not on its way there.
  await settled(win);
  expect(await unreachable(win, '[data-testid="simple-mode"]'), 'Simple Mode at 200%').toEqual([]);
  await expectNoSeriousA11yIssues(win, 'Simple Mode at 200%');
  await zoom(app, 1);
  await app.close();
});

test('with the computer set to reduce motion, the interface does not move', async () => {
  // As a new install starts: the tests' own start is calm, where most of it would not move anyway.
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
  });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await operatorReady(win);
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  await openLibrary(win);
  const tab = win.getByTestId('library-tab-presentations');
  const duration = () => tab.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  // The library's tabs change colour over a moment as usual...
  expect(await duration()).toBeGreaterThan(0.05);
  await livelyOnAChip(win);
  const ran = await watchMovement(win);
  const screens = async () => {
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    await expect(win.getByRole('dialog')).toBeVisible();
  };
  await screens();
  await letTimePass(win, 400, 'what the press and the sheet start has begun');
  expect(await ran(), 'the watch sees it move, movement allowed').not.toEqual([]);
  await win.getByRole('button', { name: 'Close screens' }).click();
  await expect(win.getByRole('dialog')).toHaveCount(0);
  // ...and at once when motion is reduced, as every transition and animation in the window.
  await win.emulateMedia({ reducedMotion: 'reduce' });
  expect(await duration()).toBeLessThan(0.001);
  await letTimePass(win, 1000, 'what began before has ended');
  await ran();
  await screens();
  const moving = await win.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a instanceof CSSTransition || a instanceof CSSAnimation)
      .map((a) => Number(a.effect?.getComputedTiming().duration ?? 0))
      .filter((ms) => ms > 1),
  );
  expect(moving).toEqual([]);
  await letTimePass(win, 400, 'what the press and the sheet would start has had its time');
  expect(await ran(), 'what ran with reduced motion').toEqual([]);
  await app.close();
});

test('with the computer set to reduce motion, an audience screen changes nothing at all (Session 27)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const out = await outputPage(app);
  await outputReady(out);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const id = (await d.library.listPresentations()).find((p) => p.name === 'Language test slides')?.id ?? '';
    await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
  });
  await expect(out.locator('[data-layer="slide"] [data-slide]')).toHaveCount(1);
  await expect(out.locator('[data-fading="true"]')).toHaveCount(0);
  // Every element's own motion as the page works it out, its ::before and ::after too.
  const motion = () =>
    out.evaluate(() =>
      [...document.querySelectorAll('*')]
        .flatMap((el) => [null, '::before', '::after'].map((pseudo) => getComputedStyle(el, pseudo)))
        .map(
          (st) =>
            `${st.transitionProperty} ${st.transitionDuration} ${st.animationName} ${st.animationDuration}`,
        )
        .join('\n'),
    );
  const before = await motion();
  const picture = await out.screenshot();
  // The show computer set to reduce motion: the audience screen's motion is the show's, never touched.
  await out.emulateMedia({ reducedMotion: 'reduce' });
  expect(await out.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  expect(await motion()).toBe(before);
  expect((await out.screenshot()).equals(picture)).toBe(true);
  await app.close();
});

test('axe at 1280 x 720 on the words editor and the slide editor’s picture picker (and Themes, until Session 55 took it out)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUpPlaceholderShow(win, { video: false });
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Language test slides/u })
    .click();
  // The words editor: New… from words (Session 55: the open presentation's Edit words went).
  await win.getByTestId('library-sheet').getByRole('button', { name: 'New…' }).click();
  await expect(win.getByTestId('words-editor')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the words editor');
  await win.keyboard.press('Escape');
  await expect(win.getByTestId('words-editor')).toHaveCount(0);
  await win.getByTestId('edit-slides').click();
  // The editor's own window (Session 55, Part 17a); Picture or video is in its Insert group.
  const { ed, editor } = await slideEditorWindow(app);
  await editorGroup(ed, 'Insert');
  await editor.getByTestId('add-media').click();
  await expect(ed.getByTestId('media-picker').getByTestId('media-choice').first()).toBeVisible();
  await expectNoSeriousA11yIssues(ed, 'the slide editor’s picture and video picker');
  await app.close();
});

test('the phone remote at 375 x 812: axe on every tab, targets large enough to tap', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  // A PDF up from its row (QA23-PHONE-1): Back, Next, Clear slide, its page tiles and the Playlist's rows are on the
  // phone while one is up, so axe and the 24 px check reach them, as wide as before the phone rule.
  const deck = await addPhoneDeck(win, show.playlistId);
  await putUpFromComputer(win, show.playlistId, deck.itemId);
  const { base } = await networkOn(win);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      bypassCSP: true,
    });
    const phone = await context.newPage();
    await pairByQr(phone, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    // Every tab (Sessions 31–36, A11Y-3): since alpha.23 a phone in Pro Mode has exactly Show, Playlist and Chat
    // (QA23-PHONE-1: the owner's Q2/Q10 "Playlist only (Recommended)", no Library; More's tools a phone may not use).
    await expect(phone.getByRole('tablist', { name: 'What to show' }).getByRole('tab')).toHaveText([
      'Show',
      'Playlist',
      'Chat',
    ]);
    // What a PDF up brings: Back and Next under every tab, Clear slide and its page tiles on Show, its rows on Playlist.
    await expect(phone.getByTestId('remote-next-button')).toBeVisible();
    await expect(phone.getByTestId('remote-back')).toBeVisible();
    for (const tab of ['show', 'playlist', 'chat']) {
      await phone.getByTestId(`remote-tab-${tab}`).click();
      if (tab === 'show') {
        await expect(phone.getByTestId('remote-clear-slide')).toBeVisible();
        await expect(phone.getByTestId('remote-slide')).toHaveCount(deck.pages);
      }
      if (tab === 'playlist')
        await expect(phone.getByTestId('remote-row').filter({ hasText: `${DECK}_1` })).toBeVisible();
      await expectNoSeriousA11yIssues(phone, `the remote's ${tab} tab at 375 x 812, a PDF up`);
      // Every control at least 24 x 24 CSS pixels (WCAG 2.5.8), or spaced so a 24-pixel circle fits.
      const small = await phone.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('button, a[href], input, select')]
          .filter((el) => el.offsetParent !== null)
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width < 24 || r.height < 24)
          .map(
            ({ el, r }) =>
              `${(el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 30)} (${String(Math.round(r.width))} x ${String(Math.round(r.height))})`,
          ),
      );
      expect(small, `controls smaller than 24 x 24 on the ${tab} tab`).toEqual([]);
    }
  } finally {
    await browser.close();
  }
  await app.close();
});
