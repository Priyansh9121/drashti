import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  relaunchApp,
  type PageGlobals,
} from '../helpers/helpers';
import { oldCut } from '../helpers/shows/old-cut';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

function ffmpeg(args: string[], input?: Buffer) {
  const path = testFfmpeg();
  if (!path) throw new Error('This test needs Drashti’s bundled FFmpeg.');
  const result = spawnSync(path, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    input,
    windowsHide: true,
  });
  expect(result.status, result.error?.message ?? result.stderr.toString()).toBe(0);
  return result;
}

const fps = 25;
const seconds = 6;
const bits = 8;

/** Write the frame number as eight black or white stripes in every frame, with keyframes 1 second apart. */
function numberedVideo(file: string): void {
  const width = 160;
  const height = 90;
  const frameSize = (width * height * 3) / 2;
  const bytes = Buffer.alloc(frameSize * fps * seconds, 128);
  const stripe = width / bits;
  const row = Buffer.alloc(width);
  for (let i = 0; i < fps * seconds; i++) {
    for (let bit = 0; bit < bits; bit++)
      row.fill(i & (1 << bit) ? 235 : 16, bit * stripe, (bit + 1) * stripe);
    for (let y = 0; y < height; y++) row.copy(bytes, i * frameSize + y * width);
  }
  ffmpeg(
    [
      '-f',
      'rawvideo',
      '-pixel_format',
      'yuv420p',
      '-video_size',
      '160x90',
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      '-f',
      'lavfi',
      '-i',
      `sine=f=440:r=48000:d=${String(seconds)}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-g',
      String(fps),
      '-sc_threshold',
      '0',
      '-c:a',
      'aac',
      '-t',
      String(seconds),
      '-movflags',
      '+faststart',
      file,
    ],
    bytes,
  );
}

function stamp(file: string) {
  return {
    sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
    mtime: statSync(file).mtimeMs,
  };
}

/** Use the existing test hook for the stream’s on-air state. It never opens a stream. */
const onAir = (app: ElectronApplication, on: boolean) =>
  app.evaluate((_electron, air) => {
    const hook = (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir;
    if (!hook) throw new Error('The on-air test hook is missing.');
    hook(air);
  }, on);

/** The stream "on air" (the test hook) from the first moment: the hook is there before any window opens. */
async function onAirFromStart(app: ElectronApplication): Promise<void> {
  await expect
    .poll(() =>
      app.evaluate(
        () => typeof (globalThis as { drashtiTestOnAir?: unknown }).drashtiTestOnAir === 'function',
      ),
    )
    .toBe(true);
  await onAir(app, true);
}

const items = (win: Page, playlistId: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.playlists.items(id), playlistId);

const legacyPoints = { startMs: 400, endMs: 5500 };

const markLegacy = (win: Page, mediaId: string) =>
  win.evaluate(
    ({ mediaId, points }) =>
      (globalThis as PageGlobals).drashti.media.setMarkers(mediaId, { ...points, markers: [] }),
    { mediaId, points: legacyPoints },
  );

const makeVideoPlaylist = (win: Page, mediaId: string, name: string) =>
  win.evaluate(
    async ({ mediaId, name }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
      const playlistId = made.ids[0] ?? '';
      const added = await d.playlists.addItems(playlistId, null, [{ kind: 'media', mediaId }]);
      if (!added.ok) throw new Error(added.message);
      return { playlistId, rowId: added.ids[0] ?? '' };
    },
    { mediaId, name },
  );

const videoRow = (win: Page, rowId: string) =>
  win.getByTestId('playlist-item').and(win.locator(`[data-item-id="${rowId}"]`));

const background = (win: Page) =>
  win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background,
  );

const dispatch = (win: Page, command: unknown) =>
  win.evaluate(
    (c) =>
      (globalThis as PageGlobals).drashti.engine.dispatch(
        c as Parameters<PageGlobals['drashti']['engine']['dispatch']>[0],
      ),
    command,
  );

/** The operator's Trim of a row, saved over the video its Trim shows (`mediaId`). */
const trimRow = (win: Page, rowId: string, mediaId: string, startMs: number, endMs: number) =>
  win.evaluate(
    ({ rowId, mediaId, startMs, endMs }) =>
      (globalThis as PageGlobals).drashti.media.applyRowTrim(rowId, {
        mediaId,
        points: { startMs, endMs, markers: [] },
      }),
    { rowId, mediaId, startMs, endMs },
  );

const rowTrimOf = (win: Page, rowId: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), rowId);

/** The row's Edit video… window, its trim first. */
async function openTrim(win: Page, rowId: string) {
  await videoRow(win, rowId).click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
  const dialog = win.getByTestId('edit-video');
  await expect(dialog.getByTestId('timeline')).toBeVisible();
  return dialog;
}

test('a row’s trim is its own, at once and on air, from the original; widened, taken off, the other playlist never touched', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-copy-'));
  const { app, userData } = await launchApp({ DRASHTI_TEST_ON_AIR_HOOK: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const source = join(dir, 'Placeholder numbered.mp4');
    numberedVideo(source);
    const sourceBefore = stamp(source);
    const [mediaId = ''] = await importAndGetIds(win, [source]);
    expect((await markLegacy(win, mediaId)).ok).toBe(true);
    const sha = sourceBefore.sha256;
    const original = join(userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const originalBefore = stamp(original);
    const playlistName = 'Placeholder trim playlist';
    const edited = await makeVideoPlaylist(win, mediaId, playlistName);
    const other = await makeVideoPlaylist(win, mediaId, 'Placeholder other playlist');
    await win.getByTestId('playlist-node').filter({ hasText: playlistName }).click();
    const row = videoRow(win, edited.rowId);
    const saveTrim = async (start: string, end: string) => {
      const dialog = await openTrim(win, edited.rowId);
      await dialog.getByTestId('markers-start').fill(start);
      await dialog.getByTestId('markers-end').fill(end);
      await dialog.getByTestId('markers-save').click();
      await expect(dialog).toHaveCount(0);
    };
    await onAir(app, true);

    // I takes the play head's time, in the same turn as a seek.
    const dialog = await openTrim(win, edited.rowId);
    await expect(dialog.getByTestId('markers-start')).toHaveValue('0.4');
    await expect(dialog.getByTestId('markers-end')).toHaveValue('5.5');
    await dialog.getByTestId('edit-video-picture').evaluate((box) => {
      const video = box.querySelector('video');
      if (!video) throw new Error('The preview is missing.');
      video.currentTime = 1.6;
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true }));
    });
    await expect(dialog.getByTestId('markers-start')).toHaveValue('1.6');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await win.getByRole('button', { name: 'Discard changes', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await saveTrim('0:01.415', '0:04.6');
    await row.click();
    await expect
      .poll(() => background(win))
      .toMatchObject({ kind: 'media', mediaId, clip: { startMs: 1415, endMs: 4600 } });
    // Widened while it is up: it follows.
    await saveTrim('0:00.8', '0:05.6');
    await expect.poll(() => background(win)).toMatchObject({ mediaId, clip: { startMs: 800, endMs: 5600 } });
    expect(await items(win, edited.playlistId)).toMatchObject([{ id: edited.rowId, mediaId }]);
    await onAir(app, false);
    await win.getByRole('button', { name: 'Clear all' }).click();
    // The other playlist plays it as Media has it.
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder other playlist' }).click();
    await videoRow(win, other.rowId).click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId, clip: legacyPoints });
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.media.preparingTrims())).toEqual([]);
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia())).toHaveLength(1);
    expect(stamp(source)).toEqual(sourceBefore);
    expect(stamp(original)).toEqual(originalBefore);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Put it back as it was clears a video’s playback points for just that playlist row', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-legacy-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const file = join(dir, 'Placeholder legacy.mp4');
    numberedVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    expect(mediaId).not.toBe('');
    expect((await markLegacy(win, mediaId)).ok).toBe(true);
    const first = await makeVideoPlaylist(win, mediaId, 'Placeholder legacy playlist');
    const other = await makeVideoPlaylist(win, mediaId, 'Placeholder second playlist');
    const select = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name }).click();
    const clear = () => win.getByRole('button', { name: 'Clear all' }).click();

    await select('Placeholder legacy playlist');
    const row = videoRow(win, first.rowId);
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId, clip: legacyPoints });
    await clear();
    await (
      await openTrim(win, first.rowId)
    )
      .getByRole('button', { name: 'Put it back as it was', exact: true })
      .click();
    await expect
      .poll(() => win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), first.rowId))
      .toMatchObject({ canReset: false, markers: { startMs: null, endMs: null } });
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId });
    expect(await background(win)).not.toHaveProperty('clip');
    expect(await items(win, first.playlistId)).toMatchObject([{ id: first.rowId, mediaId }]);
    await clear();

    await select('Placeholder second playlist');
    const otherRow = videoRow(win, other.rowId);
    await otherRow.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId, clip: legacyPoints });
    await clear();

    // Clearing both fields in Trim also puts the original video back in this row.
    const dialog = await openTrim(win, other.rowId);
    await dialog.getByTestId('markers-start').fill('');
    await dialog.getByTestId('markers-end').fill('');
    await dialog.getByTestId('markers-save').click();
    await expect(dialog).toHaveCount(0);
    await otherRow.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId });
    expect(await background(win)).not.toHaveProperty('clip');
    expect(await items(win, other.playlistId)).toMatchObject([{ id: other.rowId, mediaId }]);
    const stored = await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId);
    expect(stored).toMatchObject(legacyPoints);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an earlier cut that nothing uses any more goes to the Trash after a restart, once nothing is up, and the operator is told', async () => {
  // TM-8 (review LOW-2 of d487b875), with TM-4's notice: the sweep in the running app, from the window opening to
  // Media refreshed, into a test Trash (DRASHTI_TEST_TRASH_DIR).
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-sweep-'));
  const trash = join(dir, 'Trash');
  mkdirSync(trash);
  const env = { DRASHTI_TEST_TRASH_DIR: trash, DRASHTI_TEST_ON_AIR_HOOK: '1' };
  const first = await launchApp(env);
  let app = first.app;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder sweep clip.mp4');
    numberedVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, 'Placeholder sweep trim');
    // Something up, then Clear all: Put it back could bring it back, so this run moves nothing (sweepQuiet).
    const up = { kind: 'media', mediaId, media: 'video', fit: 'fit', loop: false };
    expect(await dispatch(win, { type: 'setBackground', background: up })).toMatchObject({ ok: true });
    expect(await dispatch(win, { type: 'clearAll' })).toMatchObject({ ok: true });

    await app.close();
    // As an earlier Drashti left them: the first cut out of use, a wider one in the row's place.
    const one = oldCut(first.userData, {
      ...{ sourceId: mediaId, name: 'Placeholder sweep clip trimmed.mp4', startMs: 1000, endMs: 3000 },
    });
    const two = oldCut(first.userData, {
      ...{ sourceId: mediaId, name: 'Placeholder sweep clip trimmed (2).mp4', startMs: 500, endMs: 4000 },
      itemId: rowId,
    });
    const [earlier, wider] = [one.id, two.id];
    const names = new Map([
      [one.id, basename(one.file)],
      [two.id, basename(two.file)],
    ]);
    const nameOf = (id: string) => names.get(id) ?? '';
    const sha = stamp(file).sha256;
    const original = join(first.userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const earlierFile = join(dirname(original), nameOf(earlier));
    const widerFile = join(dirname(original), nameOf(wider));
    expect(existsSync(earlierFile)).toBe(true);
    expect(existsSync(widerFile)).toBe(true);
    expect(readdirSync(trash)).toEqual([]);

    // The next start, the stream "on air" from its first moment: the sweep waits, so Media is seen first.
    app = (await relaunchApp(first.userData, env)).app;
    await onAirFromStart(app);
    const reopened = await operatorPage(app);
    await operatorReady(reopened);
    await sizeOperatorWindow(app, reopened, CI_WINDOW);
    await openLibrary(reopened);
    await reopened.getByTestId('library-tab-media').click();
    const listed = (name: string) => reopened.getByTestId('media-item').filter({ hasText: name });
    await expect(listed(nameOf(earlier))).toHaveCount(1);
    await expect(listed(nameOf(wider))).toHaveCount(1);
    expect(readdirSync(trash)).toEqual([]);

    // Off air, nothing up and nothing to bring back: AFTER_START_MS later the earlier cut goes to the Trash.
    await onAir(app, false);
    await expect.poll(() => readdirSync(trash), { timeout: 40_000 }).toEqual([nameOf(earlier)]);
    expect(existsSync(earlierFile)).toBe(false);
    expect(existsSync(widerFile)).toBe(true);
    expect(stamp(original).sha256).toBe(sha);
    // Media refreshes by itself, and one notice says which went, and where.
    await expect(listed(nameOf(earlier))).toHaveCount(0);
    await expect(listed(nameOf(wider))).toHaveCount(1);
    const where = process.platform === 'win32' ? 'the Recycle Bin' : 'the Trash';
    await expect(reopened.getByTestId('operator-notice')).toContainText(
      `An earlier Trim cut that nothing uses any more went to ${where}: “${nameOf(earlier)}”.`,
    );
    expect(await items(reopened, playlistId)).toMatchObject([{ id: rowId, mediaId: wider }]);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a cut’s file that a quit left in Media while it moved to the Trash goes there at the next start (FT-8)', async () => {
  // The sweep marks a cut's row gone, then moves its file (TM-7): Drashti quitting between the two leaves the file in
  // Media, named by nothing. The library is left here as such a quit leaves it, the row marked as TM-7 marks it.
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-left-'));
  const trash = join(dir, 'Trash');
  mkdirSync(trash);
  const env = { DRASHTI_TEST_TRASH_DIR: trash, DRASHTI_TEST_ON_AIR_HOOK: '1' };
  const first = await launchApp(env);
  let app = first.app;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder left clip.mp4');
    numberedVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, 'Placeholder left trim');
    // Something up, then Clear all: Put it back could bring it back, so this run's sweep moves nothing.
    const up = { kind: 'media', mediaId, media: 'video', fit: 'fit', loop: false };
    expect(await dispatch(win, { type: 'setBackground', background: up })).toMatchObject({ ok: true });
    expect(await dispatch(win, { type: 'clearAll' })).toMatchObject({ ok: true });

    await app.close();
    // As an earlier Drashti left them: the first cut out of use, a wider one in the row's place.
    const one = oldCut(first.userData, {
      ...{ sourceId: mediaId, name: 'Placeholder left clip trimmed.mp4', startMs: 1000, endMs: 3000 },
    });
    const two = oldCut(first.userData, {
      ...{ sourceId: mediaId, name: 'Placeholder left clip trimmed (2).mp4', startMs: 500, endMs: 4000 },
      itemId: rowId,
    });
    const [earlier, wider] = [one.id, two.id];
    const names = new Map([
      [one.id, basename(one.file)],
      [two.id, basename(two.file)],
    ]);
    const nameOf = (id: string) => names.get(id) ?? '';
    const sha = stamp(file).sha256;
    const original = join(first.userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const earlierFile = join(dirname(original), nameOf(earlier));
    const widerFile = join(dirname(original), nameOf(wider));
    expect(existsSync(earlierFile)).toBe(true);
    const mediaDir = join(first.userData, 'Media');
    const derivatives = join(mediaDir, 'stills', `${stamp(earlierFile).sha256}.jpg`);
    mkdirSync(dirname(derivatives), { recursive: true });
    writeFileSync(derivatives, 'Placeholder still');

    // Drashti quit after the earlier cut's row was marked gone, before its file moved.
    const db = new Database(join(first.userData, 'drashti.sqlite'));
    try {
      const marked = db
        .prepare("UPDATE media SET path = '', missing = 1, deleted_at = ? WHERE id = ? AND path <> ''")
        .run(new Date().toISOString(), earlier);
      expect(marked.changes).toBe(1);
      // The original remains on disk but its row no longer knows where it was.
      db.prepare("UPDATE media SET path = '', sha256 = NULL, missing = 1 WHERE id = ?").run(mediaId);
    } finally {
      db.close();
    }
    expect(readdirSync(trash)).toEqual([]);

    // A library with many other-sized files opens while recovery is deferred. Even on a quiet start the sweep
    // is scheduled after the window opens, and only candidates of the recorded size need a hash.
    for (let n = 0; n < 2000; n++)
      writeFileSync(join(dirname(original), `Placeholder other video ${String(n)}.mp4`), 'Placeholder');
    app = (await relaunchApp(first.userData, env)).app;
    await onAirFromStart(app);
    const reopened = await operatorPage(app);
    await operatorReady(reopened);
    expect(readdirSync(trash)).toEqual([]);
    expect(existsSync(derivatives)).toBe(true);
    await onAir(app, false);
    await expect.poll(() => readdirSync(trash), { timeout: 40_000 }).toEqual([nameOf(earlier)]);
    await expect.poll(() => existsSync(derivatives)).toBe(false);
    expect(existsSync(earlierFile)).toBe(false);
    expect(existsSync(widerFile)).toBe(true);
    expect(stamp(original).sha256).toBe(sha);
    const where = process.platform === 'win32' ? 'the Recycle Bin' : 'the Trash';
    await expect(reopened.getByTestId('operator-notice')).toContainText(
      `An earlier Trim cut that nothing uses any more went to ${where}: “${nameOf(earlier)}”.`,
    );
    expect(await items(reopened, playlistId)).toMatchObject([{ id: rowId, mediaId: wider }]);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a cut an earlier Drashti made plays on, its window shows it in the original’s time, and trimmed again it is the original', async () => {
  // TM-11 (review LOW-5 of 2cb6fec1): the black-and-silence points of a cut are shown as its start and end.
  test.setTimeout(150_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-old-'));
  const first = await launchApp();
  let app = first.app;
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder old.mp4');
    numberedVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const playlistName = 'Placeholder old trim';
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, playlistName);
    await app.close();
    const name = 'Placeholder old trimmed.mp4';
    const cut = oldCut(first.userData, {
      sourceId: mediaId,
      name,
      startMs: 1000,
      endMs: 5000,
      itemId: rowId,
    });

    app = (await relaunchApp(first.userData)).app;
    win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await win.getByTestId('playlist-node').filter({ hasText: playlistName }).click();
    const row = videoRow(win, rowId);
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId: cut.id });
    // Its file cannot give way to the original while it is up: that is said, and nothing changes.
    const taken = await trimRow(win, rowId, cut.id, 2000, 4000);
    expect(taken).toMatchObject({ ok: false, message: expect.stringContaining('Take the video off') });
    await win.getByRole('button', { name: 'Clear all' }).click();
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.media.setMarkers(id, { startMs: 500, endMs: 3500, markers: [] }),
      cut.id,
    );
    const dialog = await openTrim(win, rowId);
    await expect(dialog.getByTestId('markers-start')).toHaveValue('1.5');
    await expect(dialog.getByTestId('markers-end')).toHaveValue('4.5');
    await dialog.getByTestId('markers-end').fill('0:05.4');
    await dialog.getByTestId('markers-save').click();
    await expect(dialog).toHaveCount(0);
    expect(await items(win, playlistId)).toMatchObject([{ id: rowId, mediaId }]);
    expect((await rowTrimOf(win, rowId))?.markers).toMatchObject({ startMs: 1500, endMs: 5400 });
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ mediaId, clip: { startMs: 1500, endMs: 5400 } });
  } finally {
    await app.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the look of a row on a cut an earlier Drashti made is seen in that row: it plays its original, as long as before', async () => {
  test.setTimeout(150_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-look-'));
  const first = await launchApp();
  let app = first.app;
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder look.mp4');
    numberedVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const playlistName = 'Placeholder old look';
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, playlistName);
    await app.close();
    const name = 'Placeholder look trimmed.mp4';
    const cut = oldCut(first.userData, {
      sourceId: mediaId,
      name,
      startMs: 1000,
      endMs: 5000,
      itemId: rowId,
    });

    app = (await relaunchApp(first.userData)).app;
    win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await win.getByTestId('playlist-node').filter({ hasText: playlistName }).click();
    expect(await items(win, playlistId)).toMatchObject([{ id: rowId, mediaId: cut.id }]);
    const dialog = await openTrim(win, rowId);
    await dialog.getByRole('button', { name: 'Picture', exact: true }).click();
    await dialog.getByRole('button', { name: 'Flip across' }).click();
    await dialog.getByTestId('markers-save').click();
    await expect.poll(() => items(win, playlistId)).toMatchObject([{ id: rowId, mediaId }]);
    expect((await rowTrimOf(win, rowId))?.markers).toMatchObject({ startMs: 1000, endMs: 5000 });
    // Its edited file is made, and the row shows it, between the same two times.
    await expect(dialog.getByTestId('edit-video-status')).toHaveText('Ready for next showing', {
      timeout: 60_000,
    });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await videoRow(win, rowId).click();
    await expect
      .poll(() => background(win))
      .toMatchObject({ kind: 'media', clip: { startMs: 1000, endMs: 5000 } });
    expect(await background(win)).not.toMatchObject({ mediaId });
    expect(await background(win)).not.toMatchObject({ mediaId: cut.id });
  } finally {
    await app.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});
