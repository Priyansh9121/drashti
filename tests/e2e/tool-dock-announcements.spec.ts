import { expect, test } from '@playwright/test';
import { holdStill, launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';

test('tool dock status announces changes and its tips survive pointer crossing', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const region = win.getByTestId('tool-dock-status').getByRole('status');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute('aria-live', 'polite');
    await expect(region).toHaveAttribute('aria-atomic', 'true');
    await expect(region).toHaveText('');
    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    await timers.getByRole('button', { name: 'New timer', exact: true }).click();
    const form = timers.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    const status = win.getByTestId('tool-status-timers');
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(status).toHaveAttribute('data-tool-status', 'running');
    expect(await region.textContent()).toBe('Timers: 1 running');
    const firstSaying = await region.locator('span').elementHandle();
    expect(firstSaying).not.toBeNull();
    await row.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(status).toHaveAttribute('data-tool-status', 'paused');
    expect(await region.textContent()).toBe('Timers: 1 paused');
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(status).toHaveAttribute('data-tool-status', 'running');
    expect(await region.textContent()).toBe('Timers: 1 running');
    expect(await firstSaying.evaluate((node) => node.isConnected)).toBe(false);

    await win.bringToFront();
    // The running status has its own hoverable words, without another announcement or focus move.
    await status.focus();
    await status.hover();
    const tip = win.getByRole('tooltip', { includeHidden: true });
    await expect(tip).toHaveAttribute('aria-hidden', 'true');
    await expect(status).toHaveAccessibleName('Timers: 1 running');
    expect(await tip.textContent()).toBe(await status.getAttribute('aria-label'));
    const sameSaying = await region.locator('span').elementHandle();
    const statusTip = await tip.boundingBox();
    expect(statusTip).not.toBeNull();
    if (!statusTip) return;
    await win.mouse.move(statusTip.x + statusTip.width / 2, statusTip.y + statusTip.height / 2);
    await holdStill(
      async () => (await tip.allTextContents()).join('') === 'Timers: 1 running',
      600,
      'status tip words stay',
    );
    await expect(status).toBeFocused();
    await expect(region).toHaveText('Timers: 1 running');
    await win.keyboard.press('Escape');

    // A rail tip lies over the preceding tool: crossing onto those words must not hand over to that tool.
    const rail = win.getByTestId('tool-rail-timers');
    await rail.hover();
    // IconButton also sets describes=false, so its tip is intentionally hidden from the accessibility tree.
    await expect(tip).toHaveAttribute('aria-hidden', 'true');
    await expect(tip).toHaveText('Open Timers tool');
    const words = await tip.boundingBox();
    const previous = await win.getByTestId('tool-rail-chat').boundingBox();
    expect(words).not.toBeNull();
    expect(previous).not.toBeNull();
    if (!words || !previous) return;
    const left = Math.max(words.x, previous.x);
    const right = Math.min(words.x + words.width, previous.x + previous.width);
    const top = Math.max(words.y, previous.y);
    const bottom = Math.min(words.y + words.height, previous.y + previous.height);
    expect(right - left, 'the words cross the preceding tool').toBeGreaterThan(0);
    expect(bottom - top, 'the words cross the preceding tool').toBeGreaterThan(0);
    await win.mouse.move((left + right) / 2, (top + bottom) / 2);
    await holdStill(
      async () => (await tip.allTextContents()).join('') === 'Open Timers tool',
      600,
      'rail words over the next trigger stay',
    );
    await expect(region).toHaveText('Timers: 1 running');
    expect(await sameSaying.evaluate((node) => node.isConnected)).toBe(true);
  } finally {
    await app.close();
  }
});
