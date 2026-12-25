import { expect, test, type Page } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { engineState, goLive } from '../helpers/shows/placeholder-slides';
import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';

/*
 * A word an input method is still making (Gujarati typed in English letters on a Mac): its Enter takes the word and its
 * Escape drops it, and neither may do anything else. The Enter showed a message in the hall with half the word in it.
 */

/** The input method's own work, as the system sends it: a word underlined while it is made, then the word taken. */
async function inputMethod(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return {
    makes: (text: string) =>
      cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
    takes: (text: string) => cdp.send('Input.insertText', { text }),
  };
}

test('the keys of a word being made belong to the word: nothing goes to the hall, no name is taken or lost, no box closes', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const word = await inputMethod(win);
  const making = async () => {
    await word.makes('ન');
    await word.makes('નમૂ');
  };

  await test.step('a message: Enter does not show it before its word is there', async () => {
    const banner = (await outputPage(app)).locator('[data-layer="messages"]');
    const panel = await openToolPanel(win, 'messages');
    const form = (
      await openEditor(app, panel.getByRole('button', { name: 'New message' }), 'messages')
    ).getByTestId('message-form');
    await form.getByRole('textbox', { name: 'Message name' }).fill('Placeholder call');
    await form.getByRole('textbox', { name: 'Message words' }).fill('Placeholder {who} please come');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await editorClosed(app, 'messages');
    const row = panel.getByTestId('message-row').filter({ hasText: 'Placeholder call' });
    const who = row.getByRole('textbox', { name: 'who' });
    await who.click();
    await making();
    await win.keyboard.press('Enter');
    await win.keyboard.press('Enter');
    expect((await engineState(win)).layers.messages).toEqual([]);
    await expect(row).not.toHaveAttribute('data-shown', 'true');
    await word.takes('નમૂનો');
    await expect(who).toHaveValue('નમૂનો');
    // The next Enter is the person's own.
    await win.keyboard.press('Enter');
    await expect(banner).toHaveText('Placeholder નમૂનો please come');
    // The show's keys wait while somebody is in a field, a word being made or not.
    await who.blur();
    await win.keyboard.press('F6');
    await expect(banner).toHaveCount(0);
  });

  await test.step('the show’s keys, right after a word was made', async () => {
    const id = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder show',
        ['Placeholder 1', 'Placeholder 2', 'Placeholder 3'].join('\n\n'),
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    const at = async () => (await engineState(win)).layers.slide?.slideIndex ?? null;
    // Chosen as well as shown: Next begins another presentation chosen in the list.
    await openLibrary(win);
    await win.getByTestId('presentation-list').getByRole('button', { name: 'Placeholder show' }).click();
    await closeLibrary(win);
    await goLive(win, id, 0);
    await expect.poll(at).toBe(0);
    const who = win.getByTestId('message-row').getByRole('textbox', { name: 'who' });
    await who.click();
    await making();
    await word.takes('નમૂનો');
    await who.blur();
    for (const [key, slide] of [
      ['ArrowRight', 1],
      ['ArrowRight', 2],
      ['ArrowLeft', 1],
      ['F9', 2],
      ['F1', null],
    ] as const) {
      await win.keyboard.press(key);
      await expect.poll(at, key).toBe(slide);
    }
  });

  await test.step('a playlist’s new name: neither taken at half a word, nor thrown away', async () => {
    await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.playlists.create('Placeholder names', null, false),
    );
    const region = win.getByRole('region', { name: 'Playlists', exact: true });
    await region.getByTestId('playlist-node').filter({ hasText: 'Placeholder names' }).click();
    await region.getByRole('button', { name: 'Rename playlist “Placeholder names”' }).focus();
    await win.keyboard.press('Enter');
    const field = region.getByTestId('rename-field');
    await expect(field).toBeFocused();
    await win.keyboard.press('End');
    await win.keyboard.type(' ');
    await making();
    for (const key of ['Enter', 'Escape']) {
      await win.keyboard.press(key);
      await expect(field, key).toBeFocused();
    }
    await word.takes('નમૂનો');
    await win.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(
      region.getByTestId('playlist-node').filter({ hasText: 'Placeholder names નમૂનો' }),
    ).toHaveCount(1);
  });

  await test.step('a box and the search: Escape drops the word alone', async () => {
    await openLibrary(win);
    const sheet = win.getByTestId('library-sheet');
    const search = sheet.getByTestId('library-search');
    await search.fill('Placeholder ');
    await search.focus();
    await win.keyboard.press('End');
    await making();
    await win.keyboard.press('Escape');
    await expect(sheet).toBeVisible();
    await expect(search).toHaveValue(/^Placeholder /u);
    await word.takes('નમૂનો');
    await search.fill('');
    await sheet.getByRole('button', { name: 'New…' }).click();
    const box = win.getByTestId('words-editor');
    await box.getByRole('textbox', { name: 'Name' }).click();
    await making();
    await win.keyboard.press('Escape');
    await expect(box).toBeVisible();
    await expect(win.getByTestId('keep-changes')).toHaveCount(0);
    await word.takes('નમૂનો');
    await expect(box.getByRole('textbox', { name: 'Name' })).toHaveValue('નમૂનો');
    // The person's own Escape asks, as ever.
    await win.keyboard.press('Escape');
    await win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
    await expect(box).toHaveCount(0);
    await win.keyboard.press('Escape');
  });
  await app.close();
});
