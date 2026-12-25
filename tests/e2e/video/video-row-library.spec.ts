import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * The owner's review (8 Dec 2026, item 5): deleting a video's row in a playlist (Pro Mode) takes the video out of the
 * Library too where nothing else uses it, by the Library's own delete, and one Undo brings back both the row and the
 * video. Only Drashti's own copy goes: the file it was imported from stays where it is. A video another playlist
 * uses keeps its place in the Library, and the Undo bar says why. (A row or video on the screens asks first: the unit
 * tests in src/renderer/src/playlists/rows/video-row-library.test.ts.)
 */

test('a video row deleted in Pro Mode leaves the Library too where nothing else uses it, and one Undo brings both back', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-video-row-library-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.setViewportSize({ width: 1280, height: 800 });
    const alone = await makeTestVideo(win, join(dir, 'Placeholder alone.mp4'), {
      seconds: 2,
      hue: 30,
      h264: true,
    });
    const shared = await makeTestVideo(win, join(dir, 'Placeholder shared.mp4'), {
      seconds: 2,
      hue: 200,
      h264: true,
    });
    const [aloneId, sharedId] = await importAndGetIds(win, [alone, shared]);
    expect(aloneId).toBeTruthy();
    expect(sharedId).toBeTruthy();
    await win.evaluate(
      async ({ a, s }) => {
        const d = (globalThis as PageGlobals).drashti;
        const sunday = await d.playlists.create('Placeholder Sunday', null, false);
        if (!sunday.ok) throw new Error(sunday.message);
        const added = await d.playlists.addItems(sunday.ids[0] ?? '', null, [
          { kind: 'media', mediaId: a },
          { kind: 'media', mediaId: s },
        ]);
        if (!added.ok) throw new Error(added.message);
        const youth = await d.playlists.create('Placeholder Youth', null, false);
        if (!youth.ok) throw new Error(youth.message);
        const also = await d.playlists.addItems(youth.ids[0] ?? '', null, [{ kind: 'media', mediaId: s }]);
        if (!also.ok) throw new Error(also.message);
      },
      { a: aloneId ?? '', s: sharedId ?? '' },
    );
    const library = () =>
      win.evaluate(async () =>
        (await (globalThis as PageGlobals).drashti.library.listMedia()).map((m) => m.name).sort(),
      );
    const both = ['Placeholder alone.mp4', 'Placeholder shared.mp4'];
    await expect.poll(library).toEqual(both);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Sunday' }).click();
    const region = win.getByTestId('open-playlist');
    const rows = region.getByTestId('playlist-item');
    await expect(rows).toHaveCount(2);
    const undo = win.getByTestId('undo-removal');

    // Used nowhere else: its row's menu says the Library too, and both go at once (nothing is on the screens).
    const aloneRow = rows.filter({ hasText: 'Placeholder alone' });
    await aloneRow.click({ button: 'right' });
    const takeOut = win.getByRole('menuitem', { name: 'Remove from playlist and Library', exact: true });
    await expect(takeOut).toBeVisible();
    await expectNoSeriousA11yIssues(
      win,
      'a video row’s menu, taking it out of the Library too',
      '[role="menu"]',
    );
    await takeOut.click();
    await expect(aloneRow).toHaveCount(0);
    await expect(undo).toContainText(
      'Removed “Placeholder alone.mp4” from “Placeholder Sunday” and the Library',
    );
    await expect.poll(library).toEqual(['Placeholder shared.mp4']);
    // The file it was imported from stays where it was: only Drashti's own copy goes (at the next start).
    expect(existsSync(alone)).toBe(true);
    // One Undo: the row and the Library's video, both back.
    await undo.getByRole('button', { name: /Undo/ }).click();
    await expect(aloneRow).toHaveCount(1);
    await expect.poll(library).toEqual(both);

    // Used in another playlist too: the row's trash says the Library, but the Library keeps it, and says why.
    const sharedRow = rows.filter({ hasText: 'Placeholder shared' });
    await sharedRow.hover();
    await region
      .getByRole('button', {
        name: 'Remove “Placeholder shared.mp4” from the playlist and the Library',
        exact: true,
      })
      .click();
    await expect(sharedRow).toHaveCount(0);
    await expect(undo).toContainText('Removed “Placeholder shared.mp4” from “Placeholder Sunday”');
    await expect(undo).toContainText(
      '(the Library keeps it: it is also in the playlist “Placeholder Youth”)',
    );
    expect(await library()).toEqual(both);
    await undo.getByRole('button', { name: /Undo/ }).click();
    await expect(sharedRow).toHaveCount(1);
    expect(await library()).toEqual(both);
  } finally {
    await app.close();
  }
});
