import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  chooseMenuItem,
  closeLibrary,
  holdStill,
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
  showExtras,
  slidesOf,
} from '../helpers/helpers';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { makeTestTone } from '../helpers/shows/test-media';
import { clickAlong, dispatch, row } from '../helpers/seeing/time-bar-helpers';
import { editorClosed, openEditor, openToolPanel } from '../helpers/seeing/tool-window';

/*
 * What the mouse was on last never takes the show's keys (alpha.31): until then a clicker's Next after a sound level was
 * clicked turned the hall's sound down by ten and left the slide standing, after LIVE's time bar it sent what plays 30 s
 * back, and after a tick or a list it did nothing. Reached with Tab, each keeps its keys. And the F-keys act from New
 * message's own window. Nor is a clicker's Page Down lost where the operator types, is on a closed list or has a menu
 * open: none has a use for it.
 */
const seekTo = async (win: Page) => (await engineState(win)).layers.audio?.seek?.toMs ?? null;

/** Off it and back on it with the keyboard. */
async function reachedWithTab(win: Page, control: Locator): Promise<void> {
  await win.keyboard.press('Shift+Tab');
  await expect(control).not.toBeFocused();
  await win.keyboard.press('Tab');
  await expect(control).toBeFocused();
}

/** Twelve slides, and which is on the screens: null with none, or with another presentation's. */
async function placeholderSlides(win: Page) {
  const slides = await makeSlides(
    win,
    'Placeholder keys',
    Array.from({ length: 12 }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  const slideNow = async (page: Page) => {
    const { slide } = (await engineState(page)).layers;
    return slide?.presentationId === slides ? slide.slideIndex : null;
  };
  return { slides, slideNow };
}

test('a level, the time bar, a tick and a list clicked: a clicker’s Next is the next slide and none of them moves; reached with Tab they keep their keys; F1 and F9 act from New message', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const [tone = ''] = await importAndGetIds(win, [
    makeTestTone(join(mkdtempSync(join(tmpdir(), 'drashti-keys-')), 'Placeholder tone.wav'), {
      seconds: 120,
      hz: 440,
    }),
  ]);
  const { slides, slideNow } = await placeholderSlides(win);
  // Chosen in the library too, as an operator's would be: else Next starts the one that is (operator/actions.ts).
  const presentation = (await openLibrary(win))
    .getByTestId('presentation-row')
    .filter({ hasText: 'Placeholder keys' });
  await presentation.click();
  await expect(presentation).toHaveAttribute('aria-current', 'true');
  await closeLibrary(win);
  await goLive(win, slides, 0);
  await expect.poll(() => slideNow(win)).toBe(0);
  let at = 0;
  const next = async (key: string, why: string) => {
    await win.keyboard.press(key);
    await expect.poll(() => slideNow(win), { message: why }).toBe(++at);
  };
  const stays = (why: string) => holdStill(async () => (await slideNow(win)) === at, 500, why);

  await next('PageDown', 'a clicker’s Next before the mouse is on anything');

  // A level.
  const level = win.getByTestId('sound-level-audio-slider');
  await clickAlong(win, level, 0.6);
  await expect(level).toBeFocused();
  const heard = await level.inputValue();
  expect(Number(heard)).toBeGreaterThan(30);
  await next('PageDown', 'a clicker’s Next after a level');
  await next('Space', 'Space after a level');
  await stays('one press, one slide');
  await expect(level).toHaveValue(heard);
  await reachedWithTab(win, level);
  await win.keyboard.press('PageDown');
  await expect(level).not.toHaveValue(heard);
  await stays('reached with Tab, Page Down is the level’s');

  // LIVE's time bar.
  await dispatch(win, {
    type: 'playAudio',
    audio: { id: 'placeholder-sound', title: 'Placeholder tone', mediaId: tone, volume: 1, loop: true },
  });
  const bar = row(win, 'audio').getByRole('slider', { name: 'Time of the sound playing', exact: true });
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await clickAlong(win, bar, 0.6);
  await expect.poll(() => seekTo(win)).toBeGreaterThan(60_000);
  const moved = await seekTo(win);
  await next('PageDown', 'a clicker’s Next after the time bar');
  expect(await seekTo(win)).toBe(moved);
  await reachedWithTab(win, bar);
  await win.keyboard.press('PageDown');
  await expect.poll(() => seekTo(win)).toBeLessThan((moved ?? 0) - 10_000);
  await stays('reached with Tab, Page Down is the bar’s');

  // A tick box and a list.
  await openSection(win, 'stage');
  const tick = win.getByRole('checkbox', { name: 'Flash as it comes up' });
  const was = await tick.isChecked();
  await tick.click();
  await expect(tick).toBeChecked({ checked: !was });
  await next('Space', 'Space after a tick');
  await next('PageDown', 'a clicker’s Next after a tick');
  await expect(tick).toBeChecked({ checked: !was });
  await win.keyboard.press('F9');
  await expect.poll(() => slideNow(win), { message: 'Oops after a tick' }).toBe(--at);
  const list = win.getByRole('combobox', { name: 'Size of the stage message' });
  const chosen = await list.inputValue();
  await list.focus();
  await next('PageDown', 'a clicker’s Next after a list');
  await expect(list).toHaveValue(chosen);
  await win.keyboard.press('Tab');
  await expect(tick).toBeFocused();
  await win.keyboard.press('Space');
  await expect(tick).toBeChecked({ checked: was });
  await stays('reached with Tab, Space is the tick’s');

  // From New message's window, while its words are typed.
  const made = await openEditor(
    app,
    (await openToolPanel(win, 'messages')).getByRole('button', { name: 'New message' }),
    'messages',
  );
  const words = made.getByRole('textbox', { name: 'Message words' });
  await words.fill('Placeholder message words');
  await words.press('F1');
  await expect.poll(() => slideNow(win), { message: 'F1 there is Clear all' }).toBeNull();
  await words.press('F9');
  await expect.poll(() => slideNow(win), { message: 'F9 there is Oops' }).toBe(at);
  await expect(words).toHaveValue('Placeholder message words');
  await app.close();
});

test('typing in a field of one line, or a menu open: a clicker’s presses are Next and Back, and the words, the caret and the menu stay as they are', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await showExtras(win);
  const { slides, slideNow } = await placeholderSlides(win);
  await win.evaluate(async (presentationId) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const made = await playlists.create('Placeholder Sunday', null, false);
    if (!made.ok) throw new Error(made.message);
    await playlists.addItems(made.ids[0] ?? '', null, [{ kind: 'presentation', presentationId }]);
  }, slides);
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Sunday' }).click();
  await slidesOf(win, 'Placeholder keys').first().click();
  await expect.poll(() => slideNow(win)).toBe(0);

  /** Next, held down, and Back. */
  const clicker = async (page: Page, where: string) => {
    for (let held = 0; held < 3; held++) await page.keyboard.down('PageDown');
    await page.keyboard.up('PageDown');
    await expect.poll(() => slideNow(win), { message: `Next ${where}` }).toBe(1);
    await holdStill(async () => (await slideNow(win)) === 1, 300, 'one press, one slide');
    await page.keyboard.press('PageUp');
    await expect.poll(() => slideNow(win), { message: `Back ${where}` }).toBe(0);
  };
  const clickerWhileTyping = async (page: Page, field: Locator, where: string) => {
    await field.fill('Placeholder');
    for (let left = 0; left < 7; left++) await field.press('ArrowLeft');
    await clicker(page, where);
    await expect(field).toBeFocused();
    expect(
      await field.evaluate((f: HTMLInputElement) => [f.value, f.selectionStart, f.selectionEnd]),
      where,
    ).toEqual(['Placeholder', 4, 4]);
  };

  const playlist = win.getByTestId('open-playlist');
  await playlist.getByRole('button', { name: 'Find in playlist', exact: true }).click();
  await clickerWhileTyping(
    win,
    playlist.getByRole('textbox', { name: 'Find in playlist', exact: true }),
    'in the playlist’s search',
  );
  const search = (await openLibrary(win)).getByTestId('library-search');
  await search.fill('Placeholder');
  await expect(win.getByTestId('search-hit').first()).toBeVisible();
  await clickerWhileTyping(win, search, 'in the library’s search, its list under it');
  await closeLibrary(win);

  await win.getByRole('button', { name: 'Playlist actions' }).click();
  const menu = win.getByRole('menu');
  await expect(menu).toBeVisible();
  await clicker(win, 'with a menu open');
  await expect(menu).toBeVisible();
  await win.keyboard.press('ArrowDown');
  await expect(menu.locator(':focus'), 'its arrows are its own').toHaveCount(1);
  await menu.getByRole('menuitem', { name: 'Save as template…' }).click();
  const dialog = win.getByTestId('save-template');
  await clickerWhileTyping(win, dialog.getByTestId('template-name'), 'in a dialog’s name');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  const made = await openEditor(
    app,
    (await openToolPanel(win, 'messages')).getByRole('button', { name: 'New message' }),
    'messages',
  );
  const name = made.getByRole('textbox', { name: 'Message name' });
  await clickerWhileTyping(made, name, 'in New message’s window');
  const words = made.getByRole('textbox', { name: 'Message words' });
  await words.fill('{place}');
  const list = made.getByRole('combobox', { name: 'How {place} is filled' });
  const how = await list.inputValue();
  await list.focus();
  await clicker(made, 'on a closed list there');
  await expect(list).toHaveValue(how);
  await words.fill('');
  await name.fill('');
  // The window goes on the press, before its answer is back.
  await name.press('Escape').catch(() => undefined);
  await editorClosed(app, 'messages');

  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await chooseMenuItem(app, 'manual');
  await clickerWhileTyping(
    win,
    win.getByTestId('manual').getByRole('searchbox', { name: 'Search the manual' }),
    'in Simple Mode, in the manual’s search',
  );
  await app.close();
});
