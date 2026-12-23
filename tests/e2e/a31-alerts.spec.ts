import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.31, alerts over the columns (a hall screen that stopped, one for each). Each pushes LIVE down by its height, and
 * two at once put Back, Next and Oops wholly under what stands below LIVE in Pro Mode, at 1024 × 645 and at 1280 × 720.
 * One alert is as it always was; more scroll in the room LIVE leaves them. Placeholder names only.
 */

const PLACE = '[data-arrangement-alerts]';

/** The window told that this many hall screens have stopped, as the main process tells it. */
async function stopScreens(app: ElectronApplication, win: Page, count: number): Promise<void> {
  const now = await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.get());
  const status = Array.from({ length: count }, (_, i) => ({
    screenId: `placeholder-screen-${String(i + 1)}`,
    state: 'stopped',
    displayId: null,
  }));
  await app.evaluate(
    ({ BrowserWindow }, snapshot) => {
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().includes('index.html'))
        ?.webContents.send('screens:changed', snapshot);
    },
    { ...now, status },
  );
  await expect(win.getByTestId('screen-stopped-notice')).toHaveCount(count);
  await letTimePass(win, 300, 'LIVE where the alerts leave it');
}

/** The show's keys, each with how many of five points of it (its middle, and 2 px in from its corners) a press meets. */
const pressable = (win: Page) =>
  win.evaluate(() => {
    const button = (words: RegExp) =>
      [...document.querySelectorAll('button')].find((b) => words.test((b.textContent || '').trim()));
    const keys: Record<string, Element | null | undefined> = {
      Back: document.querySelector('[data-testid="show-back"]'),
      Next: document.querySelector('[data-testid="show-next"]'),
      'Black-out': button(/^Black-out/u),
      'Clear all': button(/^Clear all/u),
    };
    // Simple Mode has no Oops button.
    if (!document.querySelector('[data-testid="simple-mode"]'))
      keys['Oops'] = document.querySelector('[data-testid="show-oops"]');
    return Object.fromEntries(
      Object.entries(keys).map(([name, key]) => {
        if (!key) return [name, -1];
        const b = key.getBoundingClientRect();
        // 8 px along from a corner, past its curve.
        const points = [
          [b.left + b.width / 2, b.top + b.height / 2],
          [b.left + 8, b.top + 2],
          [b.right - 8, b.top + 2],
          [b.left + 8, b.bottom - 2],
          [b.right - 8, b.bottom - 2],
        ] as const;
        return [name, points.filter(([x, y]) => key.contains(document.elementFromPoint(x, y))).length];
      }),
    );
  });

for (const mode of ['pro', 'simple'] as const)
  test(`several alerts at once leave Back, Next and the clears whole, and each is reached, ${mode === 'pro' ? 'Pro' : 'Simple'} Mode`, async () => {
    test.setTimeout(90_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const place = win.locator(PLACE);
      const all = {
        Back: 5,
        Next: 5,
        'Black-out': 5,
        'Clear all': 5,
        ...(mode === 'pro' ? { Oops: 5 } : {}),
      };
      for (const [width, height] of [
        // Windows at 125 % on a 1366 × 768 laptop, at 150 % on a 1920 × 1080 one, and Drashti's least there.
        [1077, 527],
        [1264, 633],
        [1008, 601],
        [1024, 645],
        [1024, 700],
        [1280, 700],
        [1280, 720],
      ] as const) {
        const where = `${String(width)} × ${String(height)}`;
        await sizeOperatorWindow(app, win, { width, height });
        // One: nothing about it changes, so it is whole and does not scroll.
        await stopScreens(app, win, 1);
        expect(await place.evaluate((el) => getComputedStyle(el).overflowY), `${where}, one alert`).toBe(
          'visible',
        );
        expect(await pressable(win), `${where}, one alert`).toEqual(all);
        for (const count of [2, 5]) {
          await stopScreens(app, win, count);
          expect(await pressable(win), `${where}, ${String(count)} alerts`).toEqual(all);
        }
        // From the first alert's Try again, the keyboard comes to the second's, in sight: its Dismiss is between them.
        const again = win.getByTestId('screen-stopped-try-again');
        await again.first().focus();
        await win.keyboard.press('Tab');
        await win.keyboard.press('Tab');
        await expect(again.nth(1), `${where}: the second alert's Try again`).toBeFocused();
        await expect(again.nth(1), `${where}: the second alert's Try again`).toBeInViewport({ ratio: 0.99 });
        await stopScreens(app, win, 0);
      }
    } finally {
      await app.close();
    }
  });
