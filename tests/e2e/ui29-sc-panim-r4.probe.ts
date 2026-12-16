import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { instanceLines } from './log-lines';
import { lastStartPhases } from './recovery-figure';

/*
 * sc-panim, round 4 (PANIM_R4=startup; opt-in, tests/ui29-sc-panim.playwright.config.ts): the start, build against
 * build, as sc-pstart's start-up probe times it (tests/e2e/sc-pstart-startup.probe.ts), and the title strip primer's
 * own passes (operator/strip-kinds-warm-up.ts) where a build marks them ("drashti-strip-kinds:pass", ":read" and
 * ":chip" measures; the worktree's own source has none). Each build of PANIM_BUILDS ("name=dir,...") starts on a data
 * folder of its own with one output (Main Hall, windowed, on a pretend display), cold (Chromium's caches taken out
 * first) then warm, under each of PANIM_CONDITIONS: none, or cpu4 (Chromium's CPU throttling at 4x on every window). The
 * builds take turns, each first in every other round. One JSON line a start in PANIM_LINES. Placeholder content only.
 */

interface Build {
  name: string;
  dir: string;
}

const WHICH = process.env['PANIM_R4'] ?? '';
const builds: Build[] = (process.env['PANIM_BUILDS'] ?? 'this=.').split(',').map((pair) => {
  const [name = '', dir = '.'] = pair.split('=');
  return { name, dir };
});
const conditions = (process.env['PANIM_CONDITIONS'] ?? 'none').split(',');
const rounds = Number(process.env['PANIM_ROUNDS'] ?? '3');
const out = process.env['PANIM_LINES'] ?? join(process.cwd(), 'panim-r4.jsonl');

const SCREENS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

/** Chromium's caches in a data folder: gone at a cold start (as sc-pstart's probe). */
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

const ms = (lines: { what: string; ms: number }[], pattern: RegExp): number | null =>
  lines.find((p) => pattern.test(p.what))?.ms ?? null;

const DRAWN = /Start: operator window drawn at (\d+) ms/u;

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
  const { app } = await launchApp(SCREENS, userData);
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
    await expect
      .poll(
        () =>
          win.evaluate(() =>
            performance
              .getEntriesByType('mark')
              .some((m) => /^drashti-warm-up:live-(end|cut)$/u.test(m.name)),
          ),
        { timeout: 60_000 },
      )
      .toBe(true);
    await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
    const page = await win.evaluate(() => {
      const paint = (name: string) =>
        performance.getEntriesByName(name).find((e) => e.entryType === 'paint')?.startTime ?? null;
      const measures = (name: string) =>
        performance.getEntriesByName(name, 'measure').map((m) => [m.startTime, m.duration] as const);
      return {
        origin: performance.timeOrigin,
        fp: paint('first-paint'),
        fcp: paint('first-contentful-paint'),
        chip: document.documentElement.dataset['chip'] ?? null,
        liveWarmBegan: performance.getEntriesByName('drashti-warm-up:live', 'mark')[0]?.startTime ?? null,
        liveWarmEnded:
          performance.getEntriesByType('mark').find((m) => /^drashti-warm-up:live-(end|cut)$/u.test(m.name))
            ?.startTime ?? null,
        passes: measures('drashti-strip-kinds:pass'),
        reads: measures('drashti-strip-kinds:read'),
        chips: measures('drashti-strip-kinds:chip'),
      };
    });
    const at = (t: number | null) => (t === null ? null : Math.round(page.origin + t - began));
    const phases = lastStartPhases(userData);
    const drawn = Number(
      DRAWN.exec(instanceLines(userData).find((l) => DRAWN.test(l)) ?? '')?.[1] ?? Number.NaN,
    );
    const sum = (list: readonly (readonly [number, number])[]) =>
      Math.round(list.reduce((total, [, d]) => total + d, 0) * 10) / 10;
    const most = (list: readonly (readonly [number, number])[]) =>
      Math.round(Math.max(0, ...list.map(([, d]) => d)) * 10) / 10;
    const row = {
      build: build.name,
      condition,
      kind,
      round,
      chip: page.chip,
      libraryOpen: ms(phases, /^library open$/u),
      operatorFirstPaint: at(page.fp),
      operatorFcp: at(page.fcp),
      operatorInteractive: Number.isNaN(drawn) ? null : drawn,
      liveWarmUpBegan: at(page.liveWarmBegan),
      liveWarmUpEnded: at(page.liveWarmEnded),
      outputFirstFrame: ms(phases, /first painted revision/u),
      // The primer's passes (marked builds only): each pass's start, its time on the page's thread, and its read (before
      // round 4's change) or the time until its canvas's picture was made, handed over without waiting (after it).
      stripPasses: page.passes.length,
      stripFirstAt: at(page.passes[0]?.[0] ?? null),
      stripLastEnd: at(
        page.passes.length ? (page.passes.at(-1)?.[0] ?? 0) + (page.passes.at(-1)?.[1] ?? 0) : null,
      ),
      stripPassMs: sum(page.passes),
      stripPassMostMs: most(page.passes),
      stripReadMs: sum(page.reads),
      stripReadMostMs: most(page.reads),
      stripChipMostMs: most(page.chips),
      stripEach: page.passes.map(([t, d], i) => [
        at(t),
        Math.round(d * 10) / 10,
        Math.round((page.reads[i]?.[1] ?? page.chips[i]?.[1] ?? 0) * 10) / 10,
      ]),
    };
    appendFileSync(out, `${JSON.stringify(row)}\n`);
  } finally {
    await app.close();
  }
}

test('sc-panim r4: the start, build against build, with the strip primer timed', async () => {
  test.skip(WHICH !== 'startup', 'opt-in: PANIM_R4=startup');
  test.setTimeout(3_600_000);
  for (const condition of conditions) {
    const folders = new Map<string, string>();
    for (const build of builds) folders.set(build.name, await prepared(build));
    for (let round = 0; round < rounds; round++) {
      const order = round % 2 === 0 ? builds : [...builds].reverse();
      for (const build of order) {
        const folder = folders.get(build.name) ?? '';
        await measured(build, folder, condition, 'cold', round);
        await measured(build, folder, condition, 'warm', round);
      }
    }
  }
});
