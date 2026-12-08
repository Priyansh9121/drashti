import { expect, test } from '@playwright/test';
import { manualChapter } from '../../src/shared/manual';
import { openToolWindow } from './tool-window';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

test('Messages and Timers open independent reusable windows sharing the show and saved controls', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const messages = await openToolWindow(app, win, 'messages');
    const help = messages.getByRole('button', { name: 'Help', exact: true });
    if ((await help.getAttribute('aria-pressed')) !== 'true') await help.click();
    await messages.getByTestId('what-is-this-messages').click();
    const card = messages.getByTestId('what-is-this');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Open the manual', exact: true }).click();
    const manual = messages.getByTestId('manual');
    await expect(manual).toBeVisible();
    await expect(manual.getByRole('heading', { level: 1 })).toHaveText(manualChapter('messages').title);
    await expect(manual.getByRole('button', { name: 'Save as PDF…', exact: true })).toHaveCount(0);
    await messages.keyboard.press('Escape');
    await expect(messages.getByTestId('manual')).toHaveCount(0);
    await help.click();
    await expect(messages.getByTestId('what-is-this-messages')).toHaveCount(0);
    await messages.getByRole('button', { name: 'New message', exact: true }).click();
    await messages.getByRole('textbox', { name: 'Message name', exact: true }).fill('Placeholder notice');
    await messages.getByRole('textbox', { name: 'Message words', exact: true }).fill('Placeholder welcome');
    await messages.getByTestId('message-form').getByRole('button', { name: 'Save', exact: true }).click();
    const message = messages.getByTestId('message-row').filter({ hasText: 'Placeholder notice' });
    await message.getByRole('button', { name: 'Show', exact: true }).click();
    await expect
      .poll(() =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.messages.map(
            (item) => item.text,
          ),
        ),
      )
      .toContain('Placeholder welcome');
    await message.getByTestId('message-pin').click();
    await expect
      .poll(() =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.quickBar.view()).some(
            (pin) => pin.kind === 'message' && pin.label === 'Placeholder notice',
          ),
        ),
      )
      .toBe(true);
    const timers = await openToolWindow(app, win, 'timers');
    const wrongTool = await timers.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const template = (await d.messages.list()).find((item) => item.name === 'Placeholder notice');
      if (!template) throw new Error('No saved message');
      return d.tools.pinMessage(template.id, false);
    });
    expect(wrongTool.ok).toBe(false);
    expect(await messages.evaluate(() => (globalThis as PageGlobals).drashti.tools.calendar())).toBe(false);

    await timers.getByRole('button', { name: 'New timer', exact: true }).click();
    await timers.getByRole('textbox', { name: 'Timer name', exact: true }).fill('Placeholder audience timer');
    await timers.getByTestId('timer-form').getByRole('button', { name: 'Save', exact: true }).click();
    const timer = timers.getByTestId('timer-row').filter({ hasText: 'Placeholder audience timer' });
    await timer.getByRole('button', { name: 'Start', exact: true }).click();
    await timer.getByTestId('timer-show').click();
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
    await timers.getByTestId('open-calendar').click();
    await expect(win.getByTestId('calendar-dialog')).toBeVisible();
    await win.getByRole('button', { name: 'Close the calendar', exact: true }).click();
    const count = app.windows().length;
    await win.getByTestId('tool-rail-messages').click();
    await expect.poll(() => app.windows().length).toBe(count);
    await expect(message).toBeVisible();
    const text = await messages.getByTestId('message-row').allTextContents();
    await messages.close();
    const reopened = await openToolWindow(app, win, 'messages');
    await expect(reopened.getByTestId('message-row')).toContainText('Placeholder notice');
    expect(await reopened.getByTestId('message-row').allTextContents()).toEqual(text);
    await timers.close();
    await expect
      .poll(() =>
        win.evaluate(async () => {
          const state = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
          return {
            message: state.layers.messages.some((item) => item.text === 'Placeholder welcome'),
            timer: state.timers.some(
              (timer) => timer.name === 'Placeholder audience timer' && timer.startedAt !== null,
            ),
          };
        }),
      )
      .toEqual({ message: true, timer: true });
    const reopenedHelp = reopened.getByTestId('help-toggle');
    if ((await reopenedHelp.getAttribute('aria-pressed')) !== 'true') await reopenedHelp.click();
    await reopened.getByTestId('what-is-this-messages').click();
    await expect(
      reopened.getByTestId('what-is-this').getByRole('button', { name: 'Got it', exact: true }),
    ).toBeFocused();
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'))).toMatchObject(
      { ok: true },
    );
    await expect(reopened.getByTestId('what-is-this')).toHaveCount(0);
    await expect(reopened.getByTestId('what-is-this-messages')).toHaveCount(0);
    await expect(reopenedHelp).toBeFocused();
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'))).toMatchObject({
      ok: true,
    });
    await expect(reopened.getByTestId('what-is-this-messages')).toHaveAttribute('aria-expanded', 'false');
    await expect(reopened.getByTestId('what-is-this')).toHaveCount(0);
    // Tool windows have a separately scoped command path, not the operator’s engine authority.
    expect(await reopened.evaluate(() => typeof (globalThis as PageGlobals).drashti.engine.dispatch)).toBe(
      'undefined',
    );
  } finally {
    await app.close();
  }
});
