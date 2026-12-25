import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import type { SaveDialogOptions } from 'electron';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFfmpegInfo } from '../../../src/main/convert/plan/plan';
import {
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

const points = {
  startMs: 311,
  endMs: 1447,
  markers: [{ id: 'placeholder-inside', name: 'Placeholder inside', atMs: 900 }],
};
const originals = { startMs: 20, endMs: 1800, markers: points.markers };
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const ffmpeg = (args: string[]) => {
  const executable = testFfmpeg();
  if (!executable) throw new Error('The bundled FFmpeg is required for audio Trim.');
  const result = spawnSync(executable, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
    windowsHide: true,
  });
  expect(result.status, result.error?.message ?? result.stderr.toString()).toBe(0);
  return result.stdout;
};
const audioFile = (directory: string, seconds = 2) => {
  const file = join(directory, 'Placeholder stereo.wav');
  ffmpeg([
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=0.3*sin(2*PI*997*t)|0.25*sin(2*PI*1489*t):s=48000:d=${String(seconds)}`,
    '-c:a',
    'pcm_s16le',
    file,
  ]);
  return file;
};
const dispatch = (win: Page, command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate((value) => (globalThis as PageGlobals).drashti.engine.dispatch(value), command);
const live = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
const view = (win: Page, itemId: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.media.rowTrim(id), itemId);
const preparing = (win: Page) =>
  win.evaluate(() => (globalThis as PageGlobals).drashti.media.preparingTrims());
const undo = (win: Page) => win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
const row = (win: Page, itemId: string) =>
  win.getByTestId('playlist-item').and(win.locator(`[data-item-id="${itemId}"]`));
const onAir = (app: ElectronApplication, value: boolean) =>
  app.evaluate((_electron, air) => {
    const hook = (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir;
    if (!hook) throw new Error('The existing on-air hook is unavailable.');
    hook(air);
  }, value);

async function playlist(win: Page, mediaId: string, name = 'Placeholder audio trims') {
  const made = await win.evaluate(
    async ({ mediaId, name }) => {
      const d = (globalThis as PageGlobals).drashti,
        created = await d.playlists.create(name, null, false);
      if (!created.ok || !created.ids[0])
        throw new Error('The ordinary audio playlist could not be created.');
      const playlistId = created.ids[0],
        added = await d.playlists.addItems(playlistId, null, [
          { kind: 'media', mediaId },
          { kind: 'media', mediaId },
        ]);
      if (!added.ok || !added.ids[0] || !added.ids[1])
        throw new Error('The ordinary audio rows were not added.');
      return { playlistId, itemId: added.ids[0], otherId: added.ids[1] };
    },
    { mediaId, name },
  );
  await win.getByTestId('playlist-node').filter({ hasText: name }).click();
  return made;
}

async function openTrim(win: Page, itemId: string) {
  await row(win, itemId).click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Trim (start, end and markers)…', exact: true }).click();
  const dialog = win.getByTestId('markers-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('audio')).toHaveCount(1);
  await expect(dialog.locator('video')).toHaveCount(0);
  await expect
    .poll(() => dialog.locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState))
    .toBeGreaterThanOrEqual(1);
  return dialog;
}

async function saveTrim(win: Page, itemId: string, start = '0:00.311', end = '0:01.447') {
  const dialog = await openTrim(win, itemId);
  await dialog.getByTestId('markers-start').fill(start);
  await dialog.getByTestId('markers-end').fill(end);
  await expect(dialog.getByTestId('markers-save')).toHaveText('Save trimmed audio');
  await dialog.getByTestId('markers-save').click();
  await expect(dialog).toHaveCount(0);
}

async function cutId(win: Page, itemId: string, originalId: string) {
  await expect
    .poll(
      async () => {
        const current = await view(win, itemId);
        return current?.kind === 'audio' && current.mediaId !== originalId;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  const cut = await view(win, itemId);
  if (!cut || cut.mediaId === originalId) throw new Error('No adopted audio cut.');
  expect(cut.kind).toBe('audio');
  return cut.mediaId;
}

function owned(userData: string, mediaId: string) {
  const db = new Database(join(userData, 'drashti.sqlite'), { readonly: true });
  try {
    const found = db
      .prepare(
        'SELECT kind, path, sha256, bytes, width, height FROM media WHERE id = ? AND deleted_at IS NULL AND missing = 0',
      )
      .get(mediaId) as
      | {
          kind: string;
          path: string;
          sha256: string;
          bytes: number;
          width: number | null;
          height: number | null;
        }
      | undefined;
    if (!found) throw new Error('The library did not keep the audio file.');
    return { ...found, file: join(userData, 'Media', found.path) };
  } finally {
    db.close();
  }
}

function checkAudioCut(file: string) {
  const executable = testFfmpeg();
  if (!executable) throw new Error('No bundled FFmpeg.');
  const probe = spawnSync(executable, ['-hide_banner', '-i', file], { windowsHide: true });
  const info = parseFfmpegInfo(probe.stderr.toString());
  expect(info.audio?.codec).toBe('aac');
  expect(info.video).toBeNull();
  expect(Math.abs((info.durationMs ?? 0) - 1136)).toBeLessThanOrEqual(10);
  const decoded = ffmpeg(['-i', file, '-map', '0:a:0', '-c:a', 'pcm_f32le', '-f', 'f32le', 'pipe:1']);
  expect(decoded.length / (4 * 2)).toBe(54528);
}

async function ready(app: ElectronApplication) {
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  return win;
}

test('audio row Trim saves a real M4A copy, preserves the original and other use, exports unchanged bytes and has completed Undo', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-native-'));
  const { app, userData } = await launchApp();
  try {
    const win = await ready(app),
      source = audioFile(directory),
      originalSha = sha(source);
    const [mediaId = ''] = await importAndGetIds(win, [source]);
    expect(mediaId).not.toBe('');
    expect(
      await win.evaluate(
        ({ mediaId, originals }) => (globalThis as PageGlobals).drashti.media.setMarkers(mediaId, originals),
        { mediaId, originals },
      ),
    ).toMatchObject({ ok: true });
    const order = await playlist(win, mediaId);
    const original = owned(userData, mediaId),
      originalBytes = readFileSync(original.file);
    await saveTrim(win, order.itemId);
    const id = await cutId(win, order.itemId, mediaId),
      made = owned(userData, id);
    expect(made).toMatchObject({ kind: 'audio', width: null, height: null });
    expect(made.file).toMatch(/\.m4a$/u);
    expect(made.sha256).toBe(sha(made.file));
    expect(made.bytes).toBe(statSync(made.file).size);
    checkAudioCut(made.file);
    expect(await view(win, order.otherId)).toMatchObject({ mediaId, markers: originals });
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId),
    ).toEqual(originals);
    expect(readFileSync(original.file)).toEqual(originalBytes);
    expect(sha(source)).toBe(originalSha);
    const downloads = join(directory, 'Downloads');
    mkdirSync(downloads);
    const chosen = join(downloads, 'Placeholder exported.m4a');
    const prior = Buffer.from('Placeholder external sentinel');
    // This is a native-dialog answer, not a renderer-controlled output path.
    writeFileSync(chosen, prior);
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    }, chosen);
    const dialog = await openTrim(win, order.itemId);
    await dialog.getByTestId('markers-export').click();
    await expect.poll(() => existsSync(join(downloads, 'Placeholder exported (2).m4a'))).toBe(true);
    expect(sha(join(downloads, 'Placeholder exported (2).m4a'))).toBe(made.sha256);
    expect(readFileSync(chosen)).toEqual(prior);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await undo(win);
    await expect.poll(async () => (await view(win, order.itemId))?.mediaId).toBe(mediaId);
    expect(existsSync(made.file)).toBe(true);
    expect(await view(win, order.otherId)).toMatchObject({ mediaId, markers: originals });
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('pending audio Trim Undo and Stop cancel only their work, and an accepted audio copy resumes after restart', async () => {
  test.setTimeout(180_000);
  const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-restart-'));
  const first = await launchApp({ DRASHTI_TEST_ON_AIR_HOOK: '1' });
  let app = first.app;
  try {
    const win = await ready(app),
      source = audioFile(directory),
      sourceSha = sha(source);
    const [mediaId = ''] = await importAndGetIds(win, [source]),
      order = await playlist(win, mediaId, 'Placeholder restarting audio');
    await onAir(app, true);
    await saveTrim(win, order.itemId);
    await expect(row(win, order.itemId).getByTestId('trim-preparing')).toBeVisible();
    await undo(win);
    expect(await preparing(win)).toEqual([]);
    expect((await view(win, order.itemId))?.mediaId).toBe(mediaId);
    await saveTrim(win, order.itemId);
    const dialog = await openTrim(win, order.itemId);
    await expect(dialog.getByTestId('markers-save')).toBeDisabled();
    await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(row(win, order.itemId).getByTestId('trim-preparing')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await preparing(win)).toEqual([]);
    await saveTrim(win, order.itemId);
    await app.close();
    app = (await relaunchApp(first.userData, { DRASHTI_TEST_ON_AIR_HOOK: '1' })).app;
    await expect
      .poll(() =>
        app.evaluate(
          () => typeof (globalThis as { drashtiTestOnAir?: unknown }).drashtiTestOnAir === 'function',
        ),
      )
      .toBe(true);
    await onAir(app, true);
    const reopened = await ready(app);
    expect(await preparing(reopened)).toEqual([order.itemId]);
    expect(await view(reopened, order.itemId)).toMatchObject({ kind: 'audio', mediaId });
    await onAir(app, false);
    const id = await cutId(reopened, order.itemId, mediaId);
    checkAudioCut(owned(first.userData, id).file);
    expect(await view(reopened, order.itemId)).toMatchObject({
      kind: 'audio',
      sourceId: mediaId,
      markers: { startMs: 311, endMs: 1447 },
    });
    expect(await preparing(reopened)).toEqual([]);
    expect(sha(source)).toBe(sourceSha);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(directory, { recursive: true, force: true });
  }
});

test('audio Trim Undo and Reset follow the actual audio row carried under a later slide', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-live-'));
  const { app, userData } = await launchApp();
  try {
    const win = await ready(app),
      source = audioFile(directory, 30);
    const words = join(directory, 'Placeholder later slide.txt');
    writeFileSync(words, '[Verse]\nPlaceholder later slide\n');
    const [mediaId = '', presentationId = ''] = await importAndGetIds(win, [source, words]);
    const order = await playlist(win, mediaId, 'Placeholder active audio');
    await saveTrim(win, order.itemId, '0:05', '0:20');
    const id = await cutId(win, order.itemId, mediaId),
      made = owned(userData, id);
    expect(
      await dispatch(win, { type: 'playItem', playlistId: order.playlistId, itemId: order.itemId }),
    ).toMatchObject({ ok: true });
    expect(await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 })).toMatchObject({
      ok: true,
    });
    await expect
      .poll(async () => (await live(win)).layers.audio)
      .toMatchObject({ mediaId: id, sourceItemId: order.itemId });
    await expect.poll(() => app.windows().some((page) => page.url().includes('audio.html'))).toBe(true);
    const audioPage = app.windows().find((page) => page.url().includes('audio.html'));
    if (!audioPage) throw new Error('No native audio player page.');
    const player = audioPage.locator(`audio[data-media-id="${id}"]`);
    await expect(player).toHaveCount(1);
    await expect
      .poll(() =>
        player.evaluate(
          (audio: HTMLAudioElement) => !audio.paused && audio.readyState >= 2 && audio.error === null,
        ),
      )
      .toBe(true);
    const position = await player.evaluate((audio: HTMLAudioElement) => audio.currentTime);
    await expect
      .poll(() => player.evaluate((audio: HTMLAudioElement) => audio.currentTime))
      .toBeGreaterThan(position + 0.1);
    await undo(win);
    await expect(win.getByTestId('undo-removal')).toContainText('Trimmed audio');
    expect((await view(win, order.itemId))?.mediaId).toBe(id);
    const dialog = await openTrim(win, order.itemId);
    await dialog.getByRole('button', { name: 'Reset to original', exact: true }).click();
    await expect(dialog.getByTestId('markers-problem')).toHaveText(
      'Take the audio off before resetting this row.',
    );
    expect(await dispatch(win, { type: 'clearLayer', layer: 'audio' })).toMatchObject({ ok: true });
    await dialog.getByRole('button', { name: 'Reset to original', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect((await view(win, order.itemId))?.mediaId).toBe(mediaId);
    expect((await view(win, order.otherId))?.mediaId).toBe(mediaId);
    expect(existsSync(made.file)).toBe(true);
    expect(sha(source)).toBe(sha(owned(userData, mediaId).file));
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Pro audio markers Save as M4A waits and stops, then saves and adds a distinct audio copy without changing source markers', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-save-'));
  const { app } = await launchApp({ DRASHTI_TEST_ON_AIR_HOOK: '1' });
  try {
    const win = await ready(app),
      source = audioFile(directory),
      before = sha(source);
    const [mediaId = ''] = await importAndGetIds(win, [source]);
    const chosen = join(directory, 'Placeholder selected.m4a');
    writeFileSync(chosen, 'Placeholder sentinel audio');
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = (...args: [SaveDialogOptions] | [unknown, SaveDialogOptions]) => {
        const options = args.length === 1 ? args[0] : args[1];
        if (options.title !== 'Save as M4A' || JSON.stringify(options.filters?.[0]?.extensions) !== '["m4a"]')
          throw new Error('The audio save did not use its real native format.');
        return Promise.resolve({ canceled: false, filePath: path });
      };
    }, chosen);
    await openLibrary(win);
    await win.getByRole('tab', { name: 'Media' }).click();
    const mediaRow = win.getByTestId('media-row').filter({ hasText: 'Placeholder stereo.wav' });
    await mediaRow.getByTestId('media-markers').click();
    const dialog = win.getByTestId('markers-dialog');
    await expect(dialog.locator('audio')).toHaveCount(1);
    await expect(dialog.locator('video')).toHaveCount(0);
    await expect(dialog.getByTestId('markers-keyframe')).toHaveCount(0);
    await dialog.getByTestId('markers-start').fill('0:00.311');
    await dialog.getByTestId('markers-end').fill('0:01.447');
    await dialog.getByTestId('markers-add-to-library').check();
    await onAir(app, true);
    await dialog.getByTestId('markers-save-m4a').click();
    await expect(dialog.getByTestId('markers-save-state')).toHaveAttribute('data-state', 'waiting');
    await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(dialog.getByTestId('markers-save-state')).toHaveAttribute('data-state', 'stopped');
    await onAir(app, false);
    await dialog.getByTestId('markers-save-m4a').click();
    await expect(dialog.getByTestId('markers-save-state')).toHaveAttribute('data-state', 'done', {
      timeout: 30_000,
    });
    const output = join(directory, 'Placeholder selected (2).m4a');
    checkAudioCut(output);
    expect(readFileSync(chosen, 'utf8')).toBe('Placeholder sentinel audio');
    await expect
      .poll(async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia())).some(
          (media) => media.kind === 'audio' && media.name === 'Placeholder selected (2).m4a',
        ),
      )
      .toBe(true);
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId),
    ).toEqual({ startMs: null, endMs: null, markers: [] });
    expect(sha(source)).toBe(before);
    expect(readdirSync(directory).filter((name) => /^\.[0-9a-f-]+\.m4a$/u.test(name))).toEqual([]);
    await holdStill(
      () => sha(source) === before,
      500,
      'the source remains unchanged after saving its audio copy',
    );
    // Its unsaved global marker edits are discarded with the window; they are not applied by Save as M4A.
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
