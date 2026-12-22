import { expect, type Page, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, letTimePass, operatorPage, operatorReady } from './helpers';
import { APPROVED_COLOURS_30 } from '../../src/shared/appearance/approved-look30';

/*
 * The black and white Ultra Pro Max colours (the owner, 23 Dec 2026: "ultra pro max with white and black, extreme"): each
 * stands in a room of polished stone or silk, one picture in two lights. Here in the real window: both pictures come, and
 * no point of either is ever nearer the words than the shade their 7 to 1 was summed with (`rmx`; the sums are in
 * moving-light31.test.ts); the light changes; and it rests with Motion Off, and is gone in a colour without a room.
 */
const ROOMS = APPROVED_COLOURS_30.filter((c) => c.t.rm !== 'none');
const choose = async (win: Page, id: string) => {
  await win.evaluate((i) => (globalThis as PageGlobals).drashti.appearance.choose(i), id);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
};
/** Each picture's darkest and lightest shade, read whole; null until both have come. */
const shades = (win: Page) =>
  win.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLImageElement>('[data-room31]')];
    if (all.length !== 2 || all.some((i) => i.hidden || !i.complete || !i.naturalWidth)) return null;
    return all.map((image) => {
      const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
      const ink = canvas.getContext('2d');
      if (!ink) throw new Error('no canvas');
      ink.drawImage(image, 0, 0);
      const { data } = ink.getImageData(0, 0, canvas.width, canvas.height);
      let [low, high] = [255, 0];
      data.forEach((v, i) => {
        if (i % 4 === 3) return;
        low = Math.min(low, v);
        high = Math.max(high, v);
      });
      return {
        name: /[a-z]+-[a-z]+-[12](?=-[^/]*$)/u.exec(image.src)?.[0] ?? image.src,
        low,
        high,
      };
    });
  });
const lights = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-room31]')].map(
      (i) => `${i.style.opacity} ${i.style.transform}`,
    ),
  );

test('six rooms of stone and silk: never past the shade their words allow, their light changing, and at rest with Motion Off', async () => {
  expect(ROOMS.map((c) => c.t.rm)).toEqual([
    'midnight-diamond',
    'midnight-silk',
    'midnight-marble',
    'white-marble',
    'white-diamond',
    'white-silk',
  ]);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const { id, name, dark, t } of ROOMS) {
      await choose(win, id);
      await expect
        .poll(async () => (await shades(win))?.map((s) => s.name), { message: name })
        .toEqual([`${t.rm}-1`, `${t.rm}-2`]);
      const edge = parseInt(t.rmx.slice(1, 3), 16);
      for (const s of (await shades(win)) ?? []) {
        if (dark) expect(s.high, `${name}: the lightest point of ${s.name}`).toBeLessThanOrEqual(edge);
        else expect(s.low, `${name}: the darkest point of ${s.name}`).toBeGreaterThanOrEqual(edge);
        expect(s.high - s.low, `${name}: ${s.name} is a picture, not a flat ground`).toBeGreaterThan(100);
      }
    }
    if ((await win.locator('html').getAttribute('data-moving')) === 'moving') {
      const before = await lights(win);
      await expect.poll(() => lights(win), { message: 'its light changes' }).not.toEqual(before);
    }
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(false));
    await expect(win.locator('html')).not.toHaveAttribute('data-moving', 'moving');
    const rest = await lights(win);
    expect(rest).toHaveLength(2);
    await letTimePass(win, 600, 'with Moving Off the light rests where it is');
    expect(await lights(win)).toEqual(rest);
    // Palace Sunrise has five lights and no room: no picture is kept.
    await choose(win, 's75');
    await expect(win.locator('[data-room31][hidden]:not([src])')).toHaveCount(2);
    await expect(win.locator('.light31[data-room]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
