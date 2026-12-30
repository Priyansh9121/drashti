import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
  liveWarmUpOver,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * No kind of drawing is asked of the graphics chip for the first time during a show (alpha.31, render/warm-up/first-kinds.ts): on
 * a computer that has not made its program yet, every window stands still for it. By the programs' names in Chromium's
 * own trace, which are the same whether the system had kept them or not. On a Mac with Apple's chip only: elsewhere
 * Chromium draws another way, and names none. What is new is said step by step: add its kind to the list.
 *
 * And each animated timer to 4 s past its zero, in a hall of 1920 x 1080 (25 Dec 2026): nineteen asked for some 35 kinds
 * late, many at zero, where Rangoli stood still for half a second. In its own time, six in a test: -g volcano, say.
 */

/** A window's own tiles, which no canvas asks for: a video, a wide display's colours. */
const LEFT = /HWYUV|\+Gamut(?!.* SrcIn$)/u;
const STEP = 'drashti-step ';
/** Said by the window once all of the list is made (first-kinds.ts). */
const MADE = 'drashti-first-kinds';

let app: ElectronApplication;
test.afterEach(async () => {
  await app.close();
});

const madeAll = (page: Page) => page.evaluate((mark) => performance.getEntriesByName(mark).length, MADE);
type Command = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];

type ScreenWatched = typeof globalThis & { drashtiTestScreenChanges?: string[] };
/** Notes each change of the computer's own screens, from now on. */
const watchScreens = () =>
  app.evaluate(({ screen }) => {
    const seen: string[] = [];
    (globalThis as ScreenWatched).drashtiTestScreenChanges = seen;
    const note = (what: string) => {
      seen.push(`${new Date().toISOString()} ${what}`);
    };
    screen.on('display-added', () => {
      note('one added');
    });
    screen.on('display-removed', () => {
      note('one gone');
    });
    screen.on('display-metrics-changed', (_event, _display, what) => {
      note(`changed (${what.join(', ')})`);
    });
  });

/** Drashti with a hall, and all it asks of the chip traced from its start. */
async function traced() {
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }));
  await watchScreens();
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      recording_mode: 'record-until-full',
      trace_buffer_size_in_kb: 800_000,
      included_categories: ['disabled-by-default-skia.shaders', 'blink.user_timing'],
      excluded_categories: ['*'],
    }),
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  await hall.emulateMedia({ reducedMotion: 'no-preference' });
  const run = (command: Command) =>
    win.evaluate(async (command) => {
      const done = await (globalThis as PageGlobals).drashti.engine.dispatch(command);
      if (!done.ok) throw new Error(done.message);
    }, command);
  const step = async (name: string, ms: number, act?: () => Promise<unknown>) => {
    await hall.evaluate((name) => void performance.mark(name), STEP + name);
    await act?.();
    await letTimePass(hall, ms, 'what is drawn in the time after it');
  };
  /** An animated timer of this length, made: what counts it from its start and puts it up. */
  const makeTimer = async (digits: TimerShow, durationMs: number) => {
    const look = {
      ...DEFAULT_TIMER_LOOK,
      digits,
      label: 'Placeholder begins in',
    } satisfies AudienceTimerLook;
    const timerId = await win.evaluate(
      async ({ look, durationMs }) => {
        const { timers } = (globalThis as PageGlobals).drashti;
        const made = await timers.create({
          name: 'Placeholder timer',
          kind: 'countdown',
          durationMs,
          targetTime: null,
          allowsOverrun: false,
          look,
        });
        if (!made.ok) throw new Error(made.message);
        return made.id;
      },
      { look, durationMs },
    );
    return async () => {
      await run({ type: 'startTimer', timerId });
      await run({ type: 'showAudienceTimer', timerId });
    };
  };
  return { win, hall, run, step, makeTimer };
}

/** No step asked for a kind that had not been asked for before it: those that did are named, by the step. */
async function nothingNew(): Promise<void> {
  const file = join(tmpdir(), `drashti-first-kinds-${String(process.pid)}.json`);
  await app.evaluate(({ contentTracing }, to) => contentTracing.stopRecording(to), file);
  interface Event {
    name: string;
    ts?: number;
  }
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Event[] };
  rmSync(file);
  const seen = new Set<string>();
  const firsts: Record<string, string[]> = {};
  let now = '';
  for (const { name } of traceEvents.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0))) {
    if (name.startsWith(STEP)) now = name.slice(STEP.length);
    if (!name.startsWith('RP(') || seen.has(name)) continue;
    seen.add(name);
    if (now && !LEFT.test(name)) (firsts[now] ??= []).push(name.trim());
  }
  // All of their names, for whoever adds to the list.
  if (process.env['A31_OUT'])
    writeFileSync(join(process.env['A31_OUT'], 'programs.json'), JSON.stringify([...seen], null, 1));
  test.skip(seen.size === 0, 'Chromium names no programs with this graphics chip');
  console.log(`${String(seen.size)} programs in all; new in the show: ${JSON.stringify(firsts, null, 1)}`);
  // A screen whose colours change has every window drawn in others, by other programs (25 Dec 2026: the garland's one, a
  // second after such a change). Red with that reason, never passed over: what is new then says nothing of the list.
  const changes = await app.evaluate(
    () => (globalThis as ScreenWatched).drashtiTestScreenChanges ?? ['its screens were never watched'],
  );
  expect.soft(changes, "the computer's own screen changed under the test: run it again").toEqual([]);
  expect(firsts).toEqual({});
}

test('nothing in a show is drawn in a way the graphics chip has not been asked for before', async () => {
  test.setTimeout(600_000);
  const { win, run, step, makeTimer } = await traced();
  const slides = await makeSlides(
    win,
    'Placeholder slides',
    Array.from({ length: 4 }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}\nAnother line` })),
    { kind: 'dissolve', durationMs: 900 },
  );
  await expect.soft.poll(() => madeAll(win), { timeout: 120_000 }).toBe(1);

  await step('first slide', 3000, () => goLive(win, slides, 0));
  await step('first Next', 3000, () => run({ type: 'next' }));
  await step('second Next', 3000, () => run({ type: 'next' }));
  await step('lower third', 3000, () =>
    run({
      type: 'showLowerThird',
      lowerThird: {
        id: 'placeholder',
        lines: ['Placeholder Name', 'Supplied role', ''],
        look: {
          text: '#ffffff',
          band: '#101828',
          bandOpacity: 0.9,
          font: 'Noto Sans',
          weight: 700,
          size: 5,
          align: 'left',
          bottom: 8,
        },
        where: 'both',
        animation: 'slide-left-steady',
      },
    }),
  );
  await step('its going', 2000, () => run({ type: 'hideLowerThird' }));
  await step('message', 2000, () =>
    run({ type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } }),
  );
  for (const digits of TIMER_SHOWS) await step(`${digits} timer`, 2500, await makeTimer(digits, 120_000));

  await nothingNew();
});

/** So many in a test, which is then over in three minutes. */
const EACH = 6;
/** The last ten seconds, each at its own size, and what leads to them. */
const LAST_MS = 12_000;
for (let i = 0; i < TIMER_SHOWS.length; i += EACH) {
  const shows = TIMER_SHOWS.slice(i, i + EACH);
  test(`nor in a timer's last seconds and at its end: ${shows.join(', ')}`, async () => {
    test.setTimeout(300_000);
    const { win, hall, step, makeTimer } = await traced();
    const cdp = await hall.context().newCDPSession(hall);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await expect.soft.poll(() => madeAll(win), { timeout: 120_000 }).toBe(1);
    for (const digits of shows) {
      await step(`${digits}, its last seconds`, LAST_MS - 1000, await makeTimer(digits, LAST_MS));
      await step(`${digits}, its end`, 1000 + 4000);
    }
    await nothingNew();
  });
}

test('none of it is drawn while something is live, nor while somebody is at work in the window', async () => {
  test.setTimeout(300_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }));
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  const slides = await makeSlides(win, 'Placeholder slides', [{ words: 'Placeholder line' }], {
    kind: 'dissolve',
    durationMs: 900,
  });
  await liveWarmUpOver(win);
  await expect(win.locator('[data-warm-up]')).toHaveCount(0);
  // Each one ends as a picture of its canvas: here it comes slowly, as on a computer that has made none of them yet.
  await win.evaluate(() => {
    const g = globalThis as { drawn?: number; again?: () => void };
    const make = createImageBitmap.bind(globalThis);
    g.drawn = 0;
    globalThis.createImageBitmap = (from: ImageBitmapSource) => {
      g.drawn = (g.drawn ?? 0) + 1;
      // eslint-disable-next-line no-restricted-syntax -- not the test's wait: each drawing itself takes this long here
      return new Promise((resolve) => setTimeout(resolve, 150)).then(() => make(from));
    };
  });
  const drawn = () => win.evaluate(() => (globalThis as { drawn?: number }).drawn ?? 0);
  await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(3);
  expect(await madeAll(win), 'some are left').toBe(0);

  await goLive(win, slides, 0);
  await letTimePass(win, 300, 'the one on its way as the slide went up');
  const live = await drawn();
  await letTimePass(win, 4000, 'a slide is up');
  expect(await drawn()).toBe(live);

  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
  await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(live);
  expect(await madeAll(win), 'some are left').toBe(0);
  // A press each half second.
  const at = [];
  for (let i = 0; i < 6; i++) {
    await win.keyboard.press('Shift');
    await letTimePass(win, 500, 'the next press');
    at.push(await drawn());
  }
  expect(new Set(at.slice(1)).size, String(at)).toBe(1);
  await expect.poll(() => madeAll(win), { timeout: 120_000 }).toBe(1);
});
