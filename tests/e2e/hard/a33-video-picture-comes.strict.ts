import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeScene } from '../helpers/shows/scenery';

/*
 * A video that has just come in has its picture in the playlist once nobody presses (alpha.33). Until then its row has a
 * plain box: never the browser's sign for a broken picture.
 */
test('a new video’s row never shows a broken picture, and then has its own', async () => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-picture-comes-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = makeScene(join(dir, 'Placeholder clip.webm'), 'sunrise', { seconds: 4 });
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await win.evaluate(async (mediaId) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const made = await playlists.create('Placeholder pictures', null, false);
      if (!made.ok) throw new Error(made.message);
      await playlists.addItems(made.ids[0] ?? '', null, [{ kind: 'media', mediaId }]);
    }, mediaId);
    // Watched in every frame from before its row is drawn.
    await win.evaluate(() => {
      const seen = { none: 0, broken: 0 };
      Object.assign(globalThis, { seen });
      const look = () => {
        for (const img of document.querySelectorAll<HTMLImageElement>('img[data-still]')) {
          if (!img.complete || img.naturalWidth > 0) continue;
          seen.none += 1;
          if (getComputedStyle(img).visibility === 'visible') seen.broken += 1;
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder pictures' }).click();
    const still = win.getByTestId('playlist-item').locator('img[data-still]').first();
    await expect
      .poll(() => still.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 60_000 })
      .toBeGreaterThan(0);
    await expect(still).toBeVisible();
    const seen = await win.evaluate(
      () => (globalThis as unknown as { seen: { none: number; broken: number } }).seen,
    );
    console.log(JSON.stringify(seen));
    expect(seen.none, 'it waited for its picture a while').toBeGreaterThan(0);
    // The frame between the page's word and the next drawing may be counted; no more than that.
    expect(seen.broken).toBeLessThanOrEqual(1);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
