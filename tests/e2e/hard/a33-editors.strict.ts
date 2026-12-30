import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * alpha.33: what is written while an answer is on its way. A save waits while files come in: seconds on an old computer
 * with a full stick. Here its answer is held back as long as the test likes, and the volunteer goes on meanwhile: words
 * typed, a box dragged, a stage box added. Nothing of it may go. And a whole book pasted into one slide's words by
 * mistake: the window lives, and one Undo takes it out. Placeholder words only.
 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-editors-'));

/** Keep the next request on this channel waiting until the answer's `release`. It is counted on `heard`. */
async function holdNext(app: ElectronApplication, channel: string) {
  const control = await app.evaluateHandle(({ ipcMain }, name) => {
    type Handler = (...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })._invokeHandlers;
    const run = handlers?.get(name);
    if (!handlers || !run) throw new Error(`No handler to hold back for ${name}`);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const state = { heard: false, release };
    handlers.set(name, async (...args) => {
      handlers.set(name, run);
      state.heard = true;
      await held;
      return run(...args);
    });
    return state;
  }, channel);
  return {
    heard: () =>
      expect.poll(() => control.evaluate((c) => c.heard), { message: `${channel} asked` }).toBe(true),
    release: () => control.evaluate((c) => c.release()),
  };
}

/** Each slide's words and the ids of its boxes, as the library has them. */
const held = (win: Page, id: string) =>
  win.evaluate(async (pid) => {
    const read = await (globalThis as PageGlobals).drashti.library.slidesForEdit(pid);
    if (!read.ok) throw new Error(read.message);
    return read.doc.groups.flatMap((g) =>
      g.slides.map((s) => ({
        words: s.elements.map((el) => (el.kind === 'text' ? el.text : '')).join('|'),
        ids: s.elements.map((el) => el.id),
      })),
    );
  }, id);

async function start(name: string, slides: number) {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(dir, `${name}.txt`);
  const lines = Array.from({ length: slides }, (_, i) => `Placeholder ${String(i + 1)}`);
  writeFileSync(file, `[Verse]\n${lines.join('\n\n')}\n`);
  const [id = ''] = await importAndGetIds(win, [file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: new RegExp(`^${name}`, 'u') })
    .click();
  const edit = async () => {
    await win.getByTestId('edit-slides').click();
    return slideEditorWindow(app);
  };
  return { app, win, id, edit };
}

/** The words of slide `n` (from 0) opened, the caret after the last. */
async function typeOn(ed: Page, n: number, words: string) {
  await ed.getByTestId('editor-slide-thumb').nth(n).click();
  await ed.getByTestId('editor-slide').locator('[data-element]').first().dblclick();
  await expect(ed.getByTestId('text-editing')).toBeVisible();
  await ed.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  // The editor hears a moment later that the word of the double click is no longer chosen: no hand pastes before that.
  await expect.poll(() => ed.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
  await ed.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  await ed.keyboard.type(words);
}

test('words typed while the slide editor saves to close keep it open, and are saved by the next', async () => {
  test.setTimeout(120_000);
  const { app, win, id, edit } = await start('Placeholder saving', 4);
  try {
    const { ed, editor } = await edit();
    await typeOn(ed, 0, ' first');
    const save = await holdNext(app, 'library:save-slides');
    await ed.keyboard.press(`${MOD}+Enter`);
    await save.heard();
    await typeOn(ed, 1, ' second');
    await typeOn(ed, 2, ' third');
    await save.release();
    await expect.poll(async () => (await held(win, id))[0]?.words).toBe('Placeholder 1 first');
    await expect(editor.getByTestId('editor-saved')).toHaveText('Not saved yet');
    await ed.keyboard.type(' and on');
    // Its window may be gone before the key is up again; that it closes is asked next.
    await ed.keyboard.press(`${MOD}+Enter`).catch(() => undefined);
    await slideEditorClosed(app);
    expect((await held(win, id)).map((s) => s.words)).toEqual([
      'Placeholder 1 first',
      'Placeholder 2 second',
      'Placeholder 3 third and on',
      'Placeholder 4',
    ]);
  } finally {
    await app.close();
  }
});

test('a box dragged as the Save before it is answered stays the box that was saved', async () => {
  test.setTimeout(120_000);
  const { app, win, id, edit } = await start('Placeholder dragging', 2);
  try {
    const { ed, editor } = await edit();
    await ed.getByTestId('editor-slide-thumb').first().click();
    await editor.getByTestId('slide-duplicate').click();
    await expect(ed.getByTestId('editor-slide-thumb')).toHaveCount(3);
    const save = await holdNext(app, 'library:save-slides');
    await ed.keyboard.press(`${MOD}+s`);
    await save.heard();
    const box = await editor.getByTestId('editor-slide').locator('[data-element]').first().boundingBox();
    if (!box) throw new Error('No box on the slide');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await ed.mouse.move(x, y);
    await ed.mouse.down();
    await ed.mouse.move(x + 30, y + 30, { steps: 5 });
    await save.release();
    await expect.poll(async () => (await held(win, id)).length).toBe(3);
    const saved = await held(win, id);
    await ed.mouse.move(x + 60, y + 60, { steps: 5 });
    await ed.mouse.up();
    // The slide is still shown, with its words.
    await expect(editor.getByTestId('editor-slide').locator('[data-element]').first()).toContainText(
      'Placeholder 1',
    );
    await typeOn(ed, 2, ' changed');
    await ed.keyboard.press(`${MOD}+s`);
    await expect.poll(async () => (await held(win, id))[2]?.words).toBe('Placeholder 2 changed');
    const now = await held(win, id);
    expect(
      now.map((s) => s.ids),
      'the same boxes, none made anew',
    ).toEqual(saved.map((s) => s.ids));
    await ed.keyboard.press('Escape');
  } finally {
    await app.close();
  }
});

test('ten thousand lines pasted into a slide’s words: the window lives, and one Undo takes them out', async () => {
  test.setTimeout(180_000);
  const { app, edit } = await start('Placeholder pasting', 2);
  try {
    const { ed } = await edit();
    await typeOn(ed, 0, '');
    const at = Date.now();
    await ed.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', `\n${Array.from({ length: 10_000 }, () => 'a').join('\n')}`);
      document
        .querySelector('[data-testid="text-editing"]')
        ?.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
    });
    const lines = () => ed.getByTestId('text-editing').locator('> div').count();
    await expect.poll(lines, { timeout: 60_000 }).toBe(10_001);
    console.log(`10,000 lines pasted: ${String(Date.now() - at)} ms`);
    await ed.keyboard.press(`${MOD}+z`);
    await expect.poll(lines, { timeout: 60_000 }).toBe(1);
    await ed.keyboard.type(' still here');
    await expect(ed.getByTestId('text-editing')).toHaveText('Placeholder 1 still here');
    await ed.keyboard.press(`${MOD}+s`);
    await expect(ed.getByTestId('editor-saved')).toHaveText('Saved');
  } finally {
    await app.close();
  }
});

test('a stage box added while the layout is being saved stays, to be saved', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start('Placeholder stage', 1);
  try {
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.stageLayouts.save(null, {
        name: 'Placeholder stage',
        background: '#000000',
        boxes: [],
      });
      if (!made.ok) throw new Error(made.message);
      await d.stageLayouts.choose(made.id);
    });
    await openSection(win, 'stage');
    await win.getByTestId('stage-edit-layout').click();
    const editor = win.getByTestId('stage-layout-editor');
    await editor.getByTestId('stage-layout-list').getByRole('button', { name: 'Placeholder stage' }).click();
    const boxes = editor.getByTestId('stage-box-list').getByRole('button');
    const add = async (kind: string) => {
      await editor.getByTestId('stage-box-kind').selectOption(kind);
      await editor.getByTestId('stage-box-add').click();
    };
    await add('clock');
    await expect(boxes).toHaveCount(1);
    const save = await holdNext(app, 'stage:save-layout');
    await editor.getByTestId('stage-layout-save').click();
    await save.heard();
    await add('text');
    await expect(boxes).toHaveCount(2);
    await save.release();
    const kept = () =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.stageLayouts.list())[0]?.boxes.length,
      );
    await expect.poll(kept).toBe(1);
    await expect(boxes, 'the box added meanwhile').toHaveCount(2);
    await editor.getByTestId('stage-layout-save').click();
    await expect.poll(kept).toBe(2);
  } finally {
    await app.close();
  }
});

test('New presentation takes no more words while its slides are made, and none is lost', async () => {
  test.setTimeout(120_000);
  const { app, win } = await start('Placeholder words', 1);
  try {
    await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
    const editor = win.getByTestId('words-editor');
    await editor.getByRole('textbox', { name: 'Name' }).fill('Placeholder new');
    const words = editor.getByTestId('words-text');
    await words.fill('Placeholder one');
    const make = await holdNext(app, 'library:new-from-words');
    await words.press(`${MOD}+Enter`);
    await make.heard();
    await win.keyboard.type(' and more');
    await expect(words).toHaveValue('Placeholder one');
    await make.release();
    await expect(editor).toHaveCount(0);
    await expect(
      win.getByTestId('presentation-list').getByRole('button', { name: /^Placeholder new/u }),
    ).toBeVisible();
  } finally {
    await app.close();
  }
});
