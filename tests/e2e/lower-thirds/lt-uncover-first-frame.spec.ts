import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { ltMotion29 } from '../../../src/shared/lower-thirds/motion/kit';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, holdClock, setMovement } from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * sc-pout (alpha.29, C172): the first frame after Black-out, or the Wallpaper, goes from over a looping lower third
 * shows the lower third where its loop is at that moment, never where it was when the cover went up (a pop). Under a
 * cover a still lower third's loop asks for no frame (LowerThirdView, sc-pout), so the drawing that takes the cover
 * off must paint it at the engine's time before that frame is shown.
 *
 * With the output's clock held (DRASHTI_TEST_CLOCK_HOLD), each moment is drawn once and stays: the lower third is
 * drawn at one moment of its loop, covered, the clock moved on under the cover, and the cover taken off; that frame
 * must be, pixel for pixel, the lower third drawn uncovered at the same moment of its loop (a second showing of it,
 * held as long after its own start). The moment the cover went up, half a loop earlier, must look clearly different,
 * or the check could not tell a pop from the right frame. Placeholder words only.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** Well past any in (the longest is under 2 s), on air in its loop. */
const AT_FIRST = 5_000;

async function start() {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const out = await outputPage(app);
    await outputReady(out);
    // Screens follow the room's Movement, and every room starts Calm: the loops play in Bold.
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    return { app, win, out };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/** The lower third's box on the screen, as one picture's pixels (CSS pixels, decoded here). */
async function picture(out: Page): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const layer = out.getByTestId('lower-third-layer');
  await expect(layer).toHaveCount(1);
  const box = await layer.boundingBox();
  if (!box) throw new Error('no lower-third box');
  const clip = {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };
  return decodePng(await out.screenshot({ clip, scale: 'css', animations: 'allow' }));
}

/** How many pixels differ by more than `within` in any channel. */
function differing(a: { rgba: Uint8Array }, b: { rgba: Uint8Array }, within = 6): number {
  const n = Math.min(a.rgba.length, b.rgba.length);
  let off = 0;
  for (let i = 0; i < n; i += 4)
    for (let c = 0; c < 3; c++)
      if (Math.abs((a.rgba[i + c] ?? 0) - (b.rgba[i + c] ?? 0)) > within) {
        off += 1;
        break;
      }
  return off;
}

/** Shows the lower third at a held moment and returns when it started (the engine's shownAt). */
async function show(app: ElectronApplication, win: Page, animation: string, id: string, at: number) {
  await holdClock(app, at);
  const lowerThird = {
    ...lowerThirdInputSchema.parse({
      lines: ['Placeholder name', 'Placeholder role'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'hall',
      animation,
    }),
    id,
  };
  expect((await dispatch(win, { type: 'showLowerThird', lowerThird })).ok).toBe(true);
  const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
  expect(shownAt).toBeGreaterThan(0);
  return shownAt;
}

for (const animation of ['particles-gl', 'plate-breath'])
  for (const cover of ['blackout', 'wallpaper'] as const)
    test(`${animation}: the first frame as ${cover === 'blackout' ? 'Black-out' : 'the Wallpaper'} goes is the loop where it is then, never where it was (C172)`, async () => {
      const motion = ltMotion29(animation);
      if (!motion || motion.loopMs <= 0) throw new Error(`${animation}: no on-air loop`);
      // Half a loop on: as far from where it was as the loop goes.
      const atUncover = AT_FIRST + Math.round(motion.loopMs / 2);
      const { app, win, out } = await start();
      try {
        const layer = out.getByTestId('lower-third-layer');
        const setCover = (on: boolean) =>
          dispatch(win, cover === 'blackout' ? { type: 'setBlackout', on } : { type: 'setWallpaper', on });
        // On air, in its loop, at one moment.
        const shownAt = await show(app, win, animation, 'uncover-a', Date.now() - 120_000);
        await holdClock(app, shownAt + AT_FIRST);
        await expect(layer).toHaveAttribute('data-lt-phase', 'still');
        const coveredAt = await picture(out);
        // Covered, the loop moves on unseen, and the cover goes.
        expect((await setCover(true)).ok).toBe(true);
        await expect(out.getByTestId(cover)).toHaveCount(1);
        await holdClock(app, shownAt + atUncover);
        expect((await setCover(false)).ok).toBe(true);
        await expect(out.getByTestId(cover)).toHaveCount(0);
        await expect(layer).toHaveAttribute('data-lt-phase', 'still');
        const uncovered = await picture(out);
        // The same lower third drawn uncovered, as long after its own start: taken off, gone, shown again.
        expect((await dispatch(win, { type: 'hideLowerThird' })).ok).toBe(true);
        await holdClock(app, Date.now() + 60_000);
        await expect(layer).toHaveCount(0);
        const again = await show(app, win, animation, 'uncover-b', Date.now() - 120_000);
        await holdClock(app, again + atUncover);
        await expect(layer).toHaveAttribute('data-lt-phase', 'still');
        const reference = await picture(out);
        expect([uncovered.width, uncovered.height]).toEqual([reference.width, reference.height]);
        // The loop really moved between the two moments: a pop would show.
        const moved = differing(coveredAt, reference);
        expect(moved, `${animation}: its loop moves between the two moments (pixels)`).toBeGreaterThan(200);
        // The first frame uncovered is the loop where it is then.
        const off = differing(uncovered, reference);
        console.log(
          `C172 ${animation} ${cover}: moved ${String(moved)} px, uncovered off by ${String(off)} px`,
        );
        expect(off, `${animation}: uncovered as drawn uncovered (pixels)`).toBeLessThanOrEqual(
          Math.floor(moved / 50),
        );
      } finally {
        await holdClock(app, null).catch(() => 0);
        await app.close();
      }
    });
