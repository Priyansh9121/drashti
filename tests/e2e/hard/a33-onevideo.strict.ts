import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLAIN_VIDEO_EDIT } from '../../../src/shared/video-and-sound/video-edit';
import { expectFits } from '../helpers/seeing/fit';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { canvasPixels } from '../helpers/seeing/pixels';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * One window to trim a video, and a trim that is points (alpha.33; the owner: "which button trims?", "it just says up
 * next but doesnt play"). A row pressed right after its trim plays, from the original, on the hall's screen, whatever
 * else plays; no new file is made for it. Generated videos only: ten seconds, red until 3 s, green until 6 s, then blue.
 */
const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

let dir = '';
test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a33-onevideo-'));
});
test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Each file a video of its own: its title is in it, as Media keeps one row for two files alike. */
function colours(name: string): string {
  const file = join(dir, name);
  const made = spawnSync(
    ffmpeg ?? '',
    [
      ...['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:r=25:d=10'],
      ...['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=10'],
      ...['-vf', "drawbox=color=lime:t=fill:enable='gte(t,3)',drawbox=color=blue:t=fill:enable='gte(t,6)'"],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
      ...['-metadata', `title=${name}`, file],
    ],
    { windowsHide: true },
  );
  if (made.status !== 0) throw new Error(made.stderr.toString());
  return file;
}

const media = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
const state = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
const video = async (win: Page) => {
  const bg = (await state(win)).layers.background;
  return bg?.kind === 'media' ? bg : null;
};
const rowTrim = (win: Page, id: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), id);
const trimRow = async (win: Page, id: string, startMs: number | null, endMs: number | null) => {
  const now = await rowTrim(win, id);
  return win.evaluate(
    ({ id, mediaId, startMs, endMs }) =>
      (globalThis as PageGlobals).drashti.media.applyRowTrim(id, {
        mediaId,
        points: { startMs, endMs, markers: [] },
      }),
    { id, mediaId: now?.mediaId ?? '', startMs, endMs },
  );
};
const playlist = (win: Page, name: string, mediaIds: string[]) =>
  win.evaluate(
    async ({ name, mediaIds }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
      const playlistId = made.ids[0] ?? '';
      const added = await d.playlists.addItems(
        playlistId,
        null,
        mediaIds.map((mediaId) => ({ kind: 'media' as const, mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      return { playlistId, rows: added.ids };
    },
    { name, mediaIds },
  );
const row = (win: Page, id: string) =>
  win.getByTestId('playlist-item').and(win.locator(`[data-item-id="${id}"]`));

async function open(win: Page, id: string) {
  await row(win, id).click({ button: 'right' });
  const entries = await win.getByRole('menuitem').allInnerTexts();
  expect(
    entries.filter((words) => /trim \(|edit video|markers…/iu.test(words)),
    'one entry to trim or edit a video',
  ).toEqual(['Edit video…']);
  await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
  const dialog = win.getByTestId('edit-video');
  await expect(dialog.getByTestId('timeline')).toBeVisible();
  return dialog;
}

/** Each page of the window as a person sees it, kept where the run keeps its pictures; it fits on each. */
async function pictures(dialog: Locator): Promise<void> {
  const out = process.env['A31_OUT'];
  for (const page of ['Picture', 'Sound', 'Speed and fades', 'Export', 'More', 'Trim']) {
    await dialog.getByRole('button', { name: page, exact: true }).first().click();
    await expectFits(dialog, `Edit video, ${page}`);
    if (out) await dialog.screenshot({ path: join(out, `onevideo-${page.replaceAll(' ', '-')}.png`) });
  }
}

/** The colour the hall's screen shows in its middle, as one word. */
const hall = async (page: Page) => {
  const [[r = 0, green = 0, b = 0] = []] = await canvasPixels(page, [{ x: 960, y: 540 }]);
  return r > 150 && green < 100 ? 'red' : green > 150 && b < 100 ? 'green' : b > 150 ? 'blue' : 'dark';
};

async function ready(app: ElectronApplication): Promise<Page> {
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  return win;
}

test('a row trimmed and pressed plays its part within a second, on the hall’s screen, and no file is made', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await ready(app);
    const [id = ''] = await importAndGetIds(win, [colours('Placeholder one.mp4')]);
    const { rows } = await playlist(win, 'Placeholder trims', [id]);
    const [first = ''] = rows;
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder trims' }).click();
    await setUpScreen(win);
    const screen = await outputPage(app);
    await outputReady(screen);

    const dialog = await open(win, first);
    await expect(dialog).toContainText('The trim is for this row only');
    await expectFits(dialog, 'Edit video at CI’s window size');
    const save = dialog.getByTestId('markers-save');
    await expect(save).toBeDisabled();
    // I and O from the first moment: nothing in the window was pressed yet.
    await win.keyboard.press('o');
    await expect(dialog.getByTestId('markers-end')).toHaveValue('0');
    // Emptied, the end is the end of the video again.
    await dialog.getByTestId('markers-end').fill('');
    await expect(dialog.getByTestId('markers-length')).toHaveText('Keeps 0:10 of 0:10');
    // Nothing on the first page but the trim, and one key that plays.
    await expect(dialog.getByRole('button', { name: /^(?:Play|Pause)/u })).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: /keep|drop|marker|part$/iu })).toHaveCount(0);
    // The handle, the box and the picture go together.
    await dialog.getByTestId('timeline-start').focus();
    await win.keyboard.press('Shift+ArrowRight');
    await expect(dialog.getByTestId('markers-start')).toHaveValue('1');
    await expect
      .poll(() => dialog.getByTestId('edit-video-preview').evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeCloseTo(1, 1);
    await dialog.getByTestId('markers-start').fill('6.5');
    await dialog.getByTestId('markers-end').fill('0:09');
    await expect(dialog.getByTestId('timeline-start')).toHaveAttribute('aria-valuenow', '6.5');
    await expect(dialog.getByTestId('markers-length')).toHaveText('Keeps 0:02 of 0:10');
    await expect(save).toHaveText('Trim');
    await pictures(dialog);
    await save.click();
    await expect(dialog).toHaveCount(0);
    const pressed = Date.now();
    await row(win, first).click();
    await expect
      .poll(() => video(win), { intervals: [20] })
      .toMatchObject({
        mediaId: id,
        clip: { startMs: 6500, endMs: 9000 },
      });
    const took = Date.now() - pressed;
    console.log(`A33 onevideo: pressed to playing ${String(took)} ms`);
    expect(took).toBeLessThan(1000);
    await expect.poll(() => hall(screen), { timeout: 5000 }).toBe('blue');
    await expect(row(win, first).getByTestId('trim-preparing')).toHaveCount(0);
    expect((await media(win)).map((m) => m.name)).toEqual(['Placeholder one.mp4']);
  } finally {
    await app.close();
  }
});

test('the start, the end and what is kept are in sight in a window of any height', async () => {
  const { app } = await launchApp();
  try {
    const win = await ready(app);
    const [id = ''] = await importAndGetIds(win, [colours('Placeholder tall.mp4')]);
    const { rows } = await playlist(win, 'Placeholder heights', [id]);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder heights' }).click();
    const dialog = await open(win, rows[0] ?? '');
    for (const height of [690, 900, 1000, 1152, 1400]) {
      await win.setViewportSize({ width: 1600, height });
      for (const field of ['markers-start', 'markers-end'])
        await expect(dialog.getByTestId(field), `${field} at ${String(height)}`).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('button', { name: 'Play what is kept' })).toBeInViewport({ ratio: 1 });
    }
  } finally {
    await app.close();
  }
});

test('trimmed while another video plays, two rows of one video with two trims, each plays its own part', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await ready(app);
    const [other = '', id = ''] = await importAndGetIds(win, [
      colours('Placeholder other.mp4'),
      colours('Placeholder two.mp4'),
    ]);
    const { playlistId, rows } = await playlist(win, 'Placeholder pair', [other, id, id]);
    const [playing = '', second = '', third = ''] = rows;
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder pair' }).click();
    await row(win, playing).click();
    await expect.poll(async () => (await video(win))?.mediaId).toBe(other);
    const up = await video(win);

    const dialog = await open(win, second);
    await dialog.getByTestId('markers-start').fill('0:03.5');
    await dialog.getByTestId('markers-end').fill('0:05.5');
    await dialog.getByTestId('markers-save').click();
    await expect(dialog).toHaveCount(0);
    expect(await trimRow(win, third, 7000, 8000)).toEqual({ ok: true });
    // What plays never felt it.
    expect(await video(win)).toEqual(up);

    const press = (itemId: string) =>
      win.evaluate(
        ({ playlistId, itemId }) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
        { playlistId, itemId },
      );
    expect(await press(second)).toMatchObject({ ok: true });
    expect(await video(win)).toMatchObject({ mediaId: id, clip: { startMs: 3500, endMs: 5500 } });
    const before = (await video(win))?.startedAt ?? 0;
    // The same video in the next row: its own part, from its start, never the first one carried on.
    expect(await press(third)).toMatchObject({ ok: true });
    const now = await video(win);
    expect(now).toMatchObject({ mediaId: id, clip: { startMs: 7000, endMs: 8000 } });
    expect(now?.startedAt ?? 0).toBeGreaterThan(before);
    expect(now?.seek ?? null).toBeNull();
    // Played to its end, pressed again: from its start point.
    await expect
      .poll(async () => {
        const bg = await video(win);
        return bg === null || Date.now() - bg.startedAt > 1200;
      })
      .toBe(true);
    expect(await press(second)).toMatchObject({ ok: true });
    expect(await video(win)).toMatchObject({ clip: { startMs: 3500, endMs: 5500 } });
  } finally {
    await app.close();
  }
});

test('the live video trimmed stays where it plays, and the trim taken off goes at once', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await ready(app);
    const [id = ''] = await importAndGetIds(win, [colours('Placeholder live.mp4')]);
    const { rows } = await playlist(win, 'Placeholder live', [id]);
    const [first = ''] = rows;
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder live' }).click();
    await row(win, first).click();
    await expect
      .poll(async () => {
        const bg = await video(win);
        return bg ? Date.now() - bg.startedAt : 0;
      })
      .toBeGreaterThan(1500);
    expect(await trimRow(win, first, 1000, 9500)).toEqual({ ok: true });
    const bg = await video(win);
    expect(bg).toMatchObject({ mediaId: id, clip: { startMs: 1000, endMs: 9500 } });
    // Where it was, not a second further for the start that moved.
    const at = (bg?.seek?.toMs ?? 0) - ((bg?.seek?.at ?? 0) - (bg?.startedAt ?? 0));
    expect(Math.abs(at)).toBeLessThan(100);

    // Cut away under the hall's eyes: this showing plays on, never a jump and never the next row; the next has it.
    expect(await trimRow(win, first, 0, 1000)).toEqual({ ok: true });
    expect(await video(win)).toMatchObject({
      startedAt: bg?.startedAt,
      clip: { startMs: 1000, endMs: 9500 },
    });
    expect(await trimRow(win, first, 1000, 9500)).toEqual({ ok: true });

    const dialog = await open(win, first);
    await dialog.getByRole('button', { name: 'Put it back as it was', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await video(win)).not.toHaveProperty('clip');
    expect(await rowTrim(win, first)).toMatchObject({
      canReset: false,
      markers: { startMs: null, endMs: null },
    });
    // And back with one Undo.
    await win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await video(win))?.clip).toEqual({ startMs: 1000, endMs: 9500 });
  } finally {
    await app.close();
  }
});

test('a trim is there after a quit; one from Media is for every place; trims an older Drashti left waiting play at once', async () => {
  test.setTimeout(200_000);
  const first = await launchApp();
  let app = first.app;
  try {
    let win = await ready(app);
    const [own = '', waited = '', edited = ''] = await importAndGetIds(win, [
      colours('Placeholder own.mp4'),
      colours('Placeholder waited.mp4'),
      colours('Placeholder edited.mp4'),
    ]);
    const { playlistId, rows } = await playlist(win, 'Placeholder restart', [own, waited, edited, own]);
    const [ownRow = '', waitedRow = '', editedRow = '', plainRow = ''] = rows;
    expect(await trimRow(win, ownRow, 2000, 4000)).toEqual({ ok: true });
    await app.close();

    // As an older Drashti left them: a row's trim accepted, its file not made; an Edit video trim, its file not made.
    const db = new Database(join(first.userData, 'drashti.sqlite'));
    try {
      const at = db.prepare('SELECT path, name FROM media WHERE id = ?').get(waited) as {
        path: string;
        name: string;
      };
      const stat = lstatSync(join(first.userData, 'Media', at.path), { bigint: true });
      writeFileSync(
        join(first.userData, 'trim-cuts.json'),
        JSON.stringify({
          version: 1,
          waiting: [
            {
              itemId: waitedRow,
              mediaId: waited,
              name: at.name,
              request: {
                sourceId: waited,
                sourcePath: at.path,
                sourceIdentity: [stat.dev, stat.ino, stat.size, stat.mtimeNs].join(':'),
                points: { startMs: 3000, endMs: 5000, markers: [] },
                startMs: 3000,
                endMs: 5000,
              },
            },
          ],
          copies: [],
          legacy: null,
        }),
      );
      db.prepare(
        'UPDATE media SET video_edit = ?, video_edit_revision = 1, video_edit_ready_revision = -1 WHERE id = ?',
      ).run(JSON.stringify({ ...PLAIN_VIDEO_EDIT, trim: { startMs: 6000, endMs: 8000 } }), edited);
    } finally {
      db.close();
    }

    app = (await relaunchApp(first.userData)).app;
    win = await ready(app);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder restart' }).click();
    const press = (itemId: string) =>
      win.evaluate(
        ({ playlistId, itemId }) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
        { playlistId, itemId },
      );
    for (const [itemId, mediaId, startMs, endMs] of [
      [ownRow, own, 2000, 4000],
      [waitedRow, waited, 3000, 5000],
      [editedRow, edited, 6000, 8000],
    ] as const) {
      expect(await press(itemId)).toMatchObject({ ok: true });
      expect(await video(win)).toMatchObject({ mediaId, clip: { startMs, endMs } });
    }
    await expect(win.getByTestId('trim-preparing')).toHaveCount(0);
    // From Media, a trim is for every place: a row without its own has it, one with its own keeps it.
    const saved = await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      const now = await d.media.videoEdit(id);
      if (!now.ok) return now;
      return d.media.setVideoEdit({
        mediaId: id,
        revision: now.edit.revision,
        recipe: { ...now.edit.recipe, trim: { startMs: 5000, endMs: 9000 } },
      });
    }, own);
    expect(saved).toMatchObject({ ok: true, edit: { state: 'ready' } });
    expect(await press(plainRow)).toMatchObject({ ok: true });
    expect(await video(win)).toMatchObject({ mediaId: own, clip: { startMs: 5000, endMs: 9000 } });
    expect(await press(ownRow)).toMatchObject({ ok: true });
    expect(await video(win)).toMatchObject({ mediaId: own, clip: { startMs: 2000, endMs: 4000 } });
    expect((await media(win)).length, 'no new file').toBe(3);
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('a change that needs a file of its own never refuses the press: the original plays, with its trim', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp({ DRASHTI_TEST_ON_AIR_HOOK: '1' });
  try {
    const win = await ready(app);
    // The stream "on air": the file waits, as it may for a whole sabha.
    await app.evaluate(() => {
      (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir?.(true);
    });
    const [id = ''] = await importAndGetIds(win, [colours('Placeholder speed.mp4')]);
    const { playlistId, rows } = await playlist(win, 'Placeholder speed', [id]);
    const saved = await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      const now = await d.media.videoEdit(id);
      if (!now.ok) return now;
      return d.media.setVideoEdit({
        mediaId: id,
        revision: now.edit.revision,
        recipe: { ...now.edit.recipe, speed: 2, trim: { startMs: 1000, endMs: 5000 } },
      });
    }, id);
    expect(saved).toMatchObject({ ok: true, edit: { state: 'preparing' } });
    const pressed = await win.evaluate(
      ({ playlistId, itemId }) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
      { playlistId, itemId: rows[0] ?? '' },
    );
    expect(pressed).toMatchObject({ ok: true });
    expect(await video(win)).toMatchObject({ mediaId: id, clip: { startMs: 1000, endMs: 5000 } });
  } finally {
    await app.close();
  }
});
