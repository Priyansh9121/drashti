import { expect, type Page, test } from '@playwright/test';
import {
  killApp,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  relaunchApp,
  savedLive,
  setUpScreen,
} from '../helpers/helpers';
import { snapshot } from '../helpers/seeing/time-bar-helpers';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * Next right after Drashti, or its window, is back in the middle of a show (alpha.33, hard testing): a presentation up
 * from the library goes on to its next slide, never to the first slide of the presentation the library opens by itself.
 * Placeholder words only.
 */

const ENV = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };
const where = async (win: Page) => {
  const { live } = await snapshot(win);
  return { presentationId: live.presentationId, slideIndex: live.slideIndex };
};

for (const wait of [0, 1500])
  test(`Next ${String(wait)} ms after Drashti, or its window, is back goes on with what is live`, async () => {
    test.setTimeout(180_000);
    const first = await launchApp(ENV);
    const win = await operatorPage(first.app);
    await operatorReady(win);
    await setUpScreen(win, 'Placeholder Hall', 1);
    const words = (name: string) =>
      Array.from({ length: 6 }, (_, i) => ({ words: `${name} ${String(i + 1)}`, background: '#102040' }));
    const made: string[] = [];
    for (const name of ['Placeholder one', 'Placeholder other'])
      made.push(await makeSlides(win, name, words(name), { kind: 'cut', durationMs: 0 }));
    // The one live is not the one the library opens by itself.
    const opens = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id,
    );
    const deck = made.find((id) => id !== opens) ?? '';
    await goLive(win, deck, 2);
    await savedLive(first.userData, (s) => s.slide?.presentationId === deck && s.slide.slideIndex === 2);
    await killApp(first.app);

    const second = await relaunchApp(first.userData, ENV);
    try {
      const again = await operatorPage(second.app);
      await operatorReady(again);
      const hall = await outputPage(second.app);
      await expect.poll(() => where(again)).toEqual({ presentationId: deck, slideIndex: 2 });
      await letTimePass(again, wait, 'a person looks at the window before Next');
      await again.keyboard.press('ArrowRight');
      await expect.poll(() => where(again)).toEqual({ presentationId: deck, slideIndex: 3 });
      await expect(hall.locator('[data-layer="slide"]')).toContainText('4');

      // The window alone, opened again.
      await again.reload();
      await operatorReady(again);
      await letTimePass(again, wait, 'a person looks at the window before Next');
      await again.keyboard.press('ArrowRight');
      await expect.poll(() => where(again)).toEqual({ presentationId: deck, slideIndex: 4 });
      await expect(hall.locator('[data-layer="slide"]')).toContainText('5');
    } finally {
      await second.app.close();
    }
  });
