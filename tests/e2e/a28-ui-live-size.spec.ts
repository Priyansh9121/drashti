import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * The LIVE picture never squashes (alpha.28 UI, Direction A; ui29 R1). Since alpha.25 a window 740 px tall or less
 * showed LIVE as a 112 px strip (LivePreview's pictureBox), 68% of the picture gone at the owner's own 1280 × 720.
 * Now the picture is 16:9 at the live column's width from 700 px tall. CI's 1024 × 645 keeps the strip until the
 * labelled tool sections (ui29 P4) fit under a full picture there; then this list takes 1024 × 645 too.
 */

for (const size of [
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
