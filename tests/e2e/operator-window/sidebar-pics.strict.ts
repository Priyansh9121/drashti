import { test, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catchAt, clearAll, letGo } from '../every-colour/cards';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestImage } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

const out = process.env['A31_PICS'] ?? 'test-results/a31-sidebar';
const colours = (process.env['A31_COLOURS'] ?? 's83,s82').split(',');
const sizes = (
  [
    [1440, 900],
    [1280, 720],
    [1024, 645],
  ] as const
).filter(([width]) => (process.env['A31_WIDTHS'] ?? '1440,1280,1024').split(',').includes(String(width)));

/** Its key pressed by the mouse, and the movement held `at` ms from its start. */
async function foldHeld(win: Page, at: number): Promise<void> {
  const caught = catchAt(win, at, '.arrangement-list-column', '[data-arrangement-slot], [data-left-edge]');
  await win.getByTestId('left-fold').click();
  await caught;
}

test('pictures of the left column, open, half-way and folded', async () => {
  test.setTimeout(400_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_MOTION_AT_START: '' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    const show = await setUpPlaceholderShow(win);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const folder = await d.playlists.create('Festivals', null, true);
      const parent = folder.ok ? (folder.ids[0] ?? null) : null;
      await d.playlists.create('Placeholder festival', parent, false);
      for (const name of ['Bal Sabha', 'Yuvak Sabha', 'Mahila Sabha', 'Sunday kirtans'])
        await d.playlists.create(name, null, false);
    });
    const work = mkdtempSync(join(tmpdir(), 'drashti-rail-pics-'));
    const media = await importAndGetIds(win, [
      await makeTestImage(win, join(work, 'Placeholder lake.png'), { color: '#27519b' }),
      await makeTestImage(win, join(work, 'Placeholder hill.png'), { color: '#a4562a' }),
      await makeTestImage(win, join(work, 'Placeholder dawn.png'), { color: '#c99a3c' }),
    ]);
    await win.evaluate(async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const id of ids) {
        const made = await d.wallpapers.add([id], null);
        if (made.ok) await d.wallpapers.choose(made.ids[0] ?? null);
      }
    }, media);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    for (const id of colours) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      for (const [width, height] of sizes) {
        const shot = async (name: string) => {
          // A hidden window's first picture is an old frame.
          await win.screenshot();
          await win.screenshot({ path: join(out, `${id}-${String(width)}-${name}.png`) });
        };
        const key = win.getByTestId('left-fold');
        await sizeOperatorWindow(app, win, { width, height });
        await letTimePass(win, 1200, 'the colours have glided, and the show is quiet');
        await win.getByTestId('playlist-node').nth(3).hover();
        await letTimePass(win, 400, 'the light is there');
        await shot('1-open');
        await foldHeld(win, 45);
        await shot('2-folding');
        await letGo(win);
        await foldHeld(win, 60);
        await shot('3-opening');
        await letGo(win);
        // The same with a sabha live: at once.
        await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 0 });
        await letTimePass(win, 1000, 'live');
        await shot('4-live-open');
        await key.click();
        await win.getByTestId('left-rail-playlist').nth(3).hover();
        await letTimePass(win, 1200, 'the name tip is there');
        await shot('5-live-folded');
        await win.getByTestId('wallpaper-choose').click();
        await letTimePass(win, 800, 'the chooser stands');
        await shot('6-live-folded-wallpaper');
        await win.keyboard.press('Escape');
        await key.click();
        await clearAll(win);
      }
    }
  } finally {
    await app.close();
  }
});
