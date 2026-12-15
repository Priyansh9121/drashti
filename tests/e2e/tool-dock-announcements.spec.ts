import { editorClosed, openEditor } from './tool-window';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, holdStill, launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';

/*
 * The tools' statuses are said once, politely, by one status region (WCAG 4.1.3), and a tool's tip survives the pointer
 * crossing onto its words. Since alpha.28 (ui29 P4c) each status is in its tool's own button, not a line of its own
 * above the tools: the region stands alone, outside the Tools toolbar and every button, and the button's description
 * and tip hold the status's whole words (its tip, then what pressing it does).
 *
 * alpha.29 (lead-approved, 16 Dec; SC-SPECS2B-REPORT "Needs owner", tool-dock-announcements:12): Pro opens in the
 * Console arrangement (68105b6ba), its tools chips in the top bar, and the statuses are said and read there as before.
 * A placed tool's tip now opens below it (`side="bottom"`, ToolRail.tsx PlacedToolRail; 2d2aa5976), where alpha.28's
 * rail tip opened above, over the tool before it: in Console's top bar no tool lies under a tip. The crossing is read
 * where the tools stand one under another: the Night arrangement's rail (arrangement-grid.ts `night`: tools 'rail', a
 * 58 px column at the window's right edge; its toolbar vertical, the tools with no gap between them,
 * tool-rail-placement.css). There Timers' tip, 6 px below its button and kept 4 px inside the window (Tooltip.tsx),
 * lies over the tool after it, Lower Thirds (TOOL_IDS' order, tool-dock-state.ts); a tooltip's element under the words
 * of the tip the pointer opened waits until the pointer is off them (Tooltip.tsx `pointed`).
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

    // The crossing on Night's rail (above), chosen in Appearance as chooseQaSample does (ui29-arrangement-helpers.ts).
    // Timers stays open and running: the one tool dock store (tool-dock-store.ts) and the same dock
    // (ArrangementLiveTools) serve every arrangement.
    await chooseMenuItem(app, 'appearance-window');
    const dialog = win.getByTestId('appearance-dialog');
    await expect(dialog).toBeVisible();
    const night = dialog.getByTestId('arrangement-choice-night');
    await night.click();
    await expect(night).toHaveAttribute('aria-checked', 'true');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const grid = win.getByTestId('arrangement-grid');
    await expect(grid).toHaveAttribute('data-arrangement', 'night');
    await expect(grid).toHaveAttribute('data-tool-placement', 'rail');
    const railSlot = grid.locator('[data-arrangement-slot="rail"]');
    await expect(railSlot).toBeVisible();
    const tools = railSlot.getByRole('toolbar', { name: 'Tools', exact: true });
    await expect(tools).toHaveAttribute('aria-orientation', 'vertical');
    await expect(tools.getByTestId('tool-rail-timers')).toHaveCount(1);
    const following = tools.getByTestId('tool-rail-lower-thirds');
    await expect(following).toHaveCount(1);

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

    // A rail tip lies over the following tool (it opens below, above): crossing onto those words must not hand over to
    // that tool.
    const words = await tip.boundingBox();
    const next = await following.boundingBox();
    expect(words).not.toBeNull();
    expect(next).not.toBeNull();
    if (!words || !next) return;
    const left = Math.max(words.x, next.x);
    const right = Math.min(words.x + words.width, next.x + next.width);
    const top = Math.max(words.y, next.y);
    const bottom = Math.min(words.y + words.height, next.y + next.height);
    expect(right - left, 'the words cross the following tool').toBeGreaterThan(0);
    expect(bottom - top, 'the words cross the following tool').toBeGreaterThan(0);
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
