import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * sizeOperatorWindow (window-size.ts) leaves the operator window at its size with the columns laid out for it
 * (alpha.28). The columns (operator/layout/Layout.tsx) learn the window's width from its resize event, which a slow Mac can
 * bring well after innerWidth has changed: alpha.27's CI Mac measured sabha-flow-space:50's two buttons with the left
 * column still the 1024 window's 220 px, and video-cue-still:1200 met the event during its watch (every LIVE control's
 * left edge 16 px on). Each had a wait of its own in alpha.27; the helper waits so for every spec now.
 */

/** The left and right columns' widths, as laid out now. */
const columnWidths = (win: Page) =>
  win.evaluate(() =>
    ['column-left', 'column-right'].map((id) =>
      Math.round(document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().width ?? NaN),
    ),
  );

test('sizeOperatorWindow returns with the columns laid out for the new width, even when the window’s resize event comes 1.5 s late', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);

  // At 1008 wide a fresh profile's columns are at their least. Pro Mode (alpha.29) lays them out in the Console
  // arrangement's grid (ArrangementGrid.tsx, which takes the width from the resize event too, data-window-width): below
  // 1024 its 1024 widths, the playlists 232 px and LIVE's column 304 (arrangement-grid.ts console [[232, 280], '1fr',
  // [304, 372], [72, 84]]: the room the owner asked for on 20 Dec 2026, "the content looks a bit congested, a few spacing
  // would be good"; 224 and 300 before it; tests/rules/look/top-bar-and-tools/console-room.test.ts pins them). alpha.28: 242 and 364
  // (Layout.tsx's LEFT and RIGHT, Simple Mode's still, below).
  await sizeOperatorWindow(app, win, { width: 1008, height: 681 });
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-window-width', '1008');
  await expect.poll(() => columnWidths(win)).toEqual([232, 304]);

  // The window's resize event held 1.5 s, as a slow Mac brings it, then let through once. A window's own listeners
  // run in the order they were added, capture or not (this Mac's Electron, 10 Dec), so the hold must come before the
  // columns' own: Simple Mode's columns are made after it.
  await win.evaluate(() => {
    let timer = 0;
    const hold = (e: Event) => {
      e.stopImmediatePropagation();
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        window.removeEventListener('resize', hold, { capture: true });
        window.dispatchEvent(new Event('resize'));
      }, 1500);
    };
    window.addEventListener('resize', hold, { capture: true });
  });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect.poll(() => columnWidths(win)).toEqual([242, 364]);

  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
  // Read once, at once: at 1280 their first widths, 316 and 380 (Layout.tsx's LEFT and RIGHT).
  expect(await columnWidths(win)).toEqual([316, 380]);
  await app.close();
});
