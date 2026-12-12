import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { inLayout, inLayoutTitle, withEachLayout } from './layouts';
import { sizeOperatorWindow } from './window-size';

/*
 * The operator window's frame (alpha.28 UI, Direction A; ui29 R3): full-bleed columns with ONE line between them, as
 * in alpha.25. No gap, no rounded panel, no ground ring and no edge line of a column's own: the divider's line is the
 * one line (it keeps its 3:1 at rest, A11Y-01). The divider's grab area stays wide, laid over the columns' edges.
 */

for (const appearance of ['white', 'black'] as const) {
  test(`one line between the columns, nothing else (${appearance}, 1280x720)`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: appearance });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.setViewportSize({ width: 1280, height: 720 });
      const frame = await win.evaluate(() => {
        const box = (sel: string) => {
          const el = document.querySelector<HTMLElement>(sel);
          if (!el) throw new Error(`No ${sel}`);
          return el.getBoundingClientRect();
        };
        const cols = ['column-left', 'column-middle', 'column-right'].map((id) => {
          const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
          if (!el) throw new Error(`No ${id}`);
          const own = getComputedStyle(el);
          const ring = getComputedStyle(el, '::before');
          const inner = el.querySelector<HTMLElement>(':scope > [data-depth-column-content], :scope > main');
          return {
            id,
            edge: own.boxShadow,
            ring: ring.content === 'none' || ring.content === '' ? 'none' : ring.boxShadow,
            inset: inner ? getComputedStyle(inner).margin : '0px',
          };
        });
        const left = box('[data-testid="column-left"]');
        const middle = box('[data-testid="column-middle"]');
        const right = box('[data-testid="column-right"]');
        return {
          cols,
          leftToMiddle: Math.round(middle.left - left.right),
          middleToRight: Math.round(right.left - middle.right),
        };
      });
      for (const c of frame.cols)
        expect(c, c.id).toEqual({ id: c.id, edge: 'none', ring: 'none', inset: '0px' });
      // The divider's 1 px between neighbours; its grab area overlaps them.
      expect(frame.leftToMiddle).toBeLessThanOrEqual(1);
      expect(frame.middleToRight).toBeLessThanOrEqual(1);
      const sep = await win.getByRole('separator', { name: /live column/i }).boundingBox();
      expect(sep?.width ?? 0).toBeGreaterThanOrEqual(8);
    } finally {
      await app.close();
    }
  });
}

/*
 * The columns' widths (the lead's ruling, 10 Dec): the live column keeps its full default in every window, 380, and 420
 * from 1400 px wide (P3b); the playlists have their default 316 (292 px of content beside the divider's empty 24 px)
 * where the window allows it, and give way first at 1024.
 */
for (const [size, layout] of withEachLayout(
  [
    { width: 1024, height: 645, left: 242, right: 380 },
    { width: 1280, height: 720, left: 316, right: 380 },
    { width: 1399, height: 900, left: 316, right: 380 },
    { width: 1400, height: 900, left: 316, right: 420 },
    { width: 1512, height: 982, left: 316, right: 420 },
  ],
  (s) => s,
)) {
  test(`the live column keeps ${String(size.right)} and the playlists ${String(size.left)} at ${String(size.width)} × ${String(size.height)}${inLayoutTitle(layout)}`, async () => {
    inLayout(layout);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const widths = () =>
        win.evaluate(() =>
          ['column-left', 'column-right'].map((id) =>
            Math.round(document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().width ?? 0),
          ),
        );
      await expect.poll(widths).toEqual([size.left, size.right]);
    } finally {
      await app.close();
    }
  });
}
