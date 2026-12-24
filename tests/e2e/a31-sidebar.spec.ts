import { expect, test, type Page } from '@playwright/test';
import { cardsShow, catchAt, letGo } from './a31-cards';
import { letTimePass, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';

/*
 * The left column as the owner's film of 25 Dec has it (alpha.31): the light that goes with the mouse from row to row.
 * Each movement is caught half-way in the real app and then left to end: nothing of it may stay in the page.
 * Placeholder content only.
 */
const PANE = "[data-answer-layer31='follow']";

async function start() {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  await cardsShow(win);
  // Such a movement waits until the show has been quiet for 800 ms (ui/motion.ts QUIET_MS).
  await letTimePass(win, 1000, 'the show is quiet');
  return { app, win };
}
const rows = (win: Page) => win.getByTestId('playlist-tree').getByTestId('playlist-node');
async function pointAt(win: Page, nth: number) {
  const box = await rows(win).nth(nth).boundingBox();
  if (!box) throw new Error(`no row ${String(nth)}`);
  await win.mouse.move(box.x + 60, box.y + box.height / 2);
  return box;
}
/** Whether a pane was in the page at any moment while `act` was done and a little after. */
async function paneDuring(win: Page, act: () => Promise<unknown>): Promise<boolean> {
  await win.evaluate((pane) => {
    const at = globalThis as { a31Pane?: boolean; a31PaneWatch?: MutationObserver };
    at.a31Pane = false;
    at.a31PaneWatch = new MutationObserver(() => {
      at.a31Pane ||= document.querySelector(pane) !== null;
    });
    at.a31PaneWatch.observe(document.body, { childList: true });
  }, PANE);
  await act();
  await letTimePass(win, 250, 'longer than the light takes');
  return win.evaluate(() => {
    const at = globalThis as { a31Pane?: boolean; a31PaneWatch?: MutationObserver };
    at.a31PaneWatch?.disconnect();
    return at.a31Pane ?? false;
  });
}

test('the light goes with the mouse from row to row, and lies over nothing once it is there', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    const list = win.getByTestId('playlist-tree');
    const first = await pointAt(win, 1);
    await expect(win.locator(PANE)).toHaveCount(0);
    const caught = catchAt(win, 40, PANE);
    const second = await pointAt(win, 2);
    expect(await caught).toBe(1);
    await expect(list).toHaveAttribute('data-following31', '');
    const pane = await win.locator(PANE).boundingBox();
    if (!pane) throw new Error('the pane is not there');
    // Between the two rows, as wide as they are, and it takes no press.
    expect(pane.y).toBeGreaterThan(first.y);
    expect(pane.y).toBeLessThan(second.y);
    expect(Math.abs(pane.width - second.width)).toBeLessThan(1);
    expect(await win.locator(PANE).evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
    const paint = await win.locator(PANE).evaluate((node) => getComputedStyle(node).backgroundImage);
    expect(paint).toContain('linear-gradient');
    await letGo(win);
    await expect(win.locator(PANE)).toHaveCount(0);
    await expect(list).not.toHaveAttribute('data-following31');
    // The row has the pane's own ground now.
    expect(
      await rows(win)
        .nth(2)
        .evaluate((node) => getComputedStyle(node).backgroundImage),
    ).toBe(paint);
  } finally {
    await app.close();
  }
});

test('the light stays where it is for a list that moves under a still mouse, and while anything is live', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start();
  try {
    await pointAt(win, 1);
    expect(await paneDuring(win, () => pointAt(win, 2)), 'with the mouse').toBe(true);
    await pointAt(win, 1);
    await letTimePass(win, 250, 'longer than the light takes');
    const moved = await paneDuring(win, () =>
      win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        await d.playlists.create('AA placeholder first', null, false);
      }),
    );
    expect(moved, 'a new row above it').toBe(false);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const show = (await d.library.listPresentations())[0];
      if (show) await d.engine.dispatch({ type: 'goLive', presentationId: show.id, slideIndex: 0 });
    });
    await letTimePass(win, 1000, 'the show is quiet, and live');
    await pointAt(win, 1);
    expect(await paneDuring(win, () => pointAt(win, 2)), 'live').toBe(false);
    // Pointed at, the row still says so, at once.
    expect(
      await rows(win)
        .nth(2)
        .evaluate((node) => getComputedStyle(node).backgroundImage),
    ).toContain('linear-gradient');
  } finally {
    await app.close();
  }
});
