import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK } from '../../../src/shared/messages-and-timers/timer-look';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { dispatch, makeClip } from '../helpers/seeing/hall-looks';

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
async function windowOf(
  apart: boolean,
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; win: Page }> {
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    ...env,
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

test('LIVE and a screen’s card draw one animated timer without setting its canvas to another size in every frame', async () => {
  test.setTimeout(120_000);
  const { app, win } = await windowOf(false);
  try {
    await win.evaluate(
      async ({ look }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.timers.create({
          name: 'Placeholder countdown',
          kind: 'countdown',
          durationMs: 3_600_000,
          targetTime: null,
          allowsOverrun: false,
          look,
        });
        if (!made.ok) throw new Error(made.message);
        await d.engine.dispatch({ type: 'startTimer', timerId: made.id });
        await d.engine.dispatch({ type: 'showAudienceTimer', timerId: made.id });
      },
      { look: { ...DEFAULT_TIMER_LOOK, digits: 'watch' as const } },
    );
    await win.getByRole('button', { name: 'Screens', exact: true }).first().click(PRESS);
    await letTimePass(win, 6000, 'its show is up in LIVE and on the card');
    const seen = await win.evaluate(async () => {
      let [sized, laid] = [0, 0];
      const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
      const lay = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'drawImage')
        ?.value as CanvasRenderingContext2D['drawImage'];
      if (!own?.set) throw new Error('no width');
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
        ...own,
        set(this: HTMLCanvasElement, to: number) {
          if (!this.isConnected) sized++;
          own.set?.call(this, to);
        },
      });
      const from = new Set<number>();
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...all: unknown[]
      ) {
        if (all[0] instanceof HTMLCanvasElement && !all[0].isConnected && this.canvas.isConnected) {
          laid++;
          from.add(this.canvas.width);
        }
        Reflect.apply(lay, this, all);
      } as CanvasRenderingContext2D['drawImage'];
      for (let frame = 0; frame < 60; frame++) await new Promise((next) => requestAnimationFrame(next));
      Object.defineProperty(HTMLCanvasElement.prototype, 'width', own);
      CanvasRenderingContext2D.prototype.drawImage = lay;
      return { sized, laid, places: [...from] };
    });
    console.log(`in 60 frames: ${JSON.stringify(seen)}`);
    expect(seen.places.length, 'drawn at two sizes').toBeGreaterThan(1);
    expect(seen.sized, 'canvases set to a size in 60 frames').toBeLessThan(10);
  } finally {
    await app.close();
  }
});

/** Every picture of the window takes this long (ms) from now on; 0: as long as it takes. */
const slowed = (win: Page, ms: number) =>
  win.evaluate((each) => {
    const own = globalThis as { each33?: number };
    const begun = own.each33 !== undefined;
    own.each33 = each;
    const wait = () => {
      const from = performance.now();
      while (performance.now() - from < (own.each33 ?? 0));
      requestAnimationFrame(wait);
    };
    if (!begun) requestAnimationFrame(wait);
  }, ms);
const said = (win: Page) =>
  win.evaluate(() => ({
    plain: document.documentElement.dataset['plain'] === 'true',
    kept: JSON.parse(localStorage.getItem('drashti.ui.movements-apart') ?? 'null') as {
      starts: number;
    } | null,
  }));
/** Tools opened by the mouse one after another, `apart` ms from one to the next. */
async function opens(win: Page, times: number, apart: number): Promise<void> {
  for (let n = 0; n < times; n++) {
    const tool = n % 2 === 0 ? 'timers' : 'messages';
    await win.getByTestId(`tool-rail-${tool}`).first().click(PRESS);
    await expect(win.getByTestId(tool).first()).toBeVisible();
    await letTimePass(win, apart, 'the next press is a while off');
  }
}

test('a quick computer busy for some seconds keeps its movements; one that is slow all the time is known from the third start on', async () => {
  test.setTimeout(240_000);
  const { app, win } = await windowOf(false);
  const again = async () => {
    await win.reload();
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await letTimePass(win, 8000, 'the start is over');
  };
  try {
    await opens(win, 6, 1500);
    expect(await said(win), 'at its own speed').toEqual({ plain: false, kept: null });

    // Busy while four tools are opened, and quick again.
    await slowed(win, 60);
    await opens(win, 4, 600);
    await slowed(win, 0);
    await opens(win, 6, 1500);
    expect(await said(win), 'after a busy moment').toEqual({ plain: false, kept: null });

    for (const start of [1, 2]) {
      await again();
      expect((await said(win)).plain, `start ${String(start)} tries once more`).toBe(false);
      await slowed(win, 60);
      await opens(win, 4, 5000);
      expect(await said(win), `slow all the time, start ${String(start)}`).toMatchObject({
        plain: true,
        kept: { starts: start },
      });
    }
    await again();
    expect((await said(win)).plain, 'known before the first press').toBe(true);
    await opens(win, 2, 300);
  } finally {
    await app.close();
  }
});

test('a video in LIVE has nothing else of the window drawn: not with words over it, nor beside the list of screens on a slow computer', async () => {
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-window-video-'));
  const { app, win } = await windowOf(false, { DRASHTI_TEST_BRISK: '1' });
  try {
    await outputReady(await outputPage(app));
    const [mediaId = ''] = await importAndGetIds(win, [
      makeClip(join(dir, 'Placeholder clip.mp4'), 'owner', 20),
    ]);
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
    });
    /** How many frames were shown in 3 s, here and in the hall, and how many pictures were first put together for them. */
    const drawnFor = async (what: string) => {
      await letTimePass(win, 6000, 'it plays, and nothing else moves');
      await app.evaluate(({ contentTracing }) =>
        contentTracing.startRecording({ included_categories: ['viz'], excluded_categories: ['*'] }),
      );
      await letTimePass(win, 3000, 'it plays');
      const file = join(dir, 'trace.json');
      await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
      const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
        traceEvents: { name: string; ph: string }[];
      };
      const count = (name: string) =>
        traceEvents.filter((event) => event.name === name && event.ph === 'X').length;
      const shown = count('SkiaOutputSurfaceImplOnGpu::SwapBuffers');
      const drawnApart = count('SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass');
      const plays = await win.evaluate(
        () => [...document.querySelectorAll('video')].filter((video) => !video.paused).length,
      );
      console.log(
        `${what}: ${String(shown)} frames, ${String(drawnApart)} pictures put together, ${String(plays)} videos play in the window`,
      );
      return { shown, drawnApart, plays };
    };
    const alone = await drawnFor('a video in LIVE');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.library.newFromWords('Placeholder A', 'Placeholder words over it');
      if (!made.ok) throw new Error(made.message);
      await d.engine.dispatch({ type: 'goLive', presentationId: made.id, slideIndex: 0 });
    });
    const words = await drawnFor('with words over it');
    await win.getByRole('button', { name: 'Screens', exact: true }).first().click(PRESS);
    const screens = await drawnFor('beside the list of screens');
    for (const seen of [alone, words, screens]) {
      expect(seen.shown, 'the video plays').toBeGreaterThan(20);
      expect(seen.plays, 'in LIVE alone').toBe(1);
      expect.soft(seen.drawnApart / seen.shown, 'pictures put together for a frame').toBeLessThan(0.1);
    }
  } finally {
    await app.close();
    rmSync(dir, { recursive: true });
  }
});
