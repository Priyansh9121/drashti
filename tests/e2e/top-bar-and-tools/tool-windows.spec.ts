import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';
import {
  launchApp,
  operatorPage,
  operatorReady,
  startWindowsStand,
  type PageGlobals,
} from '../helpers/helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.28 (P11, the owner's: "open on the side first; only New message / Edit (and new / edit timer) open a
 * window"). Messages and Timers are the operator window's tools again, in the drawer under LIVE, as Lower Thirds is;
 * New message and Edit (New timer and Edit) open a small window on that one, which closes as it is saved or
 * cancelled. Before (alpha.27), each tool itself opened in a window of its own.
 */

const layers = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers);

test('Messages are on the side; New message and Edit open a small window that closes as it saves, and Undo is the operator window’s', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await startWindowsStand(app);
    const windows = app.windows().length;
    const panel = await openToolPanel(win, 'messages');
    await expect(win.getByTestId('tool-rail-messages')).toHaveAttribute('aria-expanded', 'true');
    expect(app.windows().length, 'the tool itself opens no window').toBe(windows);

    // New message: a small window, as wide as 600 and as tall as 700 at most, in its own words.
    const made = await openEditor(
      app,
      panel.getByRole('button', { name: 'New message', exact: true }),
      'messages',
    );
    expect(await made.title()).toBe('New message');
    const size = await made.evaluate(() => [innerWidth, innerHeight]);
    expect(size[0]).toBeLessThanOrEqual(600);
    expect(size[1]).toBeLessThanOrEqual(700);
    await expectNoSeriousA11yIssues(made, 'the New message window', 'main');
    // Its words have a blank typed in as it is shown: Save alone is offered, not Save and show.
    await made.getByRole('textbox', { name: 'Message name', exact: true }).fill('Placeholder notice');
    await made.getByRole('textbox', { name: 'Message words', exact: true }).fill('Placeholder car {plate}');
    await expect(made.getByRole('combobox', { name: 'How {plate} is filled', exact: true })).toBeVisible();
    await expect(made.getByRole('button', { name: 'Save and show', exact: true })).toHaveCount(0);
    await made.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'messages');
    const row = panel.getByTestId('message-row').filter({ hasText: 'Placeholder notice' });
    await expect(row).toBeVisible();
    await row.getByRole('textbox', { name: 'plate', exact: true }).fill('12');
    await row.getByRole('button', { name: 'Show', exact: true }).click();
    await expect
      .poll(async () => (await layers(win)).messages.map((m) => m.text))
      .toContain('Placeholder car 12');

    // Save and show, for words with nothing typed in: saved, up on the screens, and the window gone.
    const second = await openEditor(
      app,
      panel.getByRole('button', { name: 'New message', exact: true }),
      'messages',
    );
    await second.getByRole('textbox', { name: 'Message name', exact: true }).fill('Placeholder welcome');
    await second
      .getByRole('textbox', { name: 'Message words', exact: true })
      .fill('Placeholder welcome words');
    await second.getByRole('button', { name: 'Save and show', exact: true }).click();
    await editorClosed(app, 'messages');
    await expect
      .poll(async () => (await layers(win)).messages.map((m) => m.text))
      .toContain('Placeholder welcome words');

    // Edit: the same small window on that one. Another New or Edit waits for it, and says so.
    const edited = await openEditor(app, row.getByRole('button', { name: 'Edit', exact: true }), 'messages');
    expect(await edited.title()).toBe('Edit message');
    await expect(edited.getByRole('textbox', { name: 'Message words', exact: true })).toHaveValue(
      'Placeholder car {plate}',
    );
    await win.bringToFront();
    await panel.getByRole('button', { name: 'New message', exact: true }).click();
    await expect(
      win.getByText('Finish the message open in its window first: save it or cancel it.'),
    ).toBeVisible();
    expect(app.windows().length).toBe(windows + 1);
    await edited
      .getByRole('textbox', { name: 'Message words', exact: true })
      .fill('Placeholder changed {plate}');
    await edited.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'messages');
    await expect(row).toContainText('Placeholder changed {plate}');
    // Its Undo is the operator window's: the window closed as it saved.
    await win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click();
    await expect(row).toContainText('Placeholder car {plate}');

    // Cancel changes nothing.
    const cancelled = await openEditor(
      app,
      row.getByRole('button', { name: 'Edit', exact: true }),
      'messages',
    );
    await cancelled
      .getByRole('textbox', { name: 'Message name', exact: true })
      .fill('Placeholder never kept');
    await cancelled.getByRole('button', { name: 'Cancel', exact: true }).click();
    await editorClosed(app, 'messages');
    await expect(row).toBeVisible();
    await expect(panel.getByTestId('message-row').filter({ hasText: 'Placeholder never kept' })).toHaveCount(
      0,
    );

    // Pinned and deleted on the side, with the operator window's Undo.
    await row.getByTestId('message-pin').click();
    await expect
      .poll(() =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.quickBar.view()).some(
            (pin) => pin.kind === 'message' && pin.label === 'Placeholder notice',
          ),
        ),
      )
      .toBe(true);
    await row.getByTestId('message-delete').click();
    await expect(row).toHaveCount(0);
    await win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click();
    await expect(row).toContainText('Placeholder car {plate}');
    expect(app.windows().length).toBe(windows);
  } finally {
    await app.close();
  }
});

test('Timers are on the side; New timer and Edit open a small window, and its page has only its own scoped commands', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await startWindowsStand(app);
    const windows = app.windows().length;
    const panel = await openToolPanel(win, 'timers');
    expect(app.windows().length, 'the tool itself opens no window').toBe(windows);

    const made = await openEditor(
      app,
      panel.getByRole('button', { name: 'New timer', exact: true }),
      'timers',
    );
    expect(await made.title()).toBe('New timer');
    const size = await made.evaluate(() => [innerWidth, innerHeight]);
    expect(size[0]).toBeLessThanOrEqual(440);
    expect(size[1]).toBeLessThanOrEqual(400);
    await expectNoSeriousA11yIssues(made, 'the New timer window', 'main');
    // The small window works only through its own scoped channel, never the operator's engine authority, and
    // never another tool's commands.
    expect(await made.evaluate(() => typeof (globalThis as PageGlobals).drashti.engine.dispatch)).toBe(
      'undefined',
    );
    const refused = await made.evaluate(() =>
      (globalThis as PageGlobals).drashti.tools.command({
        type: 'showMessage',
        message: { id: 'placeholder', text: 'Placeholder refused', shownAt: 0 },
      }),
    );
    expect(refused.ok).toBe(false);
    await made.getByRole('textbox', { name: 'Timer name', exact: true }).fill('Placeholder audience timer');
    await made.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'timers');
    const row = panel.getByTestId('timer-row').filter({ hasText: 'Placeholder audience timer' });
    await row.getByRole('button', { name: 'Start', exact: true }).click();
    await row.getByTestId('timer-show').click();
    await expect
      .poll(() =>
        win.evaluate(async () => {
          const state = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
          return state.timers.some(
            (timer) =>
              timer.name === 'Placeholder audience timer' &&
              timer.startedAt !== null &&
              timer.id === state.layers.timer?.timerId,
          );
        }),
      )
      .toBe(true);

    // The calendar is the operator window's own.
    await panel.getByTestId('open-calendar').click();
    await expect(win.getByTestId('calendar-dialog')).toBeVisible();
    await win.getByRole('button', { name: 'Close the calendar', exact: true }).click();

    const edited = await openEditor(app, row.getByRole('button', { name: 'Edit', exact: true }), 'timers');
    expect(await edited.title()).toBe('Edit timer');
    await expect(edited.getByRole('textbox', { name: 'Timer name', exact: true })).toHaveValue(
      'Placeholder audience timer',
    );
    await edited.getByRole('textbox', { name: 'Timer name', exact: true }).fill('Placeholder renamed timer');
    await edited.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'timers');
    const renamed = panel.getByTestId('timer-row').filter({ hasText: 'Placeholder renamed timer' });
    await expect(renamed).toBeVisible();
    // Closing it never stops the timer.
    await expect
      .poll(() =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.timers.some(
            (timer) => timer.name === 'Placeholder renamed timer' && timer.startedAt !== null,
          ),
        ),
      )
      .toBe(true);
    const gone = await openEditor(app, renamed.getByRole('button', { name: 'Edit', exact: true }), 'timers');
    await gone.getByRole('button', { name: 'Delete', exact: true }).click();
    await editorClosed(app, 'timers');
    await expect(panel.getByTestId('timer-row')).toHaveCount(0);
    expect(app.windows().length).toBe(windows);
  } finally {
    await app.close();
  }
});
