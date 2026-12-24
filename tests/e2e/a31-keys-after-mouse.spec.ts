import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  closeLibrary,
  holdStill,
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
} from './helpers';
import { engineState, goLive, makeSlides } from './placeholder-slides';
import { makeTestTone } from './test-media';
import { clickAlong, dispatch, row } from './time-bar-helpers';
import { openEditor, openToolPanel } from './tool-window';

/*
 * What the mouse was on last never takes the show's keys (alpha.31): until then a clicker's Next after a sound level was
 * clicked turned the hall's sound down by ten and left the slide standing, after LIVE's time bar it sent what plays 30 s
 * back, and after a tick or a list it did nothing. Reached with Tab, each keeps its keys. And the F-keys act from New
 * message's own window.
 */
const seekTo = async (win: Page) => (await engineState(win)).layers.audio?.seek?.toMs ?? null;

/** Off it and back on it with the keyboard. */
async function reachedWithTab(win: Page, control: Locator): Promise<void> {
  await win.keyboard.press('Shift+Tab');
  await expect(control).not.toBeFocused();
  await win.keyboard.press('Tab');
  await expect(control).toBeFocused();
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
  const slides = await makeSlides(
    win,
    'Placeholder keys',
    Array.from({ length: 12 }, (_, i) => ({ words: `Placeholder words ${String(i + 1)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  // Chosen in the library too, as an operator's would be: else Next starts the one that is (operator/actions.ts).
  const presentation = (await openLibrary(win))
    .getByTestId('presentation-row')
    .filter({ hasText: 'Placeholder keys' });
  await presentation.click();
  await expect(presentation).toHaveAttribute('aria-current', 'true');
  await closeLibrary(win);
  /** Its slide on the screens; null with none, or with another presentation's. */
  const slideNow = async (page: Page) => {
    const { slide } = (await engineState(page)).layers;
    return slide?.presentationId === slides ? slide.slideIndex : null;
  };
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
