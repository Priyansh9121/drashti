import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.28 (ui29 P4, Direction A): the tools are a grid of named buttons with the open tool's panel under them, and
 * they never show steps; so the line with no tool open ("Choose a tool above.") sits under the tools, 4 to 16 px below
 * the grid, at every size from CI's window to full HD. What follows is alpha.27's rule, for the record:
 * The Tools drawer's line with no tool open ("Choose a tool from the icons on the left.") level with the rail's first
 * row (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's audit of rc6: 2 px off
 * the up step's middle where the steps show, 4 px off the first tool's where they do not): its middle at that row's to
 * half a pixel, the steps shown or not, from CI's window to full HD. Pro Mode, which starts with no tool open.
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

test("Pro Mode: the empty drawer's line sits just under the tools, which never show steps", async () => {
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
            const tools = document.querySelector('[data-testid="tool-rail-scroll"]')?.getBoundingClientRect();
            const line = document.querySelector('[data-testid="tool-drawer-empty"]')?.getBoundingClientRect();
            return {
              steps: up !== null,
              row: tools ? Math.round(tools.bottom * 10) / 10 : null,
              line: line ? Math.round(line.top * 10) / 10 : null,
            };
          }),
        );
        if (now === last) break;
        last = now;
        await win.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
      }
      const got = JSON.parse(now) as { steps: boolean; row: number | null; line: number | null };
      records.push({ ...size, ...got });
      both.add(got.steps);
      const where = `${String(size.width)} × ${String(size.height)} (${got.steps ? 'steps' : 'no steps'})`;
      expect(got.row, `${where}: the tools' foot`).not.toBeNull();
      expect(got.line, `${where}: the line`).not.toBeNull();
      const gap = (got.line ?? 0) - (got.row ?? 0);
      soft(
        gap,
        `${where}: the line ${String(got.line)} under the tools' foot ${String(got.row)}`,
      ).toBeGreaterThanOrEqual(4);
      soft(
        gap,
        `${where}: the line ${String(got.line)} close under the tools' foot ${String(got.row)}`,
      ).toBeLessThanOrEqual(16);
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
