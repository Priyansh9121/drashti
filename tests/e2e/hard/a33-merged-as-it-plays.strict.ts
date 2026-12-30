import { expect, type Page, test } from '@playwright/test';
import {
  closeSync,
  copyFileSync,
  ftruncateSync,
  mkdtempSync,
  openSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  dropFiles,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { makeClip, OUT, shown } from '../helpers/seeing/hall-looks';

/*
 * A film the library has already, dropped in again from another place and put up at once (alpha.33): its row is merged
 * into the one that was there as it plays. Its row pressed again carries it on, and at its end the next row comes up.
 */
const GB = 1024 ** 3;
const LIST = 'Placeholder list';
const SECONDS = 25;
const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-merged-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const state = (win: Page) =>
  win.evaluate(async () => {
    const { state } = await (globalThis as PageGlobals).drashti.engine.snapshot();
    const bg = state.layers.background;
    return bg?.kind === 'media' ? { mediaId: bg.mediaId, startedAt: bg.startedAt } : null;
  });

test('a film the library had, put up as it is copied, is carried on by its row and goes on to the next', async () => {
  test.setTimeout(4 * 60_000);
  const had = makeClip(join(dir, 'Placeholder film.mp4'), 'h264', SECONDS);
  const { size } = statSync(had);
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1, 0);
  header.write('free', 4, 'latin1');
  header.writeBigUInt64BE(BigInt(3 * GB), 8);
  const fd = openSync(had, 'r+');
  writeSync(fd, header, 0, header.length, size);
  ftruncateSync(fd, size + 3 * GB);
  closeSync(fd);
  const again = join(dir, 'Placeholder film again.mp4');
  copyFileSync(had, again);
  const after = makeClip(join(dir, 'Placeholder next.mp4'), 'h264', 30);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
    DRASHTI_TEST_NO_TEST_SLIDES: '1',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const list = await win.evaluate(
      async ([paths, name]) => {
        const { library, playlists } = (globalThis as PageGlobals).drashti;
        const made = await library.importPaths([...paths]);
        if (!made.ok) throw new Error(made.message);
        const list = await playlists.create(name, null, false);
        if (!list.ok) throw new Error(list.message);
        return list.ids[0] ?? '';
      },
      [[had, after], LIST] as const,
    );
    const media = () => win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
    const rows = () => win.evaluate((id) => (globalThis as PageGlobals).drashti.playlists.items(id), list);
    const kept = (await media()).find((m) => m.name.includes('film'))?.id;
    const next = (await media()).find((m) => m.name.includes('next'))?.id;
    await win.getByTestId('playlist-node').filter({ hasText: LIST }).click();
    await dropFiles(win, win.getByTestId('open-playlist'), [again], { overlay: false });
    await expect.poll(() => rows().then((r) => r.length), { intervals: [20] }).toBe(1);
    const [row] = await rows();
    const given = row?.kind === 'media' ? row.mediaId : '';
    expect(given, 'a row of its own while it is copied').not.toBe(kept);
    const play = () =>
      win.evaluate(
        ([playlistId, itemId]) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'playItem', playlistId, itemId }),
        [list, row?.id ?? ''] as const,
      );
    await play();
    await expect.poll(() => shown(hall, OUT), { intervals: [20] }).toBe('VIDEO');
    const up = await state(win);
    expect(up?.mediaId).toBe(given);
    await win.evaluate(
      async ([list, item, next]) => {
        const { playlists } = (globalThis as PageGlobals).drashti;
        await playlists.setWhenEnds(item, 'next');
        await playlists.addItems(list, null, [{ kind: 'media', mediaId: next }]);
      },
      [list, row?.id ?? '', next ?? ''] as const,
    );
    await expect
      .poll(() => rows().then((r) => (r[0]?.kind === 'media' ? r[0].mediaId : null)), { timeout: 20_000 })
      .toBe(kept);
    await hall.evaluate(() => {
      (globalThis as { a33video?: Element | null }).a33video = document.querySelector('video');
    });
    await play();
    expect(await state(win), 'its row pressed again carries it on').toEqual(up);
    expect(
      await hall.evaluate(
        () => (globalThis as { a33video?: Element | null }).a33video === document.querySelector('video'),
      ),
    ).toBe(true);
    await expect
      .poll(() => state(win).then((s) => s?.mediaId), { timeout: (SECONDS + 15) * 1000 })
      .toBe(next);
  } finally {
    await app.close();
  }
});
