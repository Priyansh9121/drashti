import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  outputReady,
  type PageGlobals,
  windowShowing,
} from '../helpers/helpers';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

test('a stage layout chooses its own picture or silent looping video, remembers its fit, and releases the player when colour alone is chosen', async () => {
  const work = mkdtempSync(join(tmpdir(), 'drashti-stage-background-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const pictureName = 'Placeholder' + 'X'.repeat(140) + '.png';
    const picture = join(work, pictureName);
    const video = join(work, 'Placeholder stage video.webm');
    const sound = join(work, 'Placeholder sound.wav');
    await makeTestImage(win, picture, { width: 96, height: 96, color: '#14532d' });
    await makeTestVideo(win, video, { seconds: 2, fps: 12, tone: 440 });
    makeTestTone(sound, { seconds: 1 });
    const [pictureId, videoId] = await importAndGetIds(win, [picture, video, sound]);
    expect(pictureId).not.toBe('');
    expect(videoId).not.toBe('');
    const audience = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const background = await d.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'color', color: '#1f6f8b' },
      });
      if (!background.ok) throw new Error(background.message);
      const timer = await d.timers.create({
        name: 'Placeholder audience timer',
        kind: 'countdown',
        durationMs: 300000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!timer.ok) throw new Error(timer.message);
      const shown = await d.engine.dispatch({ type: 'showAudienceTimer', timerId: timer.id });
      if (!shown.ok) throw new Error(shown.message);
      const state = (await d.engine.snapshot()).state;
      return { layers: state.layers, timers: state.timers };
    });
    await openSection(win, 'stage');
    await win.getByTestId('stage-edit-layout').click();
    const editor = win.getByTestId('stage-layout-editor');
    await editor.getByTestId('stage-layout-new').click();
    await editor.getByTestId('stage-layout-name').fill('Placeholder media stage');
    await editor.getByTestId('stage-layout-background').fill('#123456');
    await editor.getByTestId('stage-background-choose').click();
    const picker = win.getByTestId('media-picker');
    await expect(
      picker.getByRole('button', { name: 'Sound: Placeholder sound.wav', exact: true }),
    ).toHaveCount(0);
    await picker.getByRole('button', { name: `Picture: ${pictureName}`, exact: true }).click();
    const name = editor.getByTestId('stage-background-name');
    await expect(name).toHaveText(pictureName);
    await expect(name).toHaveAttribute('title', pictureName);
    expect(
      await name.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const column = node.closest('aside')?.getBoundingClientRect();
        return !!column && box.left >= column.left - 0.5 && box.right <= column.right + 0.5;
      }),
      'the complete accessible media name stays within the settings column',
    ).toBe(true);
    await editor.getByTestId('stage-background-fit').selectOption('fill');
    await editor.getByTestId('stage-layout-save').click();
    await editor.getByRole('button', { name: 'Close stage layouts', exact: true }).click();
    await win.getByTestId('stage-layout-choice').selectOption({ label: 'Placeholder media stage' });
    await win.getByTestId('stage-preview-open').click();
    const stage = await windowShowing(
      app,
      (page) => page.url().includes('output.html') && page.url().includes('stagePreview='),
      'Stage preview',
    );
    await outputReady(stage);
    const image = stage.getByTestId('stage-background-image');
    await expect(image).toHaveAttribute('data-media-id', pictureId ?? '');
    await expect.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(96);
    await expect(image).toHaveCSS('object-fit', 'cover');

    await win.getByTestId('stage-edit-layout').click();
    await expect(editor.getByTestId('stage-background-fit')).toHaveValue('fill');
    await editor.getByTestId('stage-background-choose').click();
    await picker.getByRole('button', { name: 'Video: Placeholder stage video.webm', exact: true }).click();
    await expect(editor.getByTestId('stage-background-video')).toHaveCount(0);
    await expect(editor.getByTestId('stage-background-image')).toHaveAttribute('src', /:\/\/still\//u);
    await expect
      .poll(() =>
        editor
          .getByTestId('stage-background-image')
          .evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await editor.getByTestId('stage-layout-save').click();
    await editor.getByRole('button', { name: 'Close stage layouts', exact: true }).click();
    const moving = stage.getByTestId('stage-background-video');
    await expect(moving).toHaveAttribute('data-media-id', videoId ?? '');
    await expect(moving).toHaveAttribute('data-ready', 'true');
    await expect
      .poll(() =>
        moving.evaluate((node) => {
          const video = node as HTMLVideoElement;
          return { muted: video.muted, loop: video.loop, paused: video.paused, width: video.videoWidth };
        }),
      )
      .toEqual({ muted: true, loop: true, paused: false, width: 320 });
    // More frames than the two-second file contains: the same player keeps showing its loop.
    await expect
      .poll(() =>
        moving.evaluate((node) => {
          const frames = (node as HTMLVideoElement).getVideoPlaybackQuality();
          return frames.totalVideoFrames - frames.droppedVideoFrames;
        }),
      )
      .toBeGreaterThan(30);
    await expect(win.getByTestId('stage-preview').getByTestId('stage-background-video')).toHaveCount(0);
    const former = await moving.elementHandle();
    await win.getByTestId('stage-edit-layout').click();
    await editor.getByTestId('stage-background-remove').click();
    await editor.getByTestId('stage-layout-save').click();
    await editor.getByRole('button', { name: 'Close stage layouts', exact: true }).click();
    await expect(stage.getByTestId('stage-background-video')).toHaveCount(0);
    await expect(stage.getByTestId('stage-layout')).toHaveCSS('background-color', 'rgb(18, 52, 86)');
    await expect
      .poll(() => former.evaluate((node) => (node as HTMLVideoElement).paused && !node.hasAttribute('src')))
      .toBe(true);
    const after = await win.evaluate(async () => {
      const state = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
      return { layers: state.layers, timers: state.timers };
    });
    expect(after).toEqual(audience);
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});
