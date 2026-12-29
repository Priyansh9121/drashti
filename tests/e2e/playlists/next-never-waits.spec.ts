import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { cueReady } from '../helpers/shows/video-cue-helpers';
import { openPlaylistDoor } from '../helpers/menu-more';

/*
 * Next in the middle of a sabha (alpha.31), as the helper at the keyboard and the hall see it: the playlist's next video
 * is not ready for its crossfade yet, a message is cleared while two videos blend, and the presentation just chosen is
 * still being read. Placeholder files only, made here.
 */

const video = (page: Page, id: string) => page.locator(`video[data-media-id="${id}"]`).first();
const up = async (win: Page) => {
  const { live, layers } = await snapshot(win);
  const { background } = layers;
  return {
    item: live.playlist?.itemId ?? null,
    file: background?.kind === 'media' ? background.mediaId : null,
    startedAt: background?.kind === 'media' ? background.startedAt : null,
  };
};

/** Two videos that follow each other in a playlist with a crossfade of 2 s, the first one up, and the hall's window. */
async function twoVideos() {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-next-'));
  const files = [
    await makeTestVideo(win, join(dir, 'Placeholder red.webm'), { seconds: 20, hue: 0 }),
    await makeTestVideo(win, join(dir, 'Placeholder blue.webm'), { seconds: 20, hue: 240 }),
  ];
  const [red = '', blue = ''] = await importAndGetIds(win, files);
  await setUpScreen(win, 'Main Hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  const made = await win.evaluate(
    async (ids) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const created = await playlists.create('Placeholder crossfade', null, false);
      if (!created.ok) throw new Error(created.message);
      const id = created.ids[0] ?? '';
      const added = await playlists.addItems(
        id,
        null,
        ids.map((mediaId) => ({ kind: 'media', mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      await playlists.setWhenEnds(added.ids[0] ?? '', 'next');
      return { id, first: added.ids[0] ?? '', second: added.ids[1] ?? '' };
    },
    [red, blue],
  );
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder crossfade' }).click();
  await win.getByRole('button', { name: 'Playlist actions' }).click();
  await openPlaylistDoor(win, 'How it plays');
  await win.getByRole('menuitem', { name: 'Crossfade…', exact: true }).click();
  await win.getByLabel('Crossfade seconds', { exact: true }).fill('2');
  await win.getByRole('button', { name: 'Save crossfade', exact: true }).click();
  const start = async () => {
    // By its row, as the helper does: Next goes on from what is open in the middle.
    await win.getByTestId('playlist-item').filter({ hasText: 'Placeholder red' }).click();
    await expect.poll(async () => (await up(win)).item).toBe(made.first);
    await expect(video(hall, red)).toHaveJSProperty('paused', false);
  };
  return { app, win, hall, red, blue, ...made, start };
}

test('Next while the next video is still being prepared for its crossfade puts it up at once, and only once', async () => {
  const { app, win, hall, blue, second, start } = await twoVideos();
  try {
    // No page ever says that its first picture is there, as on a computer that is slow to open it.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('engine:video-cue-ready');
      ipcMain.handle('engine:video-cue-ready', () => null);
    });
    await start();
    await expect.poll(async () => (await snapshot(win)).videoCue?.automatic).toBeTruthy();
    await win.getByTestId('show-next').click();
    await expect.poll(async () => (await up(win)).item).toBe(second);
    await expect(win.getByTestId('operator-notice')).toHaveCount(0);
    await expect(video(hall, blue)).toBeVisible();
    await expect(video(hall, blue)).toHaveJSProperty('paused', false);
    const { startedAt } = await up(win);
    await letTimePass(win, 1500, 'a second start of the same video would come within its crossfade');
    expect(await up(win)).toEqual({ item: second, file: blue, startedAt });
    expect((await snapshot(win)).videoCue ?? null).toBeNull();
  } finally {
    await app.close();
  }
});

test('Clear messages while two videos blend leaves them blending; a video cued by hand still goes', async () => {
  const { app, win, hall, red, blue, second, start } = await twoVideos();
  const message = { type: 'showMessage', message: { id: 'm', text: 'Placeholder words' } };
  try {
    await start();
    await cueReady(win);
    await dispatch(win, message);
    await win.getByTestId('show-next').click();
    await expect(hall.locator('[data-bg-fade]')).toHaveCount(2);
    const { videoCrossfade } = await snapshot(win);
    expect(videoCrossfade).toMatchObject({ durationMs: 2000 });
    await win.keyboard.press('F6');
    await expect.poll(async () => (await snapshot(win)).layers.messages).toEqual([]);
    expect((await snapshot(win)).videoCrossfade).toEqual(videoCrossfade);
    await expect.poll(() => up(win)).toMatchObject({ item: second, file: blue });
    await expect.poll(async () => (await snapshot(win)).videoCrossfade ?? null).toBeNull();

    await dispatch(win, { type: 'cueVideo', mediaId: red });
    await cueReady(win);
    await dispatch(win, message);
    await win.keyboard.press('F6');
    await expect.poll(async () => (await snapshot(win)).layers.messages).toEqual([]);
    await win.getByRole('button', { name: 'Go cued video', exact: true }).click();
    await expect.poll(async () => (await up(win)).file).toBe(red);
    await expect(video(hall, red)).toHaveJSProperty('paused', false);
  } finally {
    await app.close();
  }
});

test('Next while the presentation just chosen is still being read leaves the hall as it is and says so', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  try {
    const docs = await win.evaluate(async () => {
      const { library } = (globalThis as PageGlobals).drashti;
      const read = await Promise.all(
        (await library.listPresentations()).map((p) => library.getPresentation(p.id)),
      );
      return read.flatMap((doc) => (doc?.groups.some((g) => g.slides.length > 0) ? [doc] : []));
    });
    const [shown, chosen] = docs;
    if (!shown || !chosen) throw new Error('two placeholder presentations with slides');
    await dispatch(win, { type: 'goLive', presentationId: shown.id, slideIndex: 0 });
    // A slow disk: the chosen one's slides come only when the test says so.
    await app.evaluate(
      ({ ipcMain }, { docs, late }) => {
        const held = globalThis as typeof globalThis & { slidesCome?: () => void };
        const come = new Promise<void>((resolve) => (held.slidesCome = resolve));
        ipcMain.removeHandler('library:get-presentation');
        ipcMain.handle('library:get-presentation', async (_event, id: string) => {
          if (id === late) await come;
          return docs.find((d) => d.id === id) ?? null;
        });
      },
      { docs, late: chosen.id },
    );
    await (await openLibrary(win)).getByTestId('library-tab-presentations').click();
    await win.getByTestId('presentation-list').getByRole('button', { name: chosen.name }).first().click();
    await closeLibrary(win);
    await win.getByTestId('show-next').click();
    const answer = async () => {
      const { live } = await snapshot(win);
      return {
        up: live.presentationId,
        slide: live.slideIndex,
        says: await win.getByTestId('operator-notice').locator('p').allTextContents(),
      };
    };
    const says = [`Still opening “${chosen.name}”. Press Next again in a moment.`];
    await expect.poll(answer).toEqual({ up: shown.id, slide: 0, says });
    await app.evaluate(() => {
      (globalThis as typeof globalThis & { slidesCome?: () => void }).slidesCome?.();
    });
    await expect
      .poll(() => win.getByTestId('next-up').getAttribute('aria-label'), 'Up next names the chosen one, read')
      .toContain(chosen.name);
    await win.getByTestId('show-next').click();
    await expect
      .poll(async () => (await snapshot(win)).live)
      .toMatchObject({ presentationId: chosen.id, slideIndex: 0 });
    await expect(win.getByTestId('operator-notice')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
