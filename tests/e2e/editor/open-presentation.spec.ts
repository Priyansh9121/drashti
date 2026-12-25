import { expect, test } from '@playwright/test';
import { standsStill } from '../helpers/seeing/every-frame';
import { launchApp, openLibrary, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31: a presentation open in the middle lies on the moving light as an open playlist does (it kept a flat box of
 * its own, a strip of light down each side of it), and the library's list ends with its panel, which scrolled 4 px
 * sideways in every small window. Placeholder presentations only.
 */
test('an open presentation has no flat box over the light, and the library beside it never scrolls sideways', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await openLibrary(win);
    await win.getByTestId('presentation-row').first().click();
    const open = win.getByTestId('slide-grid');
    await expect(open).toBeVisible();
    await expect(open).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const list = win.getByTestId('presentation-list');
    for (const [width, height] of [
      [1024, 645],
      [1280, 720],
      [1440, 900],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      await standsStill(
        win,
        ['[data-testid="presentation-list"]', '[data-testid="slide-grid"]'],
        `the columns at ${String(width)} × ${String(height)}`,
      );
      expect(
        await list.evaluate((el) => {
          const panel = el.parentElement;
          return (
            panel && { needs: panel.scrollWidth - panel.clientWidth, list: el.scrollWidth - el.clientWidth }
          );
        }),
        `sideways room at ${String(width)} × ${String(height)}`,
      ).toEqual({ needs: 0, list: 0 });
    }
  } finally {
    await app.close();
  }
});
