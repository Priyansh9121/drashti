import { expect, test } from '@playwright/test';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { lowerThirdSchema, DEFAULT_LOWER_THIRD_LOOK } from '../../../src/shared/lower-thirds/lower-thirds';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  openLibrary,
  closeLibrary,
  setUpScreen,
  importAndGetIds,
  type PageGlobals,
} from '../helpers/helpers';
import { makeSlides, engineState } from '../helpers/shows/placeholder-slides';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import { makeTestVideo } from '../helpers/shows/test-media';
import { freePort, testFfmpeg, rtmpListener, setUpStream, readFlv } from '../helpers/shows/stream-helpers';

test('final quiet short show: native Go Next Back video name change mode switch real local stream and clean quit', async () => {
  test.setTimeout(150_000);
  const folder = test.info().outputPath('short-show');
  mkdirSync(folder, { recursive: true });
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('Existing bundled FFmpeg is required');
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const nativeProcess = app.process();
  let receiver: ChildProcess | null = null,
    closed = false;
  const steps: { name: string; at: number }[] = [];
  const mark = (name: string) => steps.push({ name, at: Date.now() });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s58'));
    await setUpScreen(win, 'Final short-show hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const video = await makeTestVideo(win, join(folder, 'moving-background.mp4'), {
      seconds: 8,
      width: 1280,
      height: 720,
      fps: 30,
      h264: true,
    });
    const [mediaId] = await importAndGetIds(win, [video]);
    if (!mediaId) throw new Error('Video import failed');
    const id = await makeSlides(
      win,
      'Final short show',
      [{ words: 'Welcome to the sabha' }, { words: 'જય સ્વામિનારાયણ' }, { words: 'स्वागत' }],
      { kind: 'dissolve', durationMs: 500 },
    );
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Final short show/ })
      .click();
    await win.getByTestId('slide-thumb').first().click();
    await closeLibrary(win);
    await expect(hall.locator('[data-layer="slide"]:not([data-fading="true"])')).toContainText(
      'Welcome to the sabha',
    );
    mark('Go from library');
    await win.getByTestId('show-next').click();
    await expect(hall.locator('[data-layer="slide"]:not([data-fading="true"])')).toContainText(
      'જય સ્વામિનારાયણ',
    );
    expect((await engineState(win)).layers.slide).toMatchObject({ presentationId: id, slideIndex: 1 });
    mark('Next');
    await win.getByTestId('show-back').click();
    await expect(hall.locator('[data-layer="slide"]:not([data-fading="true"])')).toContainText(
      'Welcome to the sabha',
    );
    mark('Back');
    expect(
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
      }),
    ).toMatchObject({ ok: true });
    const videoSelector = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
    await hall.waitForFunction((selector) => {
      const v = document.querySelector<HTMLVideoElement>(selector);
      return v && !v.paused && v.readyState >= 2 && v.currentTime > 0.1;
    }, videoSelector);
    mark('Real background video playing');
    const port = await freePort(),
      received = join(folder, 'received.flv');
    receiver = rtmpListener(ffmpeg, port, received);
    await setUpStream(app, win, port, folder, false);
    const stream = await streamWatched(app, win);
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true })),
    ).toMatchObject({ ok: true });
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).live.state,
        { timeout: 45_000 },
      )
      .toBe('live');
    mark('Real RTMP live to127.0.0.1 only');
    const lowerThird = lowerThirdSchema.parse({
      id: 'final-short-show-name',
      lines: ['First supplied name', 'Supplied role', ''],
      look: { ...DEFAULT_LOWER_THIRD_LOOK, style: 'lt30-ST-02' },
      where: 'both',
      animation: 'slide-left-steady',
    });
    expect(await dispatch(win, { type: 'showLowerThird', lowerThird })).toMatchObject({ ok: true });
    for (const page of [hall, stream])
      await expect(page.locator('[data-lt30="ST-02"]')).toHaveAttribute('data-lt-template-phase', 'hold');
    mark('3D lower third entered');
    expect(
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: {
          ...lowerThird,
          id: 'final-short-show-second-name',
          lines: ['Second supplied name', 'Supplied role', ''],
        },
      }),
    ).toMatchObject({ ok: true });
    await Promise.all(
      [hall, stream].map((page) =>
        expect(
          page.locator('[data-lt30="ST-02"][data-lt-id="final-short-show-second-name"]'),
        ).toHaveAttribute('data-lt-template-phase', 'takeover'),
      ),
    );
    for (const page of [hall, stream]) {
      await expect(page.locator('[data-lt30="ST-02"]')).toContainText('Second supplied name');
      await expect(page.locator('[data-lt30="ST-02"]')).toHaveAttribute('data-lt-template-phase', 'hold');
    }
    mark('Name change completed on hall and stream');
    const stateBefore = await engineState(win);
    const hallRoot = await hall.getByTestId('output-root').elementHandle(),
      streamRoot = await stream.getByTestId('program-root').elementHandle();
    for (const mode of ['simple', 'pro'] as const) {
      await win.evaluate((mode) => (globalThis as PageGlobals).drashti.app.setMode(mode), mode);
      await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', mode);
      expect((await engineState(win)).layers).toEqual(stateBefore.layers);
      expect(await hallRoot.evaluate((node) => node.isConnected)).toBe(true);
      expect(await streamRoot.evaluate((node) => node.isConnected)).toBe(true);
      await expect(hall.locator('[data-lt30="ST-02"]')).toContainText('Second supplied name');
      await expect(stream.locator('[data-lt30="ST-02"]')).toContainText('Second supplied name');
      await win.screenshot({ path: test.info().outputPath(`final-short-show-${mode}.png`) });
      mark(`${mode} switch retained both native scenes`);
    }
    expect(
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.end({ confirmed: true })),
    ).toMatchObject({ ok: true });
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).live.state,
        // The place takes what was encoded before End, for up to 30 s and a second pass (DRAIN_MS) on a slow computer.
        { timeout: 40_000 },
      )
      .toBe('off');
    await expect.poll(() => receiver?.exitCode !== null).toBe(true);
    expect(statSync(received).size).toBeGreaterThan(1000);
    const streamFacts = readFlv(received);
    expect(streamFacts.videoFrames).toBeGreaterThan(30);
    mark('Encoded local stream ended with frames');
    await app.close();
    closed = true;
    await expect.poll(() => nativeProcess.exitCode).toBe(0);
    mark('Main quit cleanly');
    writeFileSync(
      test.info().outputPath('short-show.json'),
      JSON.stringify({ steps, streamFacts, received, exitCode: nativeProcess.exitCode }, null, 2),
    );
  } finally {
    if (!closed) await app.close();
    if (receiver?.exitCode === null) receiver.kill('SIGTERM');
  }
});
