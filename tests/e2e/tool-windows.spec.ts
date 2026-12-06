import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

async function openTool(app: ElectronApplication, win: Page, kind: 'messages' | 'timers'): Promise<Page> {
  const opened = app.waitForEvent('window');
  await win.getByTestId(`tool-rail-${kind}`).click();
  const page = await opened;
  await page.waitForURL(/tools\.html/);
  await expect(
    page.getByRole('main', { name: kind === 'messages' ? 'Messages window' : 'Timers window' }),
  ).toBeVisible();
  return page;
}

test('Messages and Timers open independent reusable windows sharing the show and saved controls', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const messages = await openTool(app, win, 'messages');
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
    const timers = await openTool(app, win, 'timers');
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
    const count = app.windows().length;
    await win.getByTestId('tool-rail-messages').click();
    await expect.poll(() => app.windows().length).toBe(count);
    await expect(message).toBeVisible();
    const text = await messages.getByTestId('message-row').allTextContents();
    await messages.close();
    const reopened = await openTool(app, win, 'messages');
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
    // Tool windows have a separately scoped command path, not the operator’s engine authority.
    expect(await reopened.evaluate(() => typeof (globalThis as PageGlobals).drashti.engine.dispatch)).toBe(
      'undefined',
    );
  } finally {
    await app.close();
  }
});
