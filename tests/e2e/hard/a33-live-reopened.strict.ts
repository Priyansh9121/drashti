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
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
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

test('nothing on the screens as Drashti, or its window, is back: Next goes by the place the show left, or starts what is open', async () => {
  test.setTimeout(240_000);
  const words = (name: string) =>
    Array.from({ length: 6 }, (_, i) => ({ words: `${name} ${String(i + 1)}`, background: '#102040' }));
  const first = await launchApp(ENV);
  const win = await operatorPage(first.app);
  await operatorReady(win);
  await setUpScreen(win, 'Placeholder Hall', 1);
  const made: string[] = [];
  for (const name of ['Placeholder one', 'Placeholder other'])
    made.push(await makeSlides(win, name, words(name), { kind: 'cut', durationMs: 0 }));
  const opens =
    (await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations())[0]?.id,
    )) ?? '';
  const deck = made.find((id) => id !== opens) ?? '';
  const nothing = { presentationId: null, slideIndex: null };
  const opened = async (page: Page) => {
    await operatorReady(page);
    await letTimePass(page, 1500, 'anything that would go up by itself');
  };
  const slideUp = async (page: Page) => (await snapshot(page)).layers.slide?.slideIndex ?? null;

  // Never anything live, and stopped dead: Next starts what is open, the library's first, as at any start.
  await killApp(first.app);
  const second = await relaunchApp(first.userData, ENV);
  const win2 = await operatorPage(second.app);
  await opened(win2);
  expect(await where(win2)).toMatchObject(nothing);
  await win2.reload();
  await opened(win2);
  expect(await where(win2), 'the window alone').toMatchObject(nothing);
  await win2.keyboard.press('ArrowRight');
  await expect.poll(() => where(win2)).toEqual({ presentationId: opens, slideIndex: 0 });

  // Cleared, and stopped dead: the hall stays dark, and Next goes on from the place it left, as with no stop.
  await goLive(win2, deck, 2);
  await dispatch(win2, { type: 'clearAll' });
  await savedLive(first.userData, (s) => s.slide === null && s.place?.slideIndex === 2);
  await killApp(second.app);
  const third = await relaunchApp(first.userData, ENV);
  const win3 = await operatorPage(third.app);
  await opened(win3);
  expect(await slideUp(win3), 'nothing goes up by itself').toBeNull();
  await win3.keyboard.press('ArrowRight');
  await expect.poll(() => where(win3)).toEqual({ presentationId: deck, slideIndex: 3 });

  // Quit on purpose with it up: nothing is live at the next start, and yesterday's show is not gone on with.
  await third.app.close();
  const fourth = await relaunchApp(first.userData, ENV);
  try {
    const win4 = await operatorPage(fourth.app);
    await opened(win4);
    expect(await where(win4)).toMatchObject(nothing);
    await win4.keyboard.press('ArrowRight');
    await expect.poll(() => where(win4)).toEqual({ presentationId: opens, slideIndex: 0 });
  } finally {
    await fourth.app.close();
  }
});
