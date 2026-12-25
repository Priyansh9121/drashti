import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { canvasPixels, near } from '../helpers/seeing/pixels';
import { drawPicture, plain } from '../helpers/shows/placeholder-slides';

/*
 * sc-pout (alpha.29): a wallpaper is drawn again only at its changes (render/wallpaper/wallpaper-look.ts: just before each fade
 * and at each step), no longer ten times a second. Its fade must still be painted frame by frame from its very start,
 * and the picture must step on as before. The hall's frames are recorded in its page over two steps: each fade rises
 * from nothing to whole, a frame at a time, starting at its start, and the hall's pixels show the first picture,
 * then the second, then the first again. Generated pictures only, two plain colours.
 */

const SECONDS_EACH = 3;
const FADE_MS = 1000;
const A: [number, number, number] = [60, 90, 140];
const B: [number, number, number] = [140, 90, 60];

interface Sample {
  index: string;
  /** The incoming picture's opacity, as the frame painted it; -1 while there is none. */
  next: number;
}

test('a wallpaper going round fades frame by frame from its start, though it is drawn again only at its changes', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpaper-fade-'));
  const [a = '', b = ''] = await importAndGetIds(win, [
    await drawPicture(win, join(dir, 'Placeholder fade a.png'), plain(A.join(',')), {
      width: 1920,
      height: 1080,
    }),
    await drawPicture(win, join(dir, 'Placeholder fade b.png'), plain(B.join(',')), {
      width: 1920,
      height: 1080,
    }),
  ]);
  expect(a).not.toBe('');
  expect(b).not.toBe('');
  await win.evaluate(
    async ({ a, b, secondsEach, fadeMs }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.wallpapers.add([a], null);
      if (!made.ok) throw new Error(made.message);
      const id = made.ids[0] ?? '';
      const more = await d.wallpapers.add([b], id);
      if (!more.ok) throw new Error(more.message);
      const timed = await d.wallpapers.setTiming(id, { secondsEach, fadeMs });
      if (!timed.ok) throw new Error(timed.message);
      const chose = await d.wallpapers.choose(id);
      if (!chose.ok) throw new Error(chose.message);
    },
    { a, b, secondsEach: SECONDS_EACH, fadeMs: FADE_MS },
  );
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await expect(hall.getByTestId('scene').first()).toHaveAttribute('data-nothing-up', 'wallpaper');

  // Every frame of the hall over two steps: which picture is up, and the incoming one's opacity as painted.
  await hall.evaluate(() => {
    const log: { index: string; next: number }[] = [];
    (globalThis as { poutFade?: typeof log }).poutFade = log;
    const frame = () => {
      const root = document.querySelector<HTMLElement>('[data-layer="wallpaper-picture"]');
      const next = root?.querySelector<HTMLElement>('[data-wallpaper-role="next"]');
      log.push({
        index: root?.dataset['wallpaperIndex'] ?? '',
        next: next ? Number(next.style.opacity === '' ? '1' : next.style.opacity) : -1,
      });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await letTimePass(
    hall,
    2 * SECONDS_EACH * 1000 + 500,
    'two steps of the wallpaper, a fade in each, are recorded',
  );
  const samples = await hall.evaluate(() => (globalThis as { poutFade?: Sample[] }).poutFade ?? []);

  // Each whole fade seen: from a frame of the incoming picture at nothing, through frames part-way, to the step on.
  const fades: number[][] = [];
  for (let i = 1; i < samples.length; i++) {
    const was = samples[i - 1];
    const now = samples[i];
    if (!was || !now || was.next !== 0 || now.next <= 0 || now.index !== was.index) continue;
    const values: number[] = [];
    let j = i;
    for (; j < samples.length && samples[j]?.index === was.index; j++) values.push(samples[j]?.next ?? -1);
    if (j < samples.length) fades.push(values);
  }
  expect(fades.length, `whole fades seen in ${String(samples.length)} frames`).toBeGreaterThanOrEqual(1);
  for (const values of fades) {
    const part = values.filter((v) => v > 0 && v < 1);
    // A 1 s fade at the screen's rate: painted a frame at a time (generous for a busy test computer).
    expect(part.length, `frames part-way: ${values.join(' ')}`).toBeGreaterThanOrEqual(15);
    // From its start: the first frame of it is still near nothing (smoothstep of a fifth of the fade is 0.104).
    expect(values[0] ?? 1, `its first frame: ${values.join(' ')}`).toBeLessThan(0.11);
    // Rising only.
    for (let k = 1; k < values.length; k++)
      expect(values[k] ?? -1, `rising: ${values.join(' ')}`).toBeGreaterThanOrEqual(values[k - 1] ?? 2);
  }

  // The hall's pixels: the pictures in turn, the second, then the first again.
  const centre = [{ x: 960, y: 540 }];
  await expect
    .poll(async () => near((await canvasPixels(hall, centre))[0], B, 18), { timeout: 10_000 })
    .toBe(true);
  await expect
    .poll(async () => near((await canvasPixels(hall, centre))[0], A, 18), { timeout: 10_000 })
    .toBe(true);
  await app.close();
});
