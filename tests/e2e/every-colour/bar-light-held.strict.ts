import { expect, test } from '@playwright/test';
import { frameLight, redSwings, redWatch, swings } from '../../../src/shared/stream/flash';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * One pass of the light over a colour's bar, on a held clock, 60 pictures for each of its seconds: the bar alone, judged as
 * if it were the whole screen (in the window it is about a fifteenth), whole, in quarters and in 24 upright strips. The
 * app's own rest between passes (LookMotion.tsx passOver) goes on by the real clock while the pictures are taken, which is
 * longer than that rest: a pass it starts meanwhile is taken away before the next picture, and counted (`laterPasses`).
 *   A31_COLOURS=s78,s76   those colours alone
 */
const FPS = 60;
const STRIPS = 24;
test('one pass over the bar, held', async () => {
  test.setTimeout(1_800_000);
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_MOTION_AT_START: 'calm',
  });
  try {
    const win = await operatorPage(app);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-opened', '');
    for (const id of (process.env['A31_COLOURS'] ?? 's78,s76,s79,s80,s81').split(',')) {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(false));
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(true));
      const length = () =>
        win.evaluate(() => {
          const [a] = document.querySelector('[data-look-touch="sweep"]')?.getAnimations() ?? [];
          a?.pause();
          return Number(a?.effect?.getTiming().duration ?? 0);
        });
      await expect.poll(length, { timeout: 12_000 }).toBeGreaterThan(1000);
      const ms = await length();
      const clip = await win.locator('[data-header]').first().boundingBox();
      if (!clip) throw new Error('no bar');
      const size = await win.evaluate(() => innerWidth * innerHeight);
      const watch = redWatch();
      const frames: ReturnType<typeof frameLight>[] = [];
      const strips: number[][] = [];
      let laterPasses = 0;
      for (let t = 0; t < ms; t += 1000 / FPS) {
        laterPasses += await win.evaluate(async (at) => {
          const [held, ...later] = document.querySelector('[data-look-touch="sweep"]')?.getAnimations() ?? [];
          if (!held) throw new Error('the held pass is gone');
          for (const a of later) a.cancel();
          held.currentTime = at;
          await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));
          return later.length;
        }, t);
        const { rgba, width, height } = decodePng(await win.screenshot({ clip, scale: 'css' }));
        frames.push(frameLight(rgba, width, height, 1, watch));
        const wide = Math.floor(width / STRIPS);
        strips.push(
          Array.from({ length: STRIPS }, (_, n) => {
            const part = new Uint8Array(wide * height * 4);
            for (let y = 0; y < height; y++)
              for (let x = 0; x < wide * 4; x++)
                part[y * wide * 4 + x] = rgba[(y * width + n * wide) * 4 + x] ?? 0;
            return frameLight(part, wide, height, 1).mean;
          }),
        );
      }
      const of = (series: number[]) => ({
        ...swings(series, FPS),
        range: Number((Math.max(...series) - Math.min(...series)).toFixed(3)),
      });
      const parts = Array.from({ length: STRIPS }, (_, n) => of(strips.map((s) => s[n] ?? 0)));
      const most = (key: 'worst' | 'legs' | 'range') => Math.max(...parts.map((p) => p[key]));
      const said = {
        pictures: frames.length,
        seconds: ms / 1000,
        laterPasses,
        barOfWindow: Number(((clip.width * clip.height) / size).toFixed(3)),
        whole: of(frames.map((f) => f.mean)),
        quarters: [0, 1, 2, 3].map((q) => of(frames.map((f) => f.quad[q] ?? 0)).worst),
        strips: { worst: most('worst'), legs: most('legs'), range: most('range') },
        red: redSwings(frames, FPS),
      };
      console.log(`BAR-LIGHT ${id} ${JSON.stringify(said)}`);
      expect.soft(said.whole.range + said.strips.range, `${id}: the light was seen`).toBeGreaterThan(0);
      for (const n of [said.whole.worst, ...said.quarters, said.strips.worst, said.red])
        expect.soft(n, id).toBeLessThanOrEqual(3);
    }
  } finally {
    await app.close();
  }
});
