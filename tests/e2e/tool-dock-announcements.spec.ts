import { editorClosed, openEditor } from './tool-window';
import { expect, test } from '@playwright/test';
import { holdStill, launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';

/*
 * The tools' statuses are said once, politely, by one status region (WCAG 4.1.3), and a tool's tip survives the pointer
 * crossing onto its words. Since alpha.28 (ui29 P4c) each status is in its tool's own button, not a line of its own
 * above the tools: the region stands alone, outside the Tools toolbar and every button, and the button's description
 * and tip hold the status's whole words (its tip, then what pressing it does).
 */
test('tool dock status announces changes and its tips survive pointer crossing', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const region = win.getByTestId('tool-status-said');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAttribute('role', 'status');
    await expect(region).toHaveAttribute('aria-live', 'polite');
    await expect(region).toHaveAttribute('aria-atomic', 'true');
    await expect(region).toHaveText('');
    expect(await region.evaluate((r) => r.closest('[role="toolbar"], button') === null)).toBe(true);
    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    const editor = await openEditor(
      app,
      timers.getByRole('button', { name: 'New timer', exact: true }),
      'timers',
    );
    const form = editor.getByTestId('timer-form');
    expect(await form.count(), 'the timer editor form is present before typing').toBe(1);
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'timers');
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
    // The running tool's own button: its name the tool's, its description the status, its tip both, with no other
    // announcement or focus move.
    const rail = win.getByTestId('tool-rail-timers');
    await expect(rail).toHaveAccessibleName('Timers');
    await expect(rail).toHaveAccessibleDescription('Timers: 1 running');
    await expect(status).toHaveAttribute('aria-hidden', 'true');
    // The tip below promises Open: put the tool in that state after operating its timer.
    await rail.click();
    await expect(rail).toHaveAttribute('aria-expanded', 'false');
    await rail.focus();
    // The pointer is still where it pressed the button to open Timers: it leaves for LIVE's heading and comes back.
    await win.getByRole('heading', { name: 'LIVE', exact: true }).hover();
    await rail.hover();
    const tip = win.getByRole('tooltip', { includeHidden: true });
    // Tooltip's describes=false: the tip is hidden from the accessibility tree, the button's description says it.
    await expect(tip).toHaveAttribute('aria-hidden', 'true');
    await expect(tip).toHaveText('Timers: 1 running. Open Timers tool');
    const sameSaying = await region.locator('span').elementHandle();

    // A rail tip lies over the preceding tool: crossing onto those words must not hand over to that tool.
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
      async () => (await tip.allTextContents()).join('') === 'Timers: 1 running. Open Timers tool',
      600,
      'rail words over the next trigger stay',
    );
    await expect(rail).toBeFocused();
    await expect(region).toHaveText('Timers: 1 running');
    expect(await sameSaying.evaluate((node) => node.isConnected)).toBe(true);
  } finally {
    await app.close();
  }
});
