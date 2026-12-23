import { expect, type Page, test } from '@playwright/test';
import { Child } from './a31-hard-monkey';
import { chooseMenuItem, holdStill, openLibrary, openSection } from './helpers';

/*
 * alpha.31, found by the walk (Pro, seed 103): a word typed in the library's search, a lower third deleted, Undo, and
 * nothing came back: a letter went from the search, and the keyboard jumped into it. Chromium keeps one list of what was
 * typed for the whole page, not one a field. The rule: Undo and Redo belong to where the keyboard is. In a field with
 * something of its own to take back, the field; anywhere else, Drashti's last change; never both, and never a letter out
 * of a field nobody is in. Placeholder words only.
 */

type How = 'undo' | 'redo';

/** The two ways it comes: from the Edit menu (its key on a Mac too), and as a key Chromium answers first (Windows). */
const WAYS: Record<string, (child: Child, how: How) => Promise<void>> = {
  'the Edit menu': ({ app }, how) => chooseMenuItem(app, how),
  'the key, as Windows has it': async ({ win }, how) => {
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
      await press(child, 'undo');
      await expect.poll(names, { message: 'the lower third is back' }).toEqual(before);
      await expect(search, 'no letter goes from a field nobody is in').toHaveValue('Placeholder');
      expect(await focused(win)).toBe('no field');

      // The same with the hand on a slider since.
      before = await deleteOne();
      await win.getByTestId('sound-level-audio-slider').click();
      await press(child, 'undo');
      await expect.poll(names, { message: 'after a slider' }).toEqual(before);
      await expect(search).toHaveValue('Placeholder');

      // In another field with nothing typed in it.
      before = await deleteOne();
      await win.getByRole('button', { name: 'Find in playlist' }).click();
      const find = win.getByRole('textbox', { name: 'Find in playlist' });
      await expect(find).toBeFocused();
      await press(child, 'undo');
      await expect.poll(names, { message: 'from an empty field' }).toEqual(before);
      await expect(search).toHaveValue('Placeholder');
      await win.keyboard.press('Escape');

      // Back in the search: its own typing, and nothing of Drashti's.
      await deleteOne();
      const left = await names();
      await search.click();
      await win.keyboard.press('End');
      await win.keyboard.type(' x');
      await press(child, 'undo');
      await expect(search, 'the typing goes').not.toHaveValue('Placeholder x');
      await holdStill(async () => (await names()).length === left.length, 700, 'never both');

      // Redo gives a field's typing back only where the keyboard is.
      const said = await search.inputValue();
      await panel.getByTestId('lower-third-delete').first().focus();
      await press(child, 'redo');
      await holdStill(
        async () => (await search.inputValue()) === said,
        700,
        'nothing is typed into a field nobody is in',
      );
      await search.click();
      await press(child, 'redo');
      await expect(search, 'and there it is typed again').toHaveValue('Placeholder x');
    } finally {
      await child.close();
    }
  });
