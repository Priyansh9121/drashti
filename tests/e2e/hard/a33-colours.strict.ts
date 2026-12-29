import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { letTimePass, type PageGlobals } from '../helpers/helpers';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * What a change of the window's colours by the sun switch asks of an older computer (alpha.33; an iMac of 2018 behind a 4K
 * screen showed 17 to 19 pictures a second of it, with gaps to 236 ms): the light's round edge had the window as it was
 * drawn anew, whole, in every frame. Counted as Chromium says it: the frames for which a layer had as many tiles drawn as
 * the window has.
 */
const STOPS = [
  ['Night', 's83'],
  ['Sunrise', 's75'],
  ['Dusk', 's92'],
  ['Day', 's82'],
] as const;
/** A picture as large as the window is drawn in no fewer tiles, with a graphics chip. */
const TILES = 4;
const PRESS = { timeout: 5000 };
type Name = (typeof STOPS)[number][0];

interface Event {
  name: string;
  args: { tileData?: { layerId?: number; sourceFrameNumber?: number } };
}
interface Seen {
  /** So many tiles were drawn, and so many layers' whole pictures. */
  tiles: number;
  whole: number;
  frames: number;
  longest: number;
  /** In how many frames the old window was cut round, and in how many it was half faded. */
  cut: number;
  faded: number;
}

async function windowAt(env: Record<string, string>): Promise<{ app: ElectronApplication; win: Page }> {
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively', ...env });
  await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMoving(true));
  await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s82'));
  await letTimePass(win, 9000, 'the start is over');
  return { app, win };
}

/** The hand rests on that stop of the open switch, the window's copy ready under it. */
async function atStop(win: Page, name: Name) {
  await win.mouse.move(700, 500);
  await expect(win.getByTestId('day-switch')).toHaveCount(0);
  await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
  const bar = win.getByTestId('app-header');
  await bar.getByTestId('day-key').click(PRESS);
  const pill = bar.getByTestId('day-switch');
  await expect(pill).toBeVisible();
  await expect(win.locator('[data-day-moving]')).toHaveCount(0);
  const stop = pill.getByRole('radio', { name, exact: true });
  await stop.hover(PRESS);
  await letTimePass(win, 1000, 'the copy of the window is ready');
  return stop;
}

/** One change of colours, pressed as a hand does. */
async function turn(app: ElectronApplication, win: Page, name: Name, id: string): Promise<Seen> {
  const stop = await atStop(win, name);
  await win.evaluate(() => {
    const seen = { on: true, gaps: [] as number[], cut: 0, faded: 0 };
    Object.assign(globalThis, { colours33: seen });
    let before = performance.now();
    const look = (at: number) => {
      const was = document.querySelector<HTMLElement>('[data-day-was]');
      if (document.querySelector("[data-showpiece='day']")) {
        seen.gaps.push(at - before);
        const clear = was ? Number(getComputedStyle(was).opacity) : 1;
        if (was?.style.clipPath) seen.cut++;
        if (clear > 0 && clear < 1) seen.faded++;
      }
      before = at;
      if (seen.on) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'cc'],
      excluded_categories: ['*'],
    }),
  );
  await stop.click(PRESS);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
  await expect(win.locator("[data-showpiece='day'], [data-day-was][style*='clip']")).toHaveCount(0);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-colours-'));
  const file = join(dir, 'trace.json');
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Event[] };
  rmSync(dir, { recursive: true });
  const pictures = new Map<string, number>();
  let tiles = 0;
  for (const { name: what, args } of traceEvents) {
    if (what !== 'RasterTask' || !args.tileData) continue;
    tiles++;
    const one = `${String(args.tileData.sourceFrameNumber)} ${String(args.tileData.layerId)}`;
    pictures.set(one, (pictures.get(one) ?? 0) + 1);
  }
  const { gaps, cut, faded } = await win.evaluate(() => {
    const { colours33 } = globalThis as unknown as {
      colours33: { on: boolean; gaps: number[]; cut: number; faded: number };
    };
    colours33.on = false;
    return colours33;
  });
  const seen = {
    tiles,
    whole: [...pictures.values()].filter((many) => many >= TILES).length,
    frames: gaps.length,
    longest: Math.round(Math.max(0, ...gaps)),
    cut,
    faded,
  };
  console.log(`COLOURS to ${name}: ${JSON.stringify(seen)}`);
  return seen;
}

test('a slow computer changes its colours as one picture that fades: the window is drawn whole a few times and not in every frame', async () => {
  test.setTimeout(150_000);
  const { app, win } = await windowAt({ DRASHTI_TEST_BRISK: '1' });
  try {
    await expect(win.locator('html')).toHaveAttribute('data-brisk', 'true');
    for (const [name, id] of STOPS) {
      const seen = await turn(app, win, name, id);
      expect(seen.tiles, `${name}: it was counted`).toBeGreaterThan(4);
      expect.soft(seen.whole, `${name}: whole pictures of the window drawn`).toBeLessThanOrEqual(10);
      expect.soft(seen.cut, `${name}: frames that cut the old window anew`).toBe(0);
      expect.soft(seen.faded, `${name}: frames of its fade`).toBeGreaterThan(3);
      expect.soft(seen.longest, `${name}: the longest gap`).toBeLessThan(120);
    }
  } finally {
    await app.close();
  }
});

test('a slow computer: what goes live in the middle of it is live at once, and the new colours are there', async () => {
  test.setTimeout(150_000);
  const { app, win } = await windowAt({ DRASHTI_TEST_BRISK: '1' });
  try {
    await win.evaluate(async () => {
      const { library } = (globalThis as PageGlobals).drashti;
      const made = await library.newFromWords('Placeholder A', 'Placeholder 1\n\nPlaceholder 2');
      if (!made.ok) throw new Error(made.message);
      Object.assign(globalThis, { made33: made.id });
    });
    const stop = await atStop(win, 'Night');
    const middle = win.evaluate(
      () =>
        new Promise<{ clear: number; frames: number }>((done) => {
          const look = () => {
            const was = document.querySelector<HTMLElement>('[data-day-was]');
            const clear = was?.style.willChange ? Number(getComputedStyle(was).opacity) : 1;
            if (clear > 0.8) {
              requestAnimationFrame(look);
              return;
            }
            const presentationId = (globalThis as unknown as { made33: string }).made33;
            void (globalThis as PageGlobals).drashti.engine.dispatch({
              type: 'goLive',
              presentationId,
              slideIndex: 0,
            });
            let frames = 0;
            const gone = () => {
              frames++;
              if (document.querySelector("[data-showpiece='day'], [data-day-was]"))
                requestAnimationFrame(gone);
              else done({ clear, frames });
            };
            requestAnimationFrame(gone);
          };
          look();
        }),
    );
    await stop.click(PRESS);
    console.log(`COLOURS live in the middle: ${JSON.stringify(await middle)}`);
    await expect(win.getByTestId('live-text')).toContainText('slide 1 of 2');
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's83');
    await expect(win.locator('[style*="content-visibility: hidden"]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a quick computer keeps its look: the light spreads from the knob and cuts the old window away', async () => {
  test.setTimeout(150_000);
  const { app, win } = await windowAt({});
  try {
    // An Intel Mac is a slow one from its start; what is asked here is the look of a quick one.
    await win.evaluate(() => (document.documentElement.dataset['brisk'] = 'false'));
    const { cut, faded, frames } = await turn(app, win, 'Night', 's83');
    expect(faded).toBe(0);
    expect(cut).toBeGreaterThan(frames / 2);
  } finally {
    await app.close();
  }
});
