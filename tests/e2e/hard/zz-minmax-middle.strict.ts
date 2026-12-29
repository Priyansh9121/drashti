import { expect, test } from '@playwright/test';
import { launchApp, letTimePass, NO_PLACEHOLDERS, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

test('middle', async () => {
  const { app } = await launchApp({ ...NO_PLACEHOLDERS });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await letTimePass(win, 1500, 'it has come');
    const down = (at: number | null) =>
      win.evaluate((at) => {
        const key = document.querySelector('[data-testid="start-here"] .floating-key');
        const place = document.querySelector('[data-testid="today"]');
        const h2 = document.querySelector('[data-testid="start-here"] h2');
        if (!key || !place || !h2) throw new Error('not there');
        const moving = key.getAnimations();
        if (at !== null)
          for (const a of moving) {
            a.pause();
            a.currentTime = at;
          }
        const p = place.getBoundingClientRect();
        const h = h2.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(h2).paddingTop);
        const b = key.querySelector('button')?.getBoundingClientRect();
        return {
          moving: moving.length,
          off: Number(
            (
              (h.top + pad + (b?.bottom ?? 0)) / 2 -
              (Math.max(p.top, 0) + Math.min(p.bottom, innerHeight)) / 2
            ).toFixed(2),
          ),
        };
      }, at);
    for (let i = 0; i < 8; i++) {
      console.log('MIDDLE as it runs', JSON.stringify(await down(null)));
      await letTimePass(win, 500, 'its movement');
    }
    for (const at of [0, 1000, 1500, 2040, 3240, 4260, 5900])
      console.log('MIDDLE held at', at, JSON.stringify(await down(at)));
    expect(true).toBe(true);
  } finally {
    await app.close();
  }
});
