import { test } from '@playwright/test';
import { join } from 'node:path';
import { dispatch } from './hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  type PageGlobals,
} from './helpers';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

const out = process.env['A31_PICS'] ?? 'test-results/a31-sidebar';
const colours = (process.env['A31_COLOURS'] ?? '15,36').split(',');
const sizes = [
  [1440, 900],
  [1024, 645],
] as const;

test('pictures of the left column', async () => {
  test.setTimeout(220_000);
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
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 0 });
    for (const id of colours) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      for (const [width, height] of sizes) {
        await sizeOperatorWindow(app, win, { width, height });
        await letTimePass(win, 900, 'the colours have glided');
        await win.screenshot({ path: join(out, `before-${id}-${String(width)}.png`) });
      }
    }
  } finally {
    await app.close();
  }
});
