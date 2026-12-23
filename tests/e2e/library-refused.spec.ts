import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEditor } from './deck-edit-fixtures';
import {
  importAndGetIds,
  launchApp,
  onEditorSlide,
  operatorPage,
  operatorReady,
  slideEditorClosed,
} from './helpers';

/*
 * alpha.31, sudden death: the library held by another program (a backup, a virus check) in the middle of a sabha. A save
 * says so in words and can be tried again: the slide editor stood at "Saving…" for ever, and nothing said why.
 */
test('slides saved while another program holds the library: the editor says why, keeps the change, and saves it when asked again', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-refused-')), 'Placeholder Refused Kirtan.txt');
  writeFileSync(file, 'Placeholder line one\n\nPlaceholder line two\n');
  await importAndGetIds(win, [file]);
  const { ed, editor } = await openEditor(app, win, 'Placeholder Refused Kirtan');
  const elements = editor.getByTestId('editor-slide').locator('[data-element]');
  await expect(elements).toHaveCount(1);
  const middle = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(middle.x, middle.y);
  await expect(editor.getByTestId('editor-status')).toContainText('Text box');
  await ed.keyboard.press('Delete');
  await expect(elements).toHaveCount(0);

  const other = new Database(join(userData, 'drashti.sqlite'));
  const why = 'Not saved: another program is using the library file.';
  try {
    other.exec('BEGIN IMMEDIATE');
    await editor.getByTestId('save-slides').click();
    await expect(editor.getByText(why), 'the editor says why').toBeVisible({ timeout: 15_000 });
    await expect(win.getByText(why), 'and the operator window, once').toHaveCount(1);
    await expect(editor.getByTestId('save-slides'), 'Save can be pressed again').toBeEnabled();
    await expect(elements, 'the change is still there').toHaveCount(0);
  } finally {
    if (other.inTransaction) other.exec('ROLLBACK');
    other.close();
  }
  await editor.getByTestId('save-slides').click();
  await slideEditorClosed(app);
  await expect(win.getByTestId('undo-removal')).toContainText(
    'Edited the slides of “Placeholder Refused Kirtan”',
  );
  await app.close();
});
