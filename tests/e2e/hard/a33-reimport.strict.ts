import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import Database from 'better-sqlite3';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import { PLAIN_VIDEO_EDIT } from '../../../src/shared/video-and-sound/video-edit';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  closeLibrary,
  dropFiles,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { audienceScreen, dispatch, makeClip, SCREENS } from '../helpers/seeing/hall-looks';

/*
 * alpha.33: a file deleted and added again is a new item, the same file under another name says the name it was added
 * by, no list shows a name of 64 letters and digits, and Show in Finder gives a file by its real name, never the
 * library's own. Made-up media only. Opt-in, with tests/settings/strict.playwright.config.ts.
 */

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-reimport-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const OLD = 'Placeholder old name.mp4';
const NEW = 'Placeholder new name.mp4';
const HASH = 'ab12'.repeat(16);

const rows = (win: Page) => win.getByTestId('open-playlist').getByTestId('playlist-item');
const mediaList = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
const names = async (win: Page) => (await mediaList(win)).map((m) => m.name).sort();
/** The library's names, once the copies are in: a file has its row before Drashti knows it is one it has already. */
const comeIn = (win: Page, want: string[]) =>
  expect.poll(() => names(win), { timeout: 20_000 }).toEqual(want);
const markers = (win: Page, id: string) =>
  win.evaluate((m) => (globalThis as PageGlobals).drashti.media.markers(m), id);
const edit = (win: Page, id: string) =>
  win.evaluate((m) => (globalThis as PageGlobals).drashti.media.videoEdit(m), id);
const background = (win: Page) =>
  win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background,
  );
const cueOf = (win: Page, id: string) =>
  win.evaluate(
    async (p) => JSON.stringify(await (globalThis as PageGlobals).drashti.library.getPresentation(p)),
    id,
  );

async function start() {
  const { app, userData } = await launchApp(SCREENS);
  const win = await operatorPage(app);
  await operatorReady(win);
  const { page: hall } = await audienceScreen(app, win);
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.playlists.create('Placeholder Sunday', null, false);
  });
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Sunday' }).click();
  await expect(win.getByTestId('open-playlist')).toBeVisible();
  return { app, win, hall, userData };
}
const drop = (win: Page, files: string[]) =>
  dropFiles(win, win.getByTestId('open-playlist'), files, { overlay: false });

/** Every file the library's own folders hold. */
const stored = (userData: string) =>
  readdirSync(join(userData, 'Media'), { recursive: true, encoding: 'utf8' }).filter((f) =>
    /^[0-9a-f]{2}[\\/][0-9a-f]{64}\./u.test(f),
  );

async function deleteFromMedia(win: Page, name: string): Promise<void> {
  const sheet = await openLibrary(win);
  await sheet.getByTestId('library-tab-media').click();
  const item = win.getByTestId('media-item').filter({ hasText: name });
  await item.click();
  await win.keyboard.press('Delete');
  await win.getByTestId('media-remove-confirm').getByRole('button', { name: 'Delete' }).click();
  await expect(item).toHaveCount(0);
  await closeLibrary(win);
}

/** What Show in Finder shows, without a Finder window. */
async function listenToFinder(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }) => {
    shell.showItemInFolder = (path) => {
      (globalThis as { a33shown?: string }).a33shown = path;
    };
  });
}
async function shownFor(app: ElectronApplication, win: Page, id: string): Promise<string> {
  expect(await win.evaluate((m) => (globalThis as PageGlobals).drashti.media.reveal(m), id)).toMatchObject({
    ok: true,
  });
  return app.evaluate(() => (globalThis as { a33shown?: string }).a33shown ?? '');
}

test('a trimmed video deleted and added again plays whole at once by its new name; its slide finds it; Undo brings the old one back', async () => {
  test.setTimeout(240_000);
  const { app, win, hall, userData } = await start();
  const old = makeClip(join(dir, OLD), 'h264', 12);
  const again = join(dir, NEW);
  copyFileSync(old, again);
  await drop(win, [old]);
  await expect(rows(win)).toHaveText([/Placeholder old name/u]);
  const id = (await mediaList(win)).find((m) => m.name === OLD)?.id ?? '';
  const song = join(dir, 'Placeholder song.pro6');
  writeFileSync(
    song,
    pp6Presentation({
      uuid: 'E2E-A33-REIMPORT',
      groups: [
        {
          name: 'Verse',
          slides: [
            {
              background: { path: old, kind: 'video', loop: true },
              text: [{ rtf: cocoaRtf([['Placeholder', 80, [255, 255, 255]]]) }],
            },
          ],
        },
      ],
    }),
  );
  const [songId = ''] = await importAndGetIds(win, [song]);
  // Trimmed, marked and edited.
  const trim = { startMs: 4000, endMs: 9000, markers: [{ id: 'm1', name: 'Placeholder', atMs: 5000 }] };
  expect(
    await win.evaluate(([m, t]) => (globalThis as PageGlobals).drashti.media.setMarkers(m, t), [
      id,
      trim,
    ] as const),
  ).toMatchObject({ ok: true });
  expect(
    await win.evaluate(
      ([mediaId, recipe]) =>
        (globalThis as PageGlobals).drashti.media.setVideoEdit({ mediaId, revision: 0, recipe }),
      [id, { ...PLAIN_VIDEO_EDIT, trim: { startMs: 3000, endMs: 8000 } }] as const,
    ),
  ).toMatchObject({ ok: true });

  await deleteFromMedia(win, 'Placeholder old name');
  await expect(rows(win)).toHaveCount(0);
  expect(await cueOf(win, songId)).toContain('"missing":true');

  await drop(win, [again]);
  await expect(rows(win)).toHaveText([/Placeholder new name/u]);
  await comeIn(win, [NEW]);
  await expect.poll(() => stored(userData)).toHaveLength(1);
  await expect.poll(async () => (await edit(win, (await mediaList(win))[0]?.id ?? '')).ok).toBe(true);
  const now = (await mediaList(win))[0]?.id ?? '';
  expect(await markers(win, now)).toMatchObject({ startMs: null, endMs: null, markers: [] });
  expect(await edit(win, now)).toMatchObject({
    ok: true,
    edit: { recipe: PLAIN_VIDEO_EDIT, state: 'ready' },
  });
  // Its slide has its background again.
  expect(await cueOf(win, songId)).not.toContain('"missing":true');

  // One press on its row: it is up from its first moment, whole.
  await rows(win).first().click();
  await expect.poll(async () => await background(win)).toMatchObject({ kind: 'media', mediaId: now });
  expect(await background(win)).not.toHaveProperty('clip');
  const at = () =>
    hall.evaluate(
      () => document.querySelector<HTMLVideoElement>('[data-layer="background"] video')?.currentTime ?? -1,
    );
  await expect.poll(at, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(await at(), 'from its beginning, not from the old start').toBeLessThan(3);
  await dispatch(win, { type: 'clearAll' });

  // Undo of the row, then of the deletion: the old one, in its playlist, as it was.
  await chooseMenuItem(app, 'undo');
  await expect(rows(win)).toHaveCount(0);
  await chooseMenuItem(app, 'undo');
  await expect(rows(win)).toHaveText([/Placeholder old name/u]);
  expect(await names(win)).toEqual([OLD]);
  // One trim for a video wherever it is set (alpha.33): Edit video's was the last.
  expect(await markers(win, now)).toMatchObject({ ...trim, startMs: 3000, endMs: 8000 });
  expect(await edit(win, now)).toMatchObject({
    ok: true,
    edit: { recipe: { trim: { startMs: 3000, endMs: 8000 } } },
  });
  await app.close();
});

test('the same video under another name is one file, its row by the name just added; one called by a hash gets a name', async () => {
  test.setTimeout(240_000);
  const { app, win, userData } = await start();
  const first = makeClip(join(dir, 'Placeholder first.mp4'), 'h264', 3);
  const second = join(dir, 'Placeholder second.mp4');
  copyFileSync(first, second);
  await drop(win, [first]);
  await expect(rows(win)).toHaveText([/Placeholder first/u]);
  await drop(win, [second]);
  await expect(rows(win)).toHaveText([/Placeholder first/u, /Placeholder second/u]);
  await comeIn(win, ['Placeholder first.mp4']);
  expect(stored(userData)).toHaveLength(1);

  // From another computer, by its hash; then by its real name.
  const carried = makeClip(join(dir, `${HASH}.mp4`), 'h264', 4);
  await drop(win, [carried]);
  await expect(rows(win)).toHaveCount(3);
  await expect(rows(win).nth(2)).toHaveText(/Video, \d{1,2} \p{L}{3,4} \d{4}/u);
  // As an earlier Drashti kept it.
  const db = new Database(join(userData, 'drashti.sqlite'));
  try {
    db.pragma('busy_timeout = 5000');
    db.prepare("UPDATE media SET name = ? WHERE name LIKE 'Video, %'").run(`${HASH}.mp4`);
    db.prepare("UPDATE playlist_items SET label = ? WHERE label LIKE 'Video, %'").run(`${HASH}.mp4`);
  } finally {
    db.close();
  }
  const real = join(dir, 'Placeholder real.mp4');
  copyFileSync(carried, real);
  await drop(win, [real]);
  await expect(rows(win)).toHaveText([
    /Placeholder first/u,
    /Placeholder second/u,
    /Placeholder real/u,
    /Placeholder real/u,
  ]);
  await comeIn(win, ['Placeholder first.mp4', 'Placeholder real.mp4']);
  await app.close();
});

test('Show in Finder gives a video by its real name, and moving or changing that leaves the library whole', async () => {
  test.setTimeout(240_000);
  const { app, win, userData } = await start();
  await listenToFinder(app);
  const file = makeClip(join(dir, 'Placeholder to take.mp4'), 'h264', 5);
  const bytes = readFileSync(file);
  const [id = ''] = await importAndGetIds(win, [file]);
  // The person's own file while it is there.
  expect(await shownFor(app, win, id)).toBe(file);
  rmSync(file);
  const shown = await shownFor(app, win, id);
  expect(basename(shown)).toBe('Placeholder to take.mp4');
  expect(shown.startsWith(join(userData, 'Media') + sep)).toBe(false);
  expect(readFileSync(shown).equals(bytes)).toBe(true);
  // Asked again: the same one, not one more.
  expect(await shownFor(app, win, id)).toBe(shown);
  // Changed, then thrown away.
  writeFileSync(shown, 'Placeholder change');
  const next = await shownFor(app, win, id);
  expect(readFileSync(next).equals(bytes)).toBe(true);
  rmSync(next);
  const [own = ''] = stored(userData);
  expect(readFileSync(join(userData, 'Media', own)).equals(bytes)).toBe(true);
  await app.close();

  // At the next start what was made is gone, but what the person changed is theirs.
  const third = await launchApp(SCREENS, userData);
  await operatorReady(await operatorPage(third.app));
  await expect.poll(() => existsSync(join(next, '..'))).toBe(false);
  expect(readFileSync(shown, 'utf8')).toBe('Placeholder change');
  await third.app.close();
});
