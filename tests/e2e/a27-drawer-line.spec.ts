import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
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

test("Pro Mode: the empty drawer's line is level with the rail's first row, its steps shown or not", async () => {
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
            const mid = (el: Element | null) => {
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return Math.round((r.top + r.height / 2) * 10) / 10;
            };
            const up = document.querySelector('[data-testid="tool-steps-up"]');
            const first = document.querySelector(
              '[data-testid="tool-rail-scroll"] [data-testid^="tool-rail-"]',
            );
            return {
              steps: up !== null,
              row: mid(up ?? first),
              line: mid(document.querySelector('[data-testid="tool-drawer-empty"]')),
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
      expect(got.row, `${where}: the rail's first row`).not.toBeNull();
      expect(got.line, `${where}: the line`).not.toBeNull();
      soft(
        Math.abs((got.line ?? 0) - (got.row ?? 0)),
        `${where}: the line ${String(got.line)} level with the rail's first row ${String(got.row)}`,
      ).toBeLessThanOrEqual(0.5);
    }
    await test.info().attach('drawer-line.json', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
    // Both cases met: the steps shown at one size at least, and not at another.
    expect([...both].sort(), JSON.stringify(records)).toEqual([false, true]);
  } finally {
    await app.close();
  }
});
