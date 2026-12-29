import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';

/*
 * What a dialog or a menu that comes or goes asks of the graphics chip (alpha.33; the owner's iMac of 2019, a small chip
 * behind a 4K screen: "opening and closing anything lags"). Chromium's own word for each frame: the pictures it is laid
 * from, and those it must first draw for itself. One as large as the window, in every frame, was what a dim with a hole
 * for LIVE cost as it faded.
 */
interface Pass {
  output_rect: [number, number, number, number];
  quad_list: { visible_rect: [number, number, number, number] }[];
}
interface Event {
  name: string;
  args: { snapshot?: { frame?: { render_passes?: Pass[] } } };
}
/** Of one frame, in whole windows: each picture first drawn for itself, and all that the frame is laid from. */
interface Frame {
  apart: number[];
  laid: number;
}

/** Each frame the window drew meanwhile. */
async function drawn(app: ElectronApplication, win: Page, go: () => Promise<unknown>): Promise<Frame[]> {
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: ['disabled-by-default-viz.quads'],
      excluded_categories: ['*'],
    }),
  );
  await go();
  await letTimePass(win, 700, 'what the press began');
  const file = join(tmpdir(), `drashti-window-speed-${String(process.pid)}.json`);
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Event[] };
  rmSync(file);
  const size = await win.evaluate(() => innerWidth * innerHeight * devicePixelRatio ** 2);
  const area = ([, , w, h]: Pass['output_rect']) => (w * h) / size;
  return traceEvents
    .map((event) => event.args.snapshot?.frame?.render_passes ?? [])
    .filter((passes) => Math.abs(area(passes.at(-1)?.output_rect ?? [0, 0, 0, 0]) - 1) < 0.02)
    .map((passes) => ({
      apart: passes.slice(0, -1).map((pass) => area(pass.output_rect)),
      laid: passes.flatMap((pass) => pass.quad_list).reduce((sum, quad) => sum + area(quad.visible_rect), 0),
    }));
}
const most = (of: number[]) => Math.max(0, ...of);

/** A window with playlists, its start over. `apart`: this computer was seen to draw movements in jumps before. */
async function windowOf(apart: boolean): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await win.evaluate(async () => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    for (const n of [1, 2, 3]) await playlists.create(`Placeholder ${String(n)}`, null, false);
  });
  if (apart) {
    await win.evaluate(() => {
      localStorage.setItem('drashti.ui.movements-apart', JSON.stringify({ starts: 2, at: Date.now() }));
    });
    await win.reload();
    await operatorReady(win);
  }
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(win.getByTestId('playlist-node')).toHaveCount(3);
  await letTimePass(win, 10_000, 'the start is over');
  return { app, win };
}
const PRESS = { timeout: 5000 };

test('a menu and a dialog come and go without the window being drawn twice in a frame', async () => {
  test.setTimeout(120_000);
  const { app, win } = await windowOf(false);
  try {
    const node = win.getByTestId('playlist-node').first();
    const acts: [string, () => Promise<unknown>][] = [
      ['a menu comes', () => node.click({ button: 'right', ...PRESS })],
      ['a menu goes', () => win.keyboard.press('Escape')],
      ['the menu again', () => node.click({ button: 'right', ...PRESS })],
      ['a question comes', () => win.getByRole('menuitem', { name: 'Delete…' }).click(PRESS)],
      ['a question goes', () => win.keyboard.press('Escape')],
    ];
    for (const [what, go] of acts) {
      const frames = await drawn(app, win, go);
      const whole = frames.filter(({ apart }) => most(apart) > 0.8).length;
      console.log(
        `${what}: ${String(frames.length)} frames, ${String(whole)} with a picture as large as the window; at most ${most(frames.map(({ laid }) => laid)).toFixed(2)} windows laid`,
      );
      expect(frames.length, `${what}: frames were seen`).toBeGreaterThan(0);
      expect.soft(whole, `${what}: frames that drew the whole window twice`).toBe(0);
    }
  } finally {
    await app.close();
  }
});

test('a computer that drew its movements in jumps has no large ones, and all that is asked for comes', async () => {
  test.setTimeout(180_000);
  const { app, win } = await windowOf(true);
  try {
    await win.evaluate(() => {
      const large: string[] = [];
      Object.assign(globalThis, { large33: large });
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
          for (const node of addedNodes)
            if (node instanceof HTMLElement && node.dataset['showpiece'] !== undefined)
              large.push(node.dataset['showpiece']);
      }).observe(document.body, { childList: true, subtree: true });
    });
    const laid = async (go: () => Promise<unknown>) =>
      most((await drawn(app, win, go)).map((frame) => frame.laid));
    const turn = () => win.locator('.console-mode-group').getByRole('button').first().dblclick();
    const toSimple = await laid(turn);
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    const toPro = await laid(turn);
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    // A colour with a moving light: five pools as large as the window, which rest here as a part of its ground.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s75'));
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's75');
    await expect(win.getByTestId('moving-light')).toHaveAttribute('data-rests', '');
    await letTimePass(win, 1000, 'the colour is there');
    const tool = await laid(() => win.getByTestId('tool-rail-timers').first().click(PRESS));
    await expect(win.getByTestId('timers')).toBeVisible();
    console.log(
      `laid at most: to Simple ${toSimple.toFixed(2)}, to Pro ${toPro.toFixed(2)}, a tool over a light ${tool.toFixed(2)}`,
    );
    expect(await win.evaluate(() => (globalThis as { large33?: string[] }).large33)).toEqual([]);
    expect(toSimple, 'windows laid in a frame, to Simple').toBeLessThan(4);
    expect(toPro, 'windows laid in a frame, to Pro').toBeLessThan(4);
    expect(tool, 'windows laid in a frame over a light that rests').toBeLessThan(3);
  } finally {
    await app.close();
  }
});
