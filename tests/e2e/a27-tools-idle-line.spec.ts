import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { selectLiveTool } from './live-tools';

/*
 * The running tools' line says "Nothing running" while nothing runs (alpha.27, the lead on ui-live11's audit, item 7:
 * a blank 24 px line above the Tools box): muted, outside the live region, and the line exactly as tall and in the
 * same place with it as with a running tool's status, so the Tools box under it never moves as a tool starts or stops.
 * A placeholder timer runs, nothing else.
 */

const line = (win: Page) =>
  win.evaluate(() => {
    const status = document.querySelector('[data-testid="tool-dock-status"]');
    const rail = document.querySelector('[data-testid="tool-rail-scroll"]');
    if (!status || !rail) throw new Error('No running tools line or rail');
    const r = status.getBoundingClientRect();
    return { top: r.top, height: r.height, width: r.width, rail: rail.getBoundingClientRect().top };
  });

test('"Nothing running" while nothing runs: the line as tall, in the same place, as with a running timer', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const idle = win.getByTestId('tool-dock-idle');
    await expect(idle).toHaveText('Nothing running');
    await expect(idle).toBeVisible();
    const region = win.getByTestId('tool-dock-status').getByRole('status');
    await expect(region).toHaveText('');
    await expect(region.getByText('Nothing running')).toHaveCount(0);
    const quiet = await line(win);
    expect(quiet.height, 'the line, nothing running').toBe(24);

    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    await timers.getByRole('button', { name: 'New timer', exact: true }).click();
    const form = timers.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    // The line with a tool open but none running: still the same.
    expect(await line(win), 'a tool open, none running').toEqual(quiet);
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(win.getByTestId('tool-status-timers')).toHaveAttribute('data-tool-status', 'running');
    await expect(idle).toHaveCount(0);
    expect(await line(win), 'a timer running: the line, and the Tools box under it, where they were').toEqual(
      quiet,
    );
    // Its live region says the timer, never the quiet line.
    await expect(region).toHaveText('Timers: 1 running');
  } finally {
    await app.close();
  }
});
