import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { editorClosed, openEditor } from '../helpers/seeing/tool-window';
import { liveColumnToTop, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A tool starting or stopping moves nothing under the pointer. alpha.27 kept a line of running tools above the Tools
 * box exactly as tall with "Nothing running" as with a running tool's status (the lead on ui-live11's audit, item 7).
 * Since alpha.28 (ui29 P4c, Direction A) each tool's status is in its own button, and that line and its quiet words went
 * with it; so the rule is now the buttons': with nothing running none shows a status, and as a timer starts and pauses
 * every button, the grid and the panel under it stay exactly where they were, at CI's window and at one a row.
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1512, height: 982 },
] as const;

/** The Tools grid, each of its buttons, and the drawer that scrolls round them: their boxes. */
const place = (win: Page) =>
  win.evaluate(() => {
    const bar = document.querySelector('[role="toolbar"][aria-label="Tools"]');
    const scroll = document.querySelector('[data-testid="tool-drawer-scroll"]');
    const drawer = document.querySelector('[data-testid="tool-drawer"]');
    if (!bar || !scroll || !drawer) throw new Error('No Tools grid or drawer');
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    return {
      bar: box(bar),
      buttons: [...bar.querySelectorAll('button')].map(box),
      scroll: box(scroll),
      drawer: box(drawer),
    };
  });

test('nothing running: no tool shows a status; a timer starting and pausing moves no button, grid or panel', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const tools = win.getByRole('toolbar', { name: 'Tools' });
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      await expect(tools.locator('[data-tool-status]')).toHaveCount(0);
      await expect(win.getByTestId('tool-dock-idle')).toHaveCount(0);
    }

    const toolPage = await selectLiveTool(win, 'timers');
    const timers = toolPage.getByTestId('timers');
    // New timer opens a small window for the form, which closes as it saves (alpha.28 UI P11, the owner's "Messages and
    // Timers on the side").
    const editor = await openEditor(
      app,
      timers.getByRole('button', { name: 'New timer', exact: true }),
      'timers',
    );
    const form = editor.getByTestId('timer-form');
    await form.getByRole('textbox', { name: 'Timer name' }).fill('Placeholder timer');
    await form.getByRole('textbox', { name: 'Length' }).fill('5:00');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'timers');
    const row = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    // Where everything stands with the timer made and not yet started: Timers' panel is open under the tools since P11
    // (alpha.27 opened it in a window of its own), so this, not the window before Timers opened, is what may not move.
    // Each measured from the live column's top: the panel's row can lie below the window's foot, and a click on Start or
    // Pause first scrolls to it (ui-tools.spec.ts measures at the click itself, with the row already in sight).
    const live = win.getByRole('complementary', { name: 'Live', exact: true });
    const quiet = new Map<number, Awaited<ReturnType<typeof place>>>();
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      await expect(tools.locator('[data-tool-status]')).toHaveCount(0);
      await liveColumnToTop(live);
      quiet.set(size.width, await place(win));
    }
    const status = win.getByTestId('tool-status-timers');
    for (const [press, tone] of [
      ['Start', 'running'],
      ['Pause', 'paused'],
    ] as const) {
      await row.getByRole('button', { name: press, exact: true }).click();
      await expect(status).toHaveAttribute('data-tool-status', tone);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        await expect(tools.locator('[data-tool-status]')).toHaveCount(1);
        await liveColumnToTop(live);
        expect(
          await place(win),
          `${tone} at ${String(size.width)} px: every button, the grid and the panel`,
        ).toEqual(quiet.get(size.width));
      }
    }
  } finally {
    await app.close();
  }
});
