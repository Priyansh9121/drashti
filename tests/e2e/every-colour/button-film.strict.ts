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
} from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The buttons at rest, pointed at and pressed, to judge by eye (it judges nothing). The states are held by the browser's
 * own tools: taking a picture lets go of a real pointer.
 *   A31_COLOURS=s11,s36   A31_OUT=film
 */
const colours = (process.env['A31_COLOURS'] ?? 's11,s36').split(',');
const out = join('test-results', 'a31-button-film', process.env['A31_OUT'] ?? 'film');

test('pictures of the buttons at rest, pointed at and pressed', async () => {
  test.setTimeout(300_000);
  mkdirSync(out, { recursive: true });
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1', DRASHTI_TEST_MOTION_AT_START: 'on' },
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
    await slidesOf(win, KIRTAN).nth(1).click();
    const some: Record<string, Locator> = {
      add: win.getByTestId('playlist-add-files'),
      new: win.getByRole('button', { name: 'New playlist or folder' }),
      tool: win.locator('.placed-tool-trigger').filter({ hasText: 'Audio' }).first(),
      next: win.getByTestId('show-next'),
      back: win.getByTestId('show-back'),
      clear: win.locator('[data-bar-room="clear-all"] button').first(),
      slide: win.locator('[data-clear-room="slide"] > button'),
      stream: win.getByTestId('open-stream'),
      close: win.getByTestId('playlist-close'),
    };
    const cdp = await win.context().newCDPSession(win);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const ids: number[] = [];
    for (const [name, b] of Object.entries(some)) {
      await b.evaluate((n, mark) => {
        n.setAttribute('data-a31-mark', mark);
      }, name);
      const { nodeId } = await cdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: `[data-a31-mark="${name}"]`,
      });
      ids.push(nodeId);
    }
    const hold = async (forcedPseudoClasses: string[]) => {
      for (const nodeId of ids) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
      await letTimePass(win, 900, 'the light has crossed and the keys have settled');
    };
    for (const colour of colours) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.appearance.choose(c), colour);
      for (const [n, states] of [
        ['0rest', []],
        ['1hover', ['hover']],
        ['2pressed', ['hover', 'active']],
      ] as const) {
        await hold([...states]);
        await win.screenshot({ path: join(out, `${colour}-${n}.png`), scale: 'device' });
      }
    }
  } finally {
    await app.close();
  }
});
