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
import { dirname, join } from 'node:path';
import {
  closeLibrary,
  holdStill,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  relaunchApp,
  type PageGlobals,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openMore } from '../helpers/menu-more';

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

function framesOf(file: string): number[] {
  const { stdout, stderr } = ffmpeg([
    '-loglevel',
    'info',
    '-i',
    file,
    '-map',
    '0:v:0',
    '-fps_mode',
    'passthrough',
    '-vf',
    'scale=8:2:flags=area,format=gray',
    '-threads',
    '1',
    '-f',
    'rawvideo',
    '-',
  ]);
  expect(stderr.toString()).toMatch(/Video: h264/u);
  expect(stderr.toString()).toMatch(/Audio: aac/u);
  const frameSize = bits * 2;
  expect(stdout.length % frameSize).toBe(0);
  return Array.from({ length: stdout.length / frameSize }, (_, frame) => {
    const row = stdout.subarray(frame * frameSize, frame * frameSize + bits);
    let value = 0;
    for (const [bit, intensity] of row.entries()) if (intensity >= 128) value |= 1 << bit;
    return value;
  });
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

/** A video black and silent for 1.5 s, then 3 s of picture and a tone, then black and silent for 1 s (5.5 s). */
function edgesVideo(file: string): void {
  ffmpeg([
    ...['-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=25:d=1.5'],
    ...['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=3'],
    ...['-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=25:d=1'],
    ...['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=1.5'],
    ...['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=3'],
    ...['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=1'],
    '-filter_complex',
    '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[4:a]aformat=channel_layouts=stereo[s];[3:a][s][5:a]concat=n=3:v=0:a=1[a]',
    ...['-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    ...['-c:a', 'aac', file],
  ]);
}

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

/** The row's video once a cut has taken the place of `was` in it. */
async function nextVideo(win: Page, playlistId: string, rowId: string, was: string): Promise<string> {
  let now = '';
  await expect
    .poll(
      async () => {
        const [row] = await items(win, playlistId);
        now = row?.kind === 'media' && row.id === rowId ? row.mediaId : '';
        return now !== '' && now !== was;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return now;
}

/** A point as Trim's dialog writes it: minutes, seconds and milliseconds, its last zeros left off. */
function trimTime(ms: number): string {
  const seconds = ((ms % 60_000) / 1000)
    .toFixed(3)
    .padStart(6, '0')
    .replace(/0{1,2}$/u, '');
  return `${String(Math.floor(ms / 60_000))}:${seconds}`;
}

test('Trim waits while on air, cuts exact frames in the same row, and widens or resets from the original', async () => {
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
    expect(mediaId).not.toBe('');
    expect((await markLegacy(win, mediaId)).ok).toBe(true);
    const sha = sourceBefore.sha256;
    const original = join(userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const originalBefore = stamp(original);
    const cut = join(dirname(original), 'Placeholder numbered trimmed.mp4');
    const playlistName = 'Placeholder trim playlist';
    const edited = await makeVideoPlaylist(win, mediaId, playlistName);
    const other = await makeVideoPlaylist(win, mediaId, 'Placeholder other playlist');
    const set = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.playlists.setWhenEnds(id, 'freeze'),
      edited.rowId,
    );
    expect(set.ok).toBe(true);
    await win.getByTestId('playlist-node').filter({ hasText: playlistName }).click();
    const row = videoRow(win, edited.rowId);
    const name = row.locator('[data-label]');
    await expect(name).toHaveText('Placeholder numbered.mp4');
    const dialog = win.getByTestId('markers-dialog');
    const openTrim = async () => {
      await row.click({ button: 'right' });
      await openMore(win);
      await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…' }).click();
      await expect(dialog).toBeVisible();
    };
    const saveCut = async (start: string, end: string) => {
      await dialog.getByTestId('markers-start').fill(start);
      await dialog.getByTestId('markers-end').fill(end);
      await dialog.getByTestId('markers-save').click();
      await expect(dialog).toHaveCount(0);
    };
    const preparing = row.getByTestId('trim-preparing');

    await onAir(app, true);
    await openTrim();
    await saveCut('0:01', '0:03');
    await expect(preparing).toBeVisible();
    await openTrim();
    await expect(dialog.getByTestId('markers-save')).toBeDisabled();
    await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(preparing).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
    await expect(dialog.getByTestId('markers-save')).toBeEnabled();
    expect(await items(win, edited.playlistId)).toMatchObject([{ id: edited.rowId, mediaId }]);
    expect(existsSync(cut)).toBe(false);

    const preview = dialog.locator('video');
    await preview.evaluate(async (video) => {
      if (!(video instanceof HTMLVideoElement)) throw new Error('Trim’s preview is missing.');
      if (video.readyState < HTMLMediaElement.HAVE_METADATA)
        await new Promise<void>((resolve) =>
          video.addEventListener('loadedmetadata', () => resolve(), { once: true }),
        );
      await new Promise<void>((resolve) => {
        const atFirstSeek: VideoFrameRequestCallback = (_now, { mediaTime }) => {
          if (Math.abs(mediaTime - 0.8) < 0.001) resolve();
          else video.requestVideoFrameCallback(atFirstSeek);
        };
        video.requestVideoFrameCallback(atFirstSeek);
        video.currentTime = 0.8;
      });
    });
    const here = dialog.getByRole('button', { name: 'Start here', exact: true });
    await here.evaluate((button) => {
      const video = button.closest('form')?.querySelector('video');
      if (!(button instanceof HTMLButtonElement) || !video) throw new Error('Trim’s preview is missing.');
      // Use Start here in the same turn as a seek, before the new frame can be presented.
      video.currentTime = 1.2;
      button.click();
    });
    await expect(dialog.getByTestId('markers-start')).toHaveValue('0:01.2');
    await here.evaluate((button) => {
      const video = button.closest('form')?.querySelector('video');
      if (!video) throw new Error('Trim’s preview is missing.');
      video.currentTime = 1.6;
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true }));
    });
    await expect(dialog.getByTestId('markers-start')).toHaveValue('0:01.6');

    await saveCut('0:01.415', '0:04.6');
    await expect(preparing).toHaveText('Preparing');
    await holdStill(() => !existsSync(cut), 2200, 'the stream is on air');
    expect(await items(win, edited.playlistId)).toMatchObject([{ id: edited.rowId, mediaId }]);

    // The pending row can go live using the original. Taking the stream off air alone does not release the cut.
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId });
    await onAir(app, false);
    await holdStill(() => !existsSync(cut), 2200, 'the original is still live');
    await expect(preparing).toHaveText('Preparing');
    await win.getByRole('button', { name: 'Clear all' }).click();

    await expect(name).toHaveText('Placeholder numbered trimmed.mp4', { timeout: 30_000 });
    await expect(preparing).toHaveCount(0);
    const [first] = await items(win, edited.playlistId);
    if (first?.kind !== 'media') throw new Error('The trimmed video is missing from its playlist.');
    expect(first).toMatchObject({ id: edited.rowId, whenEnds: 'freeze' });
    expect(first.mediaId).not.toBe(mediaId);
    expect(framesOf(cut)).toEqual(Array.from({ length: 80 }, (_, i) => 35 + i));

    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId: first.mediaId });
    await win.getByRole('button', { name: 'Clear all' }).click();

    await openTrim();
    await expect(dialog.getByTestId('markers-start')).toHaveValue('0:01.4');
    await expect(dialog.getByTestId('markers-end')).toHaveValue('0:04.6');
    await expect
      .poll(() => dialog.locator('video').evaluate((v: HTMLVideoElement) => v.duration))
      .toBeCloseTo(seconds, 1);
    await saveCut('0:00.8', '0:05.6');

    const currentMedia = async () => {
      const [item] = await items(win, edited.playlistId);
      return item?.kind === 'media' && item.id === edited.rowId ? item.mediaId : null;
    };
    await expect
      .poll(
        async () => {
          const current = await currentMedia();
          return current !== null && current !== first.mediaId && current !== mediaId;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    const wider = await app.evaluate(
      async ({ net }, id) => {
        const response = await net.fetch(`drashti-media://media/${id ?? ''}`);
        if (!response.ok) throw new Error('The widened cut cannot be read.');
        return [...new Uint8Array(await response.arrayBuffer())];
      },
      await currentMedia(),
    );
    const widenedFile = join(dir, 'Widened placeholder cut.mp4');
    writeFileSync(widenedFile, Buffer.from(wider));
    expect(framesOf(widenedFile)).toEqual(Array.from({ length: 120 }, (_, i) => 20 + i));

    await row.click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'Reset to original', exact: true }).click();
    await expect.poll(currentMedia).toBe(mediaId);
    await expect(name).toHaveText('Placeholder numbered.mp4');
    expect(await items(win, other.playlistId)).toMatchObject([{ id: other.rowId, mediaId }]);
    await row.click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId });
    expect(await background(win)).not.toHaveProperty('clip');
    await win.getByRole('button', { name: 'Clear all' }).click();
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder other playlist' }).click();
    await videoRow(win, other.rowId).click();
    await expect.poll(() => background(win)).toMatchObject({ kind: 'media', mediaId, clip: legacyPoints });
    expect(stamp(source)).toEqual(sourceBefore);
    expect(stamp(original)).toEqual(originalBefore);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Reset to original clears legacy playback points for just that playlist row', async () => {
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
    await row.click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'Reset to original', exact: true }).click();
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
    await otherRow.click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…' }).click();
    const dialog = win.getByTestId('markers-dialog');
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

test('a Trim accepted while the show is busy continues after a clean restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-resume-trim-'));
  const first = await launchApp({ DRASHTI_TEST_ON_AIR_HOOK: '1' });
  let app = first.app;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder restart clip.mp4');
    numberedVideo(file);
    const before = stamp(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, 'Placeholder restart trim');
    await onAir(app, true);
    const points = { startMs: 800, endMs: 2400, markers: [] };
    const accepted = await win.evaluate(
      ({ rowId, mediaId, points }) =>
        (globalThis as PageGlobals).drashti.media.applyRowTrim(rowId, { mediaId, points }),
      { rowId, mediaId, points },
    );
    expect(accepted).toEqual({ ok: true });
    expect(await items(win, playlistId)).toMatchObject([{ id: rowId, mediaId }]);
    await app.close();

    // The next start, the stream "on air" from its first moment, so the cut waits to carry on while the window is seen.
    app = (await relaunchApp(first.userData, { DRASHTI_TEST_ON_AIR_HOOK: '1' })).app;
    await onAirFromStart(app);
    const reopened = await operatorPage(app);
    await operatorReady(reopened);
    // The row says Preparing from the start (TM-1), while the cut waits to carry on, until it is taken in.
    const preparingRows = () =>
      reopened.evaluate(() => (globalThis as PageGlobals).drashti.media.preparingTrims());
    expect(await preparingRows()).toEqual([rowId]);
    await sizeOperatorWindow(app, reopened, CI_WINDOW);
    await reopened.getByTestId('playlist-node').filter({ hasText: 'Placeholder restart trim' }).click();
    const preparing = videoRow(reopened, rowId).getByTestId('trim-preparing');
    await expect(preparing).toHaveText('Preparing');
    expect(await items(reopened, playlistId)).toMatchObject([{ id: rowId, mediaId }]);
    // Off air: it carries on (AFTER_START_MS after the window loaded, once nothing is up) and is taken in.
    await onAir(app, false);
    await expect
      .poll(
        async () => {
          const [row] = await items(reopened, playlistId);
          return row?.kind === 'media' && row.id === rowId && row.mediaId !== mediaId;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await expect(preparing).toHaveCount(0);
    expect(await preparingRows()).toEqual([]);
    expect(
      await reopened.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), rowId),
    ).toMatchObject({ sourceId: mediaId, markers: points });
    expect(stamp(file)).toEqual(before);
  } finally {
    await app.close().catch(() => undefined);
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

    expect(await trimRow(win, rowId, mediaId, 1000, 3000)).toEqual({ ok: true });
    const earlier = await nextVideo(win, playlistId, rowId, mediaId);
    // A wider cut takes its place: the earlier one stays in Media, and nothing uses it any more.
    expect(await trimRow(win, rowId, earlier, 500, 4000)).toEqual({ ok: true });
    const wider = await nextVideo(win, playlistId, rowId, earlier);
    const media = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
    const nameOf = (id: string) => media.find((m) => m.id === id)?.name ?? '';
    expect(nameOf(earlier)).toBe('Placeholder sweep clip trimmed.mp4');
    const sha = stamp(file).sha256;
    const original = join(first.userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const earlierFile = join(dirname(original), nameOf(earlier));
    const widerFile = join(dirname(original), nameOf(wider));
    expect(existsSync(earlierFile)).toBe(true);
    expect(existsSync(widerFile)).toBe(true);
    expect(readdirSync(trash)).toEqual([]);
    await app.close();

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

    expect(await trimRow(win, rowId, mediaId, 1000, 3000)).toEqual({ ok: true });
    const earlier = await nextVideo(win, playlistId, rowId, mediaId);
    expect(await trimRow(win, rowId, earlier, 500, 4000)).toEqual({ ok: true });
    const wider = await nextVideo(win, playlistId, rowId, earlier);
    const media = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
    const nameOf = (id: string) => media.find((m) => m.id === id)?.name ?? '';
    const sha = stamp(file).sha256;
    const original = join(first.userData, 'Media', sha.slice(0, 2), `${sha}.mp4`);
    const earlierFile = join(dirname(original), nameOf(earlier));
    const widerFile = join(dirname(original), nameOf(wider));
    expect(existsSync(earlierFile)).toBe(true);
    const mediaDir = join(first.userData, 'Media');
    const derivatives = join(mediaDir, 'stills', `${stamp(earlierFile).sha256}.jpg`);
    mkdirSync(dirname(derivatives), { recursive: true });
    writeFileSync(derivatives, 'Placeholder still');
    await app.close();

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

test('Trim shows a cut’s black-and-silence points as its start and end, and a wider cut keeps the one whose handle is left', async () => {
  // TM-11 (review LOW-5 of 2cb6fec1): TR-7 in the running app.
  test.setTimeout(150_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-trim-edges-'));
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const file = join(dir, 'Placeholder edges.mp4');
    edgesVideo(file);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const playlistName = 'Placeholder edges trim';
    const { playlistId, rowId } = await makeVideoPlaylist(win, mediaId, playlistName);
    // A cut with black and silence at both its ends.
    expect(await trimRow(win, rowId, mediaId, 500, 5000)).toEqual({ ok: true });
    const cut = await nextVideo(win, playlistId, rowId, mediaId);
    const own = await rowTrimOf(win, rowId);
    expect(own?.markers).toMatchObject({ endMs: 5000 });
    expect(own?.markers.startMs).toBeLessThanOrEqual(500);

    // Trim black and silence on the cut, from its menu in Media.
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    await win
      .getByTestId('media-item')
      .filter({ hasText: 'Placeholder edges trimmed' })
      .click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'Cut the silent start and end' }).click();
    const cutPoints = () => win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), cut);
    await expect.poll(async () => (await cutPoints()).startMs, { timeout: 30_000 }).not.toBeNull();
    await closeLibrary(win);

    // Trim on the row shows them in the original's time (past its black and silence), not the cut's own ends.
    const shown = (await rowTrimOf(win, rowId))?.markers;
    const startMs = shown?.startMs ?? null;
    const endMs = shown?.endMs ?? null;
    if (startMs === null || endMs === null) throw new Error('Trim shows no start or end.');
    expect(startMs).toBeGreaterThanOrEqual(1400);
    expect(startMs).toBeLessThanOrEqual(1600);
    expect(endMs).toBeGreaterThanOrEqual(4400);
    expect(endMs).toBeLessThanOrEqual(4600);
    await win.getByTestId('playlist-node').filter({ hasText: playlistName }).click();
    const row = videoRow(win, rowId);
    await row.click({ button: 'right' });
    await openMore(win);
    await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…' }).click();
    const dialog = win.getByTestId('markers-dialog');
    await expect(dialog.getByTestId('markers-start')).toHaveValue(trimTime(startMs));
    await expect(dialog.getByTestId('markers-end')).toHaveValue(trimTime(endMs));

    // A wider cut, End moved out and Start left as Trim shows it: the start keeps its point, the end stands as saved.
    await dialog.getByTestId('markers-end').fill('0:05.4');
    await dialog.getByTestId('markers-save').click();
    await expect(dialog).toHaveCount(0);
    await nextVideo(win, playlistId, rowId, cut);
    expect((await rowTrimOf(win, rowId))?.markers).toMatchObject({ startMs, endMs: 5400 });
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
