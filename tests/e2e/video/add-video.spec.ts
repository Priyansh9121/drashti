import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestImage, makeTestVideo } from '../helpers/shows/test-media';

/*
 * Add a video… (the owner's review, 8 Dec 2026, item 6), through what an operator does: in the open playlist, BOTH
 * choices the owner confirmed, a video already in the Library, and a new video file imported, each into that playlist
 * (never another, never a question about one). A smart playlist takes a Library video as a row of its own, and its
 * folder is left as it was. Simple Mode's playlist offers it too. Placeholder names only.
 */

/** The system's file dialog answers `paths`, keeping what it was asked (its options) for the test to read. */
async function dialogPicks(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = (...args: unknown[]) => {
      (globalThis as { lastOpenDialog?: unknown }).lastOpenDialog = args.at(-1);
      return Promise.resolve({ canceled: false, filePaths: chosen });
    };
  }, paths);
}

/** A playlist's rows, by their labels, as the main process keeps them. */
const rowsOf = (win: Page, name: string) =>
  win.evaluate(async (wanted) => {
    const d = (globalThis as PageGlobals).drashti;
    const id = (await d.playlists.tree()).find((n) => n.name === wanted)?.id ?? '';
    return (await d.playlists.items(id)).map((i) => i.label);
  }, name);

const libraryNames = (win: Page) =>
  win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.library.listMedia()).map((m) => m.name).sort(),
  );

test('Add a video… puts a Library video, or a new video file, into the open playlist; a smart playlist takes it as its own row', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-add-video-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 800 });
    const clip = await makeTestVideo(win, join(dir, 'Placeholder library clip.mp4'), {
      seconds: 2,
      hue: 120,
      h264: true,
    });
    const fresh = await makeTestVideo(win, join(dir, 'Placeholder new clip.mp4'), {
      seconds: 2,
      hue: 280,
      h264: true,
    });
    const backdrop = await makeTestImage(win, join(dir, 'Placeholder backdrop.png'), { color: '#1e3a8a' });
    // In the Library only (the library's own import): the clip and a picture.
    const [clipId, backdropId] = await importAndGetIds(win, [clip, backdrop]);
    expect(clipId).toBeTruthy();
    await win.evaluate(async (pictureId) => {
      const d = (globalThis as PageGlobals).drashti;
      const sunday = await d.playlists.create('Placeholder Sunday', null, false);
      if (!sunday.ok) throw new Error(sunday.message);
      const added = await d.playlists.addItems(sunday.ids[0] ?? '', null, [
        { kind: 'media', mediaId: pictureId },
      ]);
      if (!added.ok) throw new Error(added.message);
      const youth = await d.playlists.create('Placeholder Youth', null, false);
      if (!youth.ok) throw new Error(youth.message);
    }, backdropId ?? '');
    const node = (name: string) =>
      win.getByTestId('playlists').getByTestId('playlist-node').filter({ hasText: name });
    await node('Placeholder Sunday').click();
    const region = win.getByTestId('open-playlist');
    const rows = region.getByTestId('playlist-item');
    await expect(rows).toHaveCount(1);
    const dialog = win.getByTestId('add-video-dialog');
    const list = dialog.getByTestId('add-video-list');

    // From the Library: the Library's videos only (not its picture), ticked, then Add the video.
    await region.getByTestId('playlist-add-video').click();
    await expect(dialog).toContainText('Add a video to “Placeholder Sunday”');
    await expect(dialog.getByTestId('add-video-import')).toBeVisible();
    await expect(list.getByRole('checkbox')).toHaveCount(1);
    await expectNoSeriousA11yIssues(win, 'Add a video…, its two choices', '[data-testid="add-video-dialog"]');
    const tick = list.getByRole('checkbox', { name: /Placeholder library clip\.mp4/u });
    await tick.click();
    await expect(tick).toBeChecked();
    await dialog.getByTestId('add-video-add').click();
    await expect(dialog).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    await expect(rows.last()).toContainText('Placeholder library clip');
    await expect(win.getByTestId('undo-removal')).toContainText(
      'Added “Placeholder library clip.mp4” to “Placeholder Sunday”',
    );
    expect(await rowsOf(win, 'Placeholder Youth')).toEqual([]);

    // Import a new video file…: the system dialog asks for videos, and what it brings in joins this playlist.
    await dialogPicks(app, [fresh]);
    await region.getByTestId('playlist-add-video').click();
    await dialog.getByTestId('add-video-import').click();
    await expect(dialog).toHaveCount(0);
    expect(
      await app.evaluate(() => (globalThis as { lastOpenDialog?: unknown }).lastOpenDialog),
    ).toMatchObject({
      title: 'Import a video',
      filters: [{ name: 'Videos (MP4, MOV, M4V, WebM and more)' }, { name: 'All files' }],
    });
    await expect(rows).toHaveCount(3, { timeout: 60_000 });
    await expect(rows.last()).toContainText('Placeholder new clip');
    await expect
      .poll(() => libraryNames(win))
      .toEqual(['Placeholder backdrop.png', 'Placeholder library clip.mp4', 'Placeholder new clip.mp4']);
    expect(await rowsOf(win, 'Placeholder Youth')).toEqual([]);

    // A smart playlist (+ New › Smart Playlist from a Folder…): the Library's clip becomes a row of its own; nothing
    // is copied into the folder it follows, and the dialog says so.
    const smart = join(dir, 'Placeholder Smart');
    mkdirSync(smart);
    await makeTestImage(win, join(smart, 'Smart Cover.png'), { color: '#365314' });
    await dialogPicks(app, [smart]);
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…' }).click();
    await expect
      .poll(() => rowsOf(win, 'Placeholder Smart'), { timeout: 60_000 })
      .toEqual(['Smart Cover.png']);
    await node('Placeholder Smart').click();
    await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder Smart');
    await region.getByTestId('playlist-add-video').click();
    await expect(dialog.getByTestId('add-video-smart')).toContainText('not copied into that folder');
    await list.getByRole('checkbox', { name: /Placeholder library clip\.mp4/u }).click();
    await dialog.getByTestId('add-video-add').click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => rowsOf(win, 'Placeholder Smart'))
      .toEqual(['Smart Cover.png', 'Placeholder library clip.mp4']);
    expect(readdirSync(smart)).toEqual(['Smart Cover.png']);

    // Simple Mode's playlist offers it too.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await expect(win.getByTestId('playlist-add-video')).toBeVisible();
  } finally {
    await app.close();
  }
});
