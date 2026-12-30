import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  appendFileSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  lowerThirdDesign30,
  lowerThirdFrame30,
} from '../../../src/shared/lower-thirds/lifecycle/lower-third-clock';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
  type TimerShow,
} from '../../../src/shared/messages-and-timers/timer-look';
import { TRANSITION_KINDS } from '../../../src/shared/slides/transition-registry';
import designs from '../every-colour/a31-lower-thirds.json';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type OutputGlobals,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { instanceLines } from '../helpers/log-lines';
import { oldComputer, type OldComputer } from '../helpers/old-computer';
import { engineState, holdClock, makeSlides, setTransition } from '../helpers/shows/placeholder-slides';
import { decodePng } from '../helpers/seeing/png-decode';
import { lastStartPhases } from '../helpers/shows/recovery-figure';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * alpha.31's hard tests: the show on the oldest computer in the mandir (old-computer.ts, A31_PC). The hall is 1920 x 1080,
 * the slides are photos with words, Next is pressed by a real mouse, and each press is followed to the frame of every
 * screen that shows it.
 *   start    Drashti opened on a large library (A31_LAG_DATA, worklag's), a hall and the stage set, build against
 *            build in turns: cold (Chromium's caches gone, as after an update) and warm. The Library's button is pressed
 *            the moment it is there, as by a hurried volunteer: `usable` is when its first song is seen
 *   changes  each moving slide change played once, then Next pressed four times through it, 120 ms apart
 *   fade     without a graphics chip: a Fade is the same picture drawn as two pictures laid over each other, each painted
 *            once, as painted whole at every frame; and it is not painted again while it goes
 *   timers   each animated timer full screen over the slides while Next is pressed: in its minutes, its last ten seconds
 *            and its end
 *   ahead    timers with an animation waiting in the library, whose pictures the hall makes while it stands still: Next
 *            pressed just then
 *   up       such a timer put up over a slide, in the hall and in LIVE, and Next pressed at once: with its pictures made,
 *            and just made in the library, before they are (A31_SLOW_PICTURES: the hall as it stands then, a picture)
 *   first    a timer made and put up at once, looked at in every frame of the hall: its time is there from the first
 *            one on, its animation comes in over it, and nothing stands still meanwhile (A31_SLOW_PICTURES: the hall
 *            0.3, 1 and 3 s after its first frame, or as A31_SLOW_AT says; how long it stood still is not judged then)
 *   over     lower thirds over a playing video: each coming and going by itself, then with Next pressed as it comes,
 *            stands and goes, through slides of words alone (the video plays on behind them)
 *   crowd    two audience screens, the stage and the stream's page at once: Next over photos, then with a video behind
 *            them; then Next, Back and Black-out with the video, a lower third and an animated timer in a corner all up
 * For each: `answer` the press to the operator window's next painted frame; `sent` to the change leaving Main; `hall` to
 * the hall's painted frame (all ms, the worst); `wake` the first frame of pages that stood still, before any press; `gap` the longest wait between two frames of the hall, `fps` how many it
 * had a second. Placeholder content only. Opt-in, with tests/settings/strict.playwright.config.ts:
 *   A31_PC=cdp4,nochip,auto        the computer (old-computer.ts)
 *   A31_SLOW_ONLY=volcano|iris     those alone, by name
 *   A31_SLOW_OUT=/file.jsonl       a line for each
 *   A31_SLOW_BUILDS=a30=/dir,new=/dir, A31_SLOW_ROUNDS=3   the starts' builds, and how often each
 *   A31_SLOW_JUDGE=0               figures only, nothing judged
 *   A31_SLOW_TRACE=/dir            Chromium's own trace of each, there (slower: never with the figures)
 *   A31_SLOW_TRACE_CATS=*          its categories
 *   A31_SLOW_CSS='…'               a style tried on every screen, before it is built
 *   DRASHTI_E2E_APP_DIR=/dir       the build measured (its name in A31_SLOW_BUILD)
 */

const only = new RegExp(process.env['A31_SLOW_ONLY'] ?? '.', 'u');
const out = process.env['A31_SLOW_OUT'] ?? join(process.cwd(), 'test-results', 'a31-hard-slow.jsonl');
const build = process.env['A31_SLOW_BUILD'] ?? 'this';
const traces = process.env['A31_SLOW_TRACE'];
const TRACED = process.env['A31_SLOW_TRACE_CATS']?.split(',') ?? [
  'toplevel',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-v8.cpu_profiler',
  'blink.user_timing',
];
const judged = process.env['A31_SLOW_JUDGE'] !== '0';

let pc: OldComputer;
let app: ElectronApplication;
let win: Page;
let halls: Page[] = [];
let dir = '';
const hall = (): Page => {
  const [first] = halls;
  if (!first) throw new Error('no hall is up');
  return first;
};

/** The most a press may take on a computer this many times slower than this Mac (ms). */
const LIMIT = {
  /** The product's own bound on a live command (source-preparation-responsiveness.spec.ts), to the hall's frame. */
  hall: () => (pc.times > 4 ? 400 : 250),
  answer: () => (pc.times > 4 ? 200 : 120),
};

test.beforeEach(() => {
  test.setTimeout(3_600_000);
  pc = oldComputer();
  dir = mkdtempSync(join(tmpdir(), 'drashti-a31-slow-'));
  mkdirSync(dirname(out), { recursive: true });
});
test.afterEach(async () => {
  // Let go first: a Drashti held still cannot quit.
  await pc.end();
  // One that skipped itself started none: the one before it is closed already.
  if (test.info().status !== 'skipped') await app.close();
});

/** Drashti with these screens, the hall 1920 x 1080 whatever this Mac's display is. */
async function start(screens: readonly string[], env: Record<string, string> = {}): Promise<void> {
  ({ app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_EXTRA_DISPLAYS: String(screens.length),
      DRASHTI_TEST_NO_TEST_SLIDES: '1',
      // As an installed one starts.
      DRASHTI_TEST_MOTION_AT_START: '',
      ...pc.env,
      ...env,
    },
    undefined,
    {},
    pc.args,
  ));
  win = await operatorPage(app);
  await operatorReady(win);
  for (const [i, name] of screens.entries()) await setUpScreen(win, name, i + 1);
  if (screens.includes('Stage'))
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const stage = (await d.screens.get()).groups.find((g) => g.name === 'Stage');
      const set = await d.screens.setGroupRole(stage?.id ?? '', 'stage');
      if (!set.ok) throw new Error(set.message);
    });
  await expect.poll(() => outputPages(app).length, { timeout: 30_000 }).toBe(screens.length);
  halls = outputPages(app);
  for (const hall of halls) {
    await outputReady(hall);
    const tried = process.env['A31_SLOW_CSS'];
    if (tried !== undefined) await hall.addStyleTag({ content: tried });
    const cdp = await hall.context().newCDPSession(hall);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }
}

/**
 * A photo as a camera saves one: a JPEG, which nothing can be seen through; or (`png`) the same as a PNG with an alpha
 * channel, which the app cannot know to be whole.
 */
async function photo(i: number, rgb: string, kind: 'jpeg' | 'png' = 'jpeg'): Promise<string> {
  const data = await win.evaluate(
    ({ rgb, kind }) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      for (const [fill, x, y, w, h] of [
        [`rgb(${rgb})`, 0, 0, 1920, 1080],
        ['rgb(200,162,74)', 192, 108, 960, 648],
        ['rgb(107,74,43)', 960, 324, 768, 648],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      return canvas.toDataURL(`image/${kind}`, 0.95).split(',')[1] ?? '';
    },
    { rgb, kind },
  );
  const file = join(dir, `Placeholder photo ${String(i)}.${kind === 'jpeg' ? 'jpg' : 'png'}`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  return file;
}

/**
 * A deck of photos with three lines of words on each, open in the operator window; its id. `of`: which photo a slide has
 * (0 to 2; 3 is a PNG with an alpha channel), or null for words alone; `behind`: the photo it puts up as the background.
 */
async function deck(
  slides = 12,
  of: (i: number) => number | null = (i) => i % 3,
  background: (i: number) => string | null = () => null,
  behind: (i: number) => number | null = () => null,
): Promise<string> {
  const photos: string[] = [];
  for (const [i, rgb] of ['124,45,18', '30,58,138', '20,83,45'].entries()) photos.push(await photo(i, rgb));
  photos.push(await photo(3, '88,28,135', 'png'));
  const pictures = await importAndGetIds(win, photos);
  const id = await makeSlides(
    win,
    'Placeholder old deck',
    Array.from({ length: slides }, (_, i) => ({
      picture: pictures[of(i) ?? -1],
      background: background(i),
      backgroundCue: pictures[behind(i) ?? -1],
      words: `Placeholder line one ${String(i + 1)}\nનમૂના પંક્તિ ${String(i + 1)}\nनमूना पंक्ति ${String(i + 1)}`,
      wordsColor: '#ffffff',
    })),
    { kind: 'dissolve', durationMs: 500 },
  );
  await win.evaluate(async (id) => {
    const d = (globalThis as PageGlobals).drashti;
    const list = await d.playlists.create('Placeholder old list', null, false);
    if (!list.ok) throw new Error(list.message);
    const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
      { kind: 'presentation', presentationId: id },
    ]);
    if (!added.ok) throw new Error(added.message);
  }, id);
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder old list' }).click();
  await expect(win.getByTestId('slide-thumb')).toHaveCount(slides);
  await win.getByTestId('slide-thumb').first().click();
  await expect(hall().locator('[data-layer="slide"]')).not.toHaveCount(0);
  return id;
}

/** A photo made brighter, larger and paler, as the Picture editor keeps it. */
async function edit(picture: object | null | undefined): Promise<void> {
  if (!picture || !('mediaId' in picture) || typeof picture.mediaId !== 'string')
    throw new Error('there is no photo to edit');
  const kept = await win.evaluate(
    ({ id, look }) => (globalThis as PageGlobals).drashti.media.setLook(id, look),
    {
      id: picture.mediaId,
      look: { zoom: 1.4, x: 0.1, y: 0, brightness: 0.25, contrast: 0, colour: -0.5, sharpness: 0 },
    },
  );
  expect(kept).toMatchObject({ ok: true });
}

// ---- what is watched ----------------------------------------------------------------------------------------------

interface Change {
  from: number;
  to: number;
  kind: string;
  ms: number;
}
interface Seen {
  /** When each press came, and when the window's next frame after it was painted (ms, the computer's clock). */
  presses: { at: number; painted: number }[];
  frames: number[];
  changes: Change[];
  tasks: { at: number; ms: number }[];
  dropped: number;
}
interface Watched {
  a31Seen?: Seen;
  a31Stop?: () => void;
}

/** From now on, in a page: its frames, its long tasks, a mouse's presses, and each change of a slide it draws. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as Watched;
    g.a31Stop?.();
    const clock = (t: number) => performance.timeOrigin + t;
    const seen: Seen = { presses: [], frames: [], changes: [], tasks: [], dropped: 0 };
    g.a31Seen = seen;
    let on = true;
    let change: Change | null = null;
    const videos = () =>
      [...document.querySelectorAll('video')].reduce(
        (sum, v) => sum + v.getVideoPlaybackQuality().droppedVideoFrames,
        0,
      );
    const before = videos();
    const frame = (at: number) => {
      if (!on) return;
      seen.frames.push(clock(at));
      const fading = document.querySelector<HTMLElement>('[data-layer="slide"][data-fading="true"]');
      if (fading && !change) {
        change = {
          from: clock(at),
          to: NaN,
          kind: fading.dataset['transition'] ?? '',
          ms: Number(fading.dataset['transitionMs']),
        };
        seen.changes.push(change);
      } else if (!fading && change) {
        change.to = clock(at);
        change = null;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const press = (e: Event) => {
      if (!e.isTrusted) return;
      const one = { at: clock(e.timeStamp), painted: NaN };
      seen.presses.push(one);
      requestAnimationFrame(() => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          one.painted = clock(performance.now());
        };
        port2.postMessage(null);
      });
    };
    window.addEventListener('pointerdown', press, true);
    const tasks = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) seen.tasks.push({ at: clock(e.startTime), ms: e.duration });
    });
    tasks.observe({ type: 'longtask' });
    g.a31Stop = () => {
      on = false;
      seen.dropped = videos() - before;
      window.removeEventListener('pointerdown', press, true);
      tasks.disconnect();
    };
  });
const watched = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as Watched;
    g.a31Stop?.();
    if (!g.a31Seen) throw new Error('nothing was watched');
    return g.a31Seen;
  });

const worst = (xs: readonly number[]) => Math.round(xs.length === 0 ? NaN : Math.max(...xs));
const gapsOf = (frames: readonly number[]) => frames.slice(1).map((at, i) => at - (frames[i] ?? at));

/** A button of the show pressed so many times by a real mouse at its place, `apart` ms between. */
async function press(
  button: 'show-next' | 'show-back' | 'blackout-button',
  times: number,
  apart: number,
): Promise<void> {
  const box = await win.getByTestId(button).first().boundingBox();
  if (!box) throw new Error(`${button} is not there to press`);
  for (let i = 0; i < times; i++) {
    await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await letTimePass(win, apart, 'between two presses');
  }
}
const next = (times: number, apart: number) => press('show-next', times, apart);

interface Figures {
  answer: number;
  sent: number;
  hall: number;
  gap: number;
  wake: number;
  fps: number;
  /** When each press came (the computer's clock). */
  pressed: number[];
  [name: string]: unknown;
}

/** What went on, watched in the window and on every screen; the worst press's figures, and a line written. */
async function measured(
  name: string,
  run: () => Promise<void>,
  more: () => object = () => ({}),
): Promise<Figures> {
  const logged = await Promise.all(
    halls.map((h) => h.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog?.length ?? 0)),
  );
  // How long a page that stood still takes to draw again (macOS starts its display's clock anew): told by itself, or it
  // would be laid on the first press.
  const wake = Math.max(
    ...(await Promise.all(
      [win, ...halls].map(async (page) => {
        await watch(page);
        return page.evaluate(
          () =>
            new Promise<number>((done) => {
              const from = performance.now();
              requestAnimationFrame(() => {
                const woke = performance.now() - from;
                requestAnimationFrame(() => {
                  done(woke);
                });
              });
            }),
        );
      }),
    )),
  );
  if (traces !== undefined)
    await app.evaluate(async ({ contentTracing }, categories) => {
      await contentTracing.startRecording({ included_categories: categories, excluded_categories: ['*'] });
    }, TRACED);
  await run();
  if (traces !== undefined) {
    mkdirSync(traces, { recursive: true });
    await app.evaluate(
      ({ contentTracing }, file) => contentTracing.stopRecording(file),
      join(traces, `${name.replace(/[^a-z0-9]+/giu, '-')}.trace.json`),
    );
  }
  const [seen, ...onHalls] = await Promise.all([win, ...halls].map(watched));
  const paints = await Promise.all(
    halls.map((h, i) =>
      h.evaluate((from) => ((globalThis as OutputGlobals).drashtiPaintLog ?? []).slice(from), logged[i] ?? 0),
    ),
  );
  const presses = seen?.presses ?? [];
  // Each press against the first change sent after it, on each screen.
  const steps = presses.map(({ at }) =>
    paints.map((log) => {
      const entry = log.find((e) => e.sentAt >= at - 1);
      return { sent: (entry?.sentAt ?? Infinity) - at, hall: (entry?.wallAt ?? Infinity) - at };
    }),
  );
  const all = steps.flat();
  const first = onHalls[0];
  const frames = first?.frames ?? [];
  const from = presses[0]?.at ?? frames[0] ?? 0;
  const after = frames.filter((at) => at >= from);
  const span = (after.at(-1) ?? from) - from;
  const figures: Figures = {
    answer: worst(presses.map((p) => p.painted - p.at)),
    sent: worst(all.map((s) => s.sent)),
    hall: worst(all.map((s) => s.hall)),
    gap: worst(gapsOf(after)),
    wake: Math.round(wake),
    fps: Math.round((after.length / Math.max(1, span)) * 10_000) / 10,
    hallTask: worst([0, ...onHalls.flatMap((h) => h.tasks.map((t) => t.ms))]),
    winTask: worst([0, ...(seen?.tasks ?? []).map((t) => t.ms)]),
    dropped: worst(onHalls.map((h) => h.dropped)),
    pressed: presses.map((p) => p.at),
    changes: first?.changes.map((c) => ({
      kind: c.kind,
      ms: c.ms,
      first: Math.round(c.from - from),
      took: Math.round(c.to - c.from),
      frames: frames.filter((at) => at >= c.from && at <= c.to).length,
      gap: worst([0, ...gapsOf(frames.filter((at) => at >= c.from && at <= c.to))]),
    })),
    ...more(),
  };
  appendFileSync(
    out,
    `${JSON.stringify({ build, pc: pc.name, name, ...figures, each: steps.map((s) => s.map((x) => Math.round(x.hall))), at: new Date().toISOString() })}\n`,
  );
  const { changes, pressed: _pressed, ...said } = figures;
  console.log(
    `${build} ${pc.name} ${name.padEnd(34)} ${Object.entries(said)
      .map(([k, v]) => `${k} ${String(v)}`)
      .join('  ')}  ${JSON.stringify(changes)}`,
  );
  return figures;
}

/** Judged by the limits, softly: the rest is measured all the same. */
function judge(name: string, f: Figures): void {
  if (!judged) return;
  expect.soft(f.answer, `${name}: the press answers in the window (ms)`).toBeLessThanOrEqual(LIMIT.answer());
  expect.soft(f.hall, `${name}: the press is seen in the hall (ms)`).toBeLessThanOrEqual(LIMIT.hall());
}

/** No change of a slide going on in the first hall, and Next free to press. */
async function settled(): Promise<void> {
  await expect(hall().locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0, {
    timeout: 30_000,
  });
}

// ---- the tests ----------------------------------------------------------------------------------------------------

/** Chromium's own caches in a data folder: gone after an update, and at a first start. */
const CACHES = [
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'GrShaderCache',
  'ShaderCache',
];

test('start: from the icon to a window that answers', async () => {
  const kept = process.env['A31_LAG_DATA'] ?? '';
  expect(existsSync(join(kept, 'ready')), 'A31_LAG_DATA names a library worklag made').toBe(true);
  const builds = (process.env['A31_SLOW_BUILDS'] ?? `${build}=${process.env['DRASHTI_E2E_APP_DIR'] ?? '.'}`)
    .split(',')
    .map((pair) => pair.split('='));
  const rounds = Number(process.env['A31_SLOW_ROUNDS'] ?? '1');
  const folders = new Map<string, string>();
  const env = {
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '2',
    DRASHTI_TEST_NO_TEST_SLIDES: '1',
  };
  for (const [name = '', at = ''] of builds) {
    const folder = mkdtempSync(join(tmpdir(), 'drashti-a31-start-'));
    cpSync(join(kept, 'library'), folder, { recursive: true, mode: constants.COPYFILE_FICLONE });
    rmSync(join(folder, 'access.json'), { force: true });
    folders.set(name, folder);
    process.env['DRASHTI_E2E_APP_DIR'] = at;
    // Once unslowed: what this build does once to a library of an older one is not its start.
    ({ app } = await launchApp(env, folder));
    win = await operatorPage(app);
    await operatorReady(win);
    await letTimePass(win, 5000, 'what the first start does once');
    await app.close();
  }
  let left = rounds * builds.length * 2;
  for (let round = 0; round < rounds; round++)
    for (const [name = '', at = ''] of round % 2 === 0 ? builds : [...builds].reverse())
      for (const kind of ['cold', 'warm'] as const) {
        left -= 1;
        const folder = folders.get(name) ?? '';
        if (kind === 'cold')
          for (const c of CACHES) rmSync(join(folder, c), { recursive: true, force: true });
        process.env['DRASHTI_E2E_APP_DIR'] = at;
        const asked = Date.now();
        pc.begin();
        ({ app } = await launchApp(
          { ...env, DRASHTI_TEST_MOTION_AT_START: '', ...pc.env },
          folder,
          {},
          pc.args,
        ));
        await pc.slow(app);
        const began = await app.evaluate(() => Date.now() - process.uptime() * 1000);
        win = await operatorPage(app);
        await win.getByTestId('library-button').click({ timeout: 120_000 });
        await win
          .getByTestId('library-sheet')
          .getByTestId('presentation-row')
          .first()
          .waitFor({ timeout: 120_000 });
        const usable = await win.evaluate(
          () =>
            new Promise<number>((done) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  done(performance.timeOrigin + performance.now());
                });
              });
            }),
        );
        await expect
          .poll(() => lastStartPhases(folder).some((p) => p.what.includes('first painted revision')), {
            timeout: 120_000,
          })
          .toBe(true);
        const paint = await win.evaluate(() => ({
          origin: performance.timeOrigin,
          first: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
        }));
        const drawn = /operator window drawn at (\d+) ms/u.exec(
          instanceLines(folder).find((l) => l.includes('operator window drawn at')) ?? '',
        )?.[1];
        const phases = lastStartPhases(folder);
        const phase = (what: string) => phases.find((p) => p.what.includes(what))?.ms ?? null;
        const row = {
          build: name,
          pc: pc.name,
          name: `start ${kind}`,
          round,
          process: Math.round(began - asked),
          libraryOpen: phase('library open'),
          picture: Math.round(paint.origin + paint.first - began),
          drawn: Number(drawn ?? NaN),
          usable: Math.round(usable - began),
          hall: phase('first painted revision'),
        };
        appendFileSync(out, `${JSON.stringify(row)}\n`);
        console.log(JSON.stringify(row));
        await letTimePass(win, 3000, 'a volunteer looks before he quits');
        await pc.end();
        // The last one is closed after the test; one left open would slow the next build's start.
        if (left > 0) await app.close();
      }
});

test('changes: every moving slide change plays to its end, and Next is never late behind one', async () => {
  const kinds = TRANSITION_KINDS.filter((k) => k !== 'cut' && k !== 'dissolve' && only.test(k));
  await start(['Main Hall']);
  const id = await deck();
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  console.log(`${String(kinds.length)} slide changes`);
  for (const kind of ['dissolve' as const, ...kinds]) {
    // Two seconds asked, so a change that has a length of its own shows it.
    await setTransition(win, id, { kind, durationMs: 900 });
    // By its picture: the playlist's own first slide, so that Next goes on from it.
    await win.getByTestId('slide-thumb').first().click();
    await letTimePass(win, 1500, 'the first slide stands');
    await settled();
    const one = await measured(`change ${kind}`, async () => {
      await next(1, 1900);
      await settled();
    });
    judge(`change ${kind}`, one);
    const quick = await measured(`change ${kind}, four quick presses`, async () => {
      await next(4, 120);
      await letTimePass(win, 700, 'the last of them drawn');
      await settled();
    });
    judge(`change ${kind}, four quick presses`, quick);
    expect((await engineState(win)).layers.slide?.slideIndex, `${kind}: no press lost`).toBe(5);
  }
});

/** The two slides of a change as they were always drawn (light for light, painted afresh), or laid over each other. */
const drawnAs = (page: Page, way: 'added' | 'over') =>
  page.evaluate(async (way) => {
    for (const root of document.querySelectorAll('[data-layer="slide"][data-fading="true"]')) {
      const coming = root.querySelector<HTMLElement>(':scope > [data-slide-in]');
      const going = root.querySelector<HTMLElement>(':scope > [data-slide-out]');
      if (!coming || !going) throw new Error('no change is going on');
      const added = way === 'added';
      coming.style.setProperty('mix-blend-mode', added ? 'plus-lighter' : 'normal', 'important');
      going.style.setProperty('opacity', added ? String(1 - Number(coming.style.opacity)) : '1', 'important');
      for (const el of [coming, going])
        el.style.setProperty('will-change', added ? 'auto' : 'opacity', 'important');
    }
    for (let i = 0; i < 2; i++)
      await new Promise((done) => {
        requestAnimationFrame(done);
      });
  }, way);

/** How far apart two pictures are: the most any one colour of a pixel differs, and how many differ by more than 2. */
function apart(one: Buffer, two: Buffer): { most: number; many: number } {
  const [a, b] = [decodePng(one), decodePng(two)];
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let [most, many] = [0, 0];
  for (let i = 0; i < a.rgba.length; i++) {
    const d = Math.abs((a.rgba[i] ?? 0) - (b.rgba[i] ?? 0));
    if (d > most) most = d;
    if (d > 2) many++;
  }
  return { most, many };
}

test('fade: without a graphics chip, the same picture, painted once', async () => {
  test.skip(!pc.args.includes('--disable-gpu'), 'A31_PC with nochip');
  await start(['Main Hall'], { DRASHTI_TEST_CLOCK_HOLD: '1' });
  // Photos first, then slides of a colour of their own, as most a PowerPoint deck brings.
  const id = await deck(
    12,
    (i) => (i < 6 ? i % 3 : null),
    (i) => (i < 6 ? null : (['#7c2d12', '#1e3a8a', '#14532d'][i % 3] ?? null)),
  );
  await letTimePass(win, 4000, 'the opening’s own work is done');
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1024, 768],
  ] as const) {
    const cdp = await hall().context().newCDPSession(hall());
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const kind of ['dissolve', 'wipe', 'zoom-dissolve'] as const) {
      await setTransition(win, id, { kind, durationMs: 2000 });
      await win.getByTestId('slide-thumb').first().click();
      await letTimePass(win, 2500, 'the first slide stands');
      await settled();
      await holdClock(app, Date.now());
      await next(1, 100);
      const slide = async () => (await engineState(win)).layers.slide;
      await expect.poll(async () => (await slide())?.slideIndex).toBe(1);
      const shownAt = (await slide())?.shownAt ?? NaN;
      for (const p of [0.15, 0.5, 0.85]) {
        await holdClock(app, shownAt + 2000 * p);
        await expect(hall().locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(1);
        await drawnAs(hall(), 'added');
        const added = await hall().screenshot();
        await drawnAs(hall(), 'over');
        const d = apart(added, await hall().screenshot());
        const said = `${kind} at ${String(p)}, ${String(width)} x ${String(height)}`;
        console.log(`${said}: at most ${String(d.most)} of 255 apart, ${String(d.many)} by more than 2`);
        expect
          .soft(d.most, `${said}: how far a colour is from the picture painted whole`)
          .toBeLessThanOrEqual(2);
      }
      await holdClock(app, null);
      await settled();
    }
  }
  // Going on by itself: nothing of the two slides is painted again between its first frames and its last.
  await setTransition(win, id, { kind: 'dissolve', durationMs: 3000 });
  for (const [what, first] of [
    ['photos', 0],
    ['slides of a colour', 6],
  ] as const) {
    await win.getByTestId('slide-thumb').nth(first).click();
    await letTimePass(win, 3500, 'the first slide stands');
    await settled();
    await next(1, 600);
    await app.evaluate(({ contentTracing }) =>
      contentTracing.startRecording({
        included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'],
        excluded_categories: ['*'],
      }),
    );
    await letTimePass(hall(), 1500, 'the middle of the change');
    const file = join(dir, `fade-${String(first)}.trace.json`);
    await app.evaluate(({ contentTracing }, file) => contentTracing.stopRecording(file), file);
    const pid = await app.evaluate(
      ({ BrowserWindow }, url) =>
        BrowserWindow.getAllWindows()
          .find((b) => b.webContents.getURL() === url)
          ?.webContents.getOSProcessId() ?? 0,
      hall().url(),
    );
    const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
      traceEvents: { name: string; ph: string; pid: number }[];
    };
    const of = (name: string) => traceEvents.filter((e) => e.name === name && e.pid === pid);
    const painted = of('RasterTask').filter((e) => e.ph === 'X').length;
    const drawn = of('AnimationFrame::Presentation').length;
    console.log(
      `${what}: the hall painted ${String(painted)} tiles in 1.5 s of a Fade, ${String(drawn)} pictures shown`,
    );
    expect.soft(drawn, `${what}: pictures of the Fade shown`).toBeGreaterThan(5);
    expect.soft(painted, `${what}: tiles painted in the middle of a Fade`).toBeLessThanOrEqual(4);
  }
});

test('photos: nothing flashes, and no old slide stays under a see-through one', async () => {
  test.skip(!pc.args.includes('--disable-gpu'), 'A31_PC with nochip');
  await start(['Main Hall'], { DRASHTI_TEST_CLOCK_HOLD: '1' });
  // Two photos, a photo made brighter and larger in Drashti, words alone, a photo, words alone twice, one photo twice, and
  // to and from a PNG.
  const of = [0, 2, 1, null, 2, null, null, 0, 0, 3, 0];
  const id = await deck(of.length, (i) => of[i] ?? null);
  await letTimePass(win, 4000, 'the opening’s own work is done');
  const cdp = await hall().context().newCDPSession(hall());
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const [into, against] = [process.env['A31_SLOW_PICTURES'], process.env['A31_SLOW_AGAINST']];
  if (into !== undefined) mkdirSync(into, { recursive: true });
  const look = async (name: string): Promise<Buffer> => {
    const picture = await hall().screenshot();
    if (into !== undefined) writeFileSync(join(into, `${name}.png`), picture);
    if (against !== undefined) {
      const d = apart(readFileSync(join(against, `${name}.png`)), picture);
      console.log(
        `${name}: at most ${String(d.most)} of 255 from the other build, ${String(d.many)} by more than 2`,
      );
      expect.soft(d.most, `${name}: how far a colour is from the other build's`).toBeLessThanOrEqual(2);
    }
    return picture;
  };
  const slide = async () => (await engineState(win)).layers.slide;
  await win.getByTestId('slide-thumb').nth(2).click();
  await expect.poll(async () => (await slide())?.slideIndex).toBe(2);
  await edit((await slide())?.slide.elements.find((e) => e.kind === 'image'));
  await letTimePass(win, 1500, 'its look is on the screens');
  const alone: Buffer[] = [];
  for (const kind of (['cut', 'dissolve', 'wipe'] as const).filter((k) => k === 'cut' || only.test(k))) {
    await setTransition(win, id, { kind, durationMs: kind === 'cut' ? 0 : 2000 });
    await win.getByTestId('slide-thumb').first().click();
    await letTimePass(win, 2500, 'the first slide stands');
    await settled();
    for (let i = 0; i < of.length; i++) {
      if (i > 0) {
        const before = alone[i - 1];
        if (kind !== 'cut') await holdClock(app, Date.now());
        await next(1, 100);
        await expect.poll(async () => (await slide())?.slideIndex).toBe(i);
        const shownAt = (await slide())?.shownAt ?? NaN;
        for (const p of kind === 'cut' ? [] : [0, 0.002, 0.5, 0.998, 1]) {
          await holdClock(app, shownAt + 2000 * p);
          await letTimePass(hall(), 120, 'the hall has drawn this moment');
          const picture = await look(`${kind}-${String(i)}-to-${String(i + 1)}-at-${String(p)}`);
          const [near, which] = p < 0.01 ? [before, 'before'] : [alone[i], 'after'];
          if (p === 0.5 || !near) continue;
          const d = apart(near, picture);
          // A wipe's edge stands on the screen at its first and last moments; a dissolve is all but at rest.
          if (kind === 'dissolve')
            expect
              .soft(
                d.most,
                `dissolve ${String(i)} to ${String(i + 1)} at ${String(p)}: from the slide ${which}`,
              )
              .toBeLessThanOrEqual(3);
        }
        if (kind !== 'cut') await holdClock(app, null);
        await letTimePass(win, kind === 'cut' ? 400 : 2400, 'the change is over');
        await settled();
      }
      const still = await look(`${kind}-rest-${String(i + 1)}`);
      if (kind === 'cut') alone.push(still);
      else {
        const d = apart(alone[i] ?? still, still);
        console.log(
          `${kind}, slide ${String(i + 1)} at rest: at most ${String(d.most)} of 255 from after a cut`,
        );
        expect
          .soft(d.most, `${kind}, slide ${String(i + 1)} at rest: anything left of the one before`)
          .toBe(0);
      }
    }
  }
  // After Clear all, a see-through slide alone: what a cut left it with is nothing but itself.
  const words = alone[5];
  await win
    .getByRole('button', { name: /^Clear all/u })
    .first()
    .click();
  await letTimePass(win, 2500, 'the screens are clear');
  await win.getByTestId('slide-thumb').nth(5).click();
  await letTimePass(win, 2500, 'the words stand alone');
  await settled();
  if (words) expect(apart(words, await look('alone-6')).most, 'words alone after Clear all').toBe(0);
});

/** A background photo edited in Drashti, or zoomed live, going out behind the same words: it leaves as it stood. */
for (const [how, change] of [
  ['edited', edit],
  [
    'zoomed live',
    async () => {
      const zoomed = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'zoomLive', zoom: 2, x: 0.1, y: 0 }),
      );
      expect(zoomed).toMatchObject({ ok: true });
    },
  ],
] as const)
  test(`behind: a background photo ${how} stays so as it goes`, async () => {
    await start(['Main Hall'], { DRASHTI_TEST_CLOCK_HOLD: '1' });
    const id = await deck(
      3,
      () => null,
      () => null,
      (i) => i % 3,
    );
    await letTimePass(win, 4000, 'the opening’s own work is done');
    await setTransition(win, id, { kind: 'dissolve', durationMs: 2000 });
    const behind = async () => {
      const b = (await engineState(win)).layers.background;
      return b?.kind === 'media' ? b : null;
    };
    await win.getByTestId('slide-thumb').nth(1).click();
    await expect.poll(async () => (await engineState(win)).layers.slide?.slideIndex).toBe(1);
    await expect.poll(async () => (await behind()) !== null).toBe(true);
    const edited = await behind();
    await change(edited);
    await letTimePass(win, 3000, 'it is so on the screens');
    await settled();
    // The words are left out: only the photo behind them is looked at.
    await hall().addStyleTag({ content: '[data-layer="slide"] { visibility: hidden !important; }' });
    const before = await hall().screenshot();
    await holdClock(app, Date.now());
    await next(1, 100);
    await expect.poll(async () => (await behind())?.mediaId).not.toBe(edited?.mediaId);
    const at = (await engineState(win)).layers.slide?.shownAt ?? NaN;
    for (const p of [0, 0.002]) {
      await holdClock(app, at + 2000 * p);
      await letTimePass(hall(), 300, 'the hall has drawn this moment');
      const now = await hall().screenshot();
      const kept = process.env['A31_SLOW_PICTURES'];
      if (kept !== undefined) {
        mkdirSync(kept, { recursive: true });
        writeFileSync(join(kept, `behind-${how}-before.png`), before);
        writeFileSync(join(kept, `behind-${how}-at-${String(p)}.png`), now);
      }
      const d = apart(before, now);
      console.log(
        `the background ${how} at ${String(p)}: at most ${String(d.most)} of 255 from before the press, ${String(d.many)} by more than 2`,
      );
      expect
        .soft(d.most, `the background ${how} at ${String(p)} of its Fade, from before the press`)
        .toBeLessThanOrEqual(3);
    }
    await holdClock(app, null);
  });

/**
 * A long playlist's rows are drawn a few at a time as a mode opens: each few cost what they are, never every row there
 * is again. Counted in elements restyled, so it is the same on every computer.
 */
test('rows: a long playlist fills without restyling what is there', async () => {
  await start(['Main Hall']);
  // A row is a presentation of its own, as in a sabha's playlist: a hundred and twenty of them.
  const slides = 120;
  const id = await deck(1, () => null);
  await win.evaluate(
    async ({ id, more }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = (await d.playlists.tree()).find((n) => n.name === 'Placeholder old list');
      const added = await d.playlists.addItems(
        list?.id ?? '',
        null,
        Array.from({ length: more }, () => ({ kind: 'presentation' as const, presentationId: id })),
      );
      if (!added.ok) throw new Error(added.message);
    },
    { id, more: slides - 1 },
  );
  await expect(win.getByTestId('slide-thumb')).toHaveCount(slides);
  await letTimePass(win, 3000, 'the opening’s own work is done');
  const pid = await app.evaluate(
    ({ BrowserWindow }, url) =>
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL() === url)
        ?.webContents.getOSProcessId() ?? 0,
    win.url(),
  );
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a31-rows-'));
  for (const [mode, key, there] of [
    ['Simple', 'simple-mode-switch', 'simple-mode'],
    ['Pro', 'simple-leave', 'tool-rail-audio'],
  ] as const) {
    await app.evaluate(({ contentTracing }) =>
      contentTracing.startRecording({
        included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'],
        excluded_categories: ['*'],
      }),
    );
    await win.getByTestId(key).dblclick();
    await expect(win.getByTestId(there)).toBeVisible();
    await expect(win.getByTestId('slide-thumb')).toHaveCount(slides);
    await letTimePass(win, 1500, 'the last rows are drawn');
    const file = join(dir, `${mode}.trace.json`);
    await app.evaluate(({ contentTracing }, file) => contentTracing.stopRecording(file), file);
    const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
      traceEvents: { name: string; ph: string; pid: number; args: { elementCount?: number } }[];
    };
    const restyled = traceEvents
      .filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X' && e.pid === pid)
      .map((e) => e.args.elementCount ?? 0);
    const all = await win.evaluate(() => document.querySelectorAll('*').length);
    const sum = restyled.reduce((a, b) => a + b, 0);
    console.log(
      `${mode} Mode, ${String(slides)} rows: ${String(all)} elements in the window, ${String(sum)} restyled in all, the most at once ${restyled
        .toSorted((a, b) => b - a)
        .slice(0, 12)
        .join(', ')}`,
    );
    expect
      .soft(sum / all, `${mode} Mode: how many times over the window was restyled as its rows came`)
      .toBeLessThanOrEqual(2.5);
  }
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Every frame a running Fade shows, read as it goes to the screen: each colour of each is between the two slides' (none
 * darker than both, none brighter), and the coming slide never goes back. The frames read are counted against those the
 * page presented, so a film with frames missing says so.
 */
test('film: every frame of a running Fade lies between its two slides', async () => {
  await start(['Main Hall']);
  // Two photos, one made brighter and larger in Drashti, words alone, then slides of a colour, and a PNG.
  const of = [0, 2, 1, null, null, null, 3];
  const id = await deck(
    of.length,
    (i) => of[i] ?? null,
    (i) => ['#7c2d12', '#1e3a8a'][i - 4] ?? null,
  );
  await letTimePass(win, 4000, 'the opening’s own work is done');
  await setTransition(win, id, { kind: 'dissolve', durationMs: 1500 });
  await win.getByTestId('slide-thumb').nth(2).click();
  const up = async () => (await engineState(win)).layers.slide;
  await expect.poll(async () => (await up())?.slideIndex).toBe(2);
  await edit((await up())?.slide.elements.find((e) => e.kind === 'image'));
  await letTimePass(win, 2500, 'its look is on the screens');
  // A small screen, so that filming it does not hold the page up; A31_SLOW_FILM=wide: as large as it is, read small.
  const large = process.env['A31_SLOW_FILM'] === 'wide';
  const cdp = await hall().context().newCDPSession(hall());
  if (!large)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 960,
      height: 540,
      deviceScaleFactor: 1,
      mobile: false,
    });
  const url = hall().url();
  const kinds = of.map((n, i) =>
    n === null
      ? i > 3
        ? 'a colour'
        : 'words alone'
      : n === 3
        ? 'a PNG'
        : n === 1
          ? 'an edited photo'
          : 'a photo',
  );
  for (let first = 0; first + 1 < of.length; first++) {
    const said = `slide ${String(first + 1)} (${kinds[first] ?? ''}) to ${String(first + 2)} (${kinds[first + 1] ?? ''})`;
    await win.getByTestId('slide-thumb').nth(first).click();
    await letTimePass(win, 2200, 'the first slide stands');
    await settled();
    await app.evaluate(
      ({ BrowserWindow }, { url, large }) => {
        const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL() === url);
        if (!w) throw new Error('no hall window');
        const film: Buffer[] = [];
        (globalThis as { a31Film?: Buffer[] }).a31Film = film;
        w.webContents.beginFrameSubscription(false, (image) => {
          if (!image.isEmpty()) film.push((large ? image.resize({ width: 480 }) : image).toBitmap());
        });
      },
      { url, large },
    );
    await letTimePass(win, 600, 'the film has the slide at rest');
    await hall().evaluate(() => {
      const w = globalThis as { a31Presented?: number };
      w.a31Presented = 0;
      const count = () => {
        if (w.a31Presented === undefined) return;
        if (document.querySelector('[data-layer="slide"][data-fading="true"]')) w.a31Presented += 1;
        requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
    });
    await next(1, 2600);
    await settled();
    await letTimePass(win, 400, 'the film has the next slide at rest');
    const presented = await hall().evaluate(() => {
      const w = globalThis as { a31Presented?: number };
      const n = w.a31Presented ?? 0;
      delete w.a31Presented;
      return n;
    });
    const f = await app.evaluate(({ BrowserWindow }, url) => {
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL() === url)
        ?.webContents.endFrameSubscription();
      const g = globalThis as { a31Film?: Buffer[] };
      const film = g.a31Film ?? [];
      delete g.a31Film;
      const [a, b] = [film[0], film.at(-1)];
      if (!a || a.length !== b?.length) throw new Error(`${String(film.length)} frames, not one size`);
      let [darker, brighter, back, far, changed, outside] = [0, 0, 0, 0, 0, 0];
      let where = '';
      const wide = Math.round(Math.sqrt((a.length / 4) * (16 / 9)));
      let reached = 0;
      for (const frame of film) {
        if (frame.length !== a.length) throw new Error('a frame of another size');
        let [along, whole] = [0, 0];
        for (let i = 0; i < frame.length; i++) {
          if (i % 4 === 3) continue;
          const [from, to, at] = [a[i] ?? 0, b[i] ?? 0, frame[i] ?? 0];
          const [under, over] = [Math.min(from, to) - at, at - Math.max(from, to)];
          if (Math.max(under, over) > 4) outside += 1;
          if (Math.max(under, over) > Math.max(4, darker, brighter))
            where = `at ${String((i >> 2) % wide)}, ${String(Math.floor((i >> 2) / wide))} of ${String(wide)} wide: ${String(at)} between ${String(from)} and ${String(to)}`;
          darker = Math.max(darker, under);
          brighter = Math.max(brighter, over);
          along += (at - from) * (to - from);
          whole += (to - from) ** 2;
        }
        const p = whole === 0 ? 0 : along / whole;
        back = Math.max(back, reached - p);
        far = Math.max(far, p - reached);
        if (p > 0.01 && p < 0.99) changed += 1;
        reached = Math.max(reached, p);
      }
      return { frames: film.length, changed, darker, brighter, back, far, outside, where };
    }, url);
    console.log(
      `${said}: ${String(f.changed)} frames of the Fade read (${String(f.frames)} in all) of ${String(presented)} the page drew; at most ${String(f.darker)} of 255 darker than both slides, ${String(f.brighter)} brighter; back ${f.back.toFixed(3)}, longest step ${f.far.toFixed(3)}; ${String(f.outside)} values outside by more than 4 ${f.where}`,
    );
    expect.soft(f.changed, `${said}: frames read between the two slides`).toBeGreaterThan(5);
    expect.soft(f.darker, `${said}: darker than both slides (of 255)`).toBeLessThanOrEqual(4);
    expect.soft(f.brighter, `${said}: brighter than both slides (of 255)`).toBeLessThanOrEqual(4);
    expect.soft(f.back, `${said}: the Fade never goes back`).toBeLessThanOrEqual(0.01);
  }
});

/** A countdown of the library's, to be put up. */
const countdown = () =>
  win.evaluate(async () => {
    const made = await (globalThis as PageGlobals).drashti.timers.create({
      name: 'Placeholder timer',
      kind: 'countdown',
      durationMs: 600_000,
      targetTime: null,
      allowsOverrun: false,
    });
    if (!made.ok) throw new Error(made.message);
    return made.id;
  });

/** It goes from its whole length, up with this look. */
async function timerUp(timerId: string, durationMs: number, own: Partial<AudienceTimerLook>): Promise<void> {
  await win.evaluate(
    async ({ timerId, look, durationMs }) => {
      const saved = await (globalThis as PageGlobals).drashti.timers.update(timerId, {
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!saved.ok) throw new Error(saved.message);
    },
    { timerId, look: { ...DEFAULT_TIMER_LOOK, ...own }, durationMs },
  );
  await dispatch(win, { type: 'resetTimer', timerId });
  await dispatch(win, { type: 'startTimer', timerId });
  await dispatch(win, { type: 'showAudienceTimer', timerId });
}

test('timers: Next comes before every animated timer', async () => {
  await start(['Main Hall']);
  await deck(12);
  const timerId = await countdown();
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  const wanted = ['letters', ...TIMER_SHOWS].filter((s) => only.test(s)) as (TimerShow | 'letters')[];
  for (const digits of wanted) {
    for (const [act, durationMs, wait] of [
      ['minutes', 600_000, 4000],
      ['the last ten', 14_000, 4500],
      ['its end', 6000, 5600],
    ] as const) {
      // Back at the first slide, so that every press has a slide to bring.
      await win.getByTestId('slide-thumb').first().click();
      await timerUp(timerId, durationMs, { digits });
      await letTimePass(win, wait, 'the timer goes');
      const up = async () => (await engineState(win)).layers.timer !== undefined;
      const wasUp = await up();
      const name = `timer ${digits}, ${act}`;
      const f = await measured(name, () => next(3, 500));
      judge(name, f);
      appendFileSync(out, `${JSON.stringify({ name, wasUp, stillUp: await up() })}\n`);
    }
    await dispatch(win, { type: 'hideAudienceTimer' });
  }
});

/** A chance of its own, the same at every run with the same seed (A31_SLOW_SEED). */
function chance(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

test('ahead: Next comes before the pictures of timers that wait', async () => {
  const seed = Number(process.env['A31_SLOW_SEED'] ?? '31');
  console.log(`seed ${String(seed)}`);
  const random = chance(seed);
  await start(['Main Hall']);
  await deck(12);
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  const wanted = TIMER_SHOWS.filter((s) => only.test(s));
  for (let i = 0; i < wanted.length; i += 3) {
    const three = wanted.slice(i, i + 3);
    await win.evaluate(
      async (looks) => {
        for (const look of looks) {
          const made = await (globalThis as PageGlobals).drashti.timers.create({
            name: `Placeholder ${look.digits}`,
            kind: 'countdown',
            durationMs: 300_000,
            targetTime: null,
            allowsOverrun: false,
            look,
          });
          if (!made.ok) throw new Error(made.message);
        }
      },
      three.map((digits) => ({ ...DEFAULT_TIMER_LOOK, digits })),
    );
    const name = `waiting ${three.join(', ')}`;
    await win.getByTestId('slide-thumb').first().click();
    // The pictures are begun three seconds after the last change, and take a while.
    judge(
      name,
      await measured(name, async () => {
        await letTimePass(win, 3000, 'the show stands still');
        for (let k = 0; k < 6; k++) await next(1, Math.round(3000 + 1500 * random()));
      }),
    );
  }
});

test('up: Next comes at once as an animated timer that waited goes up', async () => {
  const seed = Number(process.env['A31_SLOW_SEED'] ?? '31');
  console.log(`seed ${String(seed)}`);
  const random = chance(seed);
  const kept = process.env['A31_SLOW_PICTURES'];
  await start(['Main Hall']);
  await deck(12);
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  for (const digits of TIMER_SHOWS.filter((s) => only.test(s)))
    for (const [when, wait] of [
      ['just made', 300],
      ['its pictures made', 15_000],
    ] as const) {
      const timerId = await win.evaluate(
        async (look) => {
          const made = await (globalThis as PageGlobals).drashti.timers.create({
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 300_000,
            targetTime: null,
            allowsOverrun: false,
            look,
          });
          if (!made.ok) throw new Error(made.message);
          return made.id;
        },
        { ...DEFAULT_TIMER_LOOK, digits },
      );
      await win.getByTestId('slide-thumb').first().click();
      await letTimePass(win, wait, 'the timer waits in the library');
      const name = `up ${digits}, ${when}`;
      judge(
        name,
        await measured(name, async () => {
          await dispatch(win, { type: 'startTimer', timerId });
          await dispatch(win, { type: 'showAudienceTimer', timerId });
          await next(1, 150);
          for (let k = 0; k < 3; k++) await next(1, Math.round(200 + 700 * random()));
        }),
      );
      if (kept !== undefined && when === 'its pictures made') {
        mkdirSync(kept, { recursive: true });
        await hall().screenshot({ path: join(kept, `${build}-${digits}.png`) });
      }
      await dispatch(win, { type: 'hideAudienceTimer' });
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), timerId);
    }
});

/** A colour that none of the shows has in it. */
const PINK = '#ff3df0';
/** A frame of a show in the hall: when, how much of its canvas has something on it, and how much of that is pink. */
type Ink = [at: number, ink: number, pink: number];
/** Its own canvas, frame by frame from now: the one before it is still fading out. */
const watchInk = (digits: TimerShow) =>
  hall().evaluate((show) => {
    const page = globalThis as unknown as { seen31: Ink[] };
    const mine: Ink[] = (page.seen31 = []);
    const small = document.createElement('canvas');
    small.width = 96;
    small.height = 54;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    const look = (at: number) => {
      if (page.seen31 !== mine) return;
      const timer = document.querySelector<HTMLCanvasElement>(`canvas[data-timer-show="${show}"]`);
      if (ctx && timer && timer.width > 0) {
        ctx.clearRect(0, 0, 96, 54);
        ctx.drawImage(timer, 0, 0, 96, 54);
        const { data } = ctx.getImageData(0, 0, 96, 54);
        let ink = 0;
        let pink = 0;
        for (let i = 3; i < data.length; i += 4) {
          ink += data[i] ?? 0;
          const [red = 0, green = 0, blue = 0] = data.subarray(i - 3, i);
          if (red > 60 && blue > 0.6 * red && green < 0.75 * Math.min(red, blue)) pink++;
        }
        mine.push([at, ink / 255, pink]);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, digits);

/** The hall at these moments (s) after the first frame watched, where A31_SLOW_PICTURES asks for its pictures. */
async function inkPictures(name: string): Promise<void> {
  const kept = process.env['A31_SLOW_PICTURES'];
  if (kept !== undefined) {
    mkdirSync(kept, { recursive: true });
    for (const s of (process.env['A31_SLOW_AT'] ?? '0.3,1,3').split(',').map(Number)) {
      const ms = await hall().evaluate(
        (after) =>
          new Promise<number>((done) => {
            const look = () => {
              const [first] = (globalThis as unknown as { seen31: Ink[] }).seen31;
              const now = performance.now() - (first?.[0] ?? Infinity);
              if (now >= after) done(Math.round(now));
              else requestAnimationFrame(look);
            };
            look();
          }),
        1000 * s,
      );
      const file = `${build}-${name}-${String(ms).padStart(4, '0')}ms.jpg`;
      await hall().screenshot({ path: join(kept, file), type: 'jpeg', quality: 85, scale: 'css' });
    }
  }
}

/** What was watched, in a line, and judged: nothing that was there is gone in any frame, and none waits long. */
async function judgeInk(name: string): Promise<void> {
  const seen = await hall().evaluate(() => (globalThis as unknown as { seen31: Ink[] }).seen31);
  const from = seen.findIndex(([, ink]) => ink > 5);
  const its = seen.slice(from);
  const first: Ink = its[0] ?? [0, 0, 0];
  const least = its.reduce((a, b) => (b[1] < a[1] ? b : a), first);
  const gap = Math.max(...its.slice(1).map(([at], i) => at - (its[i]?.[0] ?? at)));
  const last = its.at(-1)?.[1] ?? 0;
  // Whole again after it was least: from the first frame if it only ever grew.
  const there = its.find(([at, ink]) => at >= least[0] && Math.abs(ink - last) < 0.1 * last)?.[0] ?? NaN;
  console.log(
    `FIRST ${build} ${name}: ${String(its.length)} frames, empty before ${String(from)}, ink ${String(Math.round(first[1]))} at first, ${String(Math.round(least[1]))} at the least, ${String(Math.round(last))} at last, whole after ${String(Math.round(there - first[0]))} ms, longest between two frames ${String(Math.round(gap))} ms`,
  );
  expect.soft(from, `${name}: its time comes up`).toBeGreaterThanOrEqual(0);
  expect.soft(least[1], `${name}: it was gone for a frame`).toBeGreaterThan(0.8 * first[1]);
  if (process.env['A31_SLOW_PICTURES'] === undefined)
    expect.soft(gap, `${name}: the hall stood still`).toBeLessThanOrEqual(LIMIT.hall());
}

/** The new colour comes, soon and in one step: no frame after it has the old one again. */
async function judgePink(name: string, asked: number): Promise<void> {
  const soon = pc.times > 1 ? 5000 : 1000;
  // Until it has been there for a second, or is not to come any more.
  const its = await hall().evaluate(
    (most) =>
      new Promise<Ink[]>((done) => {
        const { seen31 } = globalThis as unknown as { seen31: Ink[] };
        const look = () => {
          const [first, last] = [seen31[0]?.[0] ?? Infinity, seen31.at(-1)?.[0] ?? 0];
          const came = seen31.find(([, , pink]) => pink > 20)?.[0] ?? Infinity;
          if (last - came > 1000 || last - first > most) done(seen31);
          else requestAnimationFrame(look);
        };
        look();
      }),
    soon + 4000,
  );
  const [first, last] = [its[0]?.[2] ?? 0, its.at(-1)?.[2] ?? 0];
  const half = Math.max(20, last / 2);
  const at = its.findIndex(([, , pink]) => pink >= half);
  const came = (its[at]?.[0] ?? Infinity) - asked;
  const least = Math.min(...its.slice(at).map(([, , pink]) => pink));
  console.log(
    `PINK ${build} ${name}: ${String(first)} at first, ${String(its[at - 1]?.[2])} to ${String(its[at]?.[2])} after ${came.toFixed(0)} ms, ${String(last)} at last, ${String(least)} at the least after that`,
  );
  expect.soft(first, `${name}: nothing of it is pink before`).toBeLessThan(20);
  expect.soft(came, `${name}: the new colour is there (ms)`).toBeLessThanOrEqual(soon);
  expect.soft(least, `${name}: it went back to the old colour`).toBeGreaterThan(half);
}

test('first: an animated timer put up as soon as it is made has its time in every frame, and stays whole while another colour, font or size is chosen', async () => {
  await start(['Main Hall']);
  await deck(3);
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  for (const digits of TIMER_SHOWS.filter((s) => only.test(s))) {
    const timer = {
      name: 'Placeholder timer',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
      look: { ...DEFAULT_TIMER_LOOK, digits },
    };
    await watchInk(digits);
    const timerId = await win.evaluate(async (timer) => {
      const { timers, engine } = (globalThis as PageGlobals).drashti;
      const made = await timers.create(timer);
      if (!made.ok) throw new Error(made.message);
      await engine.dispatch({ type: 'startTimer', timerId: made.id });
      await engine.dispatch({ type: 'showAudienceTimer', timerId: made.id });
      return made.id;
    }, timer);
    await inkPictures(digits);
    await letTimePass(win, pc.times > 1 ? 5000 : 2500, 'its pictures are made and its animation is in');
    await judgeInk(digits);
    /** Watched from a few frames before it on: at full speed the new look is there within a frame or two. */
    const chosen = async (own: Partial<AudienceTimerLook>): Promise<number> => {
      await watchInk(digits);
      await expect
        .poll(() => hall().evaluate(() => (globalThis as unknown as { seen31: Ink[] }).seen31.length))
        .toBeGreaterThan(5);
      const asked = await hall().evaluate(() => performance.now());
      await win.evaluate(
        async ({ timerId, timer }) => {
          const saved = await (globalThis as PageGlobals).drashti.timers.update(timerId, timer);
          if (!saved.ok) throw new Error(saved.message);
        },
        { timerId, timer: { ...timer, look: { ...timer.look, ...own } } },
      );
      return asked;
    };
    const asked = await chosen({ color: PINK });
    await inkPictures(`${digits}-pink`);
    await judgePink(digits, asked);
    // The whole of it stays: in its old colour until all is there in the new one.
    await judgeInk(`${digits} in another colour`);
    for (const [what, own] of [
      ['font', { color: PINK, font: 'Oswald' }],
      // Larger: a smaller one has less of it whole.
      ['size', { color: PINK, font: 'Oswald', size: 4 }],
    ] as const) {
      await chosen(own);
      await inkPictures(`${digits}-${what}`);
      await letTimePass(win, pc.times > 1 ? 5000 : 2500, 'its pictures are made anew');
      await judgeInk(`${digits} in another ${what}`);
    }
    await dispatch(win, { type: 'hideAudienceTimer' });
    await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), timerId);
  }
});

/** A lower third of this design comes up. */
const showThird = (id: string) =>
  dispatch(win, {
    type: 'showLowerThird',
    lowerThird: {
      id: `placeholder-slow-${id}`,
      lines: ['Placeholder Longfirstname Familyname', 'Placeholder role in the sabha', ''],
      look: {
        text: '#ffffff',
        band: '#101828',
        bandOpacity: 1,
        font: 'Noto Sans',
        weight: 700,
        size: 5,
        align: 'left',
        bottom: 8,
        style: `lt30-${id}`,
      },
      where: 'both',
      animation: 'slide-left-steady',
    },
  });
/** It, as a screen draws it (never one that warms up unseen). */
const third = (page: Page, id: string) => page.locator(`[data-lt-id="placeholder-slow-${id}"]`);
/** Whether a video plays in this page now, its pictures there. */
const playing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('video')].some((v) => !v.paused && v.readyState >= 2 && v.currentTime > 0),
  );

test('over: lower thirds over a playing video, and Next behind none of them', async () => {
  await start(['Main Hall']);
  // Words alone: a photo would hide the video.
  await deck(12, () => null);
  const video = await makeTestVideo(win, join(dir, 'Placeholder background.mp4'), {
    seconds: 12,
    width: 1920,
    height: 1080,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  await dispatch(win, { type: 'clearAll' });
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await expect.poll(() => playing(hall()), { timeout: 60_000 }).toBe(true);
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  await measured('video alone', () => letTimePass(win, 3000, 'the video plays'));
  const groups = new Set<string>();
  const first = designs.filter((d) => {
    const two = `${d.group} ${groups.has(`${d.group} 1`) ? '2' : '1'}`;
    if (groups.has(two)) return false;
    groups.add(two);
    return true;
  });
  const asked = process.env['A31_SLOW_ONLY'] === undefined ? first : designs.filter((d) => only.test(d.id));
  for (const d of asked) {
    const up = Date.now();
    const f = await measured(`lower third ${d.id} over a video`, async () => {
      await showThird(d.id);
      await letTimePass(win, d.inMs + 900, 'its entrance');
      await dispatch(win, { type: 'hideLowerThird' });
      await letTimePass(win, 1500, 'its exit');
    });
    expect(f.gap, `${d.id} after ${String(Date.now() - up)} ms`).toBeGreaterThan(0);
  }
  for (const d of asked) {
    const design = lowerThirdDesign30(d.id);
    if (!design) throw new Error(`the app knows no lower third ${d.id}`);
    await win.getByTestId('slide-thumb').first().click();
    await letTimePass(win, 1500, 'the first slide stands');
    await settled();
    const name = `Next as lower third ${d.id} comes, stands and goes over a video`;
    const f = await measured(name, async () => {
      await showThird(d.id);
      await next(1, d.inMs + 500);
      await next(1, 900);
      await expect.soft(third(hall(), d.id), `${name}: it stands`).toHaveCount(1);
      await dispatch(win, { type: 'hideLowerThird' });
      await next(1, 1500);
    });
    judge(name, f);
    // Each press fell where the name says, by the app's own clock of the design.
    const { layers, lowerThirdOff: off } = await engineState(win);
    if (!off) throw new Error(`${d.id} was not hidden`);
    const [came = NaN, stood = NaN, went = NaN] = f.pressed;
    const over = (phase: 'in' | 'out', ms: number) => lowerThirdFrame30(design, phase, ms).complete;
    expect.soft(f.pressed, `${name}: three presses`).toHaveLength(3);
    expect.soft(over('in', came - off.layer.shownAt), `${name}: the first as it comes`).toBe(false);
    expect.soft(over('in', stood - off.layer.shownAt), `${name}: the second as it stands`).toBe(true);
    expect.soft(went, `${name}: the third after it was hidden`).toBeGreaterThanOrEqual(off.at);
    expect.soft(over('out', went - off.at), `${name}: the third as it goes`).toBe(false);
    expect.soft(layers.slide?.slideIndex, `${name}: no press lost`).toBe(3);
    expect.soft(await playing(hall()), `${name}: the video plays on`).toBe(true);
  }
});

test('crowd: two halls, the stage and the stream at once, a video, a lower third and a timer up: Next, Back and Black-out', async () => {
  await start(['Main Hall', 'Overflow Hall', 'Stage']);
  const stream = await streamWatched(app, win);
  // Photos first, then slides of words alone: a photo would hide the video.
  await deck(24, (i) => (i < 12 ? i % 3 : null));
  const video = await makeTestVideo(win, join(dir, 'Placeholder background.mp4'), {
    seconds: 12,
    width: 1920,
    height: 1080,
    fps: 30,
    h264: true,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  /** The stream's page since it was last watched. */
  const streamSaid = async (name: string) => {
    const seen = await watched(stream);
    appendFileSync(
      out,
      `${JSON.stringify({ build, pc: pc.name, name, frames: seen.frames.length, gap: worst(gapsOf(seen.frames)), task: worst([0, ...seen.tasks.map((t) => t.ms)]) })}\n`,
    );
  };
  await letTimePass(win, 4000, 'the opening’s own work is done');
  pc.begin();
  await pc.slow(app);
  await win.getByTestId('slide-thumb').first().click();
  await letTimePass(win, 1500, 'the first slide stands');
  await watch(stream);
  judge('crowd, slides alone', await measured('crowd, slides alone', () => next(4, 900)));
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await letTimePass(win, 3000, 'the video is up');
  judge('crowd, photos before a video', await measured('crowd, photos before a video', () => next(4, 900)));
  await streamSaid('crowd, the stream’s page');

  // All of it. Neon costs the most of the animated timers to draw without a graphics chip.
  await win.getByTestId('slide-thumb').nth(12).click();
  await showThird('OB-01');
  const timerId = await countdown();
  await timerUp(timerId, 600_000, { digits: 'neon', place: 'top-right' });
  await letTimePass(win, 5000, 'all of it stands');
  const slide = async () => (await engineState(win)).layers.slide?.slideIndex;
  const timer = `[data-timer="${timerId}"][data-place="top-right"] canvas[data-timer-show="neon"]`;
  /** The screens that show the lower third and the timer, over the video or without it. */
  const showing = async (video: boolean) => {
    const has = await Promise.all(
      halls.map(
        async (h) =>
          (await playing(h)) === video &&
          (await third(h, 'OB-01').count()) === 1 &&
          (await h.locator(timer).count()) === 1,
      ),
    );
    return halls.filter((_, i) => has[i]);
  };
  const both = await showing(true);
  expect(both.length, 'both halls show the video, the lower third and the timer').toBe(2);
  expect(await slide()).toBe(12);
  await watch(stream);
  judge('crowd, all of it up: Next', await measured('crowd, all of it up: Next', () => next(4, 900)));
  expect.soft(await slide(), 'no Next lost').toBe(16);
  judge(
    'crowd, all of it up: Back',
    await measured('crowd, all of it up: Back', () => press('show-back', 2, 900)),
  );
  expect.soft(await slide(), 'no Back lost').toBe(14);
  expect.soft((await showing(true)).length, 'all of it is still up').toBe(2);
  for (const on of [true, false]) {
    const name = on ? 'crowd, all of it up: Black-out' : 'crowd, Black-out off again';
    judge(name, await measured(name, () => press('blackout-button', 1, 900)));
    expect.soft((await engineState(win)).blackout, name).toBe(on);
    for (const h of both) await expect.soft(h.getByTestId('blackout'), name).toHaveCount(on ? 1 : 0);
  }
  await streamSaid('crowd, all of it up: the stream’s page');
  // Black-out takes a video off, as clearing the background does (one thing at a time); the rest comes back.
  await expect
    .poll(
      async () => (await showing(false)).length,
      'the lower third and the timer are back, the video is not',
    )
    .toBe(2);
  expect((await engineState(win)).layers.background, 'the video is off').toBeNull();
});
