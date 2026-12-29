import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
  type TimerShow,
} from '../../../src/shared/messages-and-timers/timer-look';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';
import { NO_GEOMETRY } from '../../../src/shared/screens/screen-geometry';
import { holdContexts, loseContexts } from '../stream/webgl-reading';

/*
 * The graphics chip taken away under an animated timer that is up in the hall (alpha.33): its driver began anew (Windows
 * after a sleep, an old Mac that changes its chip), or the process that draws for Drashti stopped. The time must stand
 * there, and the show must move again as before, by itself. A31_SHOWS=<names> takes those shows; A31_OUT=<folder> keeps
 * the figures. Placeholder words only.
 */

const asked = process.env['A31_SHOWS'];
/** One of each way a show is drawn: with a context of its own, with the one they share, with none. */
const EACH_WAY = ['reef', 'watch', 'race', 'mercury', 'lotus', 'flaps'];
const some = (usual: readonly string[]): TimerShow[] =>
  TIMER_SHOWS.filter((show) => (asked === undefined ? usual : asked.split(',')).includes(show));
const NEW =
  'reef,feather,dunes,valley,marigolds,rangoli,mandir,circle,diyas,garland,universes,watch,flight,chicks,popcorn,race,penguins,lion';

let app: ElectronApplication;
let win: Page;
let hall: Page;
let timerId = '';

function note(what: unknown): void {
  const line = JSON.stringify(what);
  console.log(line);
  const out = process.env['A31_OUT'];
  if (out) appendFileSync(join(out, 'a33-timers.jsonl'), `${line}\n`);
}

test.beforeEach(async () => {
  test.setTimeout(170_000);
  ({ app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' },
    undefined,
    {},
    PLAIN_COLOURS,
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  for (const page of [win, hall]) await page.emulateMedia({ reducedMotion: 'no-preference' });
  timerId = await win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder timer',
      kind: 'countdown',
      durationMs: 3_600_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });
});
test.afterEach(async () => {
  await holdClock(app, null);
  await app.close();
});

const run = (command: Parameters<PageGlobals['drashti']['engine']['dispatch']>[0]) =>
  win.evaluate(async (command) => {
    const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
    if (!done.ok) throw new Error(done.message);
  }, command);

/** The timer goes up as this show; a moment of it, some seconds in, by the engine's clock. */
async function up(show: TimerShow): Promise<number> {
  await holdClock(app, null);
  await run({ type: 'hideAudienceTimer' });
  await expect(hall.locator('[data-layer="timer"]')).toHaveCount(0);
  const look: AudienceTimerLook = { ...DEFAULT_TIMER_LOOK, digits: show, over: 'wallpaper' };
  await win.evaluate(
    async ({ timerId, look }) => {
      const saved = await (globalThis as PageGlobals).drashti.timers.update(timerId, {
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs: 3_600_000,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!saved.ok) throw new Error(saved.message);
    },
    { timerId, look },
  );
  await run({ type: 'resetTimer', timerId });
  await run({ type: 'startTimer', timerId });
  await run({ type: 'showAudienceTimer', timerId });
  const started = (await engineState(win)).timers.find((t) => t.id === timerId)?.startedAt;
  if (started == null) throw new Error('not started');
  return started + 65_700;
}

/** The hall's show at this moment, in light and dark, 96 x 54: read from a copy, so that its own canvas stays the chip's. */
async function seenAt(moment: number): Promise<number[]> {
  await holdClock(app, moment);
  return hall.evaluate(async (moment) => {
    const find = () =>
      document.querySelector<HTMLCanvasElement>('[data-layer="timer"] canvas[data-timer-show]');
    const until = performance.now() + 5000;
    while (find()?.dataset['moment'] !== moment && performance.now() < until)
      await new Promise((later) => requestAnimationFrame(later));
    const from = find();
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [96, 54];
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    if (!from || !ctx) return [];
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, 96, 54);
    const { data } = ctx.getImageData(0, 0, 96, 54);
    return Array.from({ length: 96 * 54 }, (_, i) =>
      Math.round(((data[4 * i] ?? 0) + (data[4 * i + 1] ?? 0) + (data[4 * i + 2] ?? 0)) / 3),
    );
  }, String(moment));
}
/** How far two of them are apart: the share of places that are plainly not the same. */
const apart = (a: readonly number[], b: readonly number[]): number =>
  a.length === 0 || a.length !== b.length
    ? 1
    : a.filter((v, i) => Math.abs(v - (b[i] ?? 0)) > 12).length / a.length;

/** Its picture once all of it is there: two looks at it a moment apart are the same. */
async function settled(moment: number): Promise<number[]> {
  await holdClock(app, null);
  await expect
    .poll(
      async () => {
        const one = await seenAt(moment);
        await holdClock(app, null);
        await letTimePass(hall, 400, 'its pictures come meanwhile');
        return apart(one, await seenAt(moment));
      },
      { timeout: 20_000 },
    )
    .toBe(0);
  return seenAt(moment);
}

/** How it stands after what happened to it: how far from before, looked at until it is as it was. */
async function comesBack(show: TimerShow, moment: number, before: readonly number[]): Promise<number[]> {
  const far: number[] = [];
  const until = Date.now() + 12_000;
  while (Date.now() < until) {
    far.push(Number(apart(before, await seenAt(moment)).toFixed(4)));
    if ((far.at(-1) ?? 1) < 0.005) break;
    await holdClock(app, null);
    await letTimePass(hall, 700, 'the chip comes back, and the show with it');
  }
  note({ show, far });
  return far;
}

/** The process that draws for Drashti stops, and Chromium starts another (as in screens/gpu-crash.spec.ts). */
const stopGraphics = () =>
  app.evaluate(
    ({ app: electronApp, BrowserWindow }) =>
      new Promise<void>((resolve) => {
        // On Main's own turn: no Node timer made inside the call (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
        setImmediate(() => {
          const gone = (_e: unknown, details: { type: string }) => {
            if (details.type !== 'GPU') return;
            electronApp.removeListener('child-process-gone', gone);
            resolve();
          };
          electronApp.on('child-process-gone', gone);
          const w = new BrowserWindow({ show: false });
          void w.webContents.loadURL('chrome://gpucrash').catch(() => undefined);
          setTimeout(() => {
            if (!w.isDestroyed()) w.destroy();
          }, 5000);
        });
      }),
  );

/** A31_COST=1 measures what each show costs, and does nothing else. */
const COST = process.env['A31_COST'] === '1';

test('A show whose WebGL is taken away is drawn with it again by itself, not left at its still', async () => {
  test.skip(COST, 'only the cost is asked for');
  await holdContexts(hall);
  const stay: Record<string, number> = {};
  for (const show of some(EACH_WAY)) {
    const moment = await up(show);
    const before = await settled(moment);
    const lost = await loseContexts(hall);
    const far = await comesBack(show, moment, before);
    note({ show, lost });
    if ((far.at(-1) ?? 1) >= 0.005) stay[show] = far.at(-1) ?? 1;
  }
  expect(stay, 'shows that never came back').toEqual({});
});

for (const show of some(EACH_WAY))
  test(`The graphics process stops under ${show}: its time and its picture are there again`, async () => {
    test.skip(COST, 'only the cost is asked for');
    // What the browser says of the canvases this page makes.
    await hall.evaluate(() => {
      const page = globalThis as { a33Lost?: Record<string, number> };
      const said: Record<string, number> = (page.a33Lost = {});
      const seen = new WeakSet<HTMLCanvasElement>();
      const watch = (canvas: HTMLCanvasElement) => {
        if (seen.has(canvas)) return;
        seen.add(canvas);
        const where = canvas.isConnected ? 'the timer’s' : 'a picture’s';
        for (const name of ['contextlost', 'contextrestored', 'webglcontextlost', 'webglcontextrestored'])
          canvas.addEventListener(name, () => {
            said[`${where} ${name}`] = (said[`${where} ${name}`] ?? 0) + 1;
          });
      };
      const canvas = HTMLCanvasElement.prototype as unknown as {
        getContext: (...args: unknown[]) => unknown;
      };
      const make = canvas.getContext;
      canvas.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        watch(this);
        return make.apply(this, args);
      };
    });
    const moment = await up(show);
    const before = await settled(moment);
    await stopGraphics();
    const far = await comesBack(show, moment, before);
    note({ show, said: await hall.evaluate(() => (globalThis as { a33Lost?: unknown }).a33Lost) });
    // Other digits too: those made before the stop and not drawn since.
    const other = await seenAt(moment + 7000);
    note({ show, otherDigits: Number(apart(before, other).toFixed(4)) });
    expect(far.at(-1), `${show}: how much of it is not as it was, ${far.join(' ')}`).toBeLessThan(0.005);
  });

test('The graphics process stops: the edge that two projectors share is as dark as before', async () => {
  test.skip(COST, 'only the cost is asked for');
  await win.evaluate(async (plain) => {
    const { screens } = (globalThis as PageGlobals).drashti;
    const [screen] = (await screens.get()).groups.flatMap((g) => g.screens);
    const set = await screens.updateScreen(screen?.id ?? '', {
      geometry: { ...plain, blend: { left: 0, right: 288, gamma: 2.2, curve: 2 } },
    });
    if (!set.ok) throw new Error(set.message);
  }, NO_GEOMETRY);
  const ramp = hall.getByTestId('blend-ramp');
  await expect(ramp).toHaveCount(1);
  /** How dark it is from its inner side to the screen's edge. */
  const dark = () =>
    ramp.evaluate((canvas: HTMLCanvasElement) => {
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [8, 1];
      const ctx = copy.getContext('2d', { willReadFrequently: true });
      ctx?.drawImage(canvas, 0, 0, 8, 1);
      return Array.from(ctx?.getImageData(0, 0, 8, 1).data ?? []).filter((_, i) => i % 4 === 3);
    });
  const before = await dark();
  expect(Math.max(...before)).toBeGreaterThan(200);
  await stopGraphics();
  await letTimePass(hall, 3000, 'another graphics process starts, and gives the canvases back');
  const after = await dark();
  note({ ramp: { before, after } });
  expect(after).toEqual(before);
});

test('What a frame of each show costs', async () => {
  test.skip(!COST, 'asked for by A31_COST=1');
  test.setTimeout(600_000);
  for (const show of some(process.env['A31_ALL'] === '1' ? TIMER_SHOWS : NEW.split(','))) {
    const moment = await up(show);
    await settled(moment);
    await holdClock(app, null);
    // From the beginning of a frame until the chip has drawn it: read back through a small copy, which waits for it.
    const cost = await hall.evaluate(async () => {
      const copy = document.createElement('canvas');
      copy.width = copy.height = 1;
      const ctx = copy.getContext('2d', { willReadFrequently: true });
      const page: number[] = [];
      const whole: number[] = [];
      let size = '';
      // Asked for after the show's own frame, it is called after it each time.
      for (let i = 0; i < 50; i++)
        await new Promise<void>((done) =>
          requestAnimationFrame((began) => {
            const own = document.querySelector<HTMLCanvasElement>('canvas[data-timer-show]');
            if (own && ctx) {
              size = `${String(own.width)}x${String(own.height)}`;
              const drew = performance.now();
              ctx.drawImage(own, 0, 0, 1, 1);
              ctx.getImageData(0, 0, 1, 1);
              page.push(drew - began);
              whole.push(performance.now() - drew);
            }
            done();
          }),
        );
      const middle = (all: number[]) => Number((all.sort((a, b) => a - b)[all.length >> 1] ?? 0).toFixed(2));
      return { size, page: middle(page), chip: middle(whole) };
    });
    note({ show, cost });
  }
});
