import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { EXPECTED_LIVE_TOOLS, expectProToolInventory } from '../helpers/seeing/live-tools';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/* E8: the owner's approved Console side rail replaces the old header More menu. The old menu's
 * first/last arrows and folding have no Console successor; preserve tool inventory, keyboard traversal,
 * resize stability, landmark/hit ownership and Tab departure on the actual rail instead. */
const ORDER = EXPECTED_LIVE_TOOLS.map(({ id }) => `tool-rail-${id}`);
const focused = (win: Page) => win.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
async function start(width: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, { width, height: 720 });
  const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(toolbar.locator('..')).toHaveAttribute('data-tool-placement', 'rail');
  await expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');
  await expectProToolInventory(win);
  return { app, win, toolbar };
}

test('Console keeps all ten tools whole in its rail from1024 to1920, with no obsolete More menu', async () => {
  const { app, win, toolbar } = await start(1920);
  try {
    for (const width of [1920, 1100, 1024]) {
      await sizeOperatorWindow(app, win, { width, height: 720 });
      await expectProToolInventory(win);
      await expect(win.getByTestId('tool-more-menu')).toHaveCount(0);
      for (const id of ORDER) await expect(toolbar.getByTestId(id)).toBeInViewport({ ratio: 1 });
    }
  } finally {
    await app.close();
  }
});

test('the actual vertical rail has first/last keyboard traversal and wraps Up and Down without opening a tool', async () => {
  const { app, win, toolbar } = await start(1100);
  try {
    const first = ORDER[0];
    const last = ORDER.at(-1);
    if (!first || !last) throw new Error('No expected rail tools');
    await toolbar.getByTestId(first).focus();
    for (const id of ORDER.slice(1)) {
      await win.keyboard.press('ArrowDown');
      await expect.poll(() => focused(win)).toBe(id);
    }
    await win.keyboard.press('ArrowDown');
    await expect.poll(() => focused(win)).toBe(first);
    await win.keyboard.press('ArrowUp');
    await expect.poll(() => focused(win)).toBe(last);
    await win.keyboard.press('Home');
    await expect.poll(() => focused(win)).toBe(first);
    await win.keyboard.press('End');
    await expect.poll(() => focused(win)).toBe(last);
    await expect(win.locator('[data-tool-body]')).toHaveCount(0);
    await expect(toolbar.locator('button[tabindex="0"]')).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test('widening and narrowing Console never opens a tool or resurrects the retired More menu', async () => {
  const { app, win, toolbar } = await start(1100);
  try {
    const timer = toolbar.getByTestId('tool-rail-timers');
    await timer.click();
    await expect(timer).toHaveAttribute('aria-expanded', 'true');
    await timer.click();
    await expect(timer).toHaveAttribute('aria-expanded', 'false');
    for (const width of [1920, 1100, 1024]) {
      await sizeOperatorWindow(app, win, { width, height: 720 });
      await expect(timer).toHaveAttribute('aria-expanded', 'false');
      await expect(win.locator('[data-tool-body]')).toHaveCount(0);
      await expect(win.getByTestId('tool-more')).toHaveCount(0);
      await expect(win.getByTestId('tool-more-menu')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});

test('Tab and Shift+Tab leave the real rail as one stop, never dropping focus to the page', async () => {
  const { app, win, toolbar } = await start(1100);
  try {
    const firstId = ORDER[0];
    if (!firstId) throw new Error('No expected rail tools');
    const first = toolbar.getByTestId(firstId);
    const stop = () =>
      win.evaluate(() => {
        const el = document.activeElement;
        return el instanceof HTMLElement && el !== document.body
          ? (el.dataset['testid'] ?? el.getAttribute('aria-label') ?? el.textContent.trim())
          : 'BODY';
      });
    await first.focus();
    await win.keyboard.press('Tab');
    const after = await stop();
    await win.keyboard.press('Shift+Tab');
    await expect(first).toBeFocused();
    await win.keyboard.press('Shift+Tab');
    const before = await stop();
    expect([before, after]).not.toContain('BODY');
    expect(before).not.toBe(after);
    for (const [key, target] of [
      ['Tab', after],
      ['Shift+Tab', before],
    ] as const) {
      await first.focus();
      await win.keyboard.press(key);
      await expect.poll(stop).toBe(target);
      expect(await toolbar.evaluate((el) => el.contains(document.activeElement))).toBe(false);
      await expect(win.getByTestId('tool-more-menu')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});
