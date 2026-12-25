import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';

// Cold imports must leave each panel's ordinary keyboard controls usable, including the inline timer form.
test('rare panels open, keep the keyboard and close on their first and later visits', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await selectLiveTool(win, 'messages');
    await expect(win.getByText('No messages yet', { exact: true })).toBeVisible();
    const messages = win.getByTestId('group-messages-toggle');
    await messages.focus();
    await messages.press('Enter');
    await expect(messages).toHaveAttribute('aria-expanded', 'false');
    await expect(win.getByTestId('tool-rail-messages')).toBeFocused();
    await selectLiveTool(win, 'messages');
    await expect(win.getByText('No messages yet', { exact: true })).toBeVisible();

    for (let visit = 0; visit < 2; visit++) {
      const opener = win.getByTestId('tool-rail-messages');
      await opener.focus();
      await chooseMenuItem(app, 'report-problem');
      const report = win.getByTestId('report-problem');
      await expect(report.getByRole('button', { name: 'Close Report a Problem', exact: true })).toBeVisible();
      await expect.poll(() => report.evaluate((root) => root.contains(document.activeElement))).toBe(true);
      await win.keyboard.press('Escape');
      await expect(report).toHaveCount(0);
      await expect(opener).toBeFocused();
    }

    await openSection(win, 'stage');
    const opener = win.getByTestId('stage-edit-layout');
    await opener.click();
    const editor = win.getByTestId('stage-layout-editor');
    await expect(editor.getByTestId('stage-layout-new')).toBeVisible();
    await expect.poll(() => editor.evaluate((root) => root.contains(document.activeElement))).toBe(true);
    await win.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.click();
    await expect(editor.getByTestId('stage-layout-new')).toBeVisible();
    await editor.getByRole('button', { name: 'Close stage layouts', exact: true }).click();
    await expect(opener).toBeFocused();
  } finally {
    await app.close();
  }
});

test('a timer opened inside a stage layout takes focus when its form arrives', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await openSection(win, 'stage');
    await win.getByTestId('stage-edit-layout').click();
    const editor = win.getByTestId('stage-layout-editor');
    await editor.getByTestId('stage-layout-new').click();
    await editor.getByTestId('stage-box-kind').selectOption('timer');
    await editor.getByTestId('stage-box-add').click();
    await editor.getByTestId('stage-create-timer').click();
    const form = editor.getByTestId('timer-form');
    const name = form.getByRole('textbox', { name: 'Timer name', exact: true });
    await expect(name).toBeVisible();
    // An immediate assertion: failure is a wrong focus owner, never an elapsed-time Red.
    expect(await name.evaluate((input) => input === document.activeElement)).toBe(true);
    await form.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(form).toHaveCount(0);
    await expect(editor.getByTestId('stage-create-timer')).toBeFocused();
  } finally {
    await app.close();
  }
});
