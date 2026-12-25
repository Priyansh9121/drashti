import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slideEditorWindow,
  windowShowing,
} from '../../helpers/helpers';

/*
 * The keyboard is never lost in the windows beside the operator's either (alpha.31, the hard tests: every person). A
 * button that goes, or is switched off, by its own press left the keyboard on nothing: the next Tab began again at the
 * window's top. The slide editor and the Lower Thirds studio; Picture in Picture's window is left out on purpose, for
 * with the keyboard on nothing there its keys run the show (operator/keys/handed-keys.ts).
 */
let app: ElectronApplication;
test.afterEach(async () => {
  await app.close();
});

/** The part of the window the keyboard is in, by its name or its kind; "nowhere" when no key would reach it. */
const part = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at || at === document.body || at.matches(':disabled')) return 'nowhere';
    const place = at.closest('[role="group"], [role="dialog"], nav, header, footer, main, aside, section');
    return place ? (place.getAttribute('aria-label') ?? place.tagName.toLowerCase()) : 'no part';
  });
/** Pressed by the keyboard, and what it did is seen; then the keyboard is still in a part of that name. */
async function press(page: Page, button: Locator, done: () => Promise<void>, stays: RegExp): Promise<void> {
  await button.focus();
  await page.keyboard.press('Enter');
  await done();
  await expect.poll(() => part(page)).toMatch(stays);
}

/** The slide editor, on a presentation of two slides. */
async function openEditor(): Promise<void> {
  ({ app } = await launchApp());
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-kept-')), 'Placeholder kept.txt');
  writeFileSync(file, '[Verse]\nPlaceholder one\n\nPlaceholder two\n');
  const [id = ''] = await importAndGetIds(win, [file]);
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null), id);
}

test('the slide editor: the last Undo and the last Redo', async () => {
  await openEditor();
  const { ed, editor } = await slideEditorWindow(app);
  const undo = editor.getByRole('button', { name: 'Undo', exact: true });
  const redo = editor.getByRole('button', { name: 'Redo', exact: true });
  await editor.getByTestId('slide-notes').fill('Placeholder note');
  await press(ed, undo, () => expect(undo).toBeDisabled(), /^header$/u);
  await press(ed, redo, () => expect(redo).toBeDisabled(), /^header$/u);
});

test('the slide editor: the row of tools changes under the keyboard, and the list’s own buttons come to their end', async () => {
  await openEditor();
  // As it opens: the few tools used most.
  const ed = await windowShowing(app, (p) => p.url().includes('slide-editor.html'), 'the slide editor');
  const editor = ed.getByTestId('slide-editor');
  const tools = editor.getByTestId('quick-tools');
  // A shape by its menu: the row is the shape's own now.
  await tools.getByTestId('add-shape').focus();
  await ed.keyboard.press('Enter');
  await ed.keyboard.press('Enter');
  await expect(tools).toHaveAttribute('data-for', 'shape');
  await expect.poll(() => part(ed)).toBe('What is chosen');
  await press(
    ed,
    tools.getByTestId('quick-delete'),
    () => expect(tools).toHaveAttribute('data-for', 'slide'),
    /^Put on this slide$/u,
  );
  const list = /^What to do with this slide$/u;
  const down = editor.getByTestId('slide-down');
  await press(ed, down, () => expect(down).toBeDisabled(), list);
  const away = editor.getByTestId('slide-delete');
  await press(ed, away, () => expect(away).toBeDisabled(), list);
  const save = editor.getByTestId('save-stay');
  await press(ed, save, () => expect(save).toBeDisabled(), /^header$/u);
});

test('the Lower Thirds studio: Save, Delete and its Undo', async () => {
  ({ app } = await launchApp());
  const win = await operatorPage(app);
  await operatorReady(win);
  await openSection(win, 'lower-thirds');
  await win.getByTestId('lower-third-studio').click();
  const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
  await expect(studio.getByTestId('lt-studio')).toBeVisible({ timeout: 30_000 });
  await studio.getByTestId('studio-new').click();
  await studio.getByTestId('lower-third-line').first().fill('Placeholder name');
  const save = studio.getByTestId('lower-third-save');
  await press(studio, save, () => expect(save).toBeDisabled(), /^footer$/u);
  await studio.getByTestId('studio-delete').focus();
  await studio.keyboard.press('Enter');
  const undo = studio.getByTestId('studio-undo');
  await expect(undo).toBeVisible();
  await expect.poll(() => part(studio)).not.toBe('nowhere');
  await press(studio, undo, () => expect(undo).toHaveCount(0), /^footer$/u);
});
