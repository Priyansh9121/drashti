import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { neverMoves } from '../helpers/seeing/every-frame';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady, slidesOf } from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestImage } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A picture on the screens brings the live zoom's buttons. In Simple Mode they opened the time bars' room with no bar in
 * it, 76 px of nothing under Up next, while the tools at the foot of the column were cut; in Pro Mode they stood on the
 * Up next line and cut what comes next to "Nothing n…". They are beside the LIVE word in both modes since alpha.31:
 * they take nothing from what is under them, and Back, Next and Oops never move for them, nor for what comes next.
 */

const box = async (win: Page, id: string) => {
  const at = await win.getByTestId(id).boundingBox();
  if (!at) throw new Error(`${id} is not drawn`);
  return at;
};
const putUp = (win: Page, mediaId: string) =>
  win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'image', fit: 'fit', loop: false },
      }),
    mediaId,
  );
const clearAll = (win: Page) =>
  win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));

async function withPicture(
  run: (app: Awaited<ReturnType<typeof launchApp>>['app'], win: Page, id: string) => Promise<void>,
) {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-zoom-line-')), 'Placeholder picture.png');
    const picture = await makeTestImage(win, file, { width: 640, height: 360, color: '#1d4e89' });
    const [id = ''] = await importAndGetIds(win, [picture]);
    await run(app, win, id);
  } finally {
    await app.close();
  }
}

test('Simple Mode: a picture going up takes no room from what is under Up next', async () => {
  await withPicture(async (app, win, id) => {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    for (const [width, height] of [
      [1440, 831],
      [1024, 645],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      await neverMoves(
        win,
        ['[data-testid="live-rest"]'],
        `a picture up and gone at ${String(width)} × ${String(height)}`,
        async () => {
          await putUp(win, id);
          await expect(win.getByTestId('live-zoom')).toBeVisible();
          await clearAll(win);
          await expect(win.getByTestId('live-zoom')).toHaveCount(0);
        },
      );
    }
  });
});

test('Pro Mode: Back, Next and Oops stay where they are, something next or nothing, the zoom buttons up or not', async () => {
  test.setTimeout(120_000);
  await withPicture(async (app, win, id) => {
    for (const [width, height] of [
      [1024, 700],
      [1280, 720],
      [1440, 831],
      [1920, 1080],
    ] as const) {
      const at = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      const still = (state: string, act: () => Promise<void>) =>
        neverMoves(
          win,
          ['live-preview', 'show-back', 'show-next', 'show-oops'].map((id) => `[data-testid="${id}"]`),
          `${state} at ${at}`,
          act,
        );
      const words = win.getByTestId('up-next-words').locator('span').last();
      const whole = async (state: string) => {
        const cut = await words.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(cut, `${state} at ${at}: what comes next is not cut`).toBeLessThanOrEqual(0);
      };
      // Each begins where the one before it ended, so all of them stand where they did with nothing up and nothing next.
      await still('a slide next', async () => {
        await whole('nothing next');
        await slidesOf(win, KIRTAN).nth(1).click();
        await expect(win.getByTestId('next-up')).toHaveAttribute('data-kind', 'slide');
        await expect(win.getByTestId('live-zoom')).toHaveCount(0);
      });
      await still('the zoom buttons', async () => {
        await clearAll(win);
        await putUp(win, id);
        await expect(win.getByTestId('live-zoom')).toBeVisible();
      });
      await whole('a picture up');
      // All that line can hold at once: Black-out in words, and Keep this zoom.
      await still('zoomed and Black-out', async () => {
        await win.getByTestId('live-zoom-in').click();
        await expect(win.getByTestId('live-zoom-keep')).toBeVisible();
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on: true }),
        );
        await expect(
          win.locator('[data-live-give="gap"]').filter({ has: win.locator('#live-preview-title') }),
        ).toContainText('Black-out');
      });
      const [live, zoom] = [await box(win, 'live-preview'), await box(win, 'live-zoom')];
      expect(zoom.y + zoom.height, `over LIVE’s picture at ${at}`).toBeLessThanOrEqual(live.y);
      expect(zoom.x + zoom.width, `inside LIVE’s width at ${at}`).toBeLessThanOrEqual(
        live.x + live.width + 0.5,
      );
      await still('nothing up again', async () => {
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on: false }),
        );
        await clearAll(win);
        await expect(win.getByTestId('live-zoom')).toHaveCount(0);
      });
    }
  });
});
