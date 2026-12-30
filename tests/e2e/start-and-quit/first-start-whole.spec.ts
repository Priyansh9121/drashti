import { type ElectronApplication, expect, test } from '@playwright/test';
import { warmGroupSize } from '../../../src/renderer/src/render/warm-up/warm-groups';
import { WARM_UP_MARK } from '../../../src/shared/help/perf-marks';
import { chromiumErrors } from '../../soak/meters';
import { launchApp, letTimePass, operatorPage } from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * The first start's welcome stands whole in every frame of the window (alpha.31). The LIVE picture's warm-up draws behind
 * it at that start, for no opening plays then. Painted all at once, and again beside itself a moment on, it asked for
 * more tiles than Chromium gives a page of a sharp screen, and the window's own were left out with its: the welcome stood
 * with a part of its face missing, the window's words showing through its own. Whether that is seen, and whether Chromium
 * says so in its log, is chance: not on a computer too busy to draw it all in time, nor after a reload, as here. So how
 * much of the warm-up is painted at once is counted, whatever its pace.
 */
interface Painted {
  /** LIVE's warm-up's scenes, those painted part-way, and the most painted at once. */
  scenes: string[];
  partWay: string[];
  atOnce: number;
  /** LIVE's box in a sharp screen's pixels, the largest seen. */
  pixels: number;
}
type PaintedWindow = typeof globalThis & { warmPainted?: Painted };

/** Counts what LIVE's warm-up paints in every frame, from the page's start. `idle`: its idle moments come. */
async function countPainted(app: ElectronApplication, idle: boolean): Promise<void> {
  await app.context().addInitScript((idle: boolean) => {
    const own = window.requestIdleCallback.bind(window);
    // The warm-up's own (WARM_UP_SLICE_WAIT_MS), as warm-hurry.spec.ts: never answered, so it is hurried at its cap.
    if (!idle)
      window.requestIdleCallback = (callback, options) =>
        options?.timeout === 100 ? 0 : own(callback, options);
    const seen: Painted = { scenes: [], partWay: [], atOnce: 0, pixels: 0 };
    (globalThis as PaintedWindow).warmPainted = seen;
    // Its tree is closed to the page: taken as it is made, and made as it asks.
    let tree: ShadowRoot | undefined;
    const attach = Object.getOwnPropertyDescriptor(Element.prototype, 'attachShadow')?.value as (
      this: Element,
      init: ShadowRootInit,
    ) => ShadowRoot;
    Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
      const made = attach.call(this, init);
      if (this.matches('[data-testid="live-preview"] [data-warm-up]')) tree = made;
      return made;
    };
    const look = () => {
      const drawing = tree?.querySelector<HTMLElement>('[data-warm-drawing]');
      const scenes = [...(drawing?.querySelectorAll<HTMLElement>('[data-warm-scene]') ?? [])];
      const painted =
        drawing?.style.contentVisibility === 'hidden'
          ? []
          : scenes.filter((scene) => scene.style.contentVisibility !== 'hidden');
      const keys = (of: HTMLElement[]) => of.map((scene) => scene.dataset['warmScene'] ?? '');
      seen.scenes = [...new Set([...seen.scenes, ...keys(scenes)])];
      if (tree?.host.getAttribute('data-warm-up') === 'during')
        seen.partWay = [...new Set([...seen.partWay, ...keys(painted)])];
      seen.atOnce = Math.max(seen.atOnce, painted.length);
      const box = scenes[0]?.getBoundingClientRect();
      if (box) seen.pixels = Math.max(seen.pixels, box.width * box.height * 4);
      requestAnimationFrame(look);
    };
    look();
  }, idle);
}

for (const { idle, how } of [
  { idle: true, how: 'warms up behind it' },
  { idle: false, how: 'is hurried at its cap behind it, as on a slow computer' },
])
  test(`the first start’s welcome is whole in every frame, and Chromium never lacks room for the window while LIVE ${how}`, async () => {
    // Every frame of some seconds is read, and a busy computer opens its window late.
    test.setTimeout(240_000);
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
    await countPainted(app, idle);
    const win = await operatorPage(app);
    // Counted from its page's own start, as warm-hurry.spec.ts: before its warm-up has drawn anything whole.
    await win.reload();
    const cdp = await win.context().newCDPSession(win);
    const frames: { at: number; png: Buffer }[] = [];
    cdp.on('Page.screencastFrame', (frame) => {
      frames.push({ at: (frame.metadata.timestamp ?? 0) * 1000, png: Buffer.from(frame.data, 'base64') });
      void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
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
          timeout: 120_000,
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
      // They can come out of their order.
      .sort((a, b) => a.at - b.at)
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
      .soft(warm.scenes.length, 'LIVE’s warm-up’s scenes, more than there is room for')
      .toBeGreaterThan(room);
    expect.soft(warm.atOnce, 'its scenes painted at once').toBeLessThanOrEqual(room);
    const never = warm.scenes.filter((scene) => !warm.partWay.includes(scene));
    expect.soft(never, 'its scenes never painted part-way').toEqual([]);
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
