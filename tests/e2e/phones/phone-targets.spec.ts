import type { Page } from '@playwright/test';
import { devices, expect, test, webkit } from '@playwright/test';
import { settled } from '../helpers/a11y';
import type { Device } from '../helpers/shows/devices';
import { NETWORK_ENV, networkOn, pairByQr, pairingCode, PHONE } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { addPhoneDeck, putUpFromComputer } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { WEBKIT_STEP_MS, webkitStep } from '../helpers/shows/webkit-step';

/*
 * The phone pages, hardened for touch (Session 25): on an iPhone-sized screen (390 × 844, WebKit),
 * every control is at least 44 × 44 CSS pixels (docs/design.md), a quick double tap never zooms
 * (touch-action: manipulation) and a pull at the top never reloads (overscroll-behavior: none).
 * A real iPhone and iPad are still owed (PLAN.md §5.2). The remote's tabs are each mode's since alpha.23
 * (QA23-PHONE-1): Show, Playlist and Chat in Pro Mode, a PDF up so Back, Next and Clear slide are there; Show and Chat
 * in Simple Mode. Placeholder content only (a generated PDF).
 */

/** Every visible control under 44 × 44 (a tick box or radio counts with its label, which takes the tap too). */
const tooSmall = (page: Page) =>
  webkitStep(page, 'webkit', 'controls under 44 px read', () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'button, a[href], input:not([type="hidden"]), select, textarea, [role="tab"], [role="button"]',
        ),
      ]
        .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
        .map((el) => {
          const choice = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio');
          const target = (choice ? el.closest('label') : null) ?? el;
          const r = target.getBoundingClientRect();
          return { name: (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 30), r };
        })
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ name, r }) => `${name} (${String(Math.round(r.width))} × ${String(Math.round(r.height))})`),
    ),
  );

/**
 * Text under 16 px (docs/design.md), outside the two kinds kept small on purpose: a tab bar's word
 * under its icon (`data-small-label`) and a state badge (`data-badge`, 11 px bold capitals everywhere).
 */
const smallText = (page: Page) =>
  webkitStep(page, 'webkit', 'text under 16 px read', () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('body *')]
        .filter(
          (el) =>
            el.offsetParent !== null &&
            [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) &&
            el.closest('[data-small-label], [data-badge], [aria-hidden="true"]') === null &&
            parseFloat(getComputedStyle(el).fontSize) < 16,
        )
        .map((el) => `${el.textContent.trim().slice(0, 30)} (${getComputedStyle(el).fontSize})`),
    ),
  );

/** No double-tap zoom on the page and its controls, and no pull-to-reload. */
const touch = (page: Page) =>
  webkitStep(page, 'webkit', 'touch-action and overscroll read', () =>
    page.evaluate(async () => {
      const computed: unknown = getComputedStyle(document.documentElement).overscrollBehaviorY;
      // An engine that does not know the property (Playwright's WebKit on Windows) drops it: there the
      // page's own stylesheet is checked for the rule instead (a real iPhone is still owed).
      const shipped = async () => {
        const sheets = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
        const texts = await Promise.all(sheets.map(async (l) => (await fetch(l.href)).text()));
        return texts.some((t) =>
          /html:has\(\s*>\s*body\.web\s*\)[^{]*\{[^}]*overscroll-behavior:\s*none/u.test(t),
        )
          ? 'none'
          : 'missing';
      };
      return {
        page: getComputedStyle(document.body).touchAction,
        overscroll: typeof computed === 'string' ? computed : await shipped(),
        controls: [
          ...new Set([...document.querySelectorAll('button')].map((b) => getComputedStyle(b).touchAction)),
        ],
      };
    }),
  );

const HARDENED = { page: 'manipulation', overscroll: 'none', controls: ['manipulation'] };

/** Safari on an iPhone, its whole screen 390 × 844 (the device profile leaves out Safari's bars). */
async function iphone(): Promise<Device> {
  const browser = await webkit.launch();
  const context = await browser.newContext({
    ...devices[PHONE.webkit],
    viewport: { width: 390, height: 844 },
    bypassCSP: true,
  });
  // A device's own limits (devices.ts device()): a click or a load WebKit never answers fails by its name (O61/O62).
  context.setDefaultTimeout(WEBKIT_STEP_MS);
  context.setDefaultNavigationTimeout(WEBKIT_STEP_MS);
  const page = await context.newPage();
  return {
    browser,
    context,
    page,
    close: async () => {
      await context.close();
      await browser.close();
    },
  };
}

test('the phone pages at 390 × 844: every target 44 px or more, no double-tap zoom, no pull to reload', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win);
  // A PDF up from the computer: Back, Next and Clear slide are on a Pro Mode phone while it is (QA23-PHONE-1).
  const deck = await addPhoneDeck(win, show.playlistId);
  await putUpFromComputer(win, show.playlistId, deck.itemId);
  const { base } = await networkOn(win);
  const phone = await iphone();
  try {
    const page = phone.page;
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    // The pairing page, before a code is typed.
    await page.goto(`${base}/pair`);
    await expect(page.getByRole('button').first()).toBeVisible();
    expect.soft(await tooSmall(page), 'the pairing page').toEqual([]);
    expect.soft(await smallText(page), 'text under 16 px on the pairing page').toEqual([]);
    expect.soft(await touch(page)).toMatchObject({ page: 'manipulation', overscroll: 'none' });

    // The remote, on each of Pro Mode's tabs (from another page first: the pairing address differs only by its #).
    await page.goto('about:blank');
    await pairByQr(page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    for (const tab of ['show', 'playlist', 'chat']) {
      await page.getByTestId(`remote-tab-${tab}`).click();
      await expect(page.getByTestId(`remote-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      expect.soft(await tooSmall(page), `the remote's ${tab} tab`).toEqual([]);
      expect.soft(await smallText(page), `text under 16 px on the remote's ${tab} tab`).toEqual([]);
    }
    // Neither the library nor More (QA23-PHONE-1).
    await expect(page.getByTestId('remote-tab-library')).toHaveCount(0);
    await expect(page.getByTestId('remote-tab-more')).toHaveCount(0);
    expect.soft(await touch(page)).toEqual(HARDENED);
    // The 44 px floor never shrinks what is bigger by design: Back and Next stay 64 px, Clear slide 48.
    const tall = async (testId: string) => (await page.getByTestId(testId).boundingBox())?.height ?? 0;
    await page.getByTestId('remote-tab-show').click();
    expect.soft(await tall('remote-back'), 'Back').toBeGreaterThanOrEqual(64);
    expect.soft(await tall('remote-next-button'), 'Next').toBeGreaterThanOrEqual(64);
    const actions = await webkitStep(page, 'webkit', 'the remote’s actions’ heights read', () =>
      page
        .getByTestId('remote-actions')
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().height))),
    );
    expect(actions, 'Clear slide, the one clear').toHaveLength(1);
    expect.soft(Math.min(...actions), 'Clear slide').toBeGreaterThanOrEqual(48);
    // A tap Drashti refuses shows a notice: its Dismiss too. The computer goes into Simple Mode while this phone has
    // not heard yet (its read of the hall held, as a slow network holds it): its Back is refused in Simple Mode's words.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === '/api/v1/hall',
      async (route) => {
        await held;
        await route.continue();
      },
    );
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await page.getByTestId('remote-back').click();
    const notice = page.getByRole('alert');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Simple Mode is on at Drashti’s computer');
    // Measured where it settles, once it has risen in (Session 26g).
    await webkitStep(page, 'webkit', 'the notice settled', () => settled(page));
    expect.soft(await tooSmall(page), 'the remote with a notice').toEqual([]);
    release();
    // Heard: Simple Mode's tabs, its note (with its own Dismiss), and nothing to press on the show.
    await expect(page.getByTestId('remote-back')).toHaveCount(0);
    await expect(page.getByTestId('remote-tab-playlist')).toHaveCount(0);
    await expect(page.getByTestId('remote-simple')).toBeVisible();
    for (const tab of ['show', 'chat']) {
      await page.getByTestId(`remote-tab-${tab}`).click();
      await expect(page.getByTestId(`remote-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      // Measured where it settles, as above: Simple Mode's note rises in as it comes (CI Mac run 45670893526 read both
      // tabs 70-170 ms after it came, in its 200 ms rise, and its moving Dismiss came out a hair under 44 high).
      await webkitStep(page, 'webkit', `the remote's ${tab} tab settled in Simple Mode`, () => settled(page));
      expect.soft(await tooSmall(page), `the remote's ${tab} tab in Simple Mode`).toEqual([]);
      expect
        .soft(await smallText(page), `text under 16 px on the remote's ${tab} tab in Simple Mode`)
        .toEqual([]);
    }
    // Back to Pro Mode: Simple Mode pairs nothing, and the next phones are paired.
    const pro = await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    expect(pro.ok, 'back to Pro Mode').toBe(true);
  } finally {
    await phone.close();
  }

  // The stage display in a browser: nothing to tap, but no zoom and no pull to reload either.
  const tablet = await iphone();
  try {
    await pairByQr(tablet.page, base, await pairingCode(win, 'stage', 'Placeholder stage'), '/stage');
    await expect(tablet.page.getByTestId('stage-view')).toBeVisible();
    expect.soft(await touch(tablet.page)).toMatchObject({ page: 'manipulation', overscroll: 'none' });
  } finally {
    await tablet.close();
  }
  await app.close();
});
