import { expect, type Page, test } from '@playwright/test';
import {
  closeLibrary,
  NO_PLACEHOLDERS,
  openLibrary,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { applyRun, launchMotionApp, MOTION_RUNS } from '../helpers/operator-motion-native';
import { livelyOnAChip } from '../helpers/seeing/watch-movement';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A window with nothing to go on with yet (alpha.32; the owner, 28 Dec 2026: "when no playlists or folders in, or no
 * content in, keep nothing in middle, just jai swaminarayan, and just an import button which is moving, and new playlist
 * on left side which is also moving"). Placeholder names only.
 */

/** The two keys' own movements that run now: the key's lift, its shadow, and its icon. */
const moving = (win: Page) =>
  win.evaluate(() =>
    [
      ...new Set(
        document
          .getAnimations()
          .filter((a) => a instanceof CSSAnimation && a.playState === 'running')
          .map((a) => (a as CSSAnimation).animationName)
          .filter((name) => name.startsWith('floating')),
      ),
    ].sort(),
  );
const ALL = ['floating-import', 'floating-lift', 'floating-new', 'floating-shadow'];

test('an empty window has its greeting and a moving Import in the middle and a moving New playlist on the left, still under the mouse, while live and with less movement', async () => {
  const { app, win } = await launchMotionApp(NO_PLACEHOLDERS);
  try {
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const bold = MOTION_RUNS.find((run) => run.label === 'Bold');
    if (!bold) throw new Error('no Bold');
    await applyRun(win, bold);
    await livelyOnAChip(win);
    // The quiet tests' window lies behind the others, where nothing moves by itself.
    const seen = (is: 'yes' | 'no') =>
      win.evaluate((is) => {
        document.documentElement.dataset['windowVisible'] = is;
      }, is);
    await seen('no');
    await expect.poll(() => moving(win)).toEqual([]);
    await seen('yes');
    await win.mouse.move(720, 700);
    await expect.poll(() => moving(win)).toEqual(ALL);

    const middle = win.getByTestId('start-here');
    const left = win.getByRole('group', { name: 'No playlists yet' });
    const importKey = middle.getByRole('button');
    const newKey = left.getByRole('button');
    await expect(importKey).toHaveText(['Import…'], { useInnerText: true });
    await expect(newKey).toHaveText(['New playlist'], { useInnerText: true });
    expect((await middle.innerText()).split('\n').filter((line) => line.trim() !== '')).toEqual([
      'જય સ્વામિનારાયણ',
      'Import…',
    ]);
    // Each truly goes up and comes back, by its own box.
    for (const key of [importKey, newKey])
      expect(
        await key.evaluate(async (el) => {
          let least = Infinity;
          let most = -Infinity;
          for (const from = performance.now(); performance.now() - from < 4400;) {
            await new Promise((drawn) => requestAnimationFrame(drawn));
            const { top } = el.getBoundingClientRect();
            least = Math.min(least, top);
            most = Math.max(most, top);
          }
          return most - least;
        }),
      ).toBeGreaterThan(6);

    // Under the mouse it waits, so it is easily pressed; Import opens its menu.
    await importKey.hover();
    await expect.poll(() => moving(win)).toEqual(['floating-lift', 'floating-new', 'floating-shadow']);
    await importKey.click();
    await expect(win.getByRole('menuitem', { name: 'Files…' })).toBeVisible();
    await win.keyboard.press('Escape');

    // Covered by the Library, the left one rests.
    await win.mouse.move(720, 700);
    await openLibrary(win);
    await expect.poll(() => moving(win)).toEqual(['floating-import', 'floating-lift', 'floating-shadow']);
    await closeLibrary(win);
    await expect.poll(() => moving(win)).toEqual(ALL);

    // While anything is live, nothing here moves.
    const dispatch = (action: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
      win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
    await win.mouse.move(720, 700);
    await dispatch({ type: 'setBlackout', on: true });
    await expect.poll(() => moving(win)).toEqual([]);
    await dispatch({ type: 'setBlackout', on: false });
    await expect.poll(() => moving(win)).toEqual(ALL);

    await win.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => moving(win)).toEqual([]);
    await win.emulateMedia({ reducedMotion: 'no-preference' });

    // New playlist makes one, and its key is gone with the empty list; the middle has the playlist itself.
    await newKey.click();
    // Its name first, as every new playlist's.
    await win.keyboard.press('Enter');
    await expect(win.getByTestId('playlist-node')).toHaveCount(1);
    await expect(left).toHaveCount(0);
  } finally {
    await app.close();
  }
});
