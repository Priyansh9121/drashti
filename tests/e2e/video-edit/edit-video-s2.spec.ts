import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { VideoEditResult } from '../../../src/shared/video-and-sound/video-edit';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  openLibrary,
  type PageGlobals,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { expectFits } from '../helpers/seeing/fit';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

test('a saved edit prepares privately at idle, then a new showing pins its immutable file', async () => {
  test.setTimeout(180_000);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-edit-video-s2-'));
    const source = join(dir, 'Placeholder prepared.mp4');
    const made = spawnSync(testFfmpeg() ?? '', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=320x180:r=25:d=4',
      '-f',
      'lavfi',
      '-i',
      'sine=f=440:r=48000:d=4',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-threads:v',
      '1',
      '-c:a',
      'aac',
      '-shortest',
      source,
    ]);
    expect(made.status).toBe(0);
    const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
    const before = hash(source);
    const [id = ''] = await importAndGetIds(win, [source]);
    const managed = join(userData, 'Media', before.slice(0, 2), `${before}.mp4`);
    const state = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
    const dispatch = (
      background:
        | { kind: 'color'; color: string }
        | { kind: 'media'; mediaId: string; media: 'video'; fit: 'fit'; loop: boolean },
    ) =>
      win.evaluate(
        (background) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBackground', background }),
        background,
      );
    const read = () =>
      win.evaluate(
        (id): Promise<VideoEditResult> => (globalThis as PageGlobals).drashti.media.videoEdit(id),
        id,
      );
    expect((await dispatch({ kind: 'media', mediaId: id, media: 'video', fit: 'fit', loop: true })).ok).toBe(
      true,
    );
    const originalShowing = (await state()).layers.background;
    const saved = await win.evaluate(async (id) => {
      const media = (globalThis as PageGlobals).drashti.media;
      const current = await media.videoEdit(id);
      if (!current.ok) throw new Error(current.message);
      return media.setVideoEdit({
        mediaId: id,
        revision: current.edit.revision,
        recipe: {
          ...current.edit.recipe,
          speed: 2,
          trim: { startMs: 1000, endMs: 3000 },
          picture: { ...current.edit.recipe.picture, frame: '1:1', flipX: true, brightness: 0.1 },
        },
      });
    }, id);
    expect(saved).toMatchObject({ ok: true, edit: { state: 'preparing', readyMediaId: null } });
    // The film up goes on as it is: the same showing, of the original. Its new part has it once it stands in it, or the
    // next showing (engine/videos/trim-live.test.ts).
    expect((await state()).layers.background).toMatchObject({
      mediaId: id,
      startedAt: originalShowing?.kind === 'media' ? originalShowing.startedAt : 0,
    });
    await dispatch({ kind: 'color', color: '#202020' });
    expect(
      await dispatch({ kind: 'media', mediaId: id, media: 'video', fit: 'fit', loop: true }),
      'until its edited file is made, the original plays with the trim',
    ).toMatchObject({ ok: true });
    expect((await state()).layers.background).toMatchObject({
      mediaId: id,
      clip: { startMs: 1000, endMs: 3000 },
    });
    expect(
      (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' })))
        .ok,
    ).toBe(true);
    await expect
      .poll(
        async () => {
          const result = await read();
          return result.ok ? result.edit.state : result.message;
        },
        { timeout: 60_000 },
      )
      .toBe('ready');
    const ready = await read();
    if (!ready.ok) throw new Error(ready.message);
    expect(ready.edit.readyMediaId).not.toBe(id);
    expect(ready.edit.readyMediaId).not.toBeNull();
    const soundSettings = await win.evaluate(
      async ({ sourceId, copyId }) => {
        const sound = (globalThis as PageGlobals).drashti.sound;
        const changed = await sound.setEven(copyId, false);
        const source = await sound.file(sourceId);
        const copy = await sound.file(copyId);
        await sound.setEven(copyId, true);
        return { changed, source, copy };
      },
      { sourceId: id, copyId: ready.edit.readyMediaId ?? id },
    );
    expect(soundSettings).toMatchObject({
      changed: { ok: true, even: false },
      source: { even: false },
      copy: { even: false },
    });

    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    await win
      .getByTestId('media-item')
      .filter({ hasText: 'Placeholder prepared' })
      .click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
    const dialog = win.getByTestId('edit-video');
    await dialog.getByRole('button', { name: 'More', exact: true }).click();
    await dialog.getByRole('button', { name: 'Preview saved edits', exact: true }).click();
    await expectFits(dialog, 'Saved edit preview at the CI operator size');
    await expectNoSeriousA11yIssues(win, 'Saved edit preview');
    const preview = dialog.getByTestId('edit-video-prepared-preview');
    await expect
      .poll(() => preview.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThanOrEqual(2);
    expect(
      await preview.evaluate((v: HTMLVideoElement) => ({ width: v.videoWidth, height: v.videoHeight })),
    ).toEqual({ width: 320, height: 320 });
    await preview.evaluate((v: HTMLVideoElement) => v.play());
    await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    expect((await state()).layers.background).toBeNull();
    await test
      .info()
      .attach('Private saved edit preview', { body: await dialog.screenshot(), contentType: 'image/png' });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

    expect((await dispatch({ kind: 'media', mediaId: id, media: 'video', fit: 'fit', loop: true })).ok).toBe(
      true,
    );
    expect((await state()).layers.background).toMatchObject({
      mediaId: ready.edit.readyMediaId,
      durationMs: 2000,
      clip: { startMs: 500, endMs: 1500 },
    });
    const pinned = (await state()).layers.background;
    await win.evaluate(async (id) => {
      const media = (globalThis as PageGlobals).drashti.media;
      const current = await media.videoEdit(id);
      if (!current.ok) throw new Error(current.message);
      return media.setVideoEdit({
        mediaId: id,
        revision: current.edit.revision,
        recipe: { ...current.edit.recipe, speed: 0.5 },
      });
    }, id);
    expect((await state()).layers.background).toEqual(pinned);
    expect(hash(source)).toBe(before);
    expect(hash(managed)).toBe(before);
  } finally {
    await app.close();
  }
});
