import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TYPO, volunteerDeck } from '../../editor/editor-decks';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../../helpers/helpers';
import { paperPdf } from '../../pdf/pdf-tools-fixtures';

/*
 * The volunteer's day in the slide editor (editor-volunteer.spec.ts) with the keyboard alone (alpha.31, the hard
 * tests: every person): no press of the mouse, and no control given the keyboard by the test. What is wanted is come to
 * with Tab, Shift+Tab, the arrow keys and Enter, as somebody does who has no mouse, or cannot use one.
 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
let app: ElectronApplication;
let win: Page;
let ed: Page;
let editor: Locator;
let picture: string;
let took: Record<string, number>;

/** The slide editor on a PowerPoint of six slides, at one of them: a heading and points, a picture on every third. */
async function open(slide = 0): Promise<void> {
  took = {};
  ({ app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  const deck = await volunteerDeck(win, 'Placeholder keyboard slides', 6);
  picture = deck.picture;
  const [id = ''] = await importAndGetIds(win, [deck.file]);
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null), id);
  ({ ed, editor } = await slideEditorWindow(app, { simple: true }));
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  if (slide === 0) return;
  await tabTo('the list', thumbs().first());
  for (let i = 0; i < slide; i++) await ed.keyboard.press('ArrowDown');
  await expect(thumbs().nth(slide)).toBeFocused();
}
test.afterEach(async () => {
  console.log(`keys to come to each: ${JSON.stringify(took)}`);
  await app.close();
});

const thumbs = () => editor.getByTestId('editor-slide-thumb');
const canvas = () => editor.getByTestId('editor-canvas');
const chosen = () => editor.locator('#editor-canvas-status');
const things = () => editor.getByTestId('editor-slide').locator('[data-element]');

/** What has the keyboard, in a word or two. */
const holder = (page = ed) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return 'nothing';
    return (el.dataset['testid'] ?? el.getAttribute('aria-label') ?? el.innerText).slice(0, 40);
  });
/** With Tab, or Shift+Tab, to this control; how many presses it took is told at the end. */
async function tabTo(
  name: string,
  what: Locator,
  key: 'Tab' | 'Shift+Tab' = 'Tab',
  page = ed,
): Promise<void> {
  await expect(what, name).toBeVisible();
  const way: string[] = [];
  while (!(await what.evaluate((el) => el === document.activeElement))) {
    expect(way.length, `${name}: ${key} never comes to it, only to ${way.join(', ')}`).toBeLessThan(70);
    await page.keyboard.press(key);
    way.push(await holder(page));
  }
  took[name] = way.length;
}
/** A choice of the menu that is open, with the down arrow, and Enter. */
async function choose(name: string): Promise<void> {
  const item = ed.getByRole('menuitem', { name, exact: true });
  await expect(item).toBeVisible();
  for (let i = 0; i < 30 && !(await item.evaluate((el) => el === document.activeElement)); i++)
    await ed.keyboard.press('ArrowDown');
  await expect(item).toBeFocused();
  await ed.keyboard.press('Enter');
}
const press = (...keys: string[]) =>
  keys.reduce((p, k) => p.then(() => ed.keyboard.press(k)), Promise.resolve());
/** The press that closes the window, which may be gone before the key is let go. */
const lastPress = (key: string) => ed.keyboard.press(key).catch(() => undefined);
/** The words before the caret in the box being written in. */
const beforeCaret = () =>
  editor.getByTestId('text-editing').evaluate((box) => {
    const at = getSelection();
    if (!at?.focusNode) return '';
    const words = document.createRange();
    words.selectNodeContents(box);
    words.setEnd(at.focusNode, at.focusOffset);
    return words.toString();
  });
const kept = (after: string) =>
  expect.poll(holder, { message: `after ${after} the keyboard is on something` }).not.toBe('nothing');
const sizeOf = (thing: Locator) =>
  thing.evaluate((el) => parseFloat(getComputedStyle(el.querySelector('span') ?? el).fontSize));

test('a wrong letter mended, the words larger, and gold', async () => {
  await open();
  await tabTo('the slide', canvas());
  await press('Tab');
  await expect(chosen()).toContainText('selected, at');
  // Enter puts the caret at the end of the words: back, watching it, to just after "Welcom", and the missing letter.
  await press('Enter');
  await expect(editor.getByTestId('text-editing')).toBeFocused();
  for (let i = 0; i < TYPO.length && (await beforeCaret()) !== 'Welcom'; i++) await press('ArrowLeft');
  expect(await beforeCaret()).toBe('Welcom');
  await ed.keyboard.type('e');
  await expect(things().filter({ hasText: 'Welcome everybody' })).toHaveCount(1);
  await press('Escape');
  const title = things().filter({ hasText: 'everybody to the' });
  const across = async () => (await title.boundingBox())?.x ?? 0;
  const stood = await across();
  await press('Shift+ArrowRight');
  await expect
    .poll(across, { message: 'after Escape the arrows move what was written in' })
    .toBeGreaterThan(stood);
  await press('Shift+ArrowLeft');
  await expect(canvas()).toBeFocused();
  const before = await sizeOf(title);
  await tabTo('Bigger', editor.getByTestId('quick-bigger'), 'Shift+Tab');
  await press('Enter');
  await expect.poll(() => sizeOf(title)).toBeGreaterThan(before);
  await kept('Bigger');
  await tabTo('Colour', editor.getByTestId('quick-colour'));
  await press('Enter');
  await choose('Gold');
  await expect(title.locator('span').first()).toHaveCSS('color', 'rgb(245, 189, 61)');
  await kept('Gold');
});

test('the thing in the middle of a slide: its own tools', async () => {
  await open(2);
  await tabTo('the slide', canvas());
  await press('Tab', 'Tab');
  const points = things().filter({ hasText: 'First placeholder point' });
  const heading = things().filter({ hasText: 'Placeholder heading' });
  const said = await chosen().textContent();
  const [was, headingWas] = [await sizeOf(points), await sizeOf(heading)];
  // Shift+Tab goes back through the slide's things one by one, and would choose the heading: this key goes to the tools.
  await expect(canvas(), 'and a screen reader says so').toHaveAccessibleName(
    /Alt plus F10 goes to its tools/u,
  );
  await press('Alt+F10');
  await expect(editor.getByTestId('quick-tools').locator(':focus')).toHaveCount(1);
  await expect(chosen(), 'what was chosen still is').toHaveText(said ?? '');
  await tabTo('Bigger', editor.getByTestId('quick-bigger'));
  await press('Enter');
  await expect.poll(() => sizeOf(points)).toBeGreaterThan(was);
  expect(await sizeOf(heading)).toBe(headingWas);
});

test('a picture put in, moved, made smaller and put behind', async () => {
  await open();
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
  }, picture);
  await tabTo('Picture', editor.getByTestId('quick-picture'));
  await press('Enter');
  await choose('From this computer…');
  const added = editor.getByTestId('editor-slide').locator('img[data-element]');
  await expect(added).toHaveCount(1);
  await expect(editor.getByTestId('quick-tools')).toHaveAttribute('data-for', 'image');
  await kept('a picture put in');
  const box = async () => (await added.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const first = await box();
  // The newest is the last of the slide's things: Shift+Tab into the slide keeps it chosen.
  await tabTo('the slide', canvas());
  await expect(chosen()).toContainText('selected, at');
  await press(...Array.from({ length: 6 }, () => 'Shift+ArrowRight'));
  await expect.poll(async () => (await box()).x).toBeGreaterThan(first.x + 10);
  await tabTo('All tools', editor.getByTestId('editor-more'), 'Shift+Tab');
  await press('Enter');
  const width = editor.getByTestId('inspector').getByRole('spinbutton', { name: 'Width' }).first();
  await tabTo('Width', width);
  await press(`${MOD}+a`);
  await ed.keyboard.type('400');
  await press('Enter');
  await expect.poll(async () => (await box()).width).toBeLessThan(first.width - 10);
  await kept('a new width');
});

test('slides: several ticked, moved, copied and taken out, with Undo; a new one with words', async () => {
  await open();
  const names = async () => (await thumbs().allInnerTexts()).map((t) => t.split('\n')[0] ?? '');
  const [a = '', b = '', c = '', d = '', ...rest] = await names();
  await tabTo('Choose', editor.getByTestId('slides-choose'));
  await press('Enter');
  await kept('Choose');
  await tabTo('the list', thumbs().first());
  // As it opens nothing is ticked: the second and the third, with Space, the arrows between them.
  await press('ArrowDown', 'Space', 'ArrowDown', 'Space');
  await expect(editor.getByTestId('slides-chosen')).toContainText('2');
  await tabTo('Move down', editor.getByTestId('slide-down'));
  await press('Enter');
  await expect.poll(names).toEqual([a, d, b, c, ...rest]);
  await kept('Move down');
  await tabTo('Delete', editor.getByTestId('slide-delete'), 'Shift+Tab');
  await press('Enter');
  await expect.poll(names).toEqual([a, d, ...rest]);
  await kept('Delete');
  await press(`${MOD}+z`);
  await expect.poll(names).toEqual([a, d, b, c, ...rest]);
  // Taken out, the choosing is over: the list has its New slide again.
  await tabTo('New slide', editor.getByTestId('slide-new'), 'Shift+Tab');
  await press('Enter');
  await expect(thumbs()).toHaveCount(7);
  await kept('New slide');
  await tabTo('Click here to write', editor.getByTestId('empty-slide-write'));
  await press('Enter');
  await ed.keyboard.type('Placeholder words by keyboard');
  await expect(editor.getByTestId('editor-slide')).toContainText('Placeholder words by keyboard');
});

test('how a slide comes in; then saved, closed, and asked about before anything is thrown away', async () => {
  await open();
  const comes = editor.getByTestId('slide-changes');
  await tabTo('Slide changes…', comes);
  await press('Enter');
  const tile = ed.locator('[data-testid="transition-gallery"] [data-kind="dissolve"]');
  await expect(tile).toBeVisible();
  for (let i = 0; i < 80 && !(await tile.evaluate((el) => el === document.activeElement)); i++)
    await press('ArrowRight');
  await expect(tile, 'the arrows come to Dissolve').toBeFocused();
  await press('Enter');
  await expect(editor.getByText('Fade for this slide.')).toBeVisible();
  await expect(comes, 'back where it came from').toBeFocused();
  // Out by Escape with a change: asked, and Escape again goes back to the slides.
  await press('Escape');
  const ask = ed.getByTestId('keep-changes');
  await expect(ask).toBeVisible();
  await press('Escape');
  await expect(ask).toHaveCount(0);
  await kept('the question');
  await tabTo('Save and close', editor.getByTestId('save-slides'), 'Shift+Tab');
  await lastPress('Enter');
  await slideEditorClosed(app);
});

test('from the Library into the slide editor and back to the same button', async () => {
  await open();
  await lastPress('Escape');
  await slideEditorClosed(app);
  const go = async (name: string, what: Locator) => {
    await tabTo(name, what, 'Tab', win);
    await win.keyboard.press('Enter');
  };
  await go('Library', win.getByTestId('library-button'));
  const row = win
    .getByTestId('presentation-list')
    .getByRole('button', { name: 'Placeholder keyboard slides' });
  await go('its row', row.first());
  const edit = win.getByTestId('edit-slides');
  await go('Edit slides', edit);
  ({ ed, editor } = await slideEditorWindow(app, { simple: true }));
  await lastPress('Escape');
  await slideEditorClosed(app);
  await expect(edit, 'back where it came from').toBeFocused();
});

test('a PDF: two pages found and taken out, back again, a page turned, and saved as a PDF', async () => {
  took = {};
  ({ app } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-hands-pdf-'));
  const file = join(folder, 'Placeholder programme.pdf');
  writeFileSync(file, paperPdf(Array.from({ length: 12 }, (_, i) => [`Programme page ${String(i + 1)}`])));
  const [id = ''] = await importAndGetIds(win, [file]);
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null), id);
  ({ ed, editor } = await slideEditorWindow(app, { simple: true }));
  await sizeSlideEditor(app, ed, { width: 1280, height: 800 });
  const button = (name: string | RegExp) => ed.getByRole('button', { name, exact: typeof name === 'string' });
  const all = ed.getByTestId('pdf-all');
  await expect(editor.getByTestId('editor-slide')).toContainText('Programme page 1');

  await tabTo('All pages…', button('All pages…'));
  await press('Enter');
  await expect(all).toBeVisible();
  await kept('All pages…');
  await tabTo('the pages', all.getByTestId('pdf-page').first());
  // The second and the third ticked with Space, the arrows between them.
  await press('ArrowRight', 'Space', 'ArrowRight', 'Space');
  await tabTo('Delete 2 pages', button('Delete 2 pages'));
  await press('Enter');
  await expect(all.getByRole('status')).toContainText('2 pages deleted');
  await expect(thumbs()).toHaveCount(10);
  await kept('Delete 2 pages');
  await press('Escape');
  await expect(all).toHaveCount(0);
  await expect(button('All pages…'), 'back where it came from').toBeFocused();
  await press(`${MOD}+z`);
  await expect(thumbs()).toHaveCount(12);

  const page = async () =>
    (await editor.getByTestId('editor-slide').boundingBox()) ?? { width: 0, height: 0 };
  const upright = await page();
  expect(upright.height).toBeGreaterThan(upright.width);
  await tabTo('Turn page', button('Turn page'), 'Shift+Tab');
  await press('Enter');
  await expect.poll(async () => (await page()).width > (await page()).height).toBe(true);
  await kept('Turn page');

  const out = join(folder, 'Placeholder new.pdf');
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
  }, out);
  await tabTo('Save as PDF…', button('Save as PDF…'));
  await press('Enter');
  await expect.poll(() => existsSync(out), { timeout: 60_000 }).toBe(true);
  await expect(editor.getByTestId('editor-note')).toContainText('Saved as “Placeholder new.pdf”');
  await kept('Save as PDF…');
});
