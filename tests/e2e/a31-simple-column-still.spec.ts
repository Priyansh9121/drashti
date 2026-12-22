import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * The owner, 23 Dec 2026: "in simple mode, the whole right panel from live part to bottom shaking like an earthquake".
 * Between about 700 and 830 px tall the column under LIVE measured itself again at every frame: two of its gaps said
 * how much they could give and gave nothing, so its sums never came out. At each height here the column is measured for
 * 20 frames with nobody touching it: every part stays exactly where it is.
 */
const HEIGHTS = [690, 710, 730, 745, 755, 760, 765, 770, 775, 785, 800, 815, 830, 850, 900];

test('Simple Mode’s right column stands still at every height of the window', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const column = win.getByTestId('column-right');
    await expect(column).toBeVisible();
    for (const width of [1180, 1440])
      for (const height of HEIGHTS) {
        await sizeOperatorWindow(app, win, { width, height });
        const moved = await column.evaluate(async (root) => {
          const frame = () => new Promise((done) => requestAnimationFrame(done));
          // The answer to the new size may take a few frames; after that nothing has a reason to move.
          for (let i = 0; i < 12; i++) await frame();
          // Not the warm-up drawn once behind LIVE, which nobody sees and which takes itself away.
          const parts = [...root.querySelectorAll('[data-testid], button')].filter(
            (el) => !el.closest('[data-chip-warm-up]'),
          );
          const places = () => parts.map((el) => Math.round(el.getBoundingClientRect().top * 10) / 10);
          const at = places();
          const out = new Set<string>();
          for (let i = 0; i < 20; i++) {
            await frame();
            places().forEach((top, n) => {
              // One taken away meanwhile (a finished fade's old picture) has not moved.
              if (top !== at[n] && parts[n]?.isConnected)
                out.add(parts[n]?.getAttribute('data-testid') ?? parts[n]?.textContent ?? '');
            });
          }
          return [...out];
        });
        expect(moved, `moved by itself at ${String(width)} × ${String(height)}`).toEqual([]);
      }
  } finally {
    await app.close();
  }
});
