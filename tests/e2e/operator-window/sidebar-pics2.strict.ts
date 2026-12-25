import { test } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catchAt, letGo } from '../every-colour/cards';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeTestImage } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

const out = process.env['A31_PICS'] ?? 'test-results/a31-sidebar';
const colours = (process.env['A31_COLOURS'] ?? 's83,s82').split(',');

/* Pictures of the menus that grow from their keys, a page inside the panel, and what lies behind a dialog. */
test('pictures of menus, pages and layers', async () => {
  test.setTimeout(400_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-inner-'));
  const top = join(work, 'Festival pictures');
  mkdirSync(join(top, 'Week 1', 'Hall'), { recursive: true });
  mkdirSync(join(top, 'Week 1', 'Garden'), { recursive: true });
  mkdirSync(join(top, 'Week 2'), { recursive: true });
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: '',
    DRASHTI_TEST_SMART_SCAN_MS: '1000',
    DRASHTI_TEST_SMART_SETTLE_MS: '500',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    for (const name of [
      'Week 1/One.png',
      'Week 1/Hall/Two.png',
      'Week 1/Garden/Three.png',
      'Week 2/Four.png',
    ])
      await makeTestImage(win, join(top, name), { color: '#14532d' });
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, top);
    const width = Number(process.env['A31_WIDTHS'] ?? '1440');
    await sizeOperatorWindow(app, win, { width, height: width === 1440 ? 900 : 645 });
    for (const [i, id] of colours.entries()) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), id);
      const shot = async (name: string) => {
        // A hidden window's first picture is an old frame.
        await win.screenshot();
        await win.screenshot({ path: join(out, `${id}-${String(width)}-${name}.png`) });
      };
      await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
      await letTimePass(win, 1200, 'the colours have glided, and the show is quiet');
      const more = win.locator('button[aria-label^="More for "]').first();
      let caught = catchAt(win, 60, '[role="menu"]');
      await more.click();
      await caught;
      await shot('m1-more-growing');
      await letGo(win);
      await win.getByRole('menuitem').nth(2).hover();
      await letTimePass(win, 400, 'the light');
      await shot('m2-more-open');
      await win.keyboard.press('Escape');
      await win.mouse.move(700, 20);
      await win.getByRole('button', { name: 'New playlist or folder', exact: true }).click();
      await letTimePass(win, 500, 'the menu');
      await win.getByRole('menuitem').nth(1).hover();
      await letTimePass(win, 400, 'the light');
      await shot('m3-new-open');
      if (i === 0)
        await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…', exact: true }).click();
      else {
        await win.keyboard.press('Escape');
        await win.getByTestId('playlist-node').filter({ hasText: 'Festival pictures' }).click();
      }
      const folder = win.getByTestId('playlist-folders').getByTestId('playlist-folder');
      await folder.first().waitFor({ timeout: 60_000 });
      await letTimePass(win, 1200, 'quiet');
      await shot('p1-folders');
      caught = catchAt(win, 60, '[data-testid="playlist-folders"], [data-leaving-host]');
      await folder.first().click();
      await caught;
      await shot('p2-half-way');
      await letGo(win);
      await letTimePass(win, 400, 'there');
      await shot('p3-inside');
      await win.getByTestId('folder-up').click();
      await letTimePass(win, 1000, 'quiet');
      await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
      await letTimePass(win, 1000, 'quiet');
      await chooseMenuItem(app, 'keyboard-shortcuts');
      await win.getByTestId('keys-sheet').waitFor();
      await letTimePass(win, 600, 'the dialog');
      await shot('d1-dialog');
      await win
        .getByTestId('keys-sheet')
        .getByRole('button', { name: /^Close/u })
        .first()
        .click();
      await letTimePass(win, 600, 'shut');
    }
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});
