import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import {
  closeSlideEditorByKey,
  editorGroup,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  slideEditorWindow,
} from '../helpers/helpers';

/*
 * Menus from the keyboard (Session 25): the choice with the focus shows the focus ring, closing
 * gives the focus back to what opened the menu (unless a choice put it somewhere else), and Esc
 * closes only the menu, even over the slide editor. Placeholder content only.
 */

/** The outline of whatever has the focus now. */
const focusRing = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return null;
    const style = getComputedStyle(el);
    return { role: el.getAttribute('role'), outline: style.outlineStyle, width: style.outlineWidth };
  });

test('a menu from the keyboard shows its focus ring, and closing gives the focus back', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.playlists.create(
      'Placeholder Menu Sabha',
      null,
      false,
    );
    if (!made.ok) throw new Error(made.message);
  });
  const panel = win.getByTestId('playlists');

  // The New menu, from its button: the first choice has the focus and its ring shows.
  const opener = panel.getByRole('button', { name: 'New playlist or folder' });
  await opener.focus();
  await win.keyboard.press('Enter');
  await expect(win.getByRole('menuitem', { name: 'New playlist' })).toBeFocused();
  expect(await focusRing(win)).toEqual({ role: 'menuitem', outline: 'solid', width: '2px' });
  await win.keyboard.press('ArrowDown');
  expect(await focusRing(win)).toEqual({ role: 'menuitem', outline: 'solid', width: '2px' });
  // Esc: the menu goes, and the keyboard is back on the button.
  await win.keyboard.press('Escape');
  await expect(win.getByRole('menu')).toHaveCount(0);
  await expect(opener).toBeFocused();

  // A playlist's own menu (Shift+F10 on it): Esc gives the focus back to the playlist.
  const node = panel.getByTestId('playlist-node').filter({ hasText: /^Placeholder Menu Sabha/u });
  await node.focus();
  await win.keyboard.press('Shift+F10');
  await expect(win.getByRole('menuitem', { name: 'Practise this playlist' })).toBeFocused();
  expect((await focusRing(win))?.outline).toBe('solid');
  await win.keyboard.press('Escape');
  await expect(win.getByRole('menu')).toHaveCount(0);
  await expect(node).toBeFocused();

  // A choice that puts the focus somewhere else keeps it there: Rename… gives the name field.
  await win.keyboard.press('Shift+F10');
  await win.getByRole('menuitem', { name: 'Rename…' }).focus();
  await win.keyboard.press('Enter');
  await expect(panel.getByTestId('rename-field')).toBeFocused();
  await win.keyboard.press('Escape');
  await app.close();
});

test('Esc in a menu over the slide editor closes only the menu', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1600, height: 900 });
  await operatorReady(win);
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button').first().click();
  await win.getByTestId('edit-slides').click();
  // The editor's own window (Session 55, Part 17a); Shape is in its Insert group.
  const { ed, editor } = await slideEditorWindow(app);
  await editorGroup(ed, 'Insert');
  // Nothing changed or chosen in the editor: an Esc that reached it would close it.
  const shape = editor.getByTestId('add-shape');
  await shape.focus();
  await ed.keyboard.press('Enter');
  await expect(ed.getByRole('menu', { name: 'Add a shape' })).toBeVisible();
  await ed.keyboard.press('Escape');
  await expect(ed.getByRole('menu')).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(shape).toBeFocused();
  // The next Esc is the editor's own, and closes it (nothing changed).
  await closeSlideEditorByKey(app, ed);
  await app.close();
});

test('a library row’s menu holds the keyboard: the arrows and Space never move the show', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // No playlist open: a presentation's menu has "Add to playlist (open a playlist first)", off (Session 26a), then
  // the one right-click menu's Edit slides…, Rename…, Show in Finder and Delete… (Session 55, Part 14).
  await openLibrary(win);
  const row = win.getByTestId('presentation-list').getByTestId('presentation-row').first();
  await row.click();
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await row.focus();
  await win.keyboard.press('Shift+F10');
  const menu = win.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Add to playlist/ })).toBeDisabled();
  const remove = menu.getByRole('menuitem', { name: 'Delete…' });
  // The first choice that can be chosen has the keyboard (Edit slides…, Session 55: Add to playlist is off).
  const edit = menu.getByRole('menuitem', { name: 'Edit slides…' });
  await expect(edit).toBeFocused();
  const live = () =>
    win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.live.presentationId,
    );
  // Arrows in the menu: nothing goes up on the screens, and the keyboard stays in the menu.
  for (const key of ['ArrowDown', 'ArrowUp', 'End', 'Home']) await win.keyboard.press(key);
  await expect(edit).toBeFocused();
  expect(await live()).toBeNull();
  await win.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(row).toBeFocused();
  // Space presses the choice, never Next: Delete… (End: the last), which, used nowhere (Session 55, Part 14),
  // deletes at once with Undo.
  await win.keyboard.press('Shift+F10');
  await win.keyboard.press('End');
  await expect(remove).toBeFocused();
  await win.keyboard.press('Space');
  const rows = win.getByTestId('presentation-list').getByTestId('presentation-row');
  await expect(rows).toHaveCount(1);
  expect(await live()).toBeNull();
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await expect(rows).toHaveCount(2);
  expect(await live()).toBeNull();
  await app.close();
});
