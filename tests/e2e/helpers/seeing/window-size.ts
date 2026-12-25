import type { ElectronApplication, Locator, Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { expect } from '@playwright/test';

/**
 * The operator window as CI's displays leave it (Session 51): they are 1024 wide, and the window's content is
 * about 1024 × 645 on the Mac (1008 wide on Windows, the smallest Drashti allows there).
 */
export const CI_WINDOW = { width: 1024, height: 645 } as const;

/**
 * This run's screen scale (alpha.31, windowscheck finding 3): DRASHTI_E2E_DPR=1.25 or 1.5 draws every window as Windows
 * does at 125 or 150 %, on any computer (launchApp's --force-device-scale-factor); '' as the computer's own screen.
 */
export const E2E_DPR = process.env['DRASHTI_E2E_DPR'] ?? '';

/**
 * A window at `size` with its own pixels to a CSS pixel kept. Playwright's setViewportSize lays the page out at one pixel
 * to a pixel, so at DRASHTI_E2E_DPR nothing calls it: launchApp gives each page this in its place. The window's content
 * is made that size, its least set aside, and the page must be drawn at the run's scale. What the page then has is given:
 * a pixel off where the scale does not divide it, and less where the display has no room, said in the output.
 */
export async function sizeAtScale(
  app: ElectronApplication,
  page: Page,
  size: { width: number; height: number },
  scale = E2E_DPR,
): Promise<{ width: number; height: number }> {
  const native = await app.browserWindow(page);
  const given = await native.evaluate((w: BrowserWindow, want) => {
    w.setMinimumSize(200, 200);
    w.setContentSize(want.width, want.height);
    const [width = 0, height = 0] = w.getContentSize();
    return { width, height };
  }, size);
  const read = () => page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio }));
  await expect
    .poll(
      async () => {
        const now = await read();
        return (
          now.dpr === Number(scale) &&
          Math.abs(now.width - given.width) <= 1 &&
          Math.abs(now.height - given.height) <= 1
        );
      },
      `the page at ${scale} pixels to a pixel, ${String(given.width)} × ${String(given.height)}`,
    )
    .toBe(true);
  const now = await read();
  if (Math.abs(now.width - size.width) > 1 || Math.abs(now.height - size.height) > 1)
    console.log(
      `AT_SCALE ${scale}: asked ${String(size.width)} × ${String(size.height)}, the display gave ${String(now.width)} × ${String(now.height)}`,
    );
  return { width: now.width, height: now.height };
}

/**
 * The operator window at `size` (CSS pixels): its content made that size where the display has room for it, and
 * its page laid out at exactly that size either way, as on CI. Waits until the page has taken the size, and (alpha.28)
 * until the operator's columns are laid out for it: they take the width from the window's resize event, which a slow
 * Mac can bring well after innerWidth has changed (alpha.27's CI Mac: sabha-flow-space:50 measured the left column
 * still 1024's 220 px at 1280, and video-cue-still:1200 met the event during its watch). Where no columns show, there
 * is nothing more to wait for.
 *
 * `real`: the window's own size and nothing laid over it, for a test of what the graphics chip is asked for. The viewport
 * says one pixel to a pixel on every screen, and a Mac's own is still drawn at two: what the page places by half a pixel,
 * or softens by a few, is then another drawing than any person's.
 */
export async function sizeOperatorWindow(
  app: ElectronApplication,
  win: Page,
  size: { width: number; height: number },
  real = false,
): Promise<void> {
  if (E2E_DPR !== '' || real) {
    const scale = E2E_DPR || String(await win.evaluate(() => devicePixelRatio));
    await columnsLaidOutFor(win, (await sizeAtScale(app, win, size, scale)).width);
    return;
  }
  await app.evaluate(({ BrowserWindow }, want) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    w?.setContentSize(want.width, want.height);
  }, size);
  await win.setViewportSize(size);
  await expect
    .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]))
    .toEqual([size.width, size.height]);
  await columnsLaidOutFor(win, size.width);
}

/**
 * Waits until the operator's columns are laid out for a window `width` px wide (data-window-width, Layout.tsx): they
 * take the width from the window's resize event, which a slow Mac can bring well after innerWidth has changed. A page
 * with no columns (every other window) has nothing to wait for. fit-sweep's sizeWindow waits for it too (alpha.28
 * F23: the integrator's loaded run read sabha-flow-scroll's least window with the left column still 1280's, 664 px off).
 */
export async function columnsLaidOutFor(win: Page, width: number): Promise<void> {
  await expect
    .poll(
      () =>
        win.evaluate((width) => {
          const columns = [...document.querySelectorAll('[data-window-width]')];
          return columns.map((el) => Number(el.getAttribute('data-window-width'))).filter((w) => w !== width);
        }, width),
      {
        message: `the operator's columns laid out for ${width} px (the widths any are still laid out for)`,
      },
    )
    .toEqual([]);
}

/**
 * The live column (`getByRole('complementary', { name: 'Live' })`) from its top: what scrolls in it, scrolled back up.
 * - Simple Mode's LiveColumn: since alpha.21 it is inside it (the part under a still LIVE block, or, in a window too
 *   short for one, all of it above the notices' place at its foot).
 * - Pro Mode's arranged LIVE (alpha.29, ArrangementLive.tsx; 2d2aa5976, d10581c36): its live slot, and the grid's tool
 *   slot under it, which holds the open tool's drawer and its own scroller (ToolDock.tsx), as the tools under LIVE were
 *   in the column before the grid. The arranged LIVE is not their parent, so they are reached through the grid
 *   (C049: this helper had reached only the arranged LIVE itself there).
 */
export async function liveColumnToTop(live: Locator): Promise<void> {
  await live.evaluate((column) => {
    const scrollers =
      '[data-testid="live-scroll"], [data-testid="live-rest"], [data-testid="tool-rail-scroll"], [data-testid="tool-drawer-scroll"]';
    const grid = column.matches('[data-testid="arrangement-live"]')
      ? column.closest('[data-testid="arrangement-grid"]')
      : null;
    const slots = grid
      ? [...grid.querySelectorAll('[data-arrangement-slot="live"], [data-arrangement-slot="tool"]')]
      : [];
    for (const part of [
      column,
      ...column.querySelectorAll(scrollers),
      ...slots,
      ...slots.flatMap((slot) => [...slot.querySelectorAll(scrollers)]),
    ])
      part.scrollTop = 0;
  });
}

/**
 * How much of `part`'s own box is cut off where it is now (CSS pixels, down and across): by the window and by every
 * box around it that clips what overflows it, each to the room inside its border and any scrollbar of its own (its
 * client box). What overflows `part` itself is not counted, only its own box. Its box is given too.
 */
export async function cutOff(
  part: Locator,
): Promise<{ height: number; width: number; box: { width: number; height: number } }> {
  return part.evaluate((node) => {
    const own = node.getBoundingClientRect();
    let [top, left, bottom, right] = [0, 0, window.innerHeight, window.innerWidth];
    for (let up = node.parentElement; up; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const room = up.getBoundingClientRect();
      top = Math.max(top, room.top + up.clientTop);
      left = Math.max(left, room.left + up.clientLeft);
      bottom = Math.min(bottom, room.top + up.clientTop + up.clientHeight);
      right = Math.min(right, room.left + up.clientLeft + up.clientWidth);
    }
    const seen = {
      height: Math.max(0, Math.min(own.bottom, bottom) - Math.max(own.top, top)),
      width: Math.max(0, Math.min(own.right, right) - Math.max(own.left, left)),
    };
    return {
      height: own.height - seen.height,
      width: own.width - seen.width,
      box: { width: own.width, height: own.height },
    };
  });
}
