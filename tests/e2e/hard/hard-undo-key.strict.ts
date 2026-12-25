import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { Child } from './hard-monkey';
import { PLAYLIST } from '../helpers/shows/placeholder-show';
import {
  chooseMenuItem,
  editorGroup,
  holdStill,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slideEditorWindow,
  windowShowing,
} from '../helpers/helpers';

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
      // Its key the editor's page takes itself, on both computers.
      if (way === 'the Edit menu') await press(app, ed, 'redo');
      else await ed.keyboard.press('ControlOrMeta+Shift+z');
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
  const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
  try {
    // A change of Drashti's own, made before: a key held down in the field must not come to it either.
    const all = await rows.count();
    await rows.last().click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Remove from playlist' }).click();
    await expect(rows).toHaveCount(all - 1);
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
    await win.keyboard.press('F1');
    await expect(win.getByTestId('simple-put-back')).toBeVisible();
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Rename…' }).click();
    // All of it within the ten seconds Put it back is offered.
    const field = win.getByTestId('rename-field');
    await expect(field).toBeFocused();
    const said = await field.inputValue();
    await win.keyboard.type('x');
    await expect(field).toHaveValue('x');
    // Held down: the page hears each repeat, and the Edit menu answers it.
    const cdp = await win.context().newCDPSession(win);
    for (let n = 0; n < 8; n++) {
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'z',
        code: 'KeyZ',
        windowsVirtualKeyCode: 90,
        modifiers: process.platform === 'darwin' ? 4 : 2,
        autoRepeat: n > 0,
      });
      await chooseMenuItem(app, 'undo');
    }
    await expect(field, 'the typing goes').toHaveValue(said);
    await holdStill(async () => (await up()) === null, 700, 'the hall stays cleared');
    await expect(win.getByTestId('simple-put-back'), 'it was still offered').toBeVisible();
    await expect(rows, 'and the change before it stays').toHaveCount(all - 1);
  } finally {
    await child.close();
  }
});

for (const way of ['its key', 'the Edit menu'])
  test(`and in the Lower Thirds studio, which has an Undo of its own: ${way}`, async () => {
    test.setTimeout(180_000);
    const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
    const { app, win } = child;
    const names = () =>
      win.evaluate(async () =>
        (await (globalThis as PageGlobals).drashti.lowerThirds.list()).map((l) => l.id),
      );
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
      // The menu acts on the key once the page has left it; a key sent by a test never gets that far.
      const press = async () => {
        if (way === 'its key') await studio.keyboard.press('ControlOrMeta+z');
        await chooseMenuItem(app, 'undo');
      };
      const line = studio.getByRole('tabpanel').getByRole('textbox').first();
      await expect(line).not.toHaveValue('');
      const said = await line.inputValue();
      await studio.getByTestId('studio-delete').click();
      await expect.poll(names).not.toContain(id);
      await press();
      await expect.poll(names, { message: 'the lower third is back' }).toEqual(before);
      await expect(line, 'and open').toHaveValue(said);
      // In a field: its own typing, and the list stays as it is.
      await line.click();
      await studio.keyboard.press('End');
      await studio.keyboard.type(' x');
      await expect(line).toHaveValue(`${said} x`);
      await press();
      await expect(line, 'the typing goes').not.toHaveValue(`${said} x`);
      expect(await names()).toEqual(before);
    } finally {
      await child.close();
    }
  });

test('with the layouts of Picture in Picture or Adjust the picture open, Undo is theirs, never what is behind them', async () => {
  test.setTimeout(180_000);
  const child = await Child.start({ mode: 'pro', width: 1440, height: 900, colour: 's76' });
  const { app, win } = child;
  const names = async () => Object.keys((await child.lib())['lower thirds'] ?? {});
  const never = (said: string, left: readonly string[]) =>
    holdStill(async () => (await names()).length === left.length, 700, said);
  try {
    // A deletion behind them, to be left alone.
    await openSection(win, 'lower-thirds');
    const all = await names();
    await win.getByTestId('lower-third-delete').first().click();
    await expect.poll(names).toHaveLength(all.length - 1);
    const left = await names();

    await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.openLayoutEditor(null));
    const layouts = win.getByTestId('pip-layout-editor');
    await layouts.getByTestId('pip-layout-duplicate').click();
    await layouts.getByTestId('pip-layout-box-speaker').click();
    const width = layouts.getByTestId('pip-layout-box-width');
    const was = await width.inputValue();
    await width.fill('30');
    await layouts.getByTestId('pip-layout-box-speaker').focus();
    await expect(layouts.getByTestId('pip-layout-undo')).toBeVisible();
    await chooseMenuItem(app, 'undo');
    await expect(width, 'its own step').toHaveValue(was);
    await chooseMenuItem(app, 'undo');
    await chooseMenuItem(app, 'redo');
    await never('nothing more to take back there, nor behind it', left);
    await win.keyboard.press('Escape');
    await win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
    await expect(layouts).toHaveCount(0);

    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    await win.getByTestId('screen-row').first().getByTestId('adjust-picture-open').click();
    const picture = win.getByTestId('adjust-picture');
    const zoom = picture.getByTestId('adjust-zoom');
    const whole = await zoom.inputValue();
    await zoom.fill('97');
    await zoom.press('Enter');
    await expect(picture.getByTestId('adjust-undo')).toBeEnabled();
    await picture.getByTestId('adjust-undo').focus();
    await chooseMenuItem(app, 'undo');
    await expect(zoom, 'its own step').toHaveValue(whole);
    await chooseMenuItem(app, 'redo');
    await expect(zoom, 'and Redo').toHaveValue('97');
    await chooseMenuItem(app, 'undo');
    await chooseMenuItem(app, 'undo');
    await never('nothing more to take back there, nor behind it', left);
    await picture.getByTestId('adjust-done').click();
    await expect(picture).toHaveCount(0);
    // Closed, the window's own again.
    await win.keyboard.press('Escape');
    await chooseMenuItem(app, 'undo');
    await expect.poll(names).toHaveLength(all.length);
  } finally {
    await child.close();
  }
});

/** What Main does with the key in these windows (ownWindowKey), whatever has the keyboard there. */
const undoIn = (app: ElectronApplication, page: string) =>
  app.evaluate(({ BrowserWindow }, page) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(page));
    if (!win) throw new Error(`no window ${page}`);
    win.webContents.undo();
  }, page);

test('no window takes a letter from a field nobody is in: a message being written, the Access List', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({}, undefined, { as: 'owner' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.tools.open('messages', null));
    const message = await windowShowing(app, (p) => p.url().includes('tools.html'), 'the message');
    await chooseMenuItem(app, 'access-list');
    const access = await windowShowing(app, (p) => p.url().includes('access-list.html'), 'the Access List');
    for (const [page, url, field, other] of [
      [
        message,
        'tools.html',
        message.getByRole('textbox', { name: 'Message name' }),
        message.getByRole('button', { name: 'Cancel' }),
      ],
      [access, 'access-list.html', access.getByTestId('access-search'), access.locator('button').first()],
    ] as const) {
      await field.click();
      await page.keyboard.type('Placeholder');
      await other.focus();
      await expect(other).toBeFocused();
      await undoIn(app, url);
      await holdStill(
        async () => (await field.inputValue()) === 'Placeholder',
        700,
        `${url}: the word stays`,
      );
      await expect(other, 'and the keyboard where it is').toBeFocused();
      await field.click();
      await undoIn(app, url);
      await expect(field, `${url}: in the field its own typing goes`).not.toHaveValue('Placeholder');
    }
  } finally {
    await app.close();
  }
});
