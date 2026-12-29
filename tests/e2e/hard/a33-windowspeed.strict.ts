import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
} from '../helpers/helpers';
import { makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * What a dialog or a menu that comes or goes asks of the graphics chip (alpha.33; the owner's iMac of 2019, a small chip
 * behind a 4K screen: "opening and closing anything lags"). Chromium's own word for each frame: the pictures it is laid
 * from, and those it must first draw for itself. One as large as the window, in every frame, was what a dim with a hole
 * for LIVE cost as it faded.
 */
interface Pass {
  output_rect: [number, number, number, number];
}
interface Event {
  name: string;
  args: { snapshot?: { frame?: { render_passes?: Pass[] } } };
}

/** For each frame the window drew meanwhile, what it first drew into a picture of its own, in whole windows. */
async function drawnApart(
  app: ElectronApplication,
  win: Page,
  go: () => Promise<unknown>,
): Promise<number[][]> {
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
  const area = ({ output_rect: [, , w, h] }: Pass) => (w * h) / size;
  return traceEvents
    .map((event) => event.args.snapshot?.frame?.render_passes ?? [])
    .filter((passes) => Math.abs(area(passes.at(-1) ?? { output_rect: [0, 0, 0, 0] }) - 1) < 0.02)
    .map((passes) => passes.slice(0, -1).map(area));
}

test('a dialog and a menu come and go without the window being drawn twice in a frame', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await setUpScreen(win, 'Main Hall', 0);
    await makeSlides(win, 'Placeholder slides', [{}, {}], { kind: 'dissolve', durationMs: 300 });
    await letTimePass(win, 10_000, 'the start is over');
    const node = win.getByTestId('playlist-node').first();
    const acts: [string, () => Promise<unknown>][] = [
      ['a dialog comes', () => chooseMenuItem(app, 'opening')],
      ['a dialog goes', () => win.keyboard.press('Escape')],
      ...((await node.count()) > 0
        ? ([
            ['a menu comes', () => node.click({ button: 'right' })],
            ['a menu goes', () => win.keyboard.press('Escape')],
          ] as [string, () => Promise<unknown>][])
        : []),
    ];
    for (const [what, go] of acts) {
      const frames = await drawnApart(app, win, go);
      const whole = frames.filter((apart) => apart.some((area) => area > 0.8)).length;
      console.log(
        `${what}: ${String(frames.length)} frames, ${String(whole)} with a picture as large as the window; most apart ${Math.max(0, ...frames.map((apart) => apart.reduce((sum, a) => sum + a, 0))).toFixed(2)}`,
      );
      expect(frames.length, `${what}: frames were seen`).toBeGreaterThan(3);
      expect.soft(whole, `${what}: frames that drew the whole window twice`).toBe(0);
    }
  } finally {
    await app.close();
  }
});
