import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
} from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * alpha.33: a start on a computer with a slow graphics chip, a screen and a wallpaper chosen, in the order a start has.
 * The hall and LIVE show the wallpaper from their first frame, whatever is left to warm up; the warm-up comes only once
 * the window is open and nobody presses, stops at a press or a change of the show, goes on later, and is never seen.
 *
 * How slow, really: Chromium started without its graphics chip draws all of it on the processor, and is told that it has
 * one, so that everything warms up all the same (the whole warm-up was 6.3 to 7.5 s for the hall then, on an M5; the
 * older iMac's 4.4 to 5.8). A larger scale (3) made the same Mac's no more than half as slow again. `chip`: as this
 * computer is. The figures are said in a WARMUP-FIGURES line, for alpha.32 against this.
 */
const SCREENS = {
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
};
const SLOW = ['--disable-gpu'];
const LIVE = '[data-testid="live-preview"]';

type Watched = typeof globalThis & { a33Frames?: { t: number; gap: number }[]; a33Live?: number };

/** A data folder with a hall screen and a wallpaper, everything closed. */
async function furnished(args: string[]): Promise<string> {
  const { app, userData } = await launchApp(SCREENS, undefined, {}, args);
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = await makeTestImage(
    win,
    join(mkdtempSync(join(tmpdir(), 'a33-warm-')), 'Placeholder wall.png'),
    {
      color: '#1e3a8a',
      width: 1920,
      height: 1080,
    },
  );
  const ids = await importAndGetIds(win, [file]);
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.wallpapers.add([id], null);
    if (!added.ok) throw new Error(added.message);
    const chosen = await d.wallpapers.choose(added.ids[0] ?? null);
    if (!chosen.ok) throw new Error(chosen.message);
  }, ids[0] ?? '');
  await setUpScreen(win, 'Main Hall', 0);
  await outputPage(app);
  await app.close();
  return userData;
}

/** When LIVE first had the wallpaper in it (this computer's clock), looked for at every frame from the window's first. */
const watchLive = (win: Page) =>
  win.evaluate((live) => {
    const look = () => {
      const picture = document.querySelector<HTMLImageElement>(`${live} [data-testid="scene"] img`);
      if (picture?.complete && picture.naturalWidth > 0) (globalThis as Watched).a33Live = Date.now();
      else requestAnimationFrame(look);
    };
    look();
  }, LIVE);

/** Every gap between this page's frames from now on. */
const watchFrames = (page: Page) =>
  page.evaluate(() => {
    const seen: { t: number; gap: number }[] = [];
    (globalThis as Watched).a33Frames = seen;
    let last = performance.now();
    const look = () => {
      const t = performance.now();
      seen.push({ t: Date.now(), gap: t - last });
      last = t;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const longest = (page: Page) =>
  page.evaluate(() =>
    Math.round(Math.max(0, ...((globalThis as Watched).a33Frames ?? []).map((f) => f.gap))),
  );

/** When each lot of a page's warm-up was drawn, and its other marks (this computer's clock). */
const marksOf = (page: Page, what: 'live' | 'output') =>
  page.evaluate(
    (what) =>
      performance
        .getEntriesByType('mark')
        .filter(
          (m) => m.name.startsWith(`drashti-warm-up:${what}`) || m.name === `drashti-warmed-lot:${what}`,
        )
        .map((m) => ({
          name: m.name.replace('drashti-warm-up:', '').replace(/^drashti-warmed-lot:(.+)$/u, '$1-lot'),
          at: performance.timeOrigin + m.startTime,
          lot: (m as PerformanceMark).detail as { scenes: number; ms: number } | null,
        })),
    what,
  );
/** What the lots of a warm-up cost: how many, their scenes, and the dearest frame of each (ms), in short. */
function costOf(marks: Awaited<ReturnType<typeof marksOf>>) {
  const lots = marks.flatMap((m) => (m.lot ? [m.lot] : []));
  const ms = lots.map((l) => l.ms).sort((a, b) => a - b);
  const from = marks[0]?.at ?? 0;
  return {
    lots: lots.length,
    scenes: lots.reduce((all, l) => all + l.scenes, 0),
    middleMs: ms[Math.floor(ms.length / 2)],
    dearestMs: ms.at(-1),
    tookMs: Math.round((marks.at(-1)?.at ?? 0) - from),
  };
}

/** The start's own word of a moment (ms from its beginning), and that beginning by this computer's clock. */
function said(userData: string, line: RegExp): { ms: number; from: number } | null {
  const found = logLines(userData).findLast((l) => line.test(l));
  const ms = Number(line.exec(found ?? '')?.[1] ?? Number.NaN);
  return found && Number.isFinite(ms) ? { ms, from: Date.parse(found.split(' ')[0] ?? '') - ms } : null;
}
const HALL = /first painted revision \d+ at (\d+) ms/u;
const WINDOW = /operator window drawn at (\d+) ms/u;

/** Both warm-ups over; how far each has come, where one is not in time. */
async function warmOver(win: Page, out: Page, timeout: number): Promise<void> {
  try {
    await Promise.all([
      expect(out.getByTestId('output-root')).toHaveAttribute('data-warm-up', 'done', { timeout }),
      expect(win.locator(`${LIVE} [data-warm-up]`)).toHaveCount(0, { timeout }),
    ]);
  } catch (error) {
    const steps = await win
      .locator(`${LIVE} [data-warm-up]`)
      .evaluateAll((all) => all.map((el) => el.outerHTML.slice(0, 160)));
    console.log(
      `WARMUP-NOT-OVER ${JSON.stringify({ hall: costOf(await marksOf(out, 'output')), live: costOf(await marksOf(win, 'live')), steps })}`,
    );
    throw error;
  }
}

/** The first ten seconds of somebody in a hurry: Next, Simple and Pro, the tools. */
async function hurry(app: ElectronApplication, win: Page): Promise<number> {
  const until = Date.now() + 10_000;
  const mode = (to: 'pro' | 'simple') =>
    win.evaluate((to) => (globalThis as PageGlobals).drashti.app.setMode(to), to);
  let pressed = 0;
  while (Date.now() < until) {
    await win.keyboard.press('ArrowRight');
    await letTimePass(win, 300, 'as a person presses');
    await mode('simple');
    await letTimePass(win, 500, 'the page turns');
    await win.keyboard.press('ArrowRight');
    await mode('pro');
    await letTimePass(win, 500, 'and back');
    const tool = win.getByTestId('tool-rail-timers');
    if (await tool.isVisible()) await tool.click();
    await letTimePass(win, 300, 'a tool opens');
    if (await tool.isVisible()) await tool.click();
    pressed += 1;
  }
  expect(app.windows().length).toBeGreaterThan(1);
  return pressed;
}

for (const { how, args, opening } of [
  { how: 'slow', args: SLOW, opening: '0' },
  { how: 'chip', args: [], opening: '0' },
  { how: 'chip', args: [], opening: '1' },
])
  test(`a ${how} start, the opening ${opening === '1' ? 'on' : 'off'}: the hall and LIVE show the wallpaper at once, and nothing warms up while somebody presses`, async () => {
    test.setTimeout(240_000);
    const userData = await furnished([...args]);
    const { app } = await relaunchApp(userData, { ...SCREENS, DRASHTI_TEST_OPENING: opening }, {}, [...args]);
    try {
      const win = await operatorPage(app);
      await watchLive(win);
      const out = await outputPage(app);
      await expect.poll(() => said(userData, HALL) !== null, { timeout: 60_000 }).toBe(true);
      await expect
        .poll(() => win.evaluate(() => (globalThis as Watched).a33Live ?? 0), { timeout: 60_000 })
        .toBeGreaterThan(0);
      await expect(win.getByTestId('opening-start')).toHaveCount(0, { timeout: 60_000 });
      await operatorReady(win);
      await Promise.all([watchFrames(win), watchFrames(out)]);
      const from = Date.now();
      const rounds = await hurry(app, win);
      const until = Date.now();
      const hall = said(userData, HALL);
      const window = said(userData, WINDOW);
      const live = (await win.evaluate(() => (globalThis as Watched).a33Live)) ?? Number.NaN;
      const lots = [...(await marksOf(out, 'output')), ...(await marksOf(win, 'live'))].filter(
        (m) => m.at > from && m.at < until && /-(lot|slice|turn)$/u.test(m.name),
      );
      const figures = {
        how,
        opening,
        hallMs: hall?.ms,
        windowMs: window?.ms,
        liveMs: Math.round(live - (window?.from ?? 0)),
        gapWindow: await longest(win),
        gapHall: await longest(out),
        rounds,
        lotsMeanwhile: lots.length,
      };
      console.log(`WARMUP-FIGURES ${JSON.stringify(figures)}`);
      const drawn = window?.ms ?? Number.NaN;
      expect(figures.hallMs, 'the hall’s first picture, with or before the window').toBeLessThan(
        drawn + 1500,
      );
      expect(figures.liveMs, 'the wallpaper in LIVE').toBeLessThan(drawn + 1500);
      expect(lots, 'drawn unseen while somebody pressed').toEqual([]);
      // Then nobody presses: it goes to its end by itself, whole.
      await warmOver(win, out, 150_000);
      const over = [...(await marksOf(out, 'output')), ...(await marksOf(win, 'live'))];
      console.log(
        `WARMUP-OVER ${JSON.stringify({ how, opening, hall: costOf(await marksOf(out, 'output')), live: costOf(await marksOf(win, 'live')), endedAfterMs: Math.round(Math.max(...over.map((m) => m.at)) - until) })}`,
      );
      expect(over.map((m) => m.name)).toEqual(expect.arrayContaining(['output-end', 'live-end']));
      expect(over.filter((m) => /-(cap|cut|error|unseen)$/u.test(m.name))).toEqual([]);
    } finally {
      await app.close();
    }
  });

/**
 * Pictures of a page's show, taken by Main for as long as its warm-up lasts, each held against the one at rest after it,
 * pixel by pixel. `over`: said by the page once its warm-up is over; `drawing`: while something of it is drawn.
 */
async function unlikeAtRest(
  app: ElectronApplication,
  page: Page,
  { over, drawing, box }: { over: string; drawing: string; box: Electron.Rectangle | null },
) {
  const window = await app.browserWindow(page);
  return window.evaluate(
    async (window: Electron.BrowserWindow, { over, drawing, box }) => {
      const contents = window.webContents;
      const wait = (ms: number) =>
        new Promise((resolve) => {
          // eslint-disable-next-line no-restricted-syntax -- paces the pictures Main takes of the page
          setTimeout(resolve, ms);
        });
      const look = async () => {
        const image = await (box ? contents.capturePage(box) : contents.capturePage());
        const { width, height } = image.getSize();
        const pixels = image.toBitmap();
        // How many of the picture's own pixels go across: its size is by the window's.
        return { pixels, across: Math.round(width * Math.sqrt(pixels.length / 4 / (width * height))) };
      };
      const taken: Awaited<ReturnType<typeof look>>[] = [];
      let ended = false;
      for (const until = Date.now() + 100_000; !ended && Date.now() < until;) {
        const [is, drawn] = (await contents.executeJavaScript(`[${over}, ${drawing}]`)) as [boolean, boolean];
        ended = is;
        // 200 of them are enough, and as many as the memory of a test should hold.
        if (!ended && drawn && taken.length < 200) taken.push(await look());
        await wait(60);
      }
      await wait(500);
      const rest = await look();
      type Differs = Partial<Record<'left' | 'top' | 'right' | 'bottom' | 'most', number>> & {
        n: number;
        size?: true;
      };
      const wrong = taken.flatMap(({ pixels, across }, n): Differs[] => {
        if (pixels.length !== rest.pixels.length) return [{ n, size: true }];
        let [left, top, right, bottom, most] = [Infinity, Infinity, -1, -1, 0];
        for (let i = 0; i < pixels.length; i += 1) {
          const by = i % 4 === 3 ? 0 : Math.abs((pixels[i] ?? 0) - (rest.pixels[i] ?? 0));
          if (by <= 1) continue;
          const [x, y] = [(i >> 2) % across, Math.floor((i >> 2) / across)];
          [left, right] = [Math.min(left, x), Math.max(right, x)];
          [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
          most = Math.max(most, by);
        }
        return right < 0 ? [] : [{ n, left, top, right, bottom, most }];
      });
      const colours = new Set<number>();
      for (let i = 0; i + 3 < rest.pixels.length; i += 4 * 97) colours.add(rest.pixels.readUInt32LE(i));
      return {
        ended,
        pictures: taken.length,
        wrong: wrong.length,
        first: wrong.slice(0, 4),
        size: [rest.across, rest.pixels.length / 4 / rest.across],
        black: colours.size === 1 && (rest.pixels.readUInt32LE(0) & 0xffffff) === 0,
      };
    },
    { over, drawing, box },
  );
}

for (const where of ['hall', 'LIVE'] as const)
  test(`what warms up beside the show is never seen: every picture of ${where === 'hall' ? 'the hall' : 'LIVE'} meanwhile is the one at rest`, async () => {
    test.setTimeout(180_000);
    const userData = await furnished([]);
    const { app } = await relaunchApp(userData, SCREENS);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const out = await outputPage(app);
      const seen =
        where === 'hall'
          ? await unlikeAtRest(app, out, {
              over: `document.querySelector('[data-testid="output-root"]').dataset.warmUp === 'done'`,
              drawing: `document.querySelector('[data-testid="scene"]').style.opacity !== ''`,
              box: null,
            })
          : await unlikeAtRest(app, win, {
              over: `!document.querySelector('${LIVE} [data-warm-up]')`,
              drawing: `!!document.querySelector('${LIVE} [data-warm-up]:not([hidden])')`,
              // The picture alone, clear of its frame and its rounded corners.
              box: await win.locator(LIVE).evaluate((el) => {
                const { left, top, width, height } = el.getBoundingClientRect();
                return {
                  x: Math.ceil(left) + 12,
                  y: Math.ceil(top) + 12,
                  width: Math.floor(width) - 24,
                  height: Math.floor(height) - 24,
                };
              }),
            });
      console.log(`WARMUP-SEEN ${where} ${JSON.stringify(seen)}`);
      expect(seen.ended, 'its warm-up came to its end').toBe(true);
      expect(seen.black, 'the show at rest is the wallpaper').toBe(false);
      expect(seen.pictures, 'pictures taken while it was in').toBeGreaterThan(5);
      expect(seen.wrong, 'pictures unlike the one at rest').toBe(0);
    } finally {
      await app.close();
    }
  });

test('a slide put up as the hall warms up goes up at once, and the warm-up goes on once it stands still', async () => {
  test.setTimeout(180_000);
  const userData = await furnished([]);
  const { app } = await relaunchApp(userData, SCREENS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const out = await outputPage(app);
    const id = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder slides',
        'Placeholder one\n\nPlaceholder two',
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    const lots = async () => (await marksOf(out, 'output')).filter((m) => m.name === 'output-lot');
    await expect
      .poll(async () => (await lots()).length, { timeout: 60_000, intervals: [20] })
      .toBeGreaterThan(2);
    const put = await win.evaluate(async (presentationId) => {
      const at = Date.now();
      const went = await (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId,
        slideIndex: 0,
      });
      return { at, ok: went.ok };
    }, id);
    expect(put.ok).toBe(true);
    await expect(out.locator('[data-testid="scene"]')).toContainText('Placeholder one');
    const shown = await out.evaluate(
      (at) =>
        (
          (window as unknown as { drashtiPaintLog?: { sentAt: number; paintedAt: number }[] })
            .drashtiPaintLog ?? []
        )
          .filter((p) => p.sentAt >= at)
          .map((p) => p.paintedAt - p.sentAt),
      put.at,
    );
    console.log(`WARMUP-PRESS ${JSON.stringify(shown.map(Math.round))}`);
    expect(shown[0], 'the slide’s frame after the press').toBeLessThan(150);
    // None for the three seconds after a change of the show; then to its end, whole, under the slide.
    await letTimePass(win, 2500, 'the show has just changed');
    const after = (await lots()).filter((m) => m.at > put.at + 200 && m.at < put.at + 2500);
    expect(after, 'drawn just after the change').toEqual([]);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-warm-up', 'done', { timeout: 90_000 });
    expect((await marksOf(out, 'output')).at(-1)?.name).toBe('output-end');
    await expect(out.locator('[data-testid="scene"]')).toContainText('Placeholder one');
  } finally {
    await app.close();
  }
});

test('a hall screen opened while LIVE warms up warms up first, and neither does between two presses', async () => {
  test.setTimeout(240_000);
  // A window with no screen of its own yet: LIVE's begins alone.
  const { app } = await launchApp(SCREENS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const lots = async () => (await marksOf(win, 'live')).filter((m) => m.name === 'live-lot');
    await expect.poll(async () => (await lots()).length, { timeout: 60_000 }).toBeGreaterThan(0);
    await setUpScreen(win, 'Main Hall', 0);
    const out = await outputPage(app);
    const hallLots = async () => (await marksOf(out, 'output')).filter((m) => m.name === 'output-lot');
    await expect.poll(async () => (await hallLots()).length, { timeout: 60_000 }).toBeGreaterThan(1);
    // Pro and Simple, there and back, at a person's pace.
    const from = Date.now();
    for (const [to, after] of [
      ['simple', 3000],
      ['pro', 4000],
      ['simple', 2000],
      ['pro', 3000],
    ] as const) {
      const key = to === 'simple' ? 'simple-mode-switch' : 'simple-leave';
      await win.getByTestId(key).dblclick();
      await letTimePass(win, after, 'as a person looks');
    }
    const until = Date.now();
    await warmOver(win, out, 150_000);
    const hall = await marksOf(out, 'output');
    const begins = hall.find((m) => m.name === 'output')?.at ?? Number.NaN;
    const ends = hall.find((m) => m.name === 'output-end')?.at ?? Number.NaN;
    const live = await lots();
    console.log(
      `WARMUP-TURNS ${JSON.stringify({ hall: costOf(hall), live: costOf(live), hallMs: Math.round(ends - begins) })}`,
    );
    // One that was in as the hall's began is drawn to its end.
    const beside = live.filter((m) => m.at > begins && m.at < ends);
    expect(beside.length, 'LIVE’s drawn beside the hall’s').toBeLessThanOrEqual(1);
    expect(live.filter((m) => m.at > ends).length, 'LIVE’s goes on after it').toBeGreaterThan(0);
    // The one in at the first press may still say so.
    const between = [...hall, ...live].filter((m) => m.at > from + 1000 && m.at < until);
    expect(between, 'drawn between two presses').toEqual([]);
  } finally {
    await app.close();
  }
});

test('after the hall has warmed up, what LIVE’s makes for the first time', async () => {
  test.setTimeout(200_000);
  const userData = await furnished([]);
  const { app } = await relaunchApp(userData, SCREENS);
  try {
    await app.evaluate(async ({ contentTracing }) => {
      await contentTracing.startRecording({
        included_categories: ['disabled-by-default-skia.shaders', 'blink.user_timing'],
        excluded_categories: ['*'],
        recording_mode: 'record-until-full',
        trace_buffer_size_in_kb: 200 * 1024,
      });
    });
    const win = await operatorPage(app);
    await operatorReady(win);
    await warmOver(win, await outputPage(app), 120_000);
    const file = join(mkdtempSync(join(tmpdir(), 'a33-trace-')), 'start.json');
    await app.evaluate(async ({ contentTracing }, path) => {
      await contentTracing.stopRecording(path);
    }, file);
    const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
      traceEvents: { name?: string; ph?: string; ts: number; dur?: number; args?: { desc?: string } }[];
    };
    const at = (name: string) => traceEvents.find((e) => e.name === name)?.ts ?? Number.NaN;
    const made = traceEvents.filter((e) => e.ph === 'X' && e.name === 'createGraphicsPipeline');
    const between = (from: number, to: number) => {
      const some = made.filter((e) => e.ts >= from && e.ts < to);
      return { n: some.length, ms: Math.round(some.reduce((ms, e) => ms + (e.dur ?? 0) / 1000, 0)) };
    };
    const lastLot = traceEvents.findLast((e) => e.name === 'drashti-warm-up:live-lot')?.ts ?? Number.NaN;
    const [hall, live, end] = [
      at('drashti-warm-up:output'),
      at('drashti-warm-up:live'),
      at('drashti-warm-up:live-end'),
    ];
    console.log(
      `WARMUP-MADE ${JSON.stringify({
        before: between(0, hall),
        hall: between(hall, at('drashti-warm-up:output-end')),
        live: between(live, end),
        lots: between(live, lastLot),
      })}`,
    );
    for (const e of made.filter((e) => e.ts >= live && e.ts < end).slice(0, 60))
      console.log(`WARMUP-LIVE-MADE ${e.args?.desc ?? ''}`.slice(0, 260));
  } finally {
    await app.close();
  }
});
