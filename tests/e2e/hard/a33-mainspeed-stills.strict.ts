import { test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';

/* How long Main stands still to make a hall's picture small (figures only, alpha.33). */
test('a picture of a hall made small on Main', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    await operatorReady(await operatorPage(app));
    const said = await app.evaluate(({ nativeImage }) => {
      const out: string[] = [];
      for (const [width, height] of [
        [1920, 1080],
        [3840, 2160],
      ] as const) {
        const pixels = Buffer.alloc(width * height * 4);
        for (let i = 0; i < pixels.length; i += 4)
          pixels.writeUInt32LE(((i * 2_654_435_761) | 0xff) >>> 0, i);
        const image = nativeImage.createFromBitmap(pixels, { width, height });
        const time = (what: string, run: () => unknown) => {
          const each: number[] = [];
          for (let n = 0; n < 8; n++) {
            const began = performance.now();
            run();
            each.push(performance.now() - began);
          }
          each.sort((a, b) => a - b);
          out.push(
            `${String(width)} ${what}: ${(each[4] ?? 0).toFixed(2)} ms, at most ${(each[7] ?? 0).toFixed(2)}`,
          );
        };
        time('resize 320', () => image.resize({ width: 320, quality: 'good' }));
        time('resize 960', () => image.resize({ width: 960, quality: 'good' }));
        const small = image.resize({ width: 320, quality: 'good' });
        const middle = image.resize({ width: 960, quality: 'good' });
        time('jpeg of 320', () => small.toJPEG(60).toString('base64'));
        time('jpeg of 960', () => middle.toJPEG(75).toString('base64'));
        time('toBitmap', () => image.toBitmap());
        time('crop whole', () => image.crop({ x: 0, y: 0, width, height }));
      }
      return out;
    });
    for (const line of said) console.log(`A33 still ${line}`);
  } finally {
    await app.close();
  }
});
