import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { neverMoves } from '../helpers/seeing/every-frame';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestTone } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The owner, 23 Dec 2026: "in simple mode, the whole right panel from live part to bottom shaking like an earthquake".
 * Between about 700 and 830 px tall the column under LIVE measured itself again at every frame: two of its gaps said
 * how much they could give and gave nothing, so its sums never came out. At each height here the column is measured for
 * 20 frames with nobody touching it: every part stays exactly where it is.
 */
/** How long each answer is watched after it is there: 32 sizes, two answers in each. */
const FRAMES = 10;
const HEIGHTS = [690, 710, 730, 745, 755, 760, 765, 770, 775, 785, 800, 815, 830, 850, 900];

test('Simple Mode’s right column stands still at every height of the window', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const column = win.getByTestId('column-right');
    await expect(column).toBeVisible();
    const sizes: (readonly [number, number])[] = [
      ...[1180, 1440].flatMap((width) => HEIGHTS.map((height) => [width, height] as const)),
      // Windows: a 1920 × 1080 laptop at 125 %, the commonest one, and at 150 %, and a 1366 × 768 one at 125 %.
      [1520, 777],
      [1264, 633],
      [1077, 527],
    ];
    for (const [width, height] of sizes) {
      await sizeOperatorWindow(app, win, { width, height });
      const moved = await column.evaluate(async (root) => {
        const frame = () => new Promise((done) => requestAnimationFrame(done));
        // The answer to the new size may take a few frames; after that nothing has a reason to move.
        for (let i = 0; i < 12; i++) await frame();
        // Not the warm-up drawn once behind LIVE, which nobody sees and which takes itself away.
        const parts = [...root.querySelectorAll('[data-testid], button')].filter(
          (el) => !el.closest('[data-chip-warm-up]'),
        );
        // What nobody found has not moved either: LIVE's picture and its two keys are among what is measured.
        for (const id of ['live-preview', 'show-back', 'show-next'])
          if (!parts.some((el) => el.getAttribute('data-testid') === id))
            throw new Error(`Not measured: ${id}`);
        const place = (el: Element) => Math.round(el.getBoundingClientRect().top * 10) / 10;
        const at = parts.map(place);
        const out = new Set<string>();
        for (let i = 0; i < 20; i++) {
          await frame();
          parts.forEach((el, n) => {
            // One taken away meanwhile (a finished fade's old picture) has not moved.
            if (el.isConnected && place(el) !== at[n])
              out.add(el.getAttribute('data-testid') ?? el.textContent);
          });
        }
        return [...out];
      });
      expect(moved, `moved by itself at ${String(width)} × ${String(height)}`).toEqual([]);
    }
  } finally {
    await app.close();
  }
});

/*
 * What comes and goes in the column takes its room from the tools under LIVE, never from LIVE: until alpha.31 the bar of
 * a sound starting made LIVE's block give its spacing in some windows, and LIVE's picture, Back and Next went up 8 to 11
 * px (1180 × 765).
 */
test('Simple Mode: a sound starting and stopping never moves LIVE, Back or Next, at any height of the window', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    const tone = makeTestTone(join(mkdtempSync(join(tmpdir(), 'drashti-still-')), 'Placeholder tone.wav'), {
      seconds: 60,
    });
    const [mediaId = ''] = await importAndGetIds(win, [tone]);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const column = win.getByTestId('column-right');
    await expect(column).toBeVisible();
    const still = ['live-preview', 'show-back', 'show-next', 'next-line'].map(
      (id) => `[data-testid="column-right"] [data-testid="${id}"]`,
    );
    const bars = win.getByTestId('time-bar-row');
    for (const width of [1180, 1440])
      for (const height of [700, 715, 730, 745, 757, 765, 773, 781, 790, 805, 819, 820, 831, 850, 875, 900]) {
        const at = `${String(width)} × ${String(height)}`;
        await sizeOperatorWindow(app, win, { width, height });
        await neverMoves(
          win,
          still,
          `a sound up at ${at}`,
          async () => {
            await win.evaluate(
              (id) =>
                (globalThis as PageGlobals).drashti.engine.dispatch({
                  type: 'playAudio',
                  audio: {
                    id: 'placeholder-tone',
                    title: 'Placeholder tone',
                    mediaId: id,
                    volume: 0,
                    loop: true,
                  },
                }),
              mediaId,
            );
            await expect(bars).toHaveCount(1);
          },
          FRAMES,
        );
        await neverMoves(
          win,
          still,
          `the sound gone at ${at}`,
          async () => {
            await win.evaluate(() =>
              (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'audio' }),
            );
            await expect(bars).toHaveCount(0);
          },
          FRAMES,
        );
      }
  } finally {
    await app.close();
  }
});
