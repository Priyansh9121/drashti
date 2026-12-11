import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { EXPECTED_LIVE_TOOLS, opensToolWindow, selectLiveTool } from './live-tools';
import { liveColumnToTop, sizeOperatorWindow } from './window-size';

/*
 * The LIVE picture never squashes (alpha.28 UI, Direction A; ui29 R1). Since alpha.25 a window 740 px tall or less
 * showed LIVE as a 112 px strip (LivePreview's pictureBox), 68% of the picture gone at the owner's own 1280 × 720.
 * Now the picture is 16:9 at the live column's width at every size (ui29 P4e, the owner's "Compact LIVE block", 10
 * Dec): below 700 px tall the block around it is compact (the Audio and Video levels on one row; in Simple Mode Record
 * too), so it still stands, and opening a tool leaves it still, in CI's 1024 × 645 and Windows' unsized 1008 × 681 too:
 * the open tool's panel scrolls in its own room under it, Chat's and Picture in Picture's too, the column never scrolls
 * (the lead's ruling, 10 Dec ~23:0x; the owner's "LIVE must stand still when a tool opens at 1024×645 and 1008×681").
 */

for (const size of [
  { width: 1024, height: 645 },
  { width: 1008, height: 681 },
  { width: 1024, height: 700 },
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`LIVE is 16:9 at the column's width at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const live = win.getByTestId('live-preview');
      await expect(live).toBeVisible();
      await expect
        .poll(async () => {
          const box = await live.boundingBox();
          if (!box) return null;
          // The frame's 2 px border round a 16:9 picture.
          const inner = { width: box.width - 4, height: box.height - 4 };
          return Math.abs(inner.height - (inner.width * 9) / 16) <= 1.5 && inner.width >= 300;
        })
        .toBe(true);
    } finally {
      await app.close();
    }
  });
}

/** Below 700 px tall, where the LIVE block is compact (live-stand.ts COMPACT_WINDOW). */
const COMPACT_SIZES = [
  { width: 1024, height: 645 },
  { width: 1008, height: 681 },
] as const;

/** Where LIVE's picture, Next and the levels are, and whether the column itself has scrolled (it never may). */
function liveParts(win: Page) {
  return win.getByTestId('live-column').evaluate((column) => ({
    scrolled: [column, column.querySelector('[data-testid="live-scroll"]')].map((el) => el?.scrollTop ?? -1),
    boxes: ['live-preview', 'show-next', 'sound-levels'].map((id) => {
      const b = column.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return [id, b?.x, b?.y, b?.width, b?.height];
    }),
  }));
}

/** The LIVE block's parts and the room under it (px), for the record when a check fails. */
function liveBlock(win: Page) {
  return win.getByTestId('live-still').evaluate((block) => ({
    block: Math.round(block.getBoundingClientRect().height),
    room: block.parentElement?.querySelector('[data-testid="live-rest"]')?.clientHeight ?? null,
    parts: [...block.children].map((el) => [
      el.getAttribute('data-testid') ?? el.tagName.toLowerCase(),
      Math.round(el.getBoundingClientRect().height),
    ]),
  }));
}

for (const mode of ['pro', 'simple'] as const)
  for (const size of COMPACT_SIZES)
    test(`${mode} Mode at ${String(size.width)} × ${String(size.height)}: LIVE stands still as each tool opens, and each panel's controls are reached in its own room`, async () => {
      test.setTimeout(180_000);
      const { app } = await launchApp();
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        if (mode === 'simple') {
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          await expect(win.getByTestId('simple-mode')).toBeVisible();
        }
        await sizeOperatorWindow(app, win, size);
        const column = win.getByTestId('live-column');
        await expect(win.getByTestId('live-preview')).toBeVisible();
        await liveColumnToTop(column);
        const block = await liveBlock(win);
        await test.info().attach('live-block.json', {
          body: JSON.stringify(block, null, 2),
          contentType: 'application/json',
        });
        await expect(column, JSON.stringify(block)).toHaveAttribute('data-still', 'true');
        const before = await liveParts(win);
        expect(before.scrolled, 'the column at its top').toEqual([0, 0]);
        const tools = [];
        for (const tool of EXPECTED_LIVE_TOOLS)
          if ((await win.getByTestId(`tool-rail-${tool.id}`).count()) === 1) tools.push(tool);
        expect(tools.length, 'tools to open').toBeGreaterThan(0);
        for (const tool of tools) {
          await selectLiveTool(win, tool.id);
          await expect(column, `${tool.name}: LIVE stands`).toHaveAttribute('data-still', 'true');
          expect(await liveParts(win), `${tool.name}: LIVE did not move as it opened`).toEqual(before);
          if (opensToolWindow(tool.id)) continue;
          // Its panel in its own room: its first and last controls brought into sight by scrolling that room alone.
          const controls = win
            .getByTestId(`tool-slot-${tool.id}`)
            .locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible');
          expect(await controls.count(), `${tool.name}: real controls`).toBeGreaterThan(0);
          for (const control of [controls.first(), controls.last()]) {
            await control.scrollIntoViewIfNeeded();
            await expect(control, `${tool.name}: first and last controls reachable`).toBeInViewport();
          }
          await expect(column, `${tool.name}: LIVE still stands`).toHaveAttribute('data-still', 'true');
          expect(await liveParts(win), `${tool.name}: reaching its controls moved nothing of LIVE`).toEqual(
            before,
          );
        }
      } finally {
        await app.close();
      }
    });
