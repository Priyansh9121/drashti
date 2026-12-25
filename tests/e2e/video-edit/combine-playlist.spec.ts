import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Combine videos… from the open playlist (combine27, alpha.27; the owner's O30 "A, after them"; the lead's 21:55
 * ruling): videos chosen in the open playlist (Cmd-click on a Mac, Ctrl-click on Windows) are combined as in Media, and
 * the new video goes into that playlist right after the last chosen row, as well as into Media. In a playlist that
 * follows a folder, its file is saved into the folder too (never over a file there), and the follower never takes it
 * in a second time. Generated placeholder videos only.
 */

interface CombineJob {
  name: string;
  state: string;
  message: string | null;
  mediaId: string | null;
}
interface CombineGlobals {
  drashti: { media: { combineList(): Promise<CombineJob[]> } };
}

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
/** The smart playlist looks every second and waits half a second for a file to hold still (smart-playlist.spec.ts). */
const QUICK = { DRASHTI_TEST_SMART_SCAN_MS: '1000', DRASHTI_TEST_SMART_SETTLE_MS: '500' };

const combines = (win: Page) =>
  win.evaluate(() => (globalThis as unknown as CombineGlobals).drashti.media.combineList());
/** The first combine, done: its job. */
async function finished(win: Page): Promise<CombineJob> {
  await expect
    .poll(
      async () => {
        const [job] = await combines(win);
        if (job?.state === 'failed') throw new Error(job.message ?? 'The combine failed.');
        return job?.state;
      },
      { timeout: 120_000 },
    )
    .toBe('done');
  const [job] = await combines(win);
  if (!job) throw new Error('No combine.');
  return job;
}
const inMedia = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.library.listMedia()).length);
const itemsOf = (win: Page, playlistId: string) =>
  win.evaluate((id) => (globalThis as PageGlobals).drashti.playlists.items(id), playlistId);
const open = (win: Page) => win.getByTestId('open-playlist');
/** A row's own button in the open playlist. */
const item = (win: Page, itemId: string) =>
  open(win).locator(`[data-item-row="${itemId}"]`).getByTestId('playlist-item');
/** The open window's rows, as it shows them now. */
const shownIds = (win: Page) =>
  open(win)
    .getByTestId('playlist-item')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-item-id') ?? ''));
const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** Combine videos… from the right-click menu of a chosen row, then Combine: the combine, done. */
async function combineFrom(win: Page, itemId: string, names: RegExp[]): Promise<CombineJob> {
  await item(win, itemId).click({ button: 'right' });
  const entry = win.getByRole('menuitem', { name: 'Combine videos…', exact: true });
  await expect(entry, 'the chosen row’s menu offers Combine videos…').toBeVisible();
  await entry.click();
  const dialog = win.getByTestId('combine-videos');
  await expect(dialog.getByTestId('combine-videos-row')).toHaveText(names);
  await dialog.getByRole('button', { name: 'Combine', exact: true }).click();
  return finished(win);
}

async function started(app: ElectronApplication): Promise<Page> {
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
  return win;
}

test('Combine videos… from the open playlist: the new video right after the last chosen row, in the open window, with what is up and what is chosen unchanged', async () => {
  // One real encode by the idle worker, after the video up has played (it holds a combine while it plays).
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-combine-playlist-'));
  try {
    const win = await started(app);
    const files: string[] = [];
    for (const [name, hue] of [
      ['Placeholder A', 10],
      ['Placeholder B', 130],
      ['Placeholder C', 250],
    ] as const)
      files.push(await makeTestVideo(win, join(dir, `${name}.mp4`), { seconds: 2, hue, h264: true }));
    const ids = await importAndGetIds(win, files);
    expect(ids.every((id) => id !== '')).toBe(true);
    const made = await win.evaluate(async (mediaIds) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create('Placeholder combine', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(
        list.ids[0] ?? '',
        null,
        mediaIds.map((mediaId) => ({ kind: 'media' as const, mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      return { playlistId: list.ids[0] ?? '', rows: added.ids };
    }, ids);
    const [a = '', b = '', c = ''] = made.rows;
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder combine' }).click();
    await expect.poll(() => shownIds(win)).toEqual([a, b, c]);
    const before = await inMedia(win);

    // A video up first: A, held on its last picture when it ends (When it ends → Freeze), so it stays up.
    const freeze = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.playlists.setWhenEnds(id, 'freeze'),
      a,
    );
    expect(freeze.ok).toBe(true);
    await item(win, a).click();
    await expect(item(win, a)).toHaveAttribute('data-live', 'true');
    // A and B chosen; C not.
    await item(win, b).click({ modifiers: [MOD] });
    await expect(item(win, a)).toHaveAttribute('data-marked', 'true');
    await expect(item(win, b)).toHaveAttribute('data-marked', 'true');
    await expect(item(win, c)).not.toHaveAttribute('data-marked', 'true');

    const job = await combineFrom(win, b, [/Placeholder A/u, /Placeholder B/u]);
    expect(job.name).toBe('Placeholder A + Placeholder B.mp4');

    // In the open window, with no reopen: one new row, right after B (the last chosen), showing the new video.
    await expect.poll(() => shownIds(win), { timeout: 15_000 }).toHaveLength(4);
    const after = await shownIds(win);
    expect([after[0], after[1], after[3]]).toEqual([a, b, c]);
    const added = after[2] ?? '';
    expect((await itemsOf(win, made.playlistId)).find((i) => i.id === added)).toMatchObject({
      kind: 'media',
      mediaId: job.mediaId,
    });
    // What is up and what is chosen are as they were.
    await expect(item(win, a)).toHaveAttribute('data-live', 'true');
    await expect(item(win, a)).toHaveAttribute('data-marked', 'true');
    await expect(item(win, b)).toHaveAttribute('data-marked', 'true');
    await expect(item(win, added)).not.toHaveAttribute('data-marked', 'true');
    await expect(item(win, c)).not.toHaveAttribute('data-marked', 'true');
    // Media: exactly one new video; the originals are still there.
    expect(await inMedia(win)).toBe(before + 1);
    const media = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
    expect(media.map((m) => m.id)).toEqual(expect.arrayContaining([...ids, job.mediaId ?? '']));
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Combine videos… from a smart playlist: the file saved into its folder by a free name, one row after the chosen, and never taken in twice', async () => {
  test.setTimeout(180_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-combine-smart-'));
  const folder = join(work, 'Placeholder Sabha');
  mkdirSync(folder, { recursive: true });
  const { app } = await launchApp(QUICK);
  try {
    const win = await started(app);
    await makeTestVideo(win, join(folder, 'Opening.mp4'), { seconds: 2, hue: 30, h264: true });
    await makeTestVideo(win, join(folder, 'Talk.mp4'), { seconds: 2, hue: 200, h264: true });
    // A file already there by the combine's own name: never replaced.
    const there = join(folder, 'Opening + Talk.mp4');
    await makeTestVideo(win, there, { seconds: 2, hue: 300, h264: true });
    const kept = digest(there);

    // + New › Smart Playlist from a Folder…
    await app.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, folder);
    await win.getByRole('button', { name: 'New playlist or folder' }).click();
    await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…' }).click();
    await expect(open(win).getByTestId('playlist-title')).toHaveText('Placeholder Sabha');
    const playlistId =
      (await win.locator('[data-testid="playlist-node"][data-open="true"]').getAttribute('data-node-id')) ??
      '';
    const labels = async () => (await itemsOf(win, playlistId)).map((i) => i.label).sort();
    await expect
      .poll(labels, { timeout: 120_000 })
      .toEqual(['Opening + Talk.mp4', 'Opening.mp4', 'Talk.mp4'].sort());
    const rows = await itemsOf(win, playlistId);
    const rowOf = (label: string) => rows.find((i) => i.label === label)?.id ?? '';
    const [opening, talk] = [rowOf('Opening.mp4'), rowOf('Talk.mp4')];
    await expect.poll(() => shownIds(win)).toHaveLength(3);
    const order = await shownIds(win);
    const lastChosen = order.indexOf(opening) > order.indexOf(talk) ? opening : talk;
    const before = await inMedia(win);

    // Both chosen, nothing put up.
    await item(win, opening).click({ modifiers: [MOD] });
    await item(win, talk).click({ modifiers: [MOD] });
    await expect(item(win, opening)).toHaveAttribute('data-marked', 'true');
    await expect(item(win, talk)).toHaveAttribute('data-marked', 'true');
    const job = await combineFrom(win, talk, [/Opening/u, /Talk/u]);
    expect(job.name).toBe('Opening + Talk.mp4');

    // The folder has the new file beside the one already there (a free name), which is untouched.
    const theirs = ['Opening + Talk.mp4', 'Opening.mp4', 'Talk.mp4'];
    await expect.poll(() => readdirSync(folder).length, { timeout: 20_000 }).toBe(4);
    expect(readdirSync(folder).filter((name) => !theirs.includes(name))).toEqual([
      expect.stringMatching(/^Opening \+ Talk .*\.mp4$/u),
    ]);
    expect(digest(there)).toBe(kept);
    // One new row, right after the last chosen, showing Media's new video.
    await expect.poll(() => shownIds(win), { timeout: 15_000 }).toHaveLength(4);
    const after = await shownIds(win);
    const added = after[after.indexOf(lastChosen) + 1] ?? '';
    expect(order).not.toContain(added);
    expect((await itemsOf(win, playlistId)).find((i) => i.id === added)).toMatchObject({
      kind: 'media',
      mediaId: job.mediaId,
    });
    expect(await inMedia(win)).toBe(before + 1);
    // The follower's looks past the settle time: the file is never taken in again.
    await holdStill(
      async () =>
        (await itemsOf(win, playlistId)).length === 4 &&
        (await shownIds(win)).length === 4 &&
        (await inMedia(win)) === before + 1,
      5000,
      'the combined file in the folder is never imported again',
    );
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});
