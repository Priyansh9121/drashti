import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, outputPage, setUpScreen } from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * A GPU process crash (Sessions 31–36, ROB-5). The method: Chromium's own GPU-crash page, loaded in a window
 * of Drashti's own that is never shown (Electron allows it from the main process). Chromium starts a new GPU
 * process by itself; a video background that failed with the old one is tried again at the engine's time.
 */

/** Crash the GPU process, and wait for Chromium to say so. */
async function crashGpu(app: ElectronApplication): Promise<void> {
  await app.evaluate(
    ({ app: electronApp, BrowserWindow }) =>
      new Promise<void>((resolve) => {
        // On Main's own turn: no Node timer made inside the call (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
        setImmediate(() => {
          const gone = (_e: unknown, details: { type: string }) => {
            if (details.type !== 'GPU') return;
            electronApp.removeListener('child-process-gone', gone);
            resolve();
          };
          electronApp.on('child-process-gone', gone);
          const w = new BrowserWindow({ show: false });
          void w.webContents.loadURL('chrome://gpucrash').catch(() => undefined);
          setTimeout(() => {
            if (!w.isDestroyed()) w.destroy();
          }, 5000);
        });
      }),
  );
}

/** The background video's time now, and whether it plays: -1 when it is not there or has failed. */
const videoNow = (output: Page, mediaId: string) =>
  output.evaluate((id) => {
    const v = document.querySelector<HTMLVideoElement>(
      `[data-layer="background"] video[data-media-id="${id}"]`,
    );
    if (!v || v.dataset['state'] === 'failed' || v.error) return -1;
    return v.currentTime;
  }, mediaId);

/** How far it plays in half a second (wrapping at its end), or -1. */
async function playsOn(output: Page, mediaId: string): Promise<number> {
  const before = await videoNow(output, mediaId);
  // eslint-disable-next-line no-restricted-syntax -- how far the video plays in this long
  await new Promise((resolve) => setTimeout(resolve, 500));
  const after = await videoNow(output, mediaId);
  if (before < 0 || after < 0) return -1;
  return after - before;
}

test('a GPU crash leaves a video background playing again, at the engine’s time', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-gpu-'));
  // H.264, decoded in the GPU process as the mandir's own videos are; long enough to play through the test.
  const loop = await makeTestVideo(win, join(dir, 'Placeholder loop.mp4'), {
    seconds: 12,
    hue: 140,
    h264: true,
    width: 1280,
    height: 720,
  });
  const show = join(dir, 'Placeholder GPU.pro6');
  writeFileSync(
    show,
    pp6Presentation({
      uuid: 'E2E-GPU-CRASH',
      groups: [
        {
          name: 'Verse',
          slides: [
            {
              background: { path: loop, kind: 'video', loop: true },
              text: [{ rtf: cocoaRtf([['Placeholder GPU line', 80, [255, 255, 255]]]) }],
            },
          ],
        },
      ],
    }),
  );
  const [presentationId = ''] = await importAndGetIds(win, [show]);
  const mediaId = await win.evaluate(async (id) => {
    const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(id);
    // Its background video's file (a video input, Session 51, has none).
    for (const cue of doc?.groups[0]?.slides[0]?.cues ?? [])
      if (cue.kind === 'background' && cue.background.kind === 'media') return cue.background.mediaId;
    return '';
  }, presentationId);
  await setUpScreen(win);
  const output = await outputPage(app);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  const video = output.locator(`[data-layer="background"] video[data-media-id="${mediaId}"]`);
  await expect(video).toHaveAttribute('data-state', 'ready');
  await expect.poll(() => playsOn(output, mediaId), { timeout: 10_000 }).toBeGreaterThan(0.3);

  await crashGpu(app);
  // Within 5 s it plays again, where the engine's clock says it should be.
  await expect
    .poll(() => playsOn(output, mediaId), { timeout: 5_000, intervals: [250] })
    .toBeGreaterThan(0.3);
  const startedAt = await win.evaluate(async () => {
    const layer = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background;
    return layer?.kind === 'media' ? layer.startedAt : null;
  });
  const at = await output.evaluate((id) => {
    const v = document.querySelector<HTMLVideoElement>(
      `[data-layer="background"] video[data-media-id="${id}"]`,
    );
    return v ? { time: v.currentTime, duration: v.duration, now: Date.now() } : null;
  }, mediaId);
  expect(at).not.toBeNull();
  expect(startedAt).not.toBeNull();
  const due = (((at?.now ?? 0) - (startedAt ?? 0)) / 1000) % (at?.duration ?? 1);
  // Measured around the loop (O80): a looping video's end and its start are one place, so a sample taken as it wraps
  // (GA29p: the video at 12 s of 12, due 0.163 s into its next time round) is that far off, not a whole loop.
  const off = Math.abs((at?.time ?? 0) - due);
  expect(
    Math.min(off, (at?.duration ?? 1) - off),
    `video at ${String(at?.time)} s, due at ${String(due)} s`,
  ).toBeLessThan(0.5);

  // A second stop within 10 minutes: it plays again, and the operator is told, once.
  await crashGpu(app);
  await expect
    .poll(() => playsOn(output, mediaId), { timeout: 5_000, intervals: [250] })
    .toBeGreaterThan(0.3);
  await expect(
    win.getByRole('alert').filter({ hasText: 'The screens’ graphics stopped twice in 10 minutes' }),
  ).toBeVisible();
  await app.close();
});

/**
 * F17 (alpha.28, an Apple silicon Mac, preci1): Main sent its word that another GPU process started ~65 ms before it
 * heard the video's own decode error (the test above passes on CI, where the error comes first). Counted from its
 * error, the video then waited for a later GPU process that never came, and stayed off. Here that order is made on any
 * computer: Main's own GPU handler runs first (Chromium's event; no GPU process stops), the page has the word, and only
 * then do its videos say they failed (Main counts an error that soon as the stop's: cannot-play.ts GPU_GONE_GRACE_MS).
 */
test('a video whose error comes after the word that another GPU process started still plays again (F17)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-gpu-'));
  const loop = await makeTestVideo(win, join(dir, 'Placeholder loop.mp4'), {
    seconds: 12,
    hue: 140,
    h264: true,
    width: 1280,
    height: 720,
  });
  const clip = await makeTestVideo(win, join(dir, 'Placeholder clip.mp4'), {
    seconds: 12,
    hue: 30,
    h264: true,
    width: 640,
    height: 360,
  });
  const show = join(dir, 'Placeholder GPU order.pro6');
  writeFileSync(
    show,
    pp6Presentation({
      uuid: 'E2E-GPU-ORDER',
      groups: [
        {
          name: 'Verse',
          slides: [
            {
              background: { path: loop, kind: 'video', loop: true },
              video: { path: clip, rect: [1200, 600, 640, 360], loop: true },
              text: [{ rtf: cocoaRtf([['Placeholder GPU order line', 80, [255, 255, 255]]]) }],
            },
          ],
        },
      ],
    }),
  );
  const [presentationId = ''] = await importAndGetIds(win, [show]);
  const ids = await win.evaluate(async (id) => {
    const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(id);
    const slide = doc?.groups[0]?.slides[0];
    let background = '';
    for (const cue of slide?.cues ?? [])
      if (cue.kind === 'background' && cue.background.kind === 'media') background = cue.background.mediaId;
    const element = slide?.slide.elements.find((el) => el.kind === 'video');
    return { background, element: element?.kind === 'video' ? element.mediaId : '' };
  }, presentationId);
  expect(ids.background).not.toBe('');
  expect(ids.element).not.toBe('');
  await setUpScreen(win);
  const output = await outputPage(app);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  const background = output.locator(`[data-layer="background"] video[data-media-id="${ids.background}"]`);
  await expect(background).toHaveAttribute('data-state', 'ready');
  await expect.poll(() => playsOn(output, ids.background), { timeout: 10_000 }).toBeGreaterThan(0.3);
  const slideVideo = output.locator(`video[data-element][data-media-id="${ids.element}"]`);
  await expect(slideVideo).toHaveCount(1);
  const slideSrc = await slideVideo.evaluate((v: HTMLVideoElement) => v.getAttribute('src'));
  expect(slideSrc).toBeTruthy();

  // The page hears Main's word first, and has drawn with it (two frames) before its videos fail.
  await output.evaluate(() => {
    const page = globalThis as PageGlobals & { gpuWordDrawn?: boolean };
    page.gpuWordDrawn = false;
    page.drashti.output.onGpuRestarted(() => {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          page.gpuWordDrawn = true;
        }),
      );
    });
  });
  await app.evaluate(({ app: electronApp }) => {
    electronApp.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 11 });
  });
  await expect
    .poll(() => output.evaluate(() => (globalThis as { gpuWordDrawn?: boolean }).gpuWordDrawn))
    .toBe(true);
  // Then each video says it failed, as a decoder the stopped GPU process took with it does.
  await output.evaluate(
    (mediaIds) => {
      for (const id of mediaIds)
        for (const v of document.querySelectorAll<HTMLVideoElement>(`video[data-media-id="${id}"]`))
          v.dispatchEvent(new Event('error'));
    },
    [ids.background, ids.element],
  );
  // Both are tried again: the background plays again, and the slide's video loads its file again.
  await expect
    .poll(() => playsOn(output, ids.background), { timeout: 5_000, intervals: [250] })
    .toBeGreaterThan(0.3);
  await expect
    .poll(() => slideVideo.evaluate((v: HTMLVideoElement) => v.getAttribute('src')), { timeout: 5_000 })
    .not.toBe(slideSrc);
  await app.close();
});
