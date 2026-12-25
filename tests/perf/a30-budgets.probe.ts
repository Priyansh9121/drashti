import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  appendFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EditSlidesResult } from '../../src/shared/decks/slide-edit';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../e2e/helpers/helpers';
import type { AccessStandIn } from '../access-standin';
import { instanceLines } from '../e2e/helpers/log-lines';
import { lastStartPhases } from '../e2e/helpers/shows/recovery-figure';
import { makeTestVideo } from '../e2e/helpers/shows/test-media';

/*
 * alpha.30's speed, size and "any laptop" budgets (the owner, 19 Dec 2026: "an optimised fast app and smaller app"; the
 * lead's A30-SLOW-LAPTOP-NEXT). Opt-in on this Mac only (tests/settings/budgets.playwright.config.ts), never on CI: its
 * figures are this computer's, and alpha.29's (6a023b2b65) were measured here, quiet and muted, the same way
 * (a30-budgets.json, with how and when). A budget fails when alpha.30 is bigger or slower than alpha.29 by more than
 * its band (the larger of a floor and alpha.29's own spread); a figure the product itself bounds (a live command within
 * 250 ms, as source-preparation-responsiveness.spec.ts asks of Main) fails past that bound in every mode.
 *
 * A30_MODE, the computer it pretends to be:
 *   normal  this Mac as it is.
 *   cpu4    every page's processor slowed 4 times (Chromium's Emulation.setCPUThrottlingRate) and Main's turn taken
 *   cpu6    3 of every 4 (cpu6: 5 of every 6) milliseconds by a busy loop, so its own work runs that much slower. A
 *           start cannot be slowed before its pages exist: its figures are recorded, never judged, in these modes.
 *   soft    drawing without a graphics chip (Chromium's --disable-gpu): software compositing, Drashti's no-chip path.
 *   lowmem  this Mac with 8 GB held by hold-mem.mjs (a30-lowmem.sh runs it, with its guard), as an 8 GB Mac.
 * A30_ROUNDS starts per mode (5); A30_OUT the JSONL each start appends; A30_MEASURE_ONLY=1 records alpha.29's figures
 * without judging them (the baseline's own run). A30_SHOW_MINUTES > 0 runs the show for memory (30 for the budget).
 * A30_QUITS > 0 quits Drashti that many times mid-show in the mode (A30-MAIN-QUIT-CRASH; 20 for a run).
 */

const MODE = (process.env['A30_MODE'] ?? 'normal') as 'normal' | 'cpu4' | 'cpu6' | 'soft' | 'lowmem';
const ROUNDS = Number(process.env['A30_ROUNDS'] ?? '5');
const OUT = process.env['A30_OUT'] ?? join(process.cwd(), 'test-results', 'a30-budgets.jsonl');
const MEASURE_ONLY = process.env['A30_MEASURE_ONLY'] === '1';
const SHOW_MINUTES = Number(process.env['A30_SHOW_MINUTES'] ?? '0');
const QUITS = Number(process.env['A30_QUITS'] ?? '0');
const SLOWED = MODE === 'cpu4' ? 4 : MODE === 'cpu6' ? 6 : 1;
/** The product's own bound on a live command (source-preparation-responsiveness.spec.ts, A30-SLOW-LAPTOP-NEXT). */
const LIVE_COMMAND_MS = 250;
const SCREENS = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };
const CHROMIUM = MODE === 'soft' ? ['--disable-gpu'] : [];
const HARDWARE = 'placeholder-hardware-a30-budgets';
const DRAWN = /Start: operator window drawn at (\d+) ms/u;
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

interface Budget {
  /** alpha.29's median and its runs. */
  a29: number;
  runs: number[];
  /** The larger of the floor and alpha.29's spread. */
  band: number;
}
type Budgets = Record<string, Record<string, Budget>>;
const BUDGETS_FILE = join(__dirname, 'a30-budgets.json');
const budgets = (): Budgets => JSON.parse(readFileSync(BUDGETS_FILE, 'utf8')) as Budgets;

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] ?? NaN) : ((s[m - 1] ?? NaN) + (s[m] ?? NaN)) / 2;
};
const record = (row: Record<string, unknown>) => {
  appendFileSync(OUT, `${JSON.stringify({ mode: MODE, at: new Date().toISOString(), ...row })}\n`);
};

/** Each figure against alpha.29's: no slower, no bigger, beyond its band. */
function judge(section: string, figures: Record<string, number | null>): void {
  if (MEASURE_ONLY) return;
  const pinned = budgets()[section];
  expect(pinned, `alpha.29's ${section} figures are pinned (a30-budgets.json)`).toBeDefined();
  for (const [name, value] of Object.entries(figures)) {
    const b = pinned?.[name];
    if (!b) continue;
    expect(value, `${section}.${name} was measured`).not.toBeNull();
    expect
      .soft(value ?? Infinity, `${section}.${name}: alpha.29 ${String(b.a29)} + band ${String(b.band)}`)
      .toBeLessThanOrEqual(b.a29 + b.band);
  }
}

/** The pages slowed, Main's turn taken: this Mac as one `SLOWED` times slower (cpu4, cpu6). */
async function slowDown(app: ElectronApplication, pages: readonly Page[]): Promise<void> {
  if (SLOWED === 1) return;
  for (const page of pages) {
    const cdp = await app.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWED });
  }
  await app.evaluate(
    (_e, busy) =>
      new Promise<void>((resolve) => {
        setImmediate(() => {
          const g = globalThis as { a30Busy?: ReturnType<typeof setInterval> };
          if (g.a30Busy) {
            resolve();
            return;
          }
          // busy ms of Main's every busy + 2: 6 of 8 (4x), 10 of 12 (6x).
          g.a30Busy = setInterval(() => {
            const end = performance.now() + busy;
            while (performance.now() < end) {
              /* Main held, as a slower processor holds it */
            }
          }, 2);
          resolve();
        });
      }),
    SLOWED === 4 ? 6 : 10,
  );
}

/** A compact generated PDF of six pages, 96 separate paints each (as source-preparation-responsiveness.spec.ts). */
function complexPdf(): Buffer {
  const bodies = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const pages: number[] = [];
  for (let page = 0; page < 6; page++) {
    const commands: string[] = [];
    for (let i = 0; i < 96; i++) {
      const color = i % 2 === 0 ? '0.15 0.35 0.55' : '0.55 0.25 0.35';
      commands.push(
        `${color} rg`,
        `${String(60 + (i % 12) * 105)} ${String(60 + Math.floor(i / 12) * 135)} 85 100 re f`,
      );
    }
    commands.push(
      '0 0 0 rg',
      'BT',
      '/F1 30 Tf',
      '60 1350 Td',
      `(Placeholder budget page ${String(page + 1)}) Tj`,
      'ET',
    );
    const content = commands.join('\n');
    bodies.push(
      `<< /Length ${String(Buffer.byteLength(content, 'ascii'))} >>\nstream\n${content}\nendstream`,
    );
    bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1440 1440] /Contents ${String(bodies.length)} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    );
    pages.push(bodies.length);
  }
  bodies[1] = `<< /Type /Pages /Kids [${pages.map((id) => `${String(id)} 0 R`).join(' ')}] /Count ${String(pages.length)} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [i, body] of bodies.entries()) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${String(i + 1)} 0 obj\n${body}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${String(bodies.length + 1)}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${String(bodies.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

interface Prepared {
  folder: string;
  /** The list it was let in through: a copy starts as this same computer, never as another. */
  standIn: AccessStandIn;
  presentationId: string;
  videoId: string;
  sourceId: string;
}

/** One data folder: Main Hall windowed, a presentation of 24 slides, an 8 s test video and the generated PDF. */
async function prepare(): Promise<Prepared> {
  const { app, userData, access } = await launchApp(SCREENS, undefined, { hardwareId: HARDWARE }, CHROMIUM);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 1);
    await outputReady(await outputPage(app));
    const presentationId = await win.evaluate(async () => {
      const words = Array.from({ length: 24 }, (_, i) => `Placeholder budget ${String(i + 1)}`).join('\n\n');
      const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
        'Placeholder budgets',
        words,
      );
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a30b-'));
    const video = await makeTestVideo(win, join(dir, 'Placeholder budget.webm'), {
      seconds: 8,
      hue: 0,
      tone: 440,
    });
    const pdf = join(dir, 'Placeholder budget pressure.pdf');
    writeFileSync(pdf, complexPdf());
    const [videoId = '', sourceId = ''] = await importAndGetIds(win, [video, pdf]);
    if (!videoId || !sourceId) throw new Error('the test video and PDF did not import');
    // The import's own after-work (pictures, waveforms, loudness) finished here, never inside a measured start.
    await win.waitForTimeout(5000);
    return { folder: userData, standIn: access, presentationId, videoId, sourceId };
  } finally {
    await app.close();
  }
}

/** A command's answer, and the hall's frame of its revision, by this computer's clock. */
async function command(
  win: Page,
  hall: Page,
  cmd: Record<string, unknown>,
): Promise<{ ack: number; paint: number }> {
  const t0 = Date.now();
  const res = (await win.evaluate(
    (c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never),
    cmd,
  )) as { ok: boolean; rev?: number };
  const ack = Date.now() - t0;
  expect(res.ok, `${String(cmd['type'])} answered`).toBe(true);
  const rev =
    res.rev ??
    (await win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).rev));
  let wall = NaN;
  await expect
    .poll(
      async () => {
        wall =
          (await hall.evaluate(
            (r) =>
              (globalThis as { drashtiPaintLog?: { rev: number; wallAt: number }[] }).drashtiPaintLog?.find(
                (e) => e.rev >= r,
              )?.wallAt,
            rev,
          )) ?? NaN;
        return Number.isFinite(wall);
      },
      { timeout: 15_000, intervals: [5] },
    )
    .toBe(true);
  return { ack, paint: wall - t0 };
}

async function measuredStart(p: Prepared, round: number, cold: boolean) {
  const folder = mkdtempSync(join(tmpdir(), 'drashti-a30bs-'));
  cpSync(p.folder, folder, { recursive: true });
  if (cold) for (const c of CACHES) rmSync(join(folder, c), { recursive: true, force: true });
  const { app } = await launchApp(SCREENS, folder, { standIn: p.standIn, hardwareId: HARDWARE }, CHROMIUM);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect
      .poll(
        () =>
          instanceLines(folder).some((l) => DRAWN.test(l)) &&
          lastStartPhases(folder).some((x) => x.what.includes('first painted revision')),
        {
          timeout: 90_000,
        },
      )
      .toBe(true);
    const hall = await outputPage(app);
    await outputReady(hall);
    const operatorReadyMs = Number(
      DRAWN.exec(instanceLines(folder).find((l) => DRAWN.test(l)) ?? '')?.[1] ?? NaN,
    );
    const hallFirstFrameMs =
      lastStartPhases(folder).find((x) => x.what.includes('first painted revision'))?.ms ?? NaN;
    await slowDown(app, [win, hall]);
    const go1 = await command(win, hall, { type: 'goLive', presentationId: p.presentationId, slideIndex: 0 });
    await win.waitForTimeout(600);
    const go2 = await command(win, hall, { type: 'goLive', presentationId: p.presentationId, slideIndex: 1 });
    const steps: { ack: number; paint: number }[] = [];
    for (let i = 0; i < 20; i++) {
      await win.waitForTimeout(250);
      steps.push(await command(win, hall, { type: i < 10 ? 'next' : 'back' }));
    }
    // The first video cue: cueVideo to every page it needs having its first frame ready.
    const c0 = Date.now();
    expect(
      (
        await win.evaluate(
          (mediaId) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'cueVideo', mediaId }),
          p.videoId,
        )
      ).ok,
    ).toBe(true);
    let cueReadyMs = NaN;
    await expect
      .poll(
        async () => {
          const cue = await win.evaluate(
            async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.videoCue,
          );
          if (cue && !cue.error && cue.required.every((id: string) => cue.ready.includes(id)))
            cueReadyMs = Date.now() - c0;
          return Number.isFinite(cueReadyMs);
        },
        { timeout: 30_000, intervals: [20] },
      )
      .toBe(true);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'cancelVideoCue' }));
    // Live Next and Back while the generated source is prepared (A30-SLOW-LAPTOP-NEXT).
    const during = await commandsDuringPreparation(win, hall, p.sourceId);
    const memory = await app.evaluate(({ app: a }) =>
      a.getAppMetrics().map((m) => ({ type: m.type, kb: m.memory.workingSetSize })),
    );
    const figures = {
      operatorReadyMs,
      hallFirstFrameMs,
      go1PaintMs: go1.paint,
      go2PaintMs: go2.paint,
      nextBackAckMedianMs: median(steps.map((s) => s.ack)),
      nextBackAckWorstMs: Math.max(...steps.map((s) => s.ack)),
      nextBackPaintMedianMs: median(steps.map((s) => s.paint)),
      nextBackPaintWorstMs: Math.max(...steps.map((s) => s.paint)),
      cueReadyMs,
      preparingCommandWorstMs: Math.max(...during.map((d) => d.ack)),
      mainMemoryMb: Math.round((memory.find((m) => m.type === 'Browser')?.kb ?? NaN) / 1024),
      totalMemoryMb: Math.round(memory.reduce((a, m) => a + m.kb, 0) / 1024),
    };
    record({ kind: cold ? 'cold' : 'warm', round, figures, steps, during, memory });
    return figures;
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

async function commandsDuringPreparation(win: Page, hall: Page, sourceId: string) {
  type Probe = PageGlobals & { a30Prep?: { pending: boolean; promise: Promise<EditSlidesResult> } };
  await win.evaluate((id) => {
    const g = globalThis as Probe;
    const state = { pending: true, promise: g.drashti.library.slidesForEdit(id) };
    g.a30Prep = state;
    const done = () => {
      state.pending = false;
    };
    void state.promise.then(done, done);
  }, sourceId);
  const out: { ack: number; paint: number }[] = [];
  for (let i = 0; i < 6; i++) {
    if (!(await win.evaluate(() => (globalThis as Probe).a30Prep?.pending === true))) break;
    out.push(await command(win, hall, { type: i % 2 ? 'back' : 'next' }));
  }
  const prepared = await win.evaluate(
    async () => (await (globalThis as Probe).a30Prep?.promise)?.ok ?? false,
  );
  expect(prepared, 'the generated PDF finished its preparation').toBe(true);
  expect(out.length, 'at least one live command while the source was prepared').toBeGreaterThan(0);
  return out;
}

/** The video cued, ready on every page, and played: its Go. */
async function playVideo(win: Page, videoId: string): Promise<void> {
  expect(
    (
      await win.evaluate(
        (mediaId) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'cueVideo', mediaId }),
        videoId,
      )
    ).ok,
  ).toBe(true);
  await expect
    .poll(
      async () => {
        const cue = await win.evaluate(
          async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.videoCue,
        );
        return cue && !cue.error && cue.required.every((id: string) => cue.ready.includes(id))
          ? cue.id
          : null;
      },
      { timeout: 30_000 },
    )
    .not.toBeNull();
  const cueId = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.videoCue?.id ?? '',
  );
  expect(
    (
      await win.evaluate(
        (id) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goVideoCue', cueId: id }),
        cueId,
      )
    ).ok,
  ).toBe(true);
}

test('a30 budgets: start, first Go, Next and Back, a video cue and live commands while a source is prepared', async () => {
  test.setTimeout(ROUNDS * 2 * 180_000 + 300_000);
  const p = await prepare();
  const all: Record<string, number>[] = [];
  for (let round = 0; round < ROUNDS; round++)
    for (const cold of [true, false]) all.push(await measuredStart(p, round, cold));
  const keys = Object.keys(all[0] ?? {});
  const medians = Object.fromEntries(keys.map((k) => [k, median(all.map((f) => f[k] ?? NaN))]));
  record({ kind: 'medians', rounds: ROUNDS, medians });
  // The product's own bound, in every mode: a live command answers within 250 ms, preparing or not.
  for (const f of all) {
    expect
      .soft(
        f['preparingCommandWorstMs'],
        `${MODE}: a live command while a source is prepared (A30-SLOW-LAPTOP-NEXT)`,
      )
      .toBeLessThanOrEqual(LIVE_COMMAND_MS);
    expect.soft(f['nextBackAckWorstMs'], `${MODE}: a live Next or Back`).toBeLessThanOrEqual(LIVE_COMMAND_MS);
  }
  const judged =
    SLOWED === 1
      ? medians
      : Object.fromEntries(
          Object.entries(medians).filter(([k]) => !['operatorReadyMs', 'hallFirstFrameMs'].includes(k)),
        );
  judge(`speed.${MODE}`, judged);
});

test('a30 budgets: memory after a show', async () => {
  test.skip(SHOW_MINUTES <= 0, 'A30_SHOW_MINUTES names the show length (30 for the budget)');
  test.setTimeout(SHOW_MINUTES * 60_000 + 600_000);
  const p = await prepare();
  const folder = mkdtempSync(join(tmpdir(), 'drashti-a30show-'));
  cpSync(p.folder, folder, { recursive: true });
  const { app } = await launchApp(SCREENS, folder, { standIn: p.standIn, hardwareId: HARDWARE }, CHROMIUM);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await slowDown(app, [win, hall]);
    const samples: { min: number; mainMb: number; totalMb: number; rss: number; heap: number }[] = [];
    const began = Date.now();
    let slide = 0;
    let lastVideo = -Infinity;
    let lastSample = -Infinity;
    while (Date.now() - began < SHOW_MINUTES * 60_000) {
      const t = Date.now() - began;
      // A slide every 5 s through the 24; every 2 minutes the 8 s video, cued and played.
      await command(win, hall, {
        type: 'goLive',
        presentationId: p.presentationId,
        slideIndex: slide++ % 24,
      });
      if (t - lastVideo >= 120_000) {
        lastVideo = t;
        await playVideo(win, p.videoId);
      }
      if (t - lastSample >= 30_000) {
        lastSample = t;
        const m = await app.evaluate(({ app: a }) => ({
          metrics: a.getAppMetrics().map((x) => ({ type: x.type, kb: x.memory.workingSetSize })),
          rss: process.memoryUsage().rss,
          heap: process.memoryUsage().heapUsed,
        }));
        samples.push({
          min: t / 60_000,
          mainMb: Math.round((m.metrics.find((x) => x.type === 'Browser')?.kb ?? NaN) / 1024),
          totalMb: Math.round(m.metrics.reduce((a, x) => a + x.kb, 0) / 1024),
          rss: Math.round(m.rss / 1048576),
          heap: Math.round(m.heap / 1048576),
        });
        record({ kind: 'show-sample', sample: samples.at(-1) });
      }
      await win.waitForTimeout(5000);
    }
    const last = samples.filter((s) => s.min >= SHOW_MINUTES - 1);
    const from2 = samples.filter((s) => s.min >= 2);
    const slope = (key: 'mainMb' | 'totalMb') => {
      const n = from2.length;
      const mx = from2.reduce((a, s) => a + s.min, 0) / n;
      const my = from2.reduce((a, s) => a + s[key], 0) / n;
      const num = from2.reduce((a, s) => a + (s.min - mx) * (s[key] - my), 0);
      const den = from2.reduce((a, s) => a + (s.min - mx) ** 2, 0);
      return den ? num / den : NaN;
    };
    const figures = {
      mainMemoryEndMb: median(last.map((s) => s.mainMb)),
      totalMemoryEndMb: median(last.map((s) => s.totalMb)),
      mainSlopeMbPerMin: slope('mainMb'),
      totalSlopeMbPerMin: slope('totalMb'),
    };
    record({ kind: 'show', minutes: SHOW_MINUTES, figures });
    judge(`show.${MODE}.${String(SHOW_MINUTES)}min`, figures);
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

/**
 * A30-MAIN-QUIT-CRASH (the lead, 19 Dec 2026: Main died on SIGSEGV as Drashti quit, and twice on SIGBUS, only on CI's
 * 3-CPU Mac VM): Drashti quits A30_QUITS times mid-show in this mode (slowed, software drawing or low memory), each
 * start a copy of the prepared folder: a slide live in the hall, the video played, Next and Back, then quit. The e2e
 * helpers' close fails a quit that ends in a crash (a signal, or a crash's exit code) and keeps its dump in this test's
 * own folder (DRASHTI_TEST_CRASH_DUMPS). None may crash.
 */
test('a30 quit: Drashti quits mid-show without a crash (A30-MAIN-QUIT-CRASH)', async () => {
  test.skip(QUITS <= 0, 'A30_QUITS names how many quits (20 for a run)');
  test.setTimeout(QUITS * 120_000 + 300_000);
  const p = await prepare();
  const crashes: string[] = [];
  for (let i = 1; i <= QUITS; i++) {
    const folder = mkdtempSync(join(tmpdir(), 'drashti-a30quit-'));
    cpSync(p.folder, folder, { recursive: true });
    const { app } = await launchApp(SCREENS, folder, { standIn: p.standIn, hardwareId: HARDWARE }, CHROMIUM);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const hall = await outputPage(app);
      await outputReady(hall);
      await slowDown(app, [win, hall]);
      await command(win, hall, { type: 'goLive', presentationId: p.presentationId, slideIndex: 0 });
      await playVideo(win, p.videoId);
      for (let step = 0; step < 4; step++) await command(win, hall, { type: step % 2 ? 'back' : 'next' });
      await win.waitForTimeout(1000);
    } finally {
      const quit = await app.close().then(
        () => null,
        (error: unknown) => String(error),
      );
      record({ kind: 'quit', quit: i, crashed: quit !== null, ...(quit ? { error: quit } : {}) });
      if (quit) crashes.push(`quit ${String(i)}: ${quit}`);
      rmSync(folder, { recursive: true, force: true });
    }
  }
  expect(crashes, `${MODE}: quits that ended in a crash (A30-MAIN-QUIT-CRASH)`).toEqual([]);
});

/** The built app (out/) by part, and, when given, the packaged app and its installer: never bigger than alpha.29's. */
test('a30 budgets: size', () => {
  const root = process.env['DRASHTI_E2E_APP_DIR'] ?? '.';
  // Each file once (an app bundle's frameworks hold symlinked folders, never followed): its own bytes.
  const bytes = (dir: string): number => {
    if (!existsSync(dir)) return NaN;
    const seen = new Set<string>();
    let total = 0;
    for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const s = lstatSync(join(e.parentPath, e.name));
      const id = `${String(s.dev)}:${String(s.ino)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      total += s.size;
    }
    return total;
  };
  const figures: Record<string, number> = {
    outMainKb: Math.round(bytes(join(root, 'out', 'main')) / 1024),
    outPreloadKb: Math.round(bytes(join(root, 'out', 'preload')) / 1024),
    outRendererKb: Math.round(bytes(join(root, 'out', 'renderer')) / 1024),
  };
  const packaged = process.env['A30_PACKAGED_APP'];
  if (packaged) {
    figures['appAsarKb'] = Math.round(
      statSync(join(packaged, 'Contents', 'Resources', 'app.asar')).size / 1024,
    );
    figures['resourcesKb'] = Math.round(bytes(join(packaged, 'Contents', 'Resources')) / 1024);
    figures['appKb'] = Math.round(bytes(packaged) / 1024);
  }
  const installer = process.env['A30_INSTALLER'];
  if (installer) figures['installerKb'] = Math.round(statSync(installer).size / 1024);
  record({ kind: 'size', figures });
  judge('size', figures);
});
