import { expect, type ElectronApplication, type Page } from '@playwright/test';
import {
  launchApp,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  relaunchApp,
  type PageGlobals,
} from '../helpers/helpers';
import { holdOpeningFromItsStart } from '../pictures/opening-hold';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Drashti starting again with its opening, held still as it begins, for the tests and the film of the window that
 * builds itself (alpha.31, motion/showpieces/window-build.ts). Placeholder names only.
 */
export const LIVELY = {
  DRASHTI_TEST_MOTION_AT_START: 'lively',
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  DRASHTI_TEST_PERFORMANCE: 'capable',
  DRASHTI_TEST_NETWORK_LOCAL: '1',
} as const;

/** A data folder that Today greets at its next start: three playlists, a slide put up from one of them, all off again. */
export async function usedOnce(colour = 's76'): Promise<string> {
  const { app, userData } = await launchApp({ ...LIVELY, ...OWN_APPEARANCE });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(async (look) => {
    const d = (globalThis as PageGlobals).drashti;
    await d.appearance.choose(look);
    const deck = (await d.library.listPresentations())[0];
    if (!deck) throw new Error('no placeholder presentation');
    for (const name of ['Placeholder morning', 'Placeholder youth', 'Placeholder evening']) {
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
      const playlistId = made.ids[0] ?? '';
      const added = await d.playlists.addItems(playlistId, null, [
        { kind: 'presentation', presentationId: deck.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      const row = (await d.playlists.items(playlistId))[0];
      if (!row) throw new Error('no row');
      await d.engine.dispatch({
        type: 'goLive',
        presentationId: deck.id,
        slideIndex: 1,
        playlist: { playlistId, itemId: row.id },
      });
    }
  }, colour);
  await expect
    .poll(() =>
      win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.playlists.today()).continueAt?.slideIndex,
      ),
    )
    .toBe(1);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
  await app.close();
  return userData;
}

/**
 * A data folder whose Gmail has Simple access, so that every start of it is in Simple Mode: the mode is given with the
 * access at the first start, and any other start after a clean quit is in Pro Mode.
 */
export async function simpleUsedOnce(colour = 's76'): Promise<string> {
  const { app, userData } = await launchApp({ ...LIVELY, ...OWN_APPEARANCE }, undefined, { mode: 'simple' });
  const win = await operatorPage(app);
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await win.evaluate((look) => (globalThis as PageGlobals).drashti.appearance.choose(look), colour);
  await app.close();
  return userData;
}

/** Started again with the opening, its photo held still from its start until `letGo`. */
export async function openingHeld(
  userData: string,
  env: Record<string, string> = {},
  size = { width: 1440, height: 860 },
): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await relaunchApp(userData, {
    ...LIVELY,
    ...OWN_APPEARANCE,
    DRASHTI_TEST_OPENING: '1',
    ...env,
  });
  await holdOpeningFromItsStart(app);
  const win = await operatorPage(app);
  // Its parts made, and so held.
  await expect
    .poll(() => win.getByTestId('opening').evaluate((root) => root.getAnimations({ subtree: true }).length), {
      intervals: [50],
      timeout: 15_000,
    })
    .toBeGreaterThan(0);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, size);
  await expect(win.locator('[data-testid="today"], [data-testid="simple-mode"]')).toBeVisible();
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  // Nothing but these animations' own pause holds it any more.
  await expect(win.getByTestId('opening')).toHaveAttribute('data-opening-held', 'false');
  return { app, win };
}

/** The photo goes on from where it is, a moment before it clears. */
export const letGo = (win: Page) =>
  win.getByTestId('opening').evaluate((root) => {
    for (const a of root.getAnimations({ subtree: true })) {
      Reflect.deleteProperty(a, 'play');
      a.currentTime = 1400;
      a.play();
    }
  });
