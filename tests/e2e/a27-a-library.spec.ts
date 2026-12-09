import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from './a11y';
import { launchApp, NO_PLACEHOLDERS, openLibrary, operatorPage, operatorReady, showExtras } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

/*
 * The Library sheet lined up (alpha.27 candidate A, ui-centre11 a-library, the owner's "please fix all UI issues" of
 * 9 Dec). Found on f3834b247: the Media tab's "No media yet" sat at the top of its room while the Presentations tab's
 * "The library is empty" is centred in the same sheet, so the lamp jumped as the tabs changed; the Books tab's "No books
 * loaded" was meant to be centred too (flex-1) but its scroller was no flex box, so it sat at the top. Each is pinned
 * here at the CI window and the sizes the owner uses.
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
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: 'black' });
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
  const { app } = await launchApp({ ...NO_PLACEHOLDERS, DRASHTI_TEST_APPEARANCE: 'white' });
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
