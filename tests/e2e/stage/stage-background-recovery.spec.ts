import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mediaUrl } from '../../../src/shared/video-and-sound/media';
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
import { makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

async function recoverStageBackground(method: 'find' | 'reimport'): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'drashti-stage-find-'));
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const source = join(work, 'Placeholder restored stage.webm');
    await makeTestVideo(win, source, { seconds: 2, fps: 12, tone: 440 });
    const [mediaId = ''] = await importAndGetIds(win, [source]);
    expect(mediaId).not.toBe('');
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
    const layoutId = await win.evaluate(async (mediaId) => {
      const d = (globalThis as PageGlobals).drashti;
      const layout = await d.stageLayouts.save(null, {
        name: 'Placeholder restored stage',
        background: '#123456',
        backgroundMedia: { mediaId, kind: 'video', fit: 'fit' },
        boxes: [],
      });
      if (!layout.ok) throw new Error(layout.message);
      const chosen = await d.stageLayouts.choose(layout.id);
      if (!chosen.ok) throw new Error(chosen.message);
      return layout.id;
    }, mediaId);
    await openSection(win, 'stage');
    const smallStill = win.getByTestId('stage-preview').getByTestId('stage-background-image');
    await expect
      .poll(() => smallStill.evaluate((node) => (node as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    const db = new Database(join(userData, 'drashti.sqlite'), { readonly: true });
    let relative: string;
    try {
      const row = db.prepare('SELECT path FROM media WHERE id = ?').get(mediaId) as
        { path: string } | undefined;
      if (!row) throw new Error('The generated stage media was not kept.');
      relative = row.path;
    } finally {
      db.close();
    }
    // Only this generated fixture's hashed copy in the throwaway library can be removed.
    expect(relative).toMatch(/^[a-f0-9]{2}\/[a-f0-9]{64}\.webm$/u);
    const copied = join(userData, 'Media', relative);
    expect(existsSync(copied)).toBe(true);
    if (method === 'find') {
      const removed = await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.media.remove([id]),
        mediaId,
      );
      expect(removed.ok).toBe(true);
    }
    rmSync(copied);
    await win.getByTestId('stage-preview-open').click();
    const stage = await windowShowing(
      app,
      (page) => page.url().includes('output.html') && page.url().includes('stagePreview='),
      'Stage preview',
    );
    await outputReady(stage);
    // Observe the real production request failing on an ordinary reload; no fake readiness, decoder or actor.
    const refused = stage.waitForResponse(
      (response) => response.url().startsWith(mediaUrl(mediaId)) && response.status() === 404,
    );
    await stage.reload();
    await refused;
    await outputReady(stage);
    await expect(stage.getByTestId('stage-layout')).toHaveAttribute('data-layout', layoutId);
    await expect(stage.getByTestId('stage-layout')).toHaveCSS('background-color', 'rgb(18, 52, 86)');
    await expect(stage.getByTestId('stage-background-video')).toHaveCount(0);
    expect(
      await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.stage?.layout?.backgroundMedia
            ?.mediaId,
      ),
    ).toBe(mediaId);
    if (method === 'find') {
      await app.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
      }, work);
      const found = await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.library.relinkMedia([id]),
        mediaId,
      );
      expect(found.ok).toBe(true);
    } else {
      // Read the actual state left by the failed media request; do not manufacture a healthy row.
      const checkDb = new Database(join(userData, 'drashti.sqlite'), { readonly: true });
      try {
        const flags = checkDb.prepare('SELECT missing, deleted_at FROM media WHERE id = ?').get(mediaId);
        expect(flags, 'the real media-protocol failure leaves this row healthy').toEqual({
          missing: 0,
          deleted_at: null,
        });
      } finally {
        checkDb.close();
      }
      const imported = await win.evaluate(
        (path) => (globalThis as PageGlobals).drashti.library.importPaths([path], {}),
        source,
      );
      expect(imported.ok).toBe(true);
    }
    await expect
      .poll(() =>
        win.evaluate(
          async (id) =>
            (await (globalThis as PageGlobals).drashti.library.listMedia()).find((row) => row.id === id)
              ?.missing,
          mediaId,
        ),
      )
      .toBe(false);
    const moving = stage.getByTestId('stage-background-video');
    await expect(moving).toHaveAttribute('data-media-id', mediaId);
    await expect(moving).toHaveAttribute('data-ready', 'true');
    await expect(moving).toHaveAttribute('src', /[?]try=[1-9]\d*$/u);
    await expect
      .poll(() =>
        moving.evaluate((node) => {
          const v = node as HTMLVideoElement;
          return { muted: v.muted, loop: v.loop, paused: v.paused, width: v.videoWidth };
        }),
      )
      .toEqual({ muted: true, loop: true, paused: false, width: 320 });
    // The original loop case's frame bar is preserved here too, after actual recovery.
    await expect
      .poll(() =>
        moving.evaluate((node) => {
          const frames = (node as HTMLVideoElement).getVideoPlaybackQuality();
          return frames.totalVideoFrames - frames.droppedVideoFrames;
        }),
      )
      .toBeGreaterThan(30);
    await expect(win.getByTestId('stage-layout-choice')).toHaveValue(layoutId);
    await expect(win.getByTestId('stage-preview').getByTestId('stage-background-video')).toHaveCount(0);
    const after = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const state = (await d.engine.snapshot()).state;
      return {
        audience: { layers: state.layers, timers: state.timers },
        mediaId: state.stage?.layout?.backgroundMedia?.mediaId,
        layoutId: state.stage?.layout?.id,
      };
    });
    expect(after).toEqual({ audience, mediaId, layoutId });
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
}

test('Find restores a failed stage background under its same media id and resumes its silent loop without choosing the layout again', async () => {
  await recoverStageBackground('find');
});

test('ordinary reimport republishes a missing owned stage video with a healthy row and resumes it without choosing the layout again', async () => {
  await recoverStageBackground('reimport');
});
