import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { Child } from './a31-hard-monkey';
import {
  chooseMenuItem,
  editorGroup,
  holdStill,
  openLibrary,
  openSection,
  type PageGlobals,
  slideEditorWindow,
} from './helpers';

/*
 * alpha.31, found by the walk (Pro, seed 103): a word typed in the library's search, a lower third deleted, Undo, and
 * nothing came back: a letter went from the search, and the keyboard jumped into it. Chromium keeps one list of what was
 * typed for the whole page, not one a field. The rule: Undo and Redo belong to where the keyboard is. In a field with
 * something of its own to take back, the field; anywhere else, Drashti's last change; never both, and never a letter out
 * of a field nobody is in. Placeholder words only.
 */

type How = 'undo' | 'redo';

/** The two ways it comes: from the Edit menu (its key on a Mac too), and as a key Chromium answers first (Windows). */
const WAYS: Record<string, (app: ElectronApplication, win: Page, how: How) => Promise<void>> = {
  'the Edit menu': (app, _win, how) => chooseMenuItem(app, how),
  'the key, as Windows has it': async (_app, win, how) => {
    const cdp = await win.context().newCDPSession(win);
    const key =
      how === 'undo'
        ? { key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 }
        : { key: 'y', code: 'KeyY', windowsVirtualKeyCode: 89 };
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, commands: [how], ...key });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, ...key });
    await cdp.detach();
  },
};

const focused = (win: Page) =>
  win.evaluate(() => {
    const on = document.activeElement;
    return on?.id === 'library-search'
      ? 'the search'
      : on?.tagName === 'INPUT'
        ? 'another field'
        : 'no field';
  });

for (const [way, press] of Object.entries(WAYS))
  test(`Undo belongs to where the keyboard is: ${way}`, async () => {
    test.setTimeout(240_000);
    const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
    const { win } = child;
    const names = async () => Object.keys((await child.lib())['lower thirds'] ?? {});
    const panel = win.getByTestId('lower-thirds-panel');
    const deleteOne = async () => {
      const before = await names();
      await panel.getByTestId('lower-third-delete').first().click();
      await expect.poll(names).toHaveLength(before.length - 1);
      return before;
    };
    try {
      await openLibrary(win);
      const search = win.getByTestId('library-search');
      await openSection(win, 'lower-thirds');
      await search.click();
      await win.keyboard.type('Placeholder');

      // Typed, then something deleted elsewhere: the deletion comes back, the word stays.
      let before = await deleteOne();
      await press(child.app, win, 'undo');
      await expect.poll(names, { message: 'the lower third is back' }).toEqual(before);
      await expect(search, 'no letter goes from a field nobody is in').toHaveValue('Placeholder');
      expect(await focused(win)).toBe('no field');

      // The same with the hand on a slider since.
      before = await deleteOne();
      await win.getByTestId('sound-level-audio-slider').click();
      await press(child.app, win, 'undo');
      await expect.poll(names, { message: 'after a slider' }).toEqual(before);
      await expect(search).toHaveValue('Placeholder');

      // In another field with nothing typed in it.
      before = await deleteOne();
      await win.getByRole('button', { name: 'Find in playlist' }).click();
      const find = win.getByRole('textbox', { name: 'Find in playlist' });
      await expect(find).toBeFocused();
      await press(child.app, win, 'undo');
      await expect.poll(names, { message: 'from an empty field' }).toEqual(before);
      await expect(search).toHaveValue('Placeholder');
      await win.keyboard.press('Escape');

      // Back in the search: its own typing, and nothing of Drashti's.
      await deleteOne();
      const left = await names();
      await search.click();
      await win.keyboard.press('End');
      await win.keyboard.type(' x');
      await press(child.app, win, 'undo');
      await expect(search, 'the typing goes').not.toHaveValue('Placeholder x');
      await holdStill(async () => (await names()).length === left.length, 700, 'never both');

      // Redo gives a field's typing back only where the keyboard is.
      const said = await search.inputValue();
      await panel.getByTestId('lower-third-delete').first().focus();
      await press(child.app, win, 'redo');
      await holdStill(
        async () => (await search.inputValue()) === said,
        700,
        'nothing is typed into a field nobody is in',
      );
      await search.click();
      await press(child.app, win, 'redo');
      await expect(search, 'and there it is typed again').toHaveValue('Placeholder x');
    } finally {
      await child.close();
    }
  });

for (const [way, press] of Object.entries(WAYS))
  test(`and so in the slide editor's window: ${way}`, async () => {
    test.setTimeout(180_000);
    const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
    const { app, win } = child;
    try {
      await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.slideEditor.open(id, null),
        child.ids.long,
      );
      const { ed, editor } = await slideEditorWindow(app);
      // The test's windows never take the Mac's keyboard: this one is said to have it, as in front of a person.
      await app.evaluate(({ BrowserWindow }) => {
        const own = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().includes('slide-editor.html'),
        );
        if (own) own.isFocused = () => true;
      });
      const slides = () => ed.getByTestId('editor-slide-thumb').count();
      const all = await slides();
      await editorGroup(ed, 'Slides');
      await ed.keyboard.press('ControlOrMeta+f');
      const find = editor.getByTestId('find-text');
      await find.click();
      await ed.keyboard.type('Placeholder');

      // A word typed, then a slide deleted: Undo brings the slide back, and the word stays.
      await editor.getByTestId('slide-delete').click();
      await expect.poll(slides).toBeLessThan(all);
      const left = await slides();
      await press(app, ed, 'undo');
      await expect.poll(slides, { message: 'the slide is back' }).toBe(all);
      await expect(find, 'no letter goes from a field nobody is in').toHaveValue('Placeholder');
      await press(app, ed, 'redo');
      await expect.poll(slides, { message: 'and Redo deletes it again' }).toBe(left);

      // In the field: its own typing, and no slide.
      await find.click();
      await ed.keyboard.press('End');
      await ed.keyboard.type(' x');
      await press(app, ed, 'undo');
      await expect(find, 'the typing goes').not.toHaveValue('Placeholder x');
      await holdStill(async () => (await slides()) === left, 700, 'never both');
    } finally {
      await child.close();
    }
  });

test('from a field Undo never puts the show back in the hall after Clear all', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'simple', width: 1440, height: 900, colour: 's76' });
  const { app, win } = child;
  const up = async () => (await child.engine()).layers.slide?.presentationId ?? null;
  try {
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: id,
          slideIndex: 0,
        }),
      child.ids.long,
    );
    await expect.poll(up).toBe(child.ids.long);
    const row = win.getByTestId('open-playlist').getByTestId('playlist-item').first();
    await win.keyboard.press('F1');
    await expect(win.getByTestId('simple-put-back')).toBeVisible();
    await row.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Rename…' }).click();
    // All of it within the ten seconds Put it back is offered.
    await expect(win.getByTestId('rename-field')).toBeFocused();
    await chooseMenuItem(app, 'undo');
    await holdStill(async () => (await up()) === null, 700, 'the hall stays cleared');
    await expect(win.getByTestId('simple-put-back'), 'it was still offered').toBeVisible();
  } finally {
    await child.close();
  }
});

test('and in the Lower Thirds studio, which has an Undo of its own', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { app, win } = child;
  const names = () =>
    win.evaluate(async () => (await (globalThis as PageGlobals).drashti.lowerThirds.list()).map((l) => l.id));
  try {
    const before = await names();
    const id = child.ids.lowerThird;
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.lowerThirds.studio({ id }), id);
    await expect.poll(() => child.page('lower-thirds.html') !== null).toBe(true);
    const studio = child.page('lower-thirds.html');
    if (!studio) throw new Error('the Lower Thirds window did not open');
    await app.evaluate(({ BrowserWindow }) => {
      const own = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('lower-thirds.html'),
      );
      if (own) own.isFocused = () => true;
    });
    const line = studio.getByRole('tabpanel').getByRole('textbox').first();
    await expect(line).not.toHaveValue('');
    const ways = {
      'its key': () => studio.keyboard.press('ControlOrMeta+z'),
      'the Edit menu': () => chooseMenuItem(app, 'undo'),
    };
    for (const [way, press] of Object.entries(ways)) {
      await studio.getByTestId('studio-delete').click();
      await expect.poll(names, { message: way }).not.toContain(id);
      await press();
      await expect.poll(names, { message: `${way}: the lower third is back` }).toEqual(before);
    }
    // In a field: its own typing, and the lower third stays as it is.
    await expect(line).not.toHaveValue('');
    const said = await line.inputValue();
    await line.click();
    await studio.keyboard.press('End');
    await studio.keyboard.type(' x');
    await expect(line).toHaveValue(`${said} x`);
    await studio.keyboard.press('ControlOrMeta+z');
    await expect(line, 'the typing goes').not.toHaveValue(`${said} x`);
    expect(await names()).toEqual(before);
  } finally {
    await child.close();
  }
});
