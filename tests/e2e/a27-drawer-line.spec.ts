import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.29 (the arrangements: eb8aa9072 composes the tools on all eight arrangement grids, 2d2aa5976 builds the arranged
 * tool host; ui29 design-zones/BUILD-SPEC.md §2, A `console`, the arrangement Drashti opens in: the tools in the top bar,
 * the right column LIVE, then the open tool, then the Sound desk): the open tool's place is right under LIVE, so the line
 * with no tool open ("Choose a tool.") is in that place, 4 ±0.5 px under LIVE's foot (the line's own 4 px top margin,
 * EMPTY_LINE in ToolDock.tsx, unchanged since alpha.27), at every size from CI's window to full HD; and the tools never
 * show steps.
 * alpha.28's rule, for the record (ui29 P4, Direction A): the tools were a grid of named buttons with the open tool's
 * panel under them, so the line ("Choose a tool above.") sat under the tools, 8 ±0.5 px below the grid, at every size.
 * And alpha.27's:
 * The Tools drawer's line with no tool open ("Choose a tool from the icons on the left.") level with the rail's first
 * row (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's audit of rc6: 2 px off
 * the up step's middle where the steps show, 4 px off the first tool's where they do not): its middle at that row's to
 * half a pixel, the steps shown or not, from CI's window to full HD. Pro Mode, which starts with no tool open.
 */

const SIZES = [
  { width: 1024, height: 645, gap: 4 },
  { width: 1280, height: 720, gap: 4 },
  { width: 1440, height: 900, gap: 4 },
  { width: 1920, height: 1080, gap: 4 },
] as const;

test("Pro Mode: the empty drawer's line sits just under LIVE, in the open tool's place, and the tools never show steps", async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const line = win.getByTestId('tool-drawer-empty');
    await expect(line).toBeVisible();
    const soft = expect.configure({ soft: true });
    const records = [];
    const both = new Set<boolean>();
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      // Settled: two frames with the same answer.
      let last = '';
      let now = '';
      for (let tries = 0; tries < 20; tries++) {
        now = JSON.stringify(
          await win.evaluate(() => {
            const up = document.querySelector('[data-testid="tool-steps-up"]');
            const live = document.querySelector('[data-arrangement-slot="live"]')?.getBoundingClientRect();
            const empty = document.querySelector('[data-testid="tool-drawer-empty"]');
            const line = empty?.getBoundingClientRect();
            return {
              steps: up !== null,
              slot: empty?.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
              row: live ? Math.round(live.bottom * 10) / 10 : null,
              line: line ? Math.round(line.top * 10) / 10 : null,
            };
          }),
        );
        if (now === last) break;
        last = now;
        await win.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
      }
      const got = JSON.parse(now) as {
        steps: boolean;
        slot: string | null;
        row: number | null;
        line: number | null;
      };
      records.push({ ...size, ...got });
      both.add(got.steps);
      const where = `${String(size.width)} × ${String(size.height)} (${got.steps ? 'steps' : 'no steps'})`;
      expect(got.row, `${where}: LIVE's foot`).not.toBeNull();
      expect(got.line, `${where}: the line`).not.toBeNull();
      expect(got.slot, `${where}: the line in the open tool's place`).toBe('tool');
      const gap = (got.line ?? 0) - (got.row ?? 0);
      soft(
        Math.abs(gap - size.gap),
        `${where}: the line ${String(got.line)} is ${String(size.gap)} px under LIVE's foot ${String(got.row)}`,
      ).toBeLessThanOrEqual(0.5);
    }
    await test.info().attach('drawer-line.json', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
    // No steps at any size.
    expect([...both], JSON.stringify(records)).toEqual([false]);
  } finally {
    await app.close();
  }
});
