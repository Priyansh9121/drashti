import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACCESS_FILE } from '../../../src/main/access/store';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../../../src/shared/lower-thirds/designs/lower-third-designs-29';
import { nextElectron } from './upgrade/electron-copy';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  setUpScreen,
} from '../helpers/helpers';
import { instanceLines } from '../helpers/log-lines';
import { drawPicture, goLive, halves, makeSlides, setMovement } from '../helpers/shows/placeholder-slides';

/*
 * What the GPU rehearsal (render/warm-up/WarmUp.tsx) costs at the start and what it saves in the show (alpha.31): opt-in only
 * (tests/settings/rehearsal.playwright.config.ts), never in the default run; it asserts nothing about time. Each arm in
 * RH_ARMS (JSON: name, dir, env, args, and `starts`: what each start on its own data folder does) is started in turn,
 * RH_ROUNDS times, the order turned each round. A start marked `show` puts up a show's first things once the hall is
 * ready, one at a time, and keeps the hall page's and the operator page's longest gap between frames after each. With
 * RH_ELECTRONS (a folder of Electron copies, each with a bundle id of its own, so macOS keeps each one's compiled
 * shaders apart), every arm of every round takes the next copy: its first start is a computer's first. The pipelines the
 * GPU made in each step of the show are counted from a light trace, which other load on the computer does not change;
 * and each page's long tasks since it opened are kept. RH_PREPARED keeps the prepared data folder from run to run (so a
 * run is one arm, about a minute). RH_TRACE keeps a whole Chromium trace of every start. Placeholder words and generated
 * pictures only.
 */

interface Start {
  show?: boolean;
  /** Left open this long once it has started, for what Main keeps of it (ms). */
  restMs?: number;
  /** On the next Electron copy: the data folder as it was, macOS's own store of compiled shaders empty. */
  newCopy?: boolean;
  env?: Record<string, string>;
}
interface Arm {
  name: string;
  dir: string;
  env?: Record<string, string>;
  args?: string[];
  starts: Start[];
}
const ARMS = JSON.parse(process.env['RH_ARMS'] ?? '[]') as Arm[];
const ROUNDS = Number(process.env['RH_ROUNDS'] ?? '1');
const OUT = process.env['RH_OUT'] ?? join(tmpdir(), 'rehearsal.jsonl');
const TRACE = process.env['RH_TRACE'];
const TRACE_S = Number(process.env['RH_TRACE_S'] ?? '20');
const ELECTRONS = process.env['RH_ELECTRONS'];
const FIRST_COPY = Number(process.env['RH_FIRST_COPY'] ?? '0');
const PREPARED = process.env['RH_PREPARED'];
const CATEGORIES =
  process.env['RH_CATEGORIES'] ??
  'toplevel,blink.user_timing,gpu,gpu.dawn,gpu.graphite.dawn,skia,skia.shaders,disabled-by-default-skia.shaders,viz,cc,devtools.timeline';
const SCREENS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };
/** Chromium's own caches: left out of the copy each arm starts on. */
const CACHES = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'GraphiteDawnCache',
  'GPUPersistentCache',
  'GrShaderCache',
  'ShaderCache',
]);
/** How long each first thing is looked at. */
const SPAN_MS = 1600;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Made {
  folder: string;
  show: string;
}

/** A data folder with one hall screen and a presentation, quit cleanly. */
async function prepared(dir: string): Promise<Made> {
  const kept = PREPARED ? join(PREPARED, 'made.json') : null;
  if (kept && existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8')) as Made;
  process.env['DRASHTI_E2E_APP_DIR'] = dir;
  delete process.env['ELECTRON_OVERRIDE_DIST_PATH'];
  const { app, userData } = await launchApp({ ...SCREENS, DRASHTI_TEST_SKIP_WARM_UP: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 1);
  const pictures = mkdtempSync(join(tmpdir(), 'rehearsal-pictures-'));
  const files: string[] = [];
  for (const [i, colour] of ['90,40,120', '30,90,140', '140,80,30'].entries())
    files.push(
      await drawPicture(win, join(pictures, `placeholder-${String(i)}.png`), halves(colour, '20,20,60'), {
        width: 1920,
        height: 1080,
      }),
    );
  const [a = '', b = '', c = ''] = await importAndGetIds(win, files);
  const show = await makeSlides(
    win,
    'Placeholder first show',
    [
      { picture: a, words: 'Placeholder first words' },
      { picture: b, words: 'Placeholder second words' },
      { words: 'Placeholder third words', backgroundCue: c },
      { picture: a, words: 'Placeholder fourth words' },
    ],
    { kind: 'dissolve', durationMs: 700 },
  );
  await app.close();
  if (!kept || !PREPARED) return { folder: userData, show };
  const made = { folder: join(PREPARED, 'folder'), show };
  cpSync(userData, made.folder, { recursive: true });
  writeFileSync(kept, JSON.stringify(made));
  return made;
}

/** Every frame of a page, kept from now on. */
const follow = (page: Page) =>
  page.evaluate(() => {
    const w = globalThis as unknown as { rh?: number[] };
    if (w.rh) return;
    const times: number[] = [];
    w.rh = times;
    const tick = (t: number) => {
      times.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const now = (page: Page) => page.evaluate(() => performance.now());
/** The gaps between a page's frames from `from` for SPAN_MS: the longest, the late time added up, those over 50 ms. */
const gaps = (page: Page, from: number) =>
  page.evaluate(
    ({ from, span }) => {
      const times = ((globalThis as unknown as { rh?: number[] }).rh ?? []).filter(
        (t) => t >= from - 20 && t <= from + span,
      );
      let longest = 0;
      let late = 0;
      let over50 = 0;
      for (let i = 1; i < times.length; i++) {
        const gap = (times[i] ?? 0) - (times[i - 1] ?? 0);
        longest = Math.max(longest, gap);
        if (gap > 25) late += gap - 17;
        if (gap > 50) over50 += 1;
      }
      return { longest: Math.round(longest), late: Math.round(late), over50, frames: times.length };
    },
    { from, span: SPAN_MS },
  );

const lowerThird = (id: string, animation: string) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation,
  }),
  id,
});
const template = (id: string) => {
  const found = NEW_LOWER_THIRD_TEMPLATES_29.find((t) => t.id === id);
  if (!found) throw new Error(`no template ${id}`);
  return {
    ...lowerThirdInputSchema.parse({
      ...found.input,
      lines: ['Placeholder name', 'Placeholder role'],
      where: 'hall',
    }),
    id: `rh-${id}`,
  };
};

/** A show's first things, one at a time, and how each page's frames came after it. */
async function theShow(app: ElectronApplication, win: Page, out: Page, show: string) {
  await setMovement(app, 'bold');
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  await follow(out);
  await follow(win);
  await letTimePass(out, 1200, 'the screens settle, as before a first push');
  const seen: Record<string, { hall: unknown; operator: unknown; made?: Pipelines }> = {};
  const light = TRACE === undefined;
  if (light)
    await app.evaluate(({ contentTracing }) =>
      contentTracing.startRecording({
        included_categories: ['blink.user_timing', 'skia.shaders', 'disabled-by-default-skia.shaders'],
        excluded_categories: ['*'],
      }),
    );
  const step = async (name: string, act: () => Promise<unknown>) => {
    const at = await now(out);
    const winAt = await now(win);
    await out.evaluate((n) => {
      performance.mark(`rh-step-${n}`);
    }, name);
    await act();
    await letTimePass(out, SPAN_MS + 100, 'the first of its kind drawn, whole');
    seen[name] = { hall: await gaps(out, at), operator: await gaps(win, winAt) };
  };
  await step('first-slide', () => goLive(win, show, 0));
  await step('first-dissolve', () => dispatch(win, { type: 'next' }));
  await step('first-background', () => dispatch(win, { type: 'next' }));
  await step('first-message', () =>
    dispatch(win, { type: 'showMessage', message: { id: 'rh-message', text: 'Placeholder message' } }),
  );
  await step('first-lower-third', () =>
    dispatch(win, { type: 'showLowerThird', lowerThird: lowerThird('rh-lt', 'slide-left-steady') }),
  );
  await step('first-template', () =>
    dispatch(win, { type: 'showLowerThird', lowerThird: template('lt29-archway-panel') }),
  );
  await step('first-max-template', () =>
    dispatch(win, { type: 'showLowerThird', lowerThird: template('lt29-copper-wire') }),
  );
  if (light) {
    const file = join(tmpdir(), `rehearsal-show-${String(Date.now())}.json`);
    await app.evaluate(({ contentTracing }, file) => contentTracing.stopRecording(file), file);
    for (const [name, made] of pipelinesByStep(file)) if (seen[name]) seen[name].made = made;
  }
  return seen;
}

interface Pipelines {
  n: number;
  ms: number;
  longest: number;
  what: string[];
}
interface TraceEvent {
  name?: string;
  ph?: string;
  ts?: number;
  dur?: number;
  args?: { desc?: string };
}

/** What the GPU process made for its drawing after each step's mark (Graphite's pipelines; Ganesh's programs). */
function pipelinesByStep(file: string): Map<string, Pipelines> {
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: TraceEvent[] };
  const steps = traceEvents
    .filter((e) => e.name?.startsWith('rh-step-'))
    .map((e) => ({ at: e.ts ?? 0, name: (e.name ?? '').slice('rh-step-'.length) }))
    .sort((a, b) => a.at - b.at);
  const all = new Map<string, Pipelines>(steps.map((s) => [s.name, { n: 0, ms: 0, longest: 0, what: [] }]));
  for (const e of traceEvents) {
    if (
      e.ph !== 'X' ||
      !/^(?:createGraphicsPipeline|driver_link_program|shader_compile)$/u.test(e.name ?? '')
    )
      continue;
    const step = steps.filter((s) => s.at <= (e.ts ?? 0)).at(-1);
    const made = step && all.get(step.name);
    if (!made) continue;
    const ms = (e.dur ?? 0) / 1000;
    made.n += 1;
    made.ms = Math.round((made.ms + ms) * 10) / 10;
    made.longest = Math.max(made.longest, Math.round(ms * 10) / 10);
    made.what.push(e.args?.desc ?? e.name ?? '');
  }
  return all;
}

/** A page's main thread's tasks of 50 ms or more since it opened: when each began (ms since Main began), how long. */
const longTasks = (page: Page, began: number) =>
  page.evaluate(
    (began) =>
      new Promise<[number, number][]>((resolve) => {
        const seen: [number, number][] = [];
        const put = (list: PerformanceEntryList) => {
          for (const e of list)
            seen.push([Math.round(performance.timeOrigin + e.startTime - began), Math.round(e.duration)]);
        };
        const watch = new PerformanceObserver((list) => {
          put(list.getEntries());
        });
        watch.observe({ type: 'longtask', buffered: true });
        setTimeout(() => {
          put(watch.takeRecords());
          watch.disconnect();
          resolve(seen);
        }, 200);
      }),
    began,
  );

/** A page's warm-up marks, from its own start. */
const marks = (page: Page) =>
  page.evaluate(() => ({
    origin: performance.timeOrigin,
    marks: performance
      .getEntriesByType('mark')
      .filter((m) => m.name.startsWith('drashti-warm-up') && !/-(slice|turn)$/u.test(m.name))
      .map((m) => [m.name.replace('drashti-warm-up:', ''), Math.round(m.startTime)]),
  }));

test('a31: what the GPU rehearsal costs at the start, and saves in the show', async () => {
  test.setTimeout(3_600_000);
  let copy = FIRST_COPY;
  const folders = new Map<string, Made>();
  for (const arm of ARMS) if (!folders.has(arm.dir)) folders.set(arm.dir, await prepared(arm.dir));
  for (let round = 0; round < ROUNDS; round++) {
    const order = round % 2 === 0 ? ARMS : [...ARMS].reverse();
    for (const arm of order) {
      const made = folders.get(arm.dir);
      if (!made) throw new Error('no folder');
      const folder = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
      cpSync(made.folder, folder, {
        recursive: true,
        // Nor its access: the stand-in list lets each copy in as a folder of its own, as it does every test's.
        filter: (from) => {
          const what = from.slice(made.folder.length + 1);
          return !CACHES.has(what) && what !== ACCESS_FILE;
        },
      });
      const nextCopy = () => {
        if (!ELECTRONS) return;
        const dist = join(ELECTRONS, String(copy++));
        if (!existsSync(dist)) throw new Error(`no Electron copy ${dist}`);
        nextElectron(dist);
      };
      nextCopy();
      process.env['DRASHTI_E2E_APP_DIR'] = arm.dir;
      for (const [i, start] of arm.starts.entries()) {
        if (start.newCopy) nextCopy();
        const trace = TRACE ? join(TRACE, `${arm.name}-r${String(round)}-s${String(i)}.json`) : null;
        const { app } = await launchApp({ ...SCREENS, ...arm.env, ...start.env }, folder, {}, [
          ...(arm.args ?? []),
          ...(trace
            ? [
                `--trace-startup=${CATEGORIES}`,
                `--trace-startup-file=${trace}`,
                '--trace-startup-format=json',
                `--trace-startup-duration=${String(TRACE_S)}`,
              ]
            : []),
        ]);
        try {
          const began = await app.evaluate(() => Date.now() - process.uptime() * 1000);
          const ran = await app.evaluate(() => process.execPath);
          if (ELECTRONS) expect(ran).toContain(`/${String(copy - 1)}/Electron.app/`);
          const win = await operatorPage(app);
          await operatorReady(win);
          const operatorReadyAt = Date.now() - began;
          const out = await outputPage(app);
          await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', {
            timeout: 90_000,
          });
          const hallReadyAt = Date.now() - began;
          await expect
            .poll(() => win.locator('[data-testid="live-preview"] [data-warm-up]').count(), {
              timeout: 90_000,
            })
            .toBe(0);
          const liveReadyAt = Date.now() - began;
          const metrics = await app.evaluate(({ app: a }) =>
            a.getAppMetrics().map((m) => ({
              type: m.type,
              mb: Math.round(m.memory.workingSetSize / 1024),
              peak: Math.round(m.memory.peakWorkingSetSize / 1024),
            })),
          );
          const live = await marks(win);
          const output = await marks(out);
          const tasks = { operator: await longTasks(win, began), hall: await longTasks(out, began) };
          // When the operator window could be used (Main's own line), and when Chromium had said how it draws.
          const lines = instanceLines(folder);
          const usable = lines.map((l) => /operator window drawn at (\d+) ms/u.exec(l)?.[1]).find(Boolean);
          const said = lines.find((l) => l.includes(' Warm-up: '));
          const seen = start.show ? await theShow(app, win, out, made.show) : null;
          appendFileSync(
            OUT,
            `${JSON.stringify({
              arm: arm.name,
              round,
              start: i,
              began: Math.round(began),
              operatorReadyAt: Math.round(operatorReadyAt),
              hallReadyAt: Math.round(hallReadyAt),
              liveReadyAt: Math.round(liveReadyAt),
              live,
              output,
              gpu: metrics.filter((m) => m.type === 'GPU'),
              tasks,
              usable: usable === undefined ? null : Number(usable),
              warmUps: lines.filter((l) => l.includes('Warm-up')).map((l) => l.slice(l.indexOf('Warm-up'))),
              chipSaidAt: said ? Math.round(Date.parse(said.split(' ')[0] ?? '') - began) : null,
              seen,
            })}\n`,
          );
          if (start.restMs !== undefined) await letTimePass(win, start.restMs, 'Main keeps its warm-ups');
          if (trace) {
            const left = TRACE_S * 1000 - (Date.now() - began) + 5000;
            if (left > 0) await letTimePass(win, left, 'the trace is written');
          }
        } finally {
          await app.close();
        }
      }
    }
  }
});
