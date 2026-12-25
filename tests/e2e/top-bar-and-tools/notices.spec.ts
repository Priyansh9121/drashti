import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { FIT_LAYOUTS } from '../helpers/seeing/layouts';

/*
 * Notices (the owner, 11 Nov 2026: "small and see-through, in the bottom-right corner, in both modes"), such as "plays
 * at the even loudness … 0.3 dB louder": the operator's notice floats in the window's bottom-right corner, just above the
 * bars at its foot, in small words on a see-through card. It takes no room (nothing above it moves when it comes or
 * goes) and never stands in the way: a click on it reaches what is under it, its Dismiss excepted. In Pro Mode and in
 * Simple Mode; each notice here is the one a single click on the mode switch gives. Placeholder words only.
 *
 * Pro Mode since alpha.29: the notices stay at the LIVE column's foot (ui29 design-zones/PARITY-PHOTOS.md: "the notice
 * cards at its foot"), and that foot is now the Sound desk, fixed there and 116 px tall, never moving (BUILD-SPEC.md §1
 * `right`/`desk`, §5; arrangement-grid.css: the desk slot's flex-basis and height 116 px). So in Pro Mode the notice
 * stands just above the Sound desk, in the right column's tool slot, the place after the tool's own scroller
 * (2d2aa5976 "Build live monitor and canonical arranged tool host": ArrangementNotices; eb8aa9072 "Compose canonical
 * live tools on all eight arrangement grids": `{body}{notices}` in the tool slot). Its foot is 8 px above the desk
 * (StatusBar.tsx's NoticeArea: pb-2 under the last card in the place, which ends where the desk begins), inside the same
 * 16 px. It covers none of the desk's controls, and the desk does not move as it comes and goes. Simple Mode keeps
 * alpha.28's corner just above its bars.
 *
 * alpha.31: with no tool open and no sound playing, the desk's empty first row (68 px, the playing sound's) is lent to
 * what stands over it (styles/look.css, 251b68c47), so the notice's foot is just above the first thing the desk shows
 * then, its sound levels.
 */

/** Where something is, and how big, in the window. */
const boxOf = async (l: Locator) => {
  const box = await l.boundingBox();
  if (!box) throw new Error('not drawn');
  return box;
};

/** The alpha of a computed colour (1 when it has none). */
const alphaOf = (colour: string): number => {
  const slash = /\/\s*([0-9.]+)\s*\)\s*$/u.exec(colour);
  if (slash) return Number(slash[1]);
  const rgba = /^rgba\([^)]*,\s*([0-9.]+)\s*\)$/u.exec(colour);
  return rgba ? Number(rgba[1]) : 1;
};

/**
 * `under` is what the notice's foot stands just above: the bars at the window's foot in Simple Mode (alpha.28), the
 * Sound desk's levels at the LIVE column's foot in Pro Mode (alpha.31, above). `column` ends where the notice's column
 * does.
 */
async function expectSmallSeeThroughInTheCorner(
  win: Page,
  show: () => Promise<void>,
  above: Locator,
  under: Locator,
  column: Locator = under,
): Promise<void> {
  const notice = win.getByTestId('operator-notice');
  await expect(notice).toHaveCount(0);
  const before = await boxOf(above);
  await show();
  await expect(notice).toBeVisible();
  // Nothing above it moved: it takes no room in the window.
  expect(await boxOf(above)).toEqual(before);
  await settled(win);
  const card = await boxOf(notice);
  const foot = await boxOf(under);
  const ends = await boxOf(column);
  const width = ends.x + ends.width; // The approved rail is outside Pro's notice/desk column.
  // In the bottom-right corner: its right edge near the window's, its foot just above the bars (Pro Mode: the desk).
  // Where scroll bars take room, the place it stands in keeps that much free beside it, whether or not it scrolls
  // (motion/notices/notice-stack.css: Dismiss moved from under the pointer as one came); where they float, nothing.
  const bar = await notice.evaluate((el) => {
    const place = el.closest<HTMLElement>('[data-testid="notice-place"]');
    return place ? place.offsetWidth - place.clientWidth : 0;
  });
  expect(bar, 'a thin scroll bar’s room at most').toBeLessThanOrEqual(12);
  expect(width - bar - (card.x + card.width)).toBeLessThanOrEqual(24);
  expect(card.y + card.height).toBeLessThanOrEqual(foot.y);
  expect(foot.y - (card.y + card.height)).toBeLessThanOrEqual(16);
  // Small: its words at 12 px at most, the card at most 352 px wide.
  const look = await notice.evaluate((el) => {
    const words = el.querySelector('p');
    return {
      size: words ? Number.parseFloat(getComputedStyle(words).fontSize) : 0,
      background: getComputedStyle(el).backgroundColor,
    };
  });
  expect(look.size).toBeGreaterThan(0);
  expect(look.size).toBeLessThanOrEqual(12);
  expect(card.width).toBeLessThanOrEqual(352);
  // See-through.
  expect(alphaOf(look.background)).toBeLessThan(1);
  // Never in the way: a click on its middle reaches what is under it.
  const middle = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
  expect(
    await win.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="operator-notice"]') === null,
      middle,
    ),
  ).toBe(true);
  // Its Dismiss still takes a click.
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  expect(await boxOf(above)).toEqual(before);
}

test('a notice is small and see-through, in the bottom-right corner, taking no room and never in the way, in Pro Mode and in Simple Mode', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);

  // Pro Mode: one click on Simple Mode says to double-click it. The notice stands in the right column's tool slot, just
  // above the Sound desk fixed at its foot (alpha.29), and the desk stays where it was. With no tool open and no sound
  // playing the desk's empty row is lent to the list over it (alpha.31, styles/look.css), so what is seen of the desk
  // starts at its levels: the notice stands above those, over the empty row, and its Dismiss takes the click there.
  const header = win.getByTestId('app-header');
  const desk = win.locator('[data-arrangement-slot="desk"]');
  const place = win.locator('[data-arrangement-slot="tool"] [data-testid="notice-place"]');
  const deskBefore = await boxOf(desk);
  await expect(desk.locator('.sound-desk__row'), 'no sound plays: the row is lent').toBeEmpty();
  await expectSmallSeeThroughInTheCorner(
    win,
    async () => {
      await header.getByRole('button', { name: 'Simple Mode', exact: true }).click();
      await expect(win.getByTestId('operator-notice')).toContainText('Double-click Simple Mode');
      await expect(place.getByTestId('operator-notice')).toBeVisible();
      expect(await boxOf(desk)).toEqual(deskBefore);
    },
    win.locator('aside[aria-label="Live"]'),
    desk.getByTestId('sound-levels'),
    desk,
  );

  // Simple Mode: one click on Pro Mode says to double-click it.
  await header.getByRole('button', { name: 'Simple Mode', exact: true }).dblclick();
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expectSmallSeeThroughInTheCorner(
    win,
    async () => {
      await win.getByTestId('simple-leave').click();
      await expect(win.getByTestId('operator-notice')).toContainText('Double-click Pro Mode');
    },
    win.getByTestId('simple-mode').locator('aside[aria-label="Live"]'),
    win.getByTestId('simple-buttons'),
  );
  await app.close();
});

// A notice's words on whole pixels in every Layout (GA28b, a25-ui3-followups :699 on CI's Mac VM and Windows, which draw
// one device pixel to a CSS pixel): leading-snug gave Saral 16.5 px lines and Ek 17.875 px, so a long notice's lines sat
// on half pixels in LIVE's notices, and scrolling there, in whole pixels, could never bring its first words whole into
// sight. Each line, its words and so the card, a whole number of pixels tall, in every Layout there is: Saral alone now
// (Ek and Rekha are refused, and the Appearance window offers none: layout-choice.spec.ts).
test('a long notice’s lines and its card are whole pixels tall in every Layout', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const words = 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(6);
  await app.evaluate(({ BrowserWindow }, text) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('index.html'))
      ?.webContents.send('app:notice', { text });
  }, words);
  const notice = win.getByTestId('operator-notice');
  await expect(notice.locator('p')).toHaveText(words);
  const html = win.locator('html');
  expect(FIT_LAYOUTS.length).toBeGreaterThan(0);
  for (const layout of FIT_LAYOUTS) {
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.setLayout(id), layout),
    ).toMatchObject({ ok: true });
    await expect(html).toHaveAttribute('data-layout', layout);
    // At rest: while it rises into place its boxes are read through the move, a hair off whole (207.99997).
    await settled(win);
    // The line, the words' block of whole lines and the card (a glyph's own box is the font's, not the line's).
    const measured = await notice.evaluate((card) => {
      const p = card.querySelector('p');
      if (!p) return null;
      return {
        line: Number.parseFloat(getComputedStyle(p).lineHeight),
        words: p.getBoundingClientRect().height,
        card: card.getBoundingClientRect().height,
      };
    });
    expect(measured, layout).not.toBeNull();
    if (!measured) return;
    expect(measured.words / measured.line, `${layout}: several lines`).toBeGreaterThan(2);
    for (const [part, px] of Object.entries(measured))
      expect(Number.isInteger(px), `${layout}: the ${part} ${String(px)} px, whole`).toBe(true);
  }
  await app.close();
});
