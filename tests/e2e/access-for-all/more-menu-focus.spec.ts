import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { EXPECTED_LIVE_TOOLS, expectProToolInventory } from '../helpers/seeing/live-tools';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/* E8: Console's approved rail retires More, including its menu-button/aria-controls contract.
 * Keep its accessibility intent on the successor: one named landmark, real pointer reach and stable
 * keyboard ownership as the window changes; no invisible menu or focus transfer to the document. */
test('Console’s real tools share their named rail landmark and each can actually receive a pointer', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1100, height: 720 });
    await expectProToolInventory(win);
    const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
    for (const { id, name } of EXPECTED_LIVE_TOOLS) {
      const tool = toolbar.getByTestId(`tool-rail-${id}`);
      await expect(tool).toHaveAccessibleName(name);
      await expect(tool).toBeInViewport({ ratio: 1 });
      expect(
        await tool.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {
            landmark: el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot'),
            toolbar: el.closest('[role="toolbar"]')?.getAttribute('aria-label'),
            reached: hit !== null && el.contains(hit),
          };
        }),
      ).toEqual({ landmark: 'rail', toolbar: 'Tools', reached: true });
    }
    await expect(win.getByTestId('tool-more')).toHaveCount(0);
    await expect(win.getByTestId('tool-more-menu')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('every focused rail tool keeps its own DOM and keyboard through narrowing and widening, never the page', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
    for (const { id } of EXPECTED_LIVE_TOOLS) {
      const tool = toolbar.getByTestId(`tool-rail-${id}`);
      await tool.focus();
      const own = await tool.elementHandle();
      for (const width of [1024, 1280, 1920, 1024]) {
        await sizeOperatorWindow(app, win, { width, height: 720 });
        await expect(tool).toBeFocused();
        expect(await own.evaluate((el) => el.isConnected && el === document.activeElement)).toBe(true);
        await expect(win.getByTestId('tool-more-menu')).toHaveCount(0);
        await expect(tool).toHaveAttribute('aria-expanded', 'false');
      }
    }
  } finally {
    await app.close();
  }
});
