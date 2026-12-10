import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * The tools under LIVE are labelled (alpha.28 UI, Direction A; ui29 R2): each shows its name, not an icon alone, in two
 * columns below 1360 px wide and one from 1360 up, and an open tool's panel lies under them at the column's width (no
 * 40 px icon rail beside it).
 */

for (const size of [
  { width: 1280, height: 720, columns: 2 },
  { width: 1512, height: 982, columns: 1 },
]) {
  test(`the tools show their names, ${String(size.columns)} a row, at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const tools = win.getByRole('toolbar', { name: 'Tools' });
      const audio = tools.getByRole('button', { name: 'Audio', exact: true });
      await expect(audio).toBeVisible();
      await expect(audio).toContainText('Audio');
      const layout = () =>
        tools.evaluate((bar) => {
          const buttons = [...bar.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
          const firstRow = buttons.filter((b) => Math.abs(b.top - (buttons[0]?.top ?? 0)) < 1).length;
          return { firstRow, labelled: buttons.every((b) => b.width >= 100) };
        });
      await expect.poll(layout).toEqual({ firstRow: size.columns, labelled: true });
      await audio.click();
      const drawer = win.getByTestId('tool-drawer');
      const [bar, body] = await Promise.all([tools.boundingBox(), drawer.boundingBox()]);
      if (!bar || !body) throw new Error('No tools or drawer');
      expect(body.y, 'the open tool lies under the tools').toBeGreaterThanOrEqual(bar.y + bar.height - 1);
      expect(Math.abs(body.x - bar.x), 'at the same left edge').toBeLessThanOrEqual(1);
    } finally {
      await app.close();
    }
  });
}
