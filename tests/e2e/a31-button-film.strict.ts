import { test, type Locator } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  slidesOf,
  type PageGlobals,
} from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * Pictures of a button through a hover, a press and a release, to judge the movement by eye (it judges nothing).
 *   A31_COLOURS=s11,s36   A31_OUT=film
 */
const colours = (process.env['A31_COLOURS'] ?? 's11,s36').split(',');
const out = join('test-results', 'a31-button-film', process.env['A31_OUT'] ?? 'film');

test('pictures of the buttons moving', async () => {
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_NO_TEST_SLIDES: '1',
      DRASHTI_TEST_MOTION_AT_START: 'on',
    },
    undefined,
    {},
    ['--force-color-profile=srgb'],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    await setUpScreen(win, 'Main Hall', 0);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    // Something is on the screens, or Next and Black-out have nothing to do.
    await slidesOf(win, KIRTAN).nth(1).click();
    const said: string[] = [];
    const buttons: Record<string, Locator> = {
      add: win.getByTestId('playlist-add-files'),
      new: win.getByRole('button', { name: 'New playlist or folder' }),
      tool: win.locator('.placed-tool-trigger').filter({ hasText: 'Audio' }).first(),
      next: win.getByTestId('show-next'),
      black: win.getByTestId('blackout-button'),
    };
    for (const colour of colours) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), colour);
      await letTimePass(win, 700, 'the colours have glided to the new ones');
      for (const [name, b] of Object.entries(buttons)) {
        await win.mouse.move(700, 880);
        await letTimePass(win, 400, 'the last button is at rest');
        const box = await b.boundingBox();
        if (!box) throw new Error(`${name} is not there.`);
        const clip = { x: box.x - 10, y: box.y - 10, width: box.width + 20, height: box.height + 20 };
        const shot = async (n: string) => {
          await win.screenshot({ path: join(out, `${colour}-${name}-${n}.png`), clip, scale: 'device' });
          const now = await b.evaluate((e) => {
            const s = getComputedStyle(e);
            return `${e.matches(':hover') ? 'hover ' : ''}${e.matches(':active') ? 'active ' : ''}${e.matches(':disabled,[aria-disabled=true]') ? 'DISABLED ' : ''}scale ${s.scale} at ${s.backgroundPositionX} ${s.backgroundColor}`;
          });
          said.push(`${colour} ${name} ${n}: ${now}`);
        };
        await shot('0rest');
        await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
        for (const n of ['1hover', '2hover', '3hover', '4hover']) await shot(n);
        await letTimePass(win, 600, 'the light has crossed');
        await shot('5hovered');
        await win.mouse.down();
        await letTimePass(win, 130, 'it is held');
        await shot('6pressed');
        await win.mouse.move(700, 880);
        await win.mouse.up();
        await shot('7back');
      }
    }
    console.log(said.join('\n'));
  } finally {
    await app.close();
  }
});
