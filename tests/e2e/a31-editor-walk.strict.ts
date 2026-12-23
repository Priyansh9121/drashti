import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { volunteerDeck } from './editor-decks31';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorWindow,
} from './helpers';

/* The slide editor walked as a volunteer would, and a picture of everything in it. It judges nothing by itself. */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'editor-walk');
mkdirSync(OUT, { recursive: true });
const lines: string[] = [];
const began = Date.now();
const say = (words: string) => {
  const line = `${((Date.now() - began) / 1000).toFixed(1).padStart(6)}s ${words}`;
  lines.push(line);
  console.log(line);
  writeFileSync(join(OUT, 'walk.log'), `${lines.join('\n')}\n`);
};
let n = 0;
const shot = async (page: Page, name: string) => {
  n++;
  const file = `${String(n).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: join(OUT, file), timeout: 15_000 }).catch((e: unknown) => {
    say(`no picture ${file}: ${String(e).slice(0, 120)}`);
  });
};
const step = async (what: string, fn: () => Promise<void>) => {
  const at = Date.now();
  try {
    await fn();
    say(`ok   ${what} (${String(Date.now() - at)} ms)`);
  } catch (e) {
    say(`BAD  ${what}: ${String(e).replace(/\s+/gu, ' ').slice(0, 300)}`);
  }
};
const tab = (editor: Locator, name: string) => editor.getByRole('tab', { name, exact: true });

test('the walk of the editor as it is', async () => {
  test.setTimeout(560_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1', DRASHTI_TEST_APPEARANCE: '' });
  const win: Page = await operatorPage(app);
  await operatorReady(win);
  win.setDefaultTimeout(8000);
  await win.setViewportSize({ width: 1440, height: 900 });
  const { file } = await volunteerDeck(win, 'Placeholder Sunday slides', 10);
  await importAndGetIds(win, [file]);
  await openLibrary(win);
  const row = win.getByTestId('presentation-list').getByRole('button', { name: /^Placeholder Sunday/u });
  await row.click();
  await shot(win, 'operator-edit-slides');
  await row.click({ button: 'right' });
  await shot(win, 'operator-menu');
  await win.keyboard.press('Escape');
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  ed.setDefaultTimeout(8000);
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  await shot(ed, 'first-look');

  const title = editor
    .getByTestId('editor-slide')
    .locator('[data-element]')
    .filter({ hasText: 'everybody to the' });
  await step('one click on the heading, then typing', async () => {
    await title.click();
    await ed.keyboard.type('e');
    await shot(ed, 'one-click-then-typed');
    say(`     the heading reads: ${await title.innerText()}`);
  });
  await step('double click opens the words', async () => {
    await title.dblclick();
    await expect(editor.getByTestId('text-editing')).toBeVisible({ timeout: 4000 });
    await shot(ed, 'typing');
  });
  await step('bigger', async () => {
    await editor.getByTestId('words-grow').click();
    await shot(ed, 'bigger');
  });
  for (const group of ['Insert', 'Arrange', 'Design', 'Motion', 'Slides'])
    await step(`tab ${group} with words chosen`, async () => {
      await tab(editor, group).click();
      await shot(ed, `words-${group.toLowerCase()}`);
    });
  await step('nothing chosen', async () => {
    await ed.getByTestId('editor-canvas').focus();
    await ed.keyboard.press('Escape');
    await tab(editor, 'Words').click();
    await shot(ed, 'none-words');
  });
  for (const group of ['Insert', 'Arrange', 'Design', 'Motion', 'Slides'])
    await step(`tab ${group} with nothing chosen`, async () => {
      await tab(editor, group).click();
      await shot(ed, `none-${group.toLowerCase()}`);
    });
  await step('the panel at the right, to its end', async () => {
    const side = editor.getByTestId('inspector');
    const tall = await side.evaluate((e) => ({ all: e.scrollHeight, seen: e.clientHeight }));
    say(`     the panel is ${String(tall.all)} px tall, ${String(tall.seen)} seen`);
    for (let i = 1; i <= 3; i++) {
      await side.evaluate((e) => {
        e.scrollTop += e.clientHeight - 40;
      });
      await shot(ed, `panel-${String(i)}`);
    }
    await side.evaluate((e) => {
      e.scrollTop = 0;
    });
  });
  const picture = editor.getByTestId('editor-slide').locator('[data-element] img');
  await step('a picture on slide 3', async () => {
    await editor.getByTestId('editor-slide-thumb').nth(2).click();
    await expect(editor.getByTestId('editor-slide')).toContainText('heading 3');
    await picture.first().click({ position: { x: 40, y: 40 }, force: true });
    await tab(editor, 'Insert').click();
    await shot(ed, 'picture-insert');
    await tab(editor, 'Words').click();
    await shot(ed, 'picture-words');
    await tab(editor, 'Arrange').click();
    await shot(ed, 'picture-arrange');
  });
  await step('the menu on a picture', async () => {
    await picture.first().click({ button: 'right', position: { x: 60, y: 60 }, force: true });
    await shot(ed, 'object-menu');
    await ed.keyboard.press('Escape');
  });
  await step('the menu on a slide in the list', async () => {
    await editor.getByTestId('editor-slide-thumb').nth(3).click({ button: 'right' });
    await shot(ed, 'thumb-menu');
  });
  await step('Delete with a slide in the list chosen', async () => {
    await editor.getByTestId('editor-slide-thumb').nth(3).click();
    await ed.keyboard.press('Delete');
    say(`     slides left: ${String(await editor.getByTestId('editor-slide-thumb').count())}`);
  });
  await step('the pictures to choose from', async () => {
    await tab(editor, 'Insert').click();
    await editor.getByTestId('add-media').click();
    await shot(ed, 'picker');
    await ed.keyboard.press('Escape');
  });
  await step('a shape', async () => {
    await editor.getByTestId('add-shape').click();
    await shot(ed, 'shape-menu');
    await ed.getByRole('menuitem', { name: 'Rectangle', exact: true }).click();
    await shot(ed, 'shape');
  });
  await step('a new slide', async () => {
    await tab(editor, 'Slides').click();
    await editor.getByTestId('slide-new').click();
    await shot(ed, 'new-slide');
    const things = await editor.getByTestId('editor-slide').locator('[data-element]').count();
    say(`     on it: ${String(things)} thing(s)`);
  });
  await step('how the slide comes in', async () => {
    await tab(editor, 'Motion').click();
    await editor.getByTestId('motion-transition').click();
    await shot(ed, 'comes-in');
    await ed.keyboard.press('Escape');
  });
  await step('Find', async () => {
    await tab(editor, 'Words').click();
    await editor.getByTestId('words-find').click();
    await shot(ed, 'find');
    await ed.keyboard.press('Escape');
  });
  await step('Effects', async () => {
    await editor.getByTestId('editor-slide-thumb').nth(0).click();
    await title.click();
    await editor.getByTestId('words-effects').click();
    await shot(ed, 'effects');
    await ed.keyboard.press('Escape');
  });
  await step('Translate', async () => {
    await editor.getByRole('button', { name: 'Translate…' }).click();
    await shot(ed, 'translate');
    await ed.keyboard.press('Escape');
  });
  await step('Notes, New timer', async () => {
    await tab(editor, 'Slides').click();
    await editor.getByTestId('slides-notes').click();
    await shot(ed, 'notes');
    await ed.keyboard.press('Escape');
    await editor.getByTestId('slide-new-timer').click();
    await shot(ed, 'new-timer-slide');
    await ed.keyboard.press('Escape');
  });
  await step('Cancel with changes', async () => {
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await shot(ed, 'cancel-asks');
    await ed.getByRole('button', { name: 'Keep editing' }).click();
  });
  for (const [width, height] of [
    [1024, 645],
    [1440, 900],
    [1920, 1080],
  ] as const)
    await step(`${String(width)} wide`, async () => {
      await sizeSlideEditor(app, ed, { width, height });
      await title.click();
      await tab(editor, 'Words').click();
      await shot(ed, `words-${String(width)}`);
      await tab(editor, 'Motion').click();
      await shot(ed, `motion-${String(width)}`);
    });
  await step('Save', async () => {
    await editor.getByTestId('save-slides').click();
    await expect(win.getByTestId('undo-removal')).toBeVisible({ timeout: 15_000 });
    await shot(win, 'operator-after-save');
  });
  await app.close();
});
