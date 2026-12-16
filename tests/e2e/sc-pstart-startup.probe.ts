import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { appendFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { instanceLines } from './log-lines';
import { lastStartPhases } from './recovery-figure';

/*
 * The start's own timings, build against build (sc-pstart, alpha.29): opt-in only (tests/sc-pstart.playwright.config.ts),
 * never in the default run. Each build named in PSTART_BUILDS ("name=dir,name=dir", '.' for this one) starts on a data
 * folder of its own that has one output (Main Hall, windowed, on a pretend display), under each condition named in
 * PSTART_CONDITIONS: none; cpu4 (Chromium's CPU throttling at 4x on every window, CDP Emulation.setCPUThrottlingRate);
 * swgpu (DRASHTI_TEST_GPU_COMPOSITING=disabled_software, and Chromium really compositing in software). A cold start has
 * Chromium's caches taken out of the data folder first (as the first start after an update: no code cache, no shader
 * cache); a warm one follows it on the same folder. The builds take turns within each round, so the computer's own load
 * falls on each alike. Every start is one JSON line in PSTART_OUT. Placeholder content only.
 */

interface Build {
  name: string;
  dir: string;
}

const builds: Build[] = (process.env['PSTART_BUILDS'] ?? 'this=.').split(',').map((pair) => {
  const [name = '', dir = '.'] = pair.split('=');
  return { name, dir };
});
const conditions = (process.env['PSTART_CONDITIONS'] ?? 'none').split(',');
const rounds = Number(process.env['PSTART_ROUNDS'] ?? '3');
const out = process.env['PSTART_OUT'] ?? join(process.cwd(), 'pstart.jsonl');
/** Chromium's startup trace and the main process's V8 tick log, for each build's first round (PSTART_PROFILE=dir). */
const profileDir = process.env['PSTART_PROFILE'];

const SCREENS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

/** Chromium's caches in a data folder: gone at a cold start. */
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

function conditionEnv(condition: string): Record<string, string> {
  return condition === 'swgpu' ? { DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' } : {};
}

function conditionArgs(condition: string): string[] {
  return condition === 'swgpu' ? ['--disable-gpu-compositing'] : [];
}

/** CPU throttling on every window, from the moment Playwright has it. */
function throttle(app: ElectronApplication, rate: number): void {
  const done = new WeakSet<Page>();
  const on = (page: Page) => {
    if (done.has(page)) return;
    done.add(page);
    void page
      .context()
      .newCDPSession(page)
      .then((s) => s.send('Emulation.setCPUThrottlingRate', { rate }))
      .catch(() => undefined);
  };
  app.on('window', on);
  for (const page of app.windows()) on(page);
}

const ms = (lines: { what: string; ms: number }[], test: RegExp): number | null =>
  lines.find((p) => test.test(p.what))?.ms ?? null;

/** The operator window's own start line ("drawn at N ms (its access known at ...)"), whose end is not "ms". */
const DRAWN = /Start: operator window drawn at (\d+) ms/u;

/** This start's line matching `test`: when it was written, in ms since the process began (`began`, epoch ms). */
function lineAt(userData: string, test: RegExp, began: number): number | null {
  const line = instanceLines(userData).find((l) => test.test(l));
  const iso = line ? /^(\S+Z) /u.exec(line)?.[1] : undefined;
  return iso ? Math.round(Date.parse(iso) - began) : null;
}

/** A data folder with one output, made by this build, quit cleanly. */
async function prepared(build: Build): Promise<string> {
  process.env['DRASHTI_E2E_APP_DIR'] = build.dir;
  const { app, userData } = await launchApp(SCREENS);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 1);
  await outputPage(app);
  await expect
    .poll(() => lastStartPhases(userData).some((p) => p.what.includes('first painted revision')), {
      timeout: 30_000,
    })
    .toBe(true);
  await app.close();
  return userData;
}

async function measured(
  build: Build,
  userData: string,
  condition: string,
  kind: 'cold' | 'warm',
  round: number,
): Promise<void> {
  if (kind === 'cold') for (const c of CACHES) rmSync(join(userData, c), { recursive: true, force: true });
  process.env['DRASHTI_E2E_APP_DIR'] = build.dir;
  const profiling = profileDir !== undefined && round === 0;
  const tag = `${build.name}-${condition}-${kind}`;
  // Chromium's startup trace as JSON, and V8's tick log for each process that may write one (the main process: its
  // renderers are sandboxed), named by process. Playwright clears NODE_OPTIONS, so --cpu-prof never reaches Electron;
  // Node's own --prof-process reads the log once its code states "o+" and the like are written without their "o"
  // (sed -E 's/,o([+*^~]?)$/,\1/'). V8's samples in the trace (disabled-by-default-v8.cpu_profiler) are left out:
  // with them this Electron ended before Playwright could connect.
  const traceArgs = profiling
    ? [
        '--trace-startup=devtools.timeline,v8,v8.execute,blink,loading,toplevel,disabled-by-default-devtools.timeline,disabled-by-default-v8.compile',
        `--trace-startup-file=${join(profileDir, `${tag}.trace.json`)}`,
        '--trace-startup-format=json',
        '--trace-startup-duration=15',
        `--js-flags=--prof --logfile=${join(profileDir, `${tag}-v8.log`)}`,
      ]
    : [];
  const probeAt = Date.now();
  const { app } = await launchApp({ ...SCREENS, ...conditionEnv(condition) }, userData, {}, [
    ...conditionArgs(condition),
    ...traceArgs,
  ]);
  if (condition === 'cpu4') throttle(app, 4);
  try {
    const began = await app.evaluate(() => Date.now() - process.uptime() * 1000);
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect
      .poll(
        () =>
          instanceLines(userData).some((l) => DRAWN.test(l)) &&
          lastStartPhases(userData).some((p) => p.what.includes('first painted revision')),
        { timeout: 60_000 },
      )
      .toBe(true);
    // The LIVE picture's warm-up, where it runs (a graphics chip): its marks (render/WarmUp.tsx), once it has ended.
    const warms = condition !== 'swgpu';
    if (warms)
      await expect
        .poll(
          () =>
            win.evaluate(() =>
              performance
                .getEntriesByType('mark')
                .some((m) => /^drashti-warm-up:live-(end|cut)$/u.test(m.name)),
            ),
          { timeout: 30_000 },
        )
        .toBe(true);
    const page = await win.evaluate(() => {
      const paint = (name: string) =>
        performance.getEntriesByName(name).find((e) => e.entryType === 'paint')?.startTime ?? null;
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      return {
        origin: performance.timeOrigin,
        fp: paint('first-paint'),
        fcp: paint('first-contentful-paint'),
        dcl: nav?.domContentLoadedEventEnd ?? null,
        load: nav?.loadEventEnd ?? null,
        // The LIVE warm-up as it began to draw and as it ended.
        liveWarmBegan: performance.getEntriesByName('drashti-warm-up:live', 'mark')[0]?.startTime ?? null,
        liveWarmEnded:
          performance.getEntriesByType('mark').find((m) => /^drashti-warm-up:live-(end|cut)$/u.test(m.name))
            ?.startTime ?? null,
      };
    });
    const at = (t: number | null) => (t === null ? null : Math.round(page.origin + t - began));
    const phases = lastStartPhases(userData);
    const drawnLine = instanceLines(userData).find((l) => DRAWN.test(l)) ?? '';
    const drawn = Number(DRAWN.exec(drawnLine)?.[1] ?? Number.NaN);
    const warmUp = /Warm-up of output .*: drew everything in ([\d.]+) s/u.exec(
      instanceLines(userData).find((l) => l.includes('Warm-up of output')) ?? '',
    );
    const row = {
      build: build.name,
      condition,
      kind,
      round,
      // Ms since the main process began (as the log's phase lines).
      mainRunning: ms(phases, /^the main process running$/u),
      libraryOpen: ms(phases, /^library open$/u),
      engineReady: ms(phases, /^engine ready/u),
      operatorNavStart: Math.round(page.origin - began),
      operatorShown: ms(phases, /^operator window shown$/u),
      operatorFirstPaint: at(page.fp),
      operatorFcp: at(page.fcp),
      operatorDcl: at(page.dcl),
      operatorLoaded: ms(phases, /^operator window loaded$/u),
      operatorInteractive: Number.isNaN(drawn) ? null : drawn,
      liveWarmUpBegan: warms ? at(page.liveWarmBegan) : null,
      liveWarmUpEnded: warms ? at(page.liveWarmEnded) : null,
      outputOpened: lineAt(userData, /Opening output /u, began),
      outputWarmUpMs: warmUp ? Math.round(Number(warmUp[1]) * 1000) : null,
      outputFirstFrame: ms(phases, /first painted revision/u),
      // The process's own start, from the probe's launch call (Electron's start before Node, and Playwright's).
      processStartAfterProbe: Math.round(began - probeAt),
    };
    appendFileSync(out, `${JSON.stringify(row)}\n`);
  } finally {
    await app.close();
  }
  if (profiling && !existsSync(join(profileDir, `${tag}.trace.json`)))
    console.log(`no trace written for ${tag}`);
}

test('sc-pstart: the start, build against build, cold and warm, under each condition', async () => {
  test.setTimeout(3_600_000);
  for (const condition of conditions) {
    const folders = new Map<string, string>();
    for (const build of builds) folders.set(build.name, await prepared(build));
    for (let round = 0; round < rounds; round++) {
      // The builds take turns: each goes first in every other round.
      const order = round % 2 === 0 ? builds : [...builds].reverse();
      for (const build of order) {
        const folder = folders.get(build.name) ?? '';
        await measured(build, folder, condition, 'cold', round);
        await measured(build, folder, condition, 'warm', round);
      }
    }
  }
});
