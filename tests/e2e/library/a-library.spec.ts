import { DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settled } from '../helpers/a11y';
import {
  importAndGetIds,
  launchApp,
  NO_PLACEHOLDERS,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  showExtras,
} from '../helpers/helpers';
import { makeTestImage, makeTestTone } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The Library sheet lined up (alpha.27 candidate A, ui-centre11 a-library, the owner's "please fix all UI issues" of
 * 9 Dec). Found on f3834b247: the Media tab's "No media yet" sat at the top of its room while the Presentations tab's
 * "The library is empty" is centred in the same sheet, so the lamp jumped as the tabs changed; the Books tab's "No books
 * loaded" was meant to be centred too (flex-1) but its scroller was no flex box, so it sat at the top; and a media
 * row's trash and Picture editor buttons sat 1 px below its middle, a step down from the markers button beside them;
 * a search's "More presentations match" began 3 px left of the results' words; and Import…, first in its row, had its
 * menu (ui/dialogs/Menu.tsx's MenuButton: lined up with the button's right end) kept 4 px inside the window, under neither of
 * its edges. Each is pinned here, at the CI window and the sizes the owner uses where a size can move it.
 */

const SIZES = [
  CI_WINDOW,
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;
const at = (size: { width: number; height: number }) => `${String(size.width)} × ${String(size.height)}`;

/** Laid out after a size change: three frames, then every animation finished (an empty place's arrival too). */
async function laidOut(win: Page): Promise<void> {
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }),
  );
  await settled(win);
}

/** Where an element is up and down: its border box, or, `inner`, inside its padding. */
const upDown = (place: Locator, inner = false) =>
  place.evaluate((el, within) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const top = r.top + (within ? Number.parseFloat(cs.paddingTop) : 0);
    const bottom = r.bottom - (within ? Number.parseFloat(cs.paddingBottom) : 0);
    return { top, bottom, height: bottom - top, middle: (top + bottom) / 2 };
  }, inner);

test('the Media tab’s “No media yet” is centred in the list’s room, as the Presentations tab’s “The library is empty” is', async () => {
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: DEFAULT_DARK.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  const sheet = await openLibrary(win);
  await expect(sheet.getByText('The library is empty')).toBeVisible();
  await sheet.getByRole('tab', { name: 'Media', exact: true }).click();
  const empty = sheet.locator('.lamp-empty').filter({ hasText: 'No media yet' });
  await expect(empty).toBeVisible();
  const room = sheet.getByTestId('media-list');
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    const [place, list] = await Promise.all([upDown(empty), upDown(room)]);
    // F3834b247: at the room's top, (the room's height - its own) / 2 above its middle (~400 px at 1920 × 1080).
    if (place.height <= list.height)
      expect
        .soft(
          Math.abs(place.middle - list.middle),
          `${at(size)}: “No media yet” centred in the list's room (${(place.middle - list.middle).toFixed(1)} px)`,
        )
        .toBeLessThanOrEqual(1);
    // Taller than its room: from the room's top, scrolling, never above it.
    else
      expect
        .soft(
          Math.abs(place.top - list.top),
          `${at(size)}: “No media yet” from the top of a room too short for it`,
        )
        .toBeLessThanOrEqual(0.5);
  }
  await app.close();
});

test('the Books tab’s “No books loaded” is centred in the tab’s room, as the Presentations tab’s empty places are', async () => {
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: DEFAULT_LIGHT.id });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await showExtras(win);
  const sheet = await openLibrary(win);
  await sheet.getByRole('tab', { name: 'Books', exact: true }).click();
  const title = sheet.getByText('No books loaded', { exact: true });
  await expect(title).toBeVisible();
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    // What is drawn (its icon to its last line) against the room inside the scroller's padding.
    const placed = await title.evaluate((p) => {
      const empty = p.parentElement;
      const scroller = empty?.parentElement;
      if (!empty || !scroller) throw new Error('“No books loaded” without its place or its scroller');
      let top = Infinity;
      let bottom = -Infinity;
      for (const part of empty.children) {
        const r = part.getBoundingClientRect();
        if (r.height === 0) continue;
        top = Math.min(top, r.top);
        bottom = Math.max(bottom, r.bottom);
      }
      const s = scroller.getBoundingClientRect();
      const cs = getComputedStyle(scroller);
      const roomTop = s.top + Number.parseFloat(cs.paddingTop);
      const roomBottom = s.bottom - Number.parseFloat(cs.paddingBottom);
      return {
        down: (top + bottom) / 2 - (roomTop + roomBottom) / 2,
        fits: scroller.scrollHeight <= scroller.clientHeight,
        topInSight: top >= roomTop - 0.5,
      };
    });
    // F3834b247: at the top of the room (its own padding above), far above the room's middle at every size.
    if (placed.fits)
      expect
        .soft(
          Math.abs(placed.down),
          `${at(size)}: “No books loaded” centred in the Books tab (${placed.down.toFixed(1)} px)`,
        )
        .toBeLessThanOrEqual(1);
    else expect.soft(placed.topInSight, `${at(size)}: “No books loaded”, its top in sight`).toBe(true);
  }
  await app.close();
});

test('a media row’s trash and Picture editor buttons sit on the row’s middle, with its kind icon and its markers button', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a-library-'));
  const { app } = await launchApp(NO_PLACEHOLDERS);
  const win = await operatorPage(app);
  await operatorReady(win);
  await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 1 }),
    await makeTestImage(win, join(dir, 'Placeholder picture.png'), { width: 320, height: 180 }),
  ]);
  const sheet = await openLibrary(win);
  await sheet.getByRole('tab', { name: 'Media', exact: true }).click();
  const rows = sheet.getByTestId('media-row');
  await expect(rows).toHaveCount(2);
  // The sound has its markers button in the row, the picture its Picture editor over the row's end.
  for (const [name, beside] of [
    ['Placeholder tone', 'media-markers'],
    ['Placeholder picture', 'media-picture'],
  ] as const) {
    const row = rows.filter({ hasText: name });
    // Chosen, so its trash shows.
    await row.getByTestId('media-item').click();
    await expect(row.getByRole('button', { name: /^Delete “/u })).toBeVisible();
    await expect(row.getByTestId(beside)).toBeVisible();
    await laidOut(win);
    const middles = await row.evaluate((r, besideId) => {
      const middle = (el: Element | null | undefined) => {
        if (!el) throw new Error('a media row without its icon, its button or its trash');
        const b = el.getBoundingClientRect();
        return b.top + b.height / 2;
      };
      return {
        icon: middle(r.querySelector('[data-testid="media-item"] svg')),
        beside: middle(r.querySelector(`[data-testid="${besideId}"]`)),
        trash: middle(r.querySelector('button[aria-label^="Delete “"]')),
      };
    }, beside);
    // F3834b247: 8 px down inside the row's 1 px edge, the trash and the Picture editor were 1 px below the icon
    // and the markers button (their middles 23 px down the row, the row's 22).
    expect
      .soft(Math.abs(middles.trash - middles.icon), `${name}: its trash on the row's middle`)
      .toBeLessThanOrEqual(0.5);
    expect
      .soft(Math.abs(middles.beside - middles.icon), `${name}: its ${beside} on the row's middle`)
      .toBeLessThanOrEqual(0.5);
  }
  await app.close();
});

test('a search’s “More presentations match” starts under the results’ words', async () => {
  const { app } = await launchApp(NO_PLACEHOLDERS);
  const win = await operatorPage(app);
  await operatorReady(win);
  // One more than a search shows (SEARCH_LIMIT, 50), every one with the word searched for.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (let i = 1; i <= 51; i++) {
      const made = await d.library.newFromWords(
        `Placeholder hymn ${String(i)}`,
        `Placeholder hymn line ${String(i)}\n`,
      );
      if (!made.ok) throw new Error(made.message);
    }
  });
  const sheet = await openLibrary(win);
  await sheet.getByTestId('library-search').fill('hymn');
  const more = sheet.getByText('More presentations match: type more to narrow it down.');
  await expect(more).toBeVisible();
  await expect(sheet.getByTestId('search-hit')).toHaveCount(50);
  // Where each one's words begin, by the words themselves (a range over their text).
  const [moreAt, hitAt] = await Promise.all([
    more.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().left;
    }),
    sheet
      .getByTestId('search-hit')
      .first()
      .locator('span')
      .first()
      .evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().left;
      }),
  ]);
  // F3834b247: px-2 began it 3 px left of the results' words (a row's 1 px edge and its px-2.5).
  expect(Math.abs(moreAt - hitAt), `“More presentations match” under the results' words`).toBeLessThanOrEqual(
    0.5,
  );
  await app.close();
});

test('the Library’s Import… opens its menu from the button’s left edge; a menu that fits (the playlists’ New) still ends under its button', async () => {
  const { app } = await launchApp(NO_PLACEHOLDERS);
  const win = await operatorPage(app);
  await operatorReady(win);
  /** The button's edges and its open menu's, once the menu has arrived (Esc shuts it after). */
  const opened = async (button: Locator, menuName: string) => {
    await button.click();
    const menu = win.getByRole('menu', { name: menuName, exact: true });
    await expect(menu).toBeVisible();
    await laidOut(win);
    const [b, m] = await Promise.all([
      button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }),
      menu.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }),
    ]);
    await win.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    return { b, m };
  };
  // A menu's left edge 192 px before its button's right end (as before), unless that is past the window's left edge
  // (4 px in): then at the button's left edge.
  const ruled = (b: { left: number; right: number }) => (b.right - 192 >= 4 ? b.right - 192 : b.left);
  let newFits = false;
  for (const size of SIZES) {
    await sizeOperatorWindow(app, win, size);
    await laidOut(win);
    // At the playlists' row's end: where it was wherever its menu fits.
    const fits = await opened(win.getByRole('button', { name: 'New playlist or folder' }), 'New');
    if (fits.b.right - 192 >= 4) newFits = true;
    expect
      .soft(
        Math.abs(fits.m.left - ruled(fits.b)),
        `${at(size)}: the playlists' New menu where the rule puts it`,
      )
      .toBeLessThanOrEqual(0.5);
    const sheet = await openLibrary(win);
    const left = await opened(sheet.getByRole('button', { name: 'Import…', exact: true }), 'Import');
    expect
      .soft(
        left.b.right - 192,
        `${at(size)}: Import… first in its row, its menu lined up with its end would cross`,
      )
      .toBeLessThan(4);
    // F3834b247: at x 4, kept inside the window, 8 px left of the button (12 px into its row).
    expect
      .soft(Math.abs(left.m.left - left.b.left), `${at(size)}: Import…'s menu from the button's left edge`)
      .toBeLessThanOrEqual(0.5);
    expect
      .soft(left.m.top - left.b.bottom, `${at(size)}: Import…'s menu under the button`)
      .toBeGreaterThanOrEqual(0);
    await sheet.getByTestId('library-close').click();
    await expect(sheet).toHaveCount(0);
  }
  // At one size at least, the New menu fits, and so is unchanged.
  expect(newFits, 'the playlists’ New menu fits at one of the sizes').toBe(true);
  await app.close();
});
