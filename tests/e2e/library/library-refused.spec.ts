import { expect, type Page, test } from '@playwright/test';
import Database from 'better-sqlite3';
import type { BrowserWindow } from 'electron';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEditor } from '../decks/deck-edit-fixtures';
import {
  importAndGetIds,
  launchApp,
  onEditorSlide,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slideEditorClosed,
} from '../helpers/helpers';

/*
 * alpha.31, sudden death: the library held by another program (a backup, a virus check) in the middle of a sabha. A save
 * says so in words and can be tried again: the slide editor stood at "Saving…" for ever, and nothing said why.
 */
const messages = (win: Page): Promise<string[]> =>
  win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.messages.list()).map((message) => message.name),
  );

test('while another program holds the library the show goes on, and what was changed meanwhile is saved by itself, in order', async () => {
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-held-')), 'Placeholder Held Kirtan.txt');
  writeFileSync(file, 'Placeholder line one\n\nPlaceholder line two\n');
  const [presentationId = ''] = await importAndGetIds(win, [file]);
  const live = (slideIndex: number) =>
    win.evaluate(
      async ({ presentationId, slideIndex }) => {
        const from = performance.now();
        const { ok } = await (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex,
        });
        return { ok, ms: performance.now() - from };
      },
      { presentationId, slideIndex },
    );
  expect((await live(0)).ok).toBe(true);
  const other = new Database(join(userData, 'drashti.sqlite'));
  const names = ['One', 'Two', 'Three'].map((n) => `Placeholder ${n}`);
  try {
    other.exec('BEGIN IMMEDIATE');
    const saves = win.evaluate(
      (names) =>
        Promise.all(
          names.map((name) =>
            (globalThis as PageGlobals).drashti.messages.create({
              name,
              template: 'Placeholder',
              fields: {},
            }),
          ),
        ),
      names,
    );
    const next = await live(1);
    expect(next.ok).toBe(true);
    expect(next.ms, 'the slide waited for the library').toBeLessThan(1500);
    other.exec('ROLLBACK');
    expect((await saves).map((r) => r.ok)).toEqual([true, true, true]);
  } finally {
    if (other.inTransaction) other.exec('ROLLBACK');
    other.close();
  }
  const kept = await messages(win);
  expect(kept.filter((name) => names.includes(name))).toEqual(names);
  await app.close();
});

for (const [how, again] of [
  ['Quit', 'saved, it quits'],
  ['The window’s X', 'refused once more, it quits all the same'],
] as const)
  test(`${how} waits for a change that waits for the library, and Drashti stays open, saying so, when it cannot be saved; asked again, the next change ${again}`, async () => {
    test.setTimeout(120_000);
    const { app, userData } = await launchApp();
    const win = await operatorPage(app);
    await operatorReady(win);
    const operator = await app.browserWindow(win);
    const other = new Database(join(userData, 'drashti.sqlite'));
    /** A message made while another program holds the library, then the quit asked for. */
    const saveAndQuit = async (name: string) => {
      other.exec('BEGIN IMMEDIATE');
      await win.evaluate((name) => {
        const { messages } = (globalThis as PageGlobals).drashti;
        void messages.create({ name, template: 'Placeholder', fields: {} });
      }, name);
      if (how === 'Quit')
        await app.evaluate(({ app }) => {
          app.quit();
        });
      else
        await operator.evaluate((window: BrowserWindow) => {
          window.close();
        });
      await expect(win.getByTestId('task-progress')).toContainText('Saving…');
    };
    let closed = false;
    app.on('close', () => {
      closed = true;
    });
    try {
      await saveAndQuit('Placeholder Lost');
      await expect(win.getByText('Not saved: another program is using the library file.')).toBeVisible({
        timeout: 15_000,
      });
      await expect(win.getByTestId('task-progress')).toHaveCount(0);
      other.exec('ROLLBACK');
      expect(await messages(win), 'open, with nothing half saved').not.toContain('Placeholder Lost');
      expect(closed).toBe(false);
      await saveAndQuit('Placeholder Next');
      const saved = how === 'Quit';
      if (saved) other.exec('ROLLBACK');
      await expect.poll(() => closed, { timeout: 30_000 }).toBe(true);
      if (!saved) other.exec('ROLLBACK');
      const names = other.prepare("SELECT name FROM messages WHERE name LIKE 'Placeholder %'").pluck().all();
      expect(names.includes('Placeholder Next')).toBe(saved);
    } finally {
      if (other.inTransaction) other.exec('ROLLBACK');
      other.close();
    }
  });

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
