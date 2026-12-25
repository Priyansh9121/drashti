import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The structural warm-up's window tile follows the LIVE box when the live column's scroller (LiveColumn's live-scroll)
 * is scrolled by the wheel (T18, the lead's ruling A; review S5 of s60-motion). The tile is portaled to the body and
 * placed over its source, a canvas in the LIVE box (structure-warm-up.tsx, Picture). A wheel scroll of live-scroll
 * moves the box with no style, size or window changed; a tile left where it was would lie black over the column.
 * Test switches keep the warm-up drawn (DRASHTI_TEST_HOLD_WARM_UP) and say Chromium draws with a graphics chip
 * (DRASHTI_TEST_GPU_COMPOSITING, as warm-up.spec.ts's WITH_A_CHIP), so the tile is drawn on every system. Notices at
 * the column's foot take its room, so the column scrolls as a whole. Placeholder notices only.
 * alpha.29: the live column and its live-scroll are Simple Mode's alone (SimpleApp.tsx's LiveColumn, with the same
 * LivePreview and its warm-up; CHANGES-29.md Layout §9, Simple Mode is the alpha.28 layout). Pro Mode's LIVE stands in
 * the Console arrangement's own slot, which nothing scrolls (ArrangementLive.tsx, d10581c36; arrangement-grid.css
 * `.arrangement-slot` overflow hidden), so the wheel cannot move its LIVE box; the test runs in Simple Mode.
 */

const HELD_WITH_A_CHIP = { DRASHTI_TEST_HOLD_WARM_UP: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

/** The window tile and its source, where they are drawn, and live-scroll's scroll. */
const placed = (win: Page) =>
  win.evaluate(() => {
    const tile = document.querySelector('[data-warm-native-window]')?.getBoundingClientRect();
    const source = document
      .querySelector('[data-warm-structure] canvas[width="320"]')
      ?.getBoundingClientRect();
    const scroll = document.querySelector('[data-testid="live-scroll"]');
    if (!tile || !source || !scroll) throw new Error('no window tile, no source canvas or no live-scroll');
    return {
      tile: { left: tile.left, top: tile.top },
      source: { left: source.left, top: source.top },
      scrollTop: scroll.scrollTop,
    };
  });

/** live-scroll still: three drawn frames in a row with the same scroll, 5 s at most by a timer. */
const still = (win: Page) =>
  win.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const scroll = document.querySelector('[data-testid="live-scroll"]');
        if (!scroll) throw new Error('no live-scroll');
        let last = scroll.scrollTop;
        let same = 0;
        let done = false;
        const cap = setTimeout(() => {
          done = true;
          resolve(false);
        }, 5_000);
        const frame = () => {
          if (done) return;
          if (scroll.scrollTop === last) same++;
          else [last, same] = [scroll.scrollTop, 0];
          if (same < 3) {
            requestAnimationFrame(frame);
            return;
          }
          done = true;
          clearTimeout(cap);
          resolve(true);
        };
        requestAnimationFrame(frame);
      }),
  );

/**
 * Nothing but a scroll can move the tile now: no style written on its source's ancestors, which the tile hears
 * (followPlace), for 30 drawn frames. Held, the warm-up stays drawn, but its turns, which write the style of the copy
 * holding the source, end after its three steady passes (WarmUp.tsx, MAX_MS = 5 s at most each); 30 s at most by a
 * timer.
 */
const placeSettled = (win: Page) =>
  win.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const source = document.querySelector('[data-warm-structure] canvas[width="320"]');
        if (!source) throw new Error('no source canvas');
        let quiet = 0;
        let done = false;
        const heard = new MutationObserver(() => {
          quiet = 0;
        });
        for (let parent = source.parentElement; parent; parent = parent.parentElement)
          heard.observe(parent, { attributes: true, attributeFilter: ['style'] });
        const end = (settled: boolean) => {
          done = true;
          heard.disconnect();
          clearTimeout(cap);
          resolve(settled);
        };
        const cap = setTimeout(() => {
          end(false);
        }, 30_000);
        const frame = () => {
          if (done) return;
          if (++quiet < 30) requestAnimationFrame(frame);
          else end(true);
        };
        requestAnimationFrame(frame);
      }),
  );

test('the warm-up’s window tile follows the LIVE box when Simple Mode’s live column is scrolled with the wheel (T18)', async () => {
  // Its bounds together pass the 90 s default (the warm-up's turns alone 30 s at most).
  test.setTimeout(180_000);
  const { app } = await launchApp(HELD_WITH_A_CHIP);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // The live column's home in alpha.29 (above).
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await expect(win.locator('html')).toHaveAttribute('data-chip', 'yes');
    await expect(win.locator('[data-warm-structure]')).toHaveCount(1, { timeout: 30_000 });
    await expect(win.locator('[data-warm-native-window]')).toHaveCount(1, { timeout: 30_000 });

    // Notices at the column's foot take its room: the column no longer stands, and live-scroll scrolls all of it.
    const live = win.getByTestId('live-column');
    const text = 'Placeholder notice with a deliberately long explanation for the operator. '.repeat(12);
    for (let i = 0; i < 3; i++)
      await app.evaluate(
        ({ BrowserWindow }, notice) => {
          BrowserWindow.getAllWindows()
            .find((w) => w.webContents.getURL().includes('index.html'))
            ?.webContents.send('app:notice', { text: notice });
        },
        `${text}${String(i + 1)}`,
      );
    await expect(live, 'the column scrolls as a whole').toHaveAttribute('data-still', 'false');
    const scroll = live.getByTestId('live-scroll');
    await scroll.evaluate((el) => {
      el.scrollTop = 0;
    });
    expect(
      await scroll.evaluate((el) => el.scrollHeight - el.clientHeight),
      'live-scroll has room to scroll',
    ).toBeGreaterThan(40);
    expect(await still(win), 'live-scroll still before the wheel').toBe(true);
    expect(
      await placeSettled(win),
      'no style written on the source’s ancestors, the warm-up still drawn',
    ).toBe(true);
    await expect(win.locator('[data-warm-native-window]')).toHaveCount(1);
    const before = await placed(win);

    // The wheel over live-scroll, as an operator scrolls the column.
    const box = await scroll.boundingBox();
    if (!box) throw new Error('live-scroll is not drawn');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
    await win.mouse.wheel(0, 120);
    await expect
      .poll(() => scroll.evaluate((el) => el.scrollTop), 'the wheel scrolls live-scroll')
      .toBeGreaterThan(0);
    expect(await still(win), 'live-scroll still after the wheel').toBe(true);
    const after = await placed(win);
    const said = `before ${JSON.stringify(before)}, after ${JSON.stringify(after)}`;
    // The LIVE box moved with the scroll, and the tile kept its place over its source.
    expect(Math.abs(after.source.top - before.source.top), `${said}: the LIVE box moved`).toBeGreaterThan(20);
    expect(
      Math.abs(after.tile.top - after.source.top - (before.tile.top - before.source.top)),
      `${said}: the tile follows its source up and down`,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(after.tile.left - after.source.left - (before.tile.left - before.source.left)),
      `${said}: the tile follows its source across`,
    ).toBeLessThanOrEqual(0.5);
  } finally {
    await app.close();
  }
});

test('the warm-up’s window tiles lie under the Welcome of a first start, never a black piece over it (alpha.31)', async () => {
  const { app } = await launchApp({ ...HELD_WITH_A_CHIP, DRASHTI_TEST_NO_WIZARD: '0' });
  try {
    const win = await operatorPage(app);
    const card = win.getByTestId('welcome');
    await expect(card).toBeVisible();
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await expect(win.locator('[data-warm-native-window]')).toHaveCount(1, { timeout: 30_000 });
    const [tile, over] = await Promise.all([
      win.locator('[data-warm-native-window]').boundingBox(),
      card.boundingBox(),
    ]);
    if (!tile || !over) throw new Error('no window tile or no Welcome');
    expect(tile.x, 'the tile reaches in under the card').toBeLessThan(over.x + over.width - 40);
    expect(tile.y + tile.height).toBeGreaterThan(over.y + 40);
    // The card's right edge, clear of its rounded corners, its line and its words: its own paper from top to bottom.
    const { width, height, rgba } = decodePng(
      await win.screenshot({
        animations: 'disabled',
        clip: { x: over.x + over.width - 28, y: over.y + 20, width: 20, height: over.height - 40 },
      }),
    );
    const colours = new Set<string>();
    for (let i = 0; i < width * height; i++) colours.add([...rgba.subarray(i * 4, i * 4 + 3)].join());
    expect([...colours]).toHaveLength(1);
  } finally {
    await app.close();
  }
});
