import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importAndGetIds, launchApp, openLibrary, operatorPage, operatorReady } from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/**
 * Edit Video…'s Picture (alpha.31): the picture beside the controls is what the hall will show, at once. Each control
 * is moved, its picture taken, then Saved: the file made for the hall, played in the same place, is the one it is held
 * against. A still film of made colours that no turn, flip or crop leaves alike.
 */
function film(file: string): string {
  const colours = "geq=r='255*X/W':g='255*Y/H':b='if(lt(X,W/3),200,40)'";
  // Said in the picture itself, all three as a camera says them: asked for of the encoder, two were lost, and a small file
  // that says only one is played in the colours of old television where the processor decodes it (GitHub's Windows).
  const hd = 'colorspace=bt709:color_primaries=bt709:color_trc=bt709';
  const r = spawnSync(testFfmpeg() ?? '', [
    ...['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi'],
    ...[
      '-i',
      `color=c=black:s=1280x720:r=25:d=1,format=gbrp,${colours},scale=out_color_matrix=bt709,format=yuv420p,setparams=${hd}`,
    ],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '8', '-threads:v', '1', file],
  ]);
  expect(r.status, `the bundled FFmpeg made the film: ${String(r.stderr)}`).toBe(0);
  return file;
}

/** A picture of `box`, as 64 × 36 colours. */
async function colours(win: Page, box: Locator): Promise<number[]> {
  const png = (await box.screenshot()).toString('base64');
  return win.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
      resizeWidth: 64,
      resizeHeight: 36,
      resizeQuality: 'high',
    });
    const canvas = new OffscreenCanvas(64, 36);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas.');
    ctx.drawImage(picture, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 64, 36).data).filter((_, at) => at % 4 !== 3);
  }, png);
}

/** How far two pictures are apart, in steps of 255: on average, and where 1 of 50 is further. */
function apart(a: number[], b: number[]) {
  const steps = a.map((v, at) => Math.abs(v - (b[at] ?? 0))).sort((x, y) => x - y);
  return {
    mean: steps.reduce((sum, v) => sum + v, 0) / steps.length,
    most: steps[Math.floor(steps.length * 0.98)] ?? 255,
  };
}

const type = async (dialog: Locator, fields: Record<string, number>) => {
  for (const [label, value] of Object.entries(fields)) {
    const field = dialog.getByLabel(label, { exact: true });
    await field.fill(String(value));
    await field.press('Tab');
  }
};
const press = (dialog: Locator, name: string) => dialog.getByRole('button', { name, exact: true }).click();
const frame = (dialog: Locator, value: string) => dialog.getByLabel('Frame shape').selectOption(value);
const level = (name: string) => `${name}, in percent`;
const CONTROLS: [string, (dialog: Locator) => Promise<unknown>][] = [
  // Its width makes room for the left typed: Save takes it as it stands.
  ['crop', (d) => type(d, { 'Crop left (%)': 40, 'Crop height (%)': 60 })],
  [
    'crop, by hand',
    async (d) => {
      await press(d, 'Crop');
      const side = await d.locator('[data-testid="pe-crop-box"] [data-edge="e"]').boundingBox();
      const whole = await d.getByTestId('pe-crop-box').boundingBox();
      if (!side || !whole) throw new Error('No box to crop with');
      const { mouse } = d.page();
      const y = side.y + side.height / 2;
      await mouse.move(side.x + side.width / 2, y);
      await mouse.down();
      await mouse.move(whole.x + whole.width * 0.8, y, { steps: 4 });
      await mouse.move(whole.x + whole.width / 2, y, { steps: 4 });
      await mouse.up();
      expect(Number(await d.getByLabel('Crop width (%)', { exact: true }).inputValue())).toBeCloseTo(50, -1);
      await press(d, 'Done cropping');
    },
  ],
  ['turn', (d) => press(d, 'Rotate 90°')],
  ['flip across', (d) => press(d, 'Flip across')],
  ['flip up and down', (d) => press(d, 'Flip up and down')],
  ['zoom', (d) => type(d, { [level('Zoom')]: 150 })],
  ['zoom and move', (d) => type(d, { [level('Zoom')]: 150, [level('Move left or right')]: 20 })],
  ['move', (d) => type(d, { [level('Move up or down')]: -15 })],
  ['brighter', (d) => type(d, { [level('Brightness')]: 30 })],
  ['darker', (d) => type(d, { [level('Brightness')]: -30 })],
  ['more contrast', (d) => type(d, { [level('Contrast')]: 40 })],
  ['less contrast', (d) => type(d, { [level('Contrast')]: -40 })],
  ['brighter with less contrast', (d) => type(d, { [level('Brightness')]: 40, [level('Contrast')]: -40 })],
  ['more colour', (d) => type(d, { [level('Colour')]: 60 })],
  ['no colour', (d) => type(d, { [level('Colour')]: -100 })],
  ['a square frame', (d) => frame(d, '1:1')],
  ['a standing frame', (d) => frame(d, '9:16')],
  [
    'a square frame, blurred fill',
    async (d) => {
      await frame(d, '1:1');
      await d.getByRole('switch', { name: 'Blurred fill behind the video' }).check();
    },
  ],
  [
    'everything at once',
    async (d) => {
      await type(d, { 'Crop width (%)': 70, 'Crop left (%)': 10 });
      await press(d, 'Rotate 90°');
      await press(d, 'Flip across');
      await frame(d, '16:9');
      await d.getByRole('switch', { name: 'Blurred fill behind the video' }).check();
      await type(d, { [level('Zoom')]: 120, [level('Brightness')]: 20, [level('Colour')]: -40 });
    },
  ],
];

// The display's colours are fixed for the test: the Mac may change its own in the middle, and the hall's picture has to be
// met on a plain display and on a wide one, as every newer MacBook's is.
for (const display of ['srgb', 'display-p3-d65'])
  test(`Edit Video…: the picture beside the controls is the hall’s, for each of them, before Save (${display})`, async () => {
    test.setTimeout(300_000);
    const { app } = await launchApp({}, undefined, {}, [`--force-color-profile=${display}`]);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
      const dir = mkdtempSync(join(tmpdir(), 'drashti-edit-video-picture-'));
      await importAndGetIds(win, [film(join(dir, 'Placeholder colours.mp4'))]);
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      await win
        .getByTestId('media-item')
        .filter({ hasText: 'Placeholder colours' })
        .click({ button: 'right' });
      await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
      const dialog = win.getByTestId('edit-video');
      const preview = dialog.getByTestId('edit-video-preview');
      const ready = (video: Locator) =>
        expect
          .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && !v.seeking))
          .toBe(true);
      await ready(preview);
      const box = dialog.locator('.aspect-video').first();
      await press(dialog, 'Picture');
      const back = dialog.getByRole('group', { name: 'Private preview file' }).getByRole('button').first();
      const measure = async (move: (dialog: Locator) => Promise<unknown>) => {
        const asItWas = dialog.getByRole('button', { name: 'Put it back as it was', exact: true });
        if (await asItWas.isVisible()) {
          await asItWas.click();
          await expect(asItWas).toHaveCount(0);
        }
        await move(dialog);
        const here = await colours(win, box);
        // The film is still, so the picture while it plays is held against the same one.
        await preview.evaluate((v: HTMLVideoElement) => ((v.loop = true), v.play()));
        await expect(dialog.getByRole('button', { name: 'Pause the preview' })).toBeVisible();
        const playing = await colours(win, box);
        await preview.evaluate((v: HTMLVideoElement) => v.pause());
        const held = dialog.getByRole('button', { name: 'Hold to see the original' });
        await held.dispatchEvent('pointerdown');
        const original = await colours(win, box);
        await held.dispatchEvent('pointerup');
        await press(dialog, 'Save');
        await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
        await expect(dialog.getByTestId('edit-video-status')).toHaveText('Ready for next showing', {
          timeout: 30_000,
        });
        await press(dialog, 'More');
        await press(dialog, 'Preview saved edits');
        const made = dialog.getByTestId('edit-video-prepared-preview');
        await made.evaluate((v: HTMLVideoElement) => (v.controls = false));
        await ready(made);
        const hall = await colours(win, box);
        await back.click();
        await press(dialog, 'Picture');
        await ready(preview);
        return { here, playing, original, hall };
      };
      const plain = await colours(win, box);
      for (const [name, move] of CONTROLS) {
        const seen = await measure(move);
        const { mean, most } = apart(seen.here, seen.hall);
        const played = apart(seen.playing, seen.hall);
        console.log(
          `${display}, ${name}: ${mean.toFixed(1)} on average, ${String(most)} at most; playing ${played.mean.toFixed(1)}, ${String(played.most)} (of 255)`,
        );
        expect.soft(apart(seen.here, plain).mean, `${name}: it shows at once`).toBeGreaterThan(2);
        expect.soft(apart(seen.original, plain).mean, `${name}: the original, held`).toBeLessThan(0.5);
        expect.soft(mean, `${name}: as the hall’s, on average`).toBeLessThan(3);
        expect.soft(most, `${name}: as the hall’s, all but 1 in 50`).toBeLessThan(10);
        expect.soft(played.mean, `${name}: playing, on average`).toBeLessThan(3);
        expect.soft(played.most, `${name}: playing, all but 1 in 50`).toBeLessThan(10);
      }
    } finally {
      await app.close();
    }
  });
