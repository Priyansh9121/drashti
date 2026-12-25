import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { inLayout, inLayoutTitle, withEachLayout } from '../helpers/seeing/layouts';
import { columnsLaidOutFor, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';

/*
 * The operator window's frame (alpha.28 UI, Direction A; ui29 R3): full-bleed columns with ONE line between them, as
 * in alpha.25, with alpha.30 Console's approved 8 px middle viewport inset. No ground ring and no edge line of a column's own: the divider's line is the
 * one line (it keeps its 3:1 at rest, A11Y-01). The divider's grab area stays wide, laid over the columns' edges.
 */

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id] as const) {
  test(`one divider line and the approved Console inset (${appearance}, 1280x720)`, async () => {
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
        expect(c, c.id).toEqual({
          id: c.id,
          edge: 'none',
          ring: 'none',
          inset: c.id === 'column-middle' ? '8px' : '0px',
        });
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

/* Removed density choices refuse a new selection without moving the active Console frame.
 * Legacy Ek geometry remains covered by the native layout unit tests and saved-file upgrade fixtures. */
for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id]) {
  test(`retired Ek is refused without moving Console (${appearance}, 1280x720)`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: appearance });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.setViewportSize({ width: 1280, height: 720 });
      await columnsLaidOutFor(win, 1280);
      const read = () =>
        win.evaluate(() =>
          ['column-left', 'column-middle', 'column-right'].map((id) => {
            const el = document.querySelector(`[data-testid="${id}"]`);
            if (!el) throw new Error(`No ${id}`);
            const rect = el.getBoundingClientRect();
            return [rect.left, rect.top, rect.width, rect.height];
          }),
        );
      const before = await read();
      expect(
        await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setLayout('ek')),
      ).toMatchObject({ ok: false });
      await expect(win.locator('html')).toHaveAttribute('data-layout', 'saral');
      await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'console');
      expect(await read()).toEqual(before);
      await expect(win.getByTestId('live-preview')).toBeVisible();
    } finally {
      await app.close();
    }
  });
}

/*
 * The owner-approved alpha.30 Console replaces alpha.29's three-column defaults.
 * Keep all five endpoint/breakpoint windows and exact native width assertions;
 * derive the normative defaults (including rail budget) from the shared layout.
 */
for (const [size, layout] of withEachLayout(
  [
    { width: 1024, height: 645 },
    { width: 1280, height: 720 },
    { width: 1399, height: 900 },
    { width: 1400, height: 900 },
    { width: 1512, height: 982 },
  ].map((size) => {
    const columns = arrangementColumns(arrangementGrid('console', size.width), size.width);
    return { ...size, left: columns.listColumn, right: columns.liveColumn };
  }),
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
