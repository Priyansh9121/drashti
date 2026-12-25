import { expect, test } from '@playwright/test';
import { warmGroupSize } from '../../../src/renderer/src/render/warm-up/warm-groups';
import { WARM_UP_MARK } from '../../../src/shared/help/perf-marks';
import { chromiumErrors } from '../../soak/meters';
import { launchApp, letTimePass, operatorPage } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The first start's welcome stands whole in every frame of the window (alpha.31). The LIVE picture's warm-up draws behind
 * it at that start, for no opening plays then. Painted all at once, and again beside itself a moment on, it asked for
 * more tiles than Chromium gives a page of a sharp screen, and the window's own were left out with its: the welcome stood
 * with a part of its face missing, the window's words showing through its own. Chromium says so in its log each
 * time; which tiles it leaves out is chance. A computer too busy to draw it in time never asks for all of it at once, so
 * how much of the warm-up is painted at once is counted too, whatever its pace.
 */
interface Painted {
  /** The most of LIVE's warm-up's scenes in at once, and the most painted at once. */
  scenes: number;
  painted: number;
  /** LIVE's box in a sharp screen's pixels, the largest seen. */
  pixels: number;
}
type PaintedWindow = typeof globalThis & { warmPainted?: Painted };

test('the first start’s welcome is whole in every frame, and Chromium never lacks room for the window while LIVE warms up behind it', async () => {
  // Every frame of some seconds is read, and a busy computer opens its window late.
  test.setTimeout(150_000);
  const { app } = await launchApp(
    { DRASHTI_TEST_NO_WIZARD: '0', DRASHTI_TEST_SEED_PLACEHOLDERS: '' },
    undefined,
    {},
    ['--enable-logging=stderr', '--force-device-scale-factor=2'],
  );
  const noRoom: string[] = [];
  chromiumErrors(app, (_page, words) => {
    if (/tile memory/iu.test(words)) noRoom.push(words);
  });
  const win = await operatorPage(app);
  const cdp = await win.context().newCDPSession(win);
  const frames: { at: number; png: Buffer }[] = [];
  cdp.on('Page.screencastFrame', (frame) => {
    frames.push({ at: (frame.metadata.timestamp ?? 0) * 1000, png: Buffer.from(frame.data, 'base64') });
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 }, true);
  // LIVE's warm-up draws in a tree closed to the page, made as the window loads: found by the debugger.
  const live = '[data-testid="live-preview"] [data-warm-up]';
  await expect(win.locator(live)).toBeAttached();
  const host = await cdp.send('Runtime.evaluate', { expression: `document.querySelector('${live}')` });
  const { node } = await cdp.send('DOM.describeNode', {
    objectId: host.result.objectId ?? '',
    depth: 1,
    pierce: true,
  });
  const tree = await cdp.send('DOM.resolveNode', {
    backendNodeId: node.shadowRoots?.[0]?.backendNodeId ?? 0,
  });
  const count = function (this: ShadowRoot) {
    const most: Painted = { scenes: 0, painted: 0, pixels: 0 };
    (globalThis as PaintedWindow).warmPainted = most;
    const look = () => {
      const scenes = [...this.querySelectorAll('[data-warm-scene]')];
      const box = scenes[0]?.getBoundingClientRect();
      most.scenes = Math.max(most.scenes, scenes.length);
      most.painted = Math.max(
        most.painted,
        scenes.filter((scene) => getComputedStyle(scene).contentVisibility !== 'hidden').length,
      );
      if (box) most.pixels = Math.max(most.pixels, box.width * box.height * 4);
      requestAnimationFrame(look);
    };
    look();
  };
  await cdp.send('Runtime.callFunctionOn', {
    objectId: tree.object.objectId ?? '',
    functionDeclaration: count.toString(),
  });
  const welcome = win.getByTestId('welcome');
  await expect(welcome).toBeVisible();
  const chip = await win.evaluate(() => document.documentElement.dataset['chip'] === 'yes');
  test.skip(!chip, 'No graphics chip: LIVE draws no warm-up');
  // Come in: from here on it stands still.
  await welcome.evaluate(async (card) => {
    const comes = [card, ...(card.parentElement ? [card.parentElement] : [])].flatMap((el) =>
      el.getAnimations(),
    );
    await Promise.all(comes.map((one) => one.finished));
  });
  const stands = Date.now();
  await cdp.send('Page.startScreencast', {
    format: 'png',
    maxWidth: 1280,
    maxHeight: 1280,
    everyNthFrame: 1,
  });
  await expect
    .poll(
      () => win.evaluate((mark) => performance.getEntriesByName(mark).length, `${WARM_UP_MARK}:live-end`),
      {
        message: 'LIVE’s warm-up has ended',
        timeout: 40_000,
      },
    )
    .toBeGreaterThan(0);
  await letTimePass(win, 1000, 'the window’s own drawing again, once the warm-up has let go of its tiles');
  await cdp.send('Page.stopScreencast');
  const [box, wide] = [await welcome.boundingBox(), await win.evaluate(() => innerWidth)];
  const button = await welcome.getByRole('button', { name: 'Set Up Screens…' }).boundingBox();
  if (!box || !button) throw new Error('the welcome is gone');
  const warm = await win.evaluate(() => (globalThis as PaintedWindow).warmPainted);
  if (!warm) throw new Error('the window was loaded again');
  await app.close();

  // Its bare edges, left and right of every word: one colour there from its head to its foot, the same in every frame.
  const bare = Array.from(
    { length: Math.floor((box.height - 40) / 8) },
    (_, i) => box.y + 20 + i * 8,
  ).flatMap((y) => [8, 16, box.width - 16, box.width - 8].map((x) => ({ x: box.x + x, y })));
  const pressed = { x: button.x + 12, y: button.y + button.height / 2 };
  const drawn = frames
    .filter(({ at }) => at >= stands)
    .map(({ at, png }) => {
      const { width, rgba } = decodePng(png);
      const colour = ({ x, y }: { x: number; y: number }) => {
        const o = (Math.round((y * width) / wide) * width + Math.round((x * width) / wide)) * 4;
        return [rgba[o] ?? 0, rgba[o + 1] ?? 0, rgba[o + 2] ?? 0];
      };
      return { at: Math.round(at - stands), colours: bare.map(colour), button: colour(pressed) };
    });
  // From the first frame its button is drawn in: a busy computer may still show the window as it was before it came.
  const its = drawn.at(-1)?.button ?? [];
  const come = drawn.findIndex(({ button }) => button.every((v, i) => Math.abs(v - (its[i] ?? 0)) <= 8));
  const seen = come < 0 ? [] : drawn.slice(come);
  const room = warmGroupSize(warm.pixels);
  expect
    .soft(warm.scenes, 'the scenes of LIVE’s warm-up, more than there is room for at once')
    .toBeGreaterThan(room);
  expect.soft(warm.painted, 'its scenes painted at once').toBeLessThanOrEqual(room);
  expect.soft(noRoom, 'what Chromium said of its room for tiles').toEqual([]);
  expect(seen.length, 'frames of the welcome').toBeGreaterThan(0);
  const face = [0, 1, 2].map((channel) => {
    const all = seen.flatMap(({ colours }) => colours.map((c) => c[channel] ?? 0)).sort((a, b) => a - b);
    return all[all.length >> 1] ?? 0;
  });
  const through = seen
    .map(({ at, colours }) => ({
      at,
      points: colours.filter((c) => c.some((v, i) => Math.abs(v - (face[i] ?? 0)) > 8)).length,
    }))
    .filter(({ points }) => points > 0);
  expect(
    through,
    `frames with the window showing through its face, of ${String(bare.length)} points`,
  ).toEqual([]);
});
