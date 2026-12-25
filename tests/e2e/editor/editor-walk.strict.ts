import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { volunteerDeck } from './editor-decks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  sizeSlideEditor,
  slideEditorWindow,
} from '../helpers/helpers';

/* The slide editor walked as a volunteer would, and a picture of everything in it, to be looked at. It judges nothing. */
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

test('the slide editor, a picture of everything in it', async () => {
  test.setTimeout(560_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  const win: Page = await operatorPage(app);
  await operatorReady(win);
  win.setDefaultTimeout(8000);
  const { file, picture } = await volunteerDeck(win, 'Placeholder Sunday slides', 10);
  await importAndGetIds(win, [file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder Sunday/u })
    .click();
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app, { simple: true });
  ed.setDefaultTimeout(8000);
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  await shot(ed, 'first-look');
  if (process.env['A31_LOOKS']) {
    // The layout alone, in the colours it was started in.
    for (const [width, height] of [
      [1440, 900],
      [1024, 645],
    ] as const) {
      await sizeSlideEditor(app, ed, { width, height });
      await editor.getByTestId('editor-slide-thumb').nth(2).click();
      await shot(ed, `slide-${String(width)}`);
      await editor
        .getByTestId('editor-slide')
        .locator('[data-element]')
        .filter({ hasText: 'heading 3' })
        .click();
      await shot(ed, `words-${String(width)}`);
      await editor.getByTestId('editor-slide').locator('img[data-element]').click();
      await shot(ed, `picture-${String(width)}`);
      await editor.getByTestId('quick-add').click();
      await expect(ed.getByRole('menuitem', { name: 'Words' })).toBeVisible();
      await letTimePass(ed, 400, 'the menu has come');
      await shot(ed, `add-${String(width)}`);
      await ed.keyboard.press('Escape');
      await editor.getByTestId('editor-more').click();
      await shot(ed, `all-${String(width)}`);
      await editor.getByTestId('editor-more').click();
    }
    await app.close();
    return;
  }
  const slide = editor.getByTestId('editor-slide');
  const thumbs = editor.getByTestId('editor-slide-thumb');
  const title = slide.locator('[data-element]').filter({ hasText: 'everybody to the' });
  const free = async () => {
    await editor.getByTestId('editor-canvas').focus();
    if ((await editor.locator('[data-testid^="handle-"]').count()) > 0) await ed.keyboard.press('Escape');
  };
  /** Press it, and a picture of what comes. */
  const press = (id: string, name = id) =>
    step(name, async () => {
      await editor.getByTestId(id).click();
      await shot(ed, name);
    });
  await step('words chosen', async () => {
    await title.click();
    await shot(ed, 'words');
  });
  await press('quick-colour', 'colours');
  await ed.keyboard.press('Escape');
  await press('quick-bigger', 'bigger');
  await step('typing', async () => {
    await title.click();
    await expect(editor.getByTestId('text-editing')).toBeVisible();
    await shot(ed, 'typing');
    await ed.keyboard.press('Escape');
    await ed.keyboard.press('Escape');
  });
  await press('quick-picture', 'add-picture');
  await step('a picture from this computer', async () => {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, picture);
    await ed.getByRole('menuitem', { name: 'From this computer…' }).click();
    await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'image');
    await shot(ed, 'picture');
  });
  await press('quick-fill', 'picture-fills');
  await press('quick-crop', 'crop');
  await ed.keyboard.press('Escape');
  await step('everything chosen', async () => {
    await editor.getByTestId('editor-canvas').focus();
    await ed.keyboard.press('ControlOrMeta+a');
    await shot(ed, 'several');
    await free();
  });
  await press('quick-background', 'background');
  await ed.keyboard.press('Escape');
  await step('a shape', async () => {
    await thumbs.nth(1).click();
    await editor.getByTestId('add-shape').click();
    await shot(ed, 'shapes');
    await ed.getByRole('menuitem', { name: 'Rectangle', exact: true }).click();
    await shot(ed, 'shape');
  });
  await step('a slide taken out', async () => {
    await thumbs.nth(3).click();
    await ed.keyboard.press('Delete');
    await expect(thumbs).toHaveCount(9);
    await shot(ed, 'slide-out');
  });
  await step('slides chosen', async () => {
    await editor.getByTestId('slides-choose').click();
    await thumbs.nth(4).click();
    await shot(ed, 'choosing');
    await editor.getByTestId('slides-choose').click();
    await thumbs.nth(3).click({ button: 'right' });
    await shot(ed, 'slide-menu');
    await ed.keyboard.press('Escape');
  });
  await press('slide-new', 'new-slide');
  await press('empty-slide-write', 'write-here');
  await step('words on it', async () => {
    await ed.keyboard.type('Placeholder words of my own');
    await ed.keyboard.press('Escape');
    await shot(ed, 'new-words');
    await free();
  });
  await press('slide-changes', 'comes-in');
  await ed.keyboard.press('Escape');
  await press('editor-more', 'all-tools');
  for (const name of ['Words', 'Insert', 'Arrange', 'Design', 'Motion', 'Slides'])
    await step(`all tools, ${name}`, async () => {
      await thumbs.nth(0).click();
      await title.click();
      await editor.getByRole('tab', { name, exact: true }).click();
      await shot(ed, `all-${name.toLowerCase()}`);
    });
  await step('the settings at the right, to their end', async () => {
    await thumbs.nth(0).click();
    const side = editor.getByTestId('inspector');
    const tall = await side.evaluate((e) => ({ all: e.scrollHeight, seen: e.clientHeight }));
    say(`     they are ${String(tall.all)} px tall, ${String(tall.seen)} seen`);
    await shot(ed, 'settings');
    await side.evaluate((e) => {
      e.scrollTop += e.clientHeight - 40;
    });
    await shot(ed, 'settings-further');
  });
  // The few tools again, for what follows.
  await editor.getByTestId('editor-more').click();
  await step('closing with changes', async () => {
    await editor.getByTestId('editor-close').click();
    await shot(ed, 'close-asks');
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
      await shot(ed, `words-${String(width)}`);
      await free();
      await shot(ed, `none-${String(width)}`);
      await editor.getByTestId('editor-more').click();
      await title.click();
      await shot(ed, `all-${String(width)}`);
      await free();
      await editor.getByTestId('editor-more').click();
    });
  await step('save', async () => {
    await editor.getByTestId('save-slides').click();
    await expect(win.getByTestId('undo-removal')).toBeVisible({ timeout: 15_000 });
    await shot(win, 'operator-after-save');
  });
  await app.close();
});
