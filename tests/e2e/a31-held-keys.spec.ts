import { expect, test, type Page } from '@playwright/test';
import {
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';

/*
 * A held key presses a button once (alpha.31, ui/held-press.ts). The browser presses the focused button again at every
 * repeat of Enter, and once as a held Space is let go: a held Enter on Next ran through the slides, and a held Space that
 * was Next took off the Black-out clicked just before. Real key repeats in the real window; placeholder words only.
 */
const REPEATS = 6;
type Heard = typeof globalThis & { repeats31: number };

/** `key` held down for `REPEATS` repeats, about as fast as a keyboard's, and let go. */
async function hold(win: Page, key: string): Promise<void> {
  await win.evaluate(() => Object.assign(globalThis, { repeats31: 0 }));
  await win.keyboard.down(key);
  for (let n = 0; n < REPEATS; n++) {
    await win.waitForTimeout(35);
    await win.keyboard.down(key);
  }
  await win.keyboard.up(key);
  expect(await win.evaluate(() => (globalThis as Heard).repeats31), `${key} repeats heard`).toBe(REPEATS);
}
const show = (win: Page) =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    return { slide: state.live.slideIndex, black: state.blackout };
  });
/** What `does` is one Next, or none, and nothing more comes of it a moment later. Every step is tried, one red or not. */
async function goesOn(win: Page, by: 0 | 1, what: string, does: () => Promise<void>): Promise<void> {
  const from = await show(win);
  await does();
  await letTimePass(win, 700, 'a second press would have come through by now');
  expect.soft(await show(win), what).toEqual({ slide: (from.slide ?? 0) + by, black: from.black });
}

test('a held Enter on Next is one Next, a held Space after a click on Black-out is one Next and no second Black-out, and both type in a field as ever', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      addEventListener(
        'keydown',
        (event) => {
          if (event.repeat) (globalThis as Heard).repeats31++;
        },
        true,
      );
      const words = Array.from({ length: 20 }, (_, n) => `Placeholder slide ${String(n + 1)}`).join('\n\n');
      const deck = await d.library.newFromWords('Placeholder held keys', words);
      if (!deck.ok) throw new Error(deck.message);
      await d.engine.dispatch({
        type: 'goLive',
        presentationId: deck.id,
        slideIndex: 0,
        arrangementId: null,
        playlist: null,
      });
    });
    await expect.poll(() => show(win)).toEqual({ slide: 0, black: false });

    const next = win.getByTestId('show-next');
    await goesOn(win, 1, 'a click on Next', () => next.click());
    await expect(next).toBeFocused();
    await goesOn(win, 1, 'Enter held on Next', () => hold(win, 'Enter'));

    const black = win.getByTestId('blackout-button');
    await black.click();
    await expect.poll(async () => (await show(win)).black).toBe(true);
    await expect(black).toBeFocused();
    await goesOn(win, 1, 'Space held after a click on Black-out', () => hold(win, 'Space'));

    await openLibrary(win);
    await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
    const words = win.getByTestId('words-editor').locator('textarea').first();
    await words.click();
    await win.keyboard.press('a');
    await goesOn(win, 0, 'Space and Enter held in a field', async () => {
      await hold(win, 'Space');
      await hold(win, 'Enter');
    });
    await expect(words).toHaveValue(`a${' '.repeat(REPEATS + 1)}${'\n'.repeat(REPEATS + 1)}`);
  } finally {
    await app.close();
  }
});
