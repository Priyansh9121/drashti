import { expect, test, type Page } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';

/*
 * A held key presses a button once (alpha.31, ui/buttons/held-press.ts). The browser presses the focused button again at every
 * repeat of Enter, and once as a held Space is let go: a held Enter on Next ran through the slides, and a held Space that
 * was Next pressed the Black-out clicked just before once more. Real key repeats in the real window; placeholder words only.
 */
const REPEATS = 6;
type Heard = typeof globalThis & { repeats31: number };

/** `key` held down for `REPEATS` repeats, about as fast as a keyboard's, and let go. */
async function hold(win: Page, key: string): Promise<void> {
  await win.evaluate(() => Object.assign(globalThis, { repeats31: 0 }));
  await win.keyboard.down(key);
  for (let n = 0; n < REPEATS; n++) {
    await letTimePass(win, 35, 'a keyboard repeats a held key about 30 times a second');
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
/** After what `does` the show stands at `at`, and nothing more comes of it a moment later. Every step is tried. */
async function goesTo(
  win: Page,
  at: Awaited<ReturnType<typeof show>>,
  what: string,
  does: () => Promise<void>,
): Promise<void> {
  await does();
  await letTimePass(win, 700, 'a second press would have come through by now');
  expect.soft(await show(win), what).toEqual(at);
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
    });
    // Open in the window: Next starts what is open, and goes on in it.
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByTestId('presentation-row')
      .filter({ hasText: 'Placeholder held keys' })
      .click();
    await closeLibrary(win);

    const next = win.getByTestId('show-next');
    await goesTo(win, { slide: 0, black: false }, 'a click on Next', () => next.click());
    await expect(next).toBeFocused();
    await goesTo(win, { slide: 1, black: false }, 'Enter held on Next', () => hold(win, 'Enter'));

    const black = win.getByTestId('blackout-button');
    await black.click();
    await expect.poll(async () => (await show(win)).black).toBe(true);
    await expect(black).toBeFocused();
    // Next takes the Black-out off by itself, as ever; the button pressed again would put it back.
    await goesTo(win, { slide: 2, black: false }, 'Space held after a click on Black-out', () =>
      hold(win, 'Space'),
    );

    await openLibrary(win);
    await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
    const words = win.getByTestId('words-editor').locator('textarea').first();
    await words.click();
    await win.keyboard.press('a');
    await goesTo(win, { slide: 2, black: false }, 'Space and Enter held in a field', async () => {
      await hold(win, 'Space');
      await hold(win, 'Enter');
    });
    await expect(words).toHaveValue(`a${' '.repeat(REPEATS + 1)}${'\n'.repeat(REPEATS + 1)}`);
  } finally {
    await app.close();
  }
});
