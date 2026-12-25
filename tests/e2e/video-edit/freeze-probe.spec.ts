import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  letTimePass,
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Does the operator window stop drawing while an output opens and starts a video (the lead, 16 Dec evening)? A Mac
 * check (skipped elsewhere: the lead's F1 ruling) since F1, WarmUp.tsx's batches (sc-a11y-2): a hall screen's warm-up
 * painted its ~230 scenes in one frame, and the GPU process, one for every window, drew none other for up to 1.05 s.
 * sc-maxgpu-2 saw the operator page draw no frame for 965 ms on this Mac while
 * operator-motion-items.spec.ts M1-10's windowed Main Hall (the main display) started its 40 s video, and
 * GitHub's runners show 400-1000+ ms there. Here, as M1-10 launches (launchMotionApp: the GPU compositing switch on,
 * windowed outputs, a pretend second display, CI's 1024 x 645), every frame the operator page draws (its own rAF), a
 * 10 ms timer in that page (is its main thread free while no frame comes?), the same in the main process, and the
 * output page's own frames, in wall-clock ms. Each phase prints one FREEZE_PROBE line: its gaps over 100 ms, where
 * they fall from the phase's start, and the longest. Written to run unchanged on alpha.28 (d516cc4d0a) too.
 * FREEZE_MAX_MS: the operator page's longest gap allowed, by default 500 ms (alpha.29 before F1: 650-1046 ms on
 * this Mac, GitHub's 400-1000+; alpha.28 ≤ 251; F1 ≤ 250, its red-first proof's limit). FREEZE_PROBE_APART=1 also
 * runs the second order (the output settled before its video: never a long gap, measured only).
 *
 * Run only when asked: DRASHTI_E2E_FREEZE_PROBE=1 (the lead's ruling, 16 Dec 23:1x, ledger L12, known issue K23). Its
 * bar means something only on a real GPU: F1 is reverted for alpha.29, after GitHub's Mac (pc1f) drew each of its batches'
 * frames in 100-800 ms. The operator window's ~1 s pause as an output opens and plays is then back, as K23 says, and
 * GitHub's virtual GPU shows 1.4-2.3 s there. FREEZE_MAX_MS's 500 ms is unchanged for when it runs.
 */

const ENV = {
  DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
};
const GAP_MS = 100;

/** A long animation frame: its start (wall-clock ms), length, and its script and render times (ms). */
interface LongFrame {
  at: number;
  ms: number;
  script: number;
  render: number;
  blocking: number;
}
interface Probe {
  raf: number[];
  tick: number[];
  unseen: number[];
  long: LongFrame[];
}
type ProbeGlobals = typeof globalThis & { __freezeProbe?: Probe };

/** Start recording in a page: each frame, a 10 ms timer, and when the page is not seen or not focused. */
const recordPage = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as ProbeGlobals;
    if (g.__freezeProbe) return;
    const probe: Probe = { raf: [], tick: [], unseen: [], long: [] };
    g.__freezeProbe = probe;
    const now = () => performance.timeOrigin + performance.now();
    // Long animation frames (as sc-band-2's probe): little script and render in a long one = a compositor or GPU wait.
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          const f = e as PerformanceEntry & {
            renderStart?: number;
            blockingDuration?: number;
            scripts?: { duration: number }[];
          };
          if (f.duration < 100) continue;
          probe.long.push({
            at: performance.timeOrigin + f.startTime,
            ms: Math.round(f.duration),
            script: Math.round((f.scripts ?? []).reduce((n, x) => n + x.duration, 0)),
            render: Math.round(f.renderStart ? f.startTime + f.duration - f.renderStart : 0),
            blocking: Math.round(f.blockingDuration ?? 0),
          });
        }
      }).observe({ type: 'long-animation-frame', buffered: false });
    } catch {
      // No long-animation-frame entries in this Chromium: the frames and timers still say it.
    }
    const frame = () => {
      probe.raf.push(now());
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    setInterval(() => {
      probe.tick.push(now());
      if (document.visibilityState !== 'visible' || !document.hasFocus()) probe.unseen.push(now());
    }, 10);
  });
const readPage = (page: Page) =>
  page.evaluate(() => {
    const probe = (globalThis as ProbeGlobals).__freezeProbe;
    return probe
      ? { raf: [...probe.raf], tick: [...probe.tick], unseen: [...probe.unseen], long: [...probe.long] }
      : null;
  });
// Its timer started on Main's own turn (setImmediate), never inside the call into Main (e2e-main-evaluate.test.ts).
const recordMain = (app: ElectronApplication) =>
  app.evaluate(
    () =>
      new Promise<void>((started) => {
        setImmediate(() => {
          const g = globalThis as typeof globalThis & { __freezeMain?: number[] };
          if (!g.__freezeMain) {
            const ticks: number[] = [];
            g.__freezeMain = ticks;
            setInterval(() => ticks.push(Date.now()), 10);
          }
          started();
        });
      }),
  );
const readMain = (app: ElectronApplication) =>
  app.evaluate(() => [
    ...((globalThis as typeof globalThis & { __freezeMain?: number[] }).__freezeMain ?? []),
  ]);
const windows = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => ({
      title: w.getTitle(),
      bounds: w.getBounds(),
      visible: w.isVisible(),
      focused: w.isFocused(),
    })),
  );

/** Gaps over GAP_MS between from and to, as [start from `from`, length], and the longest. */
function gaps(times: readonly number[], from: number, to: number) {
  const inside = times.filter((t) => t >= from - 1000 && t <= to);
  const found: [number, number][] = [];
  let longest = 0;
  for (let i = 1; i < inside.length; i++) {
    const a = inside[i - 1] ?? 0,
      b = inside[i] ?? 0;
    if (b < from) continue;
    const gap = b - a;
    longest = Math.max(longest, gap);
    if (gap > GAP_MS) found.push([Math.round(a - from), Math.round(gap)]);
  }
  // A recorder that stopped altogether: the time from its last mark to the phase's end counts too.
  const last = inside.at(-1);
  if (last !== undefined && to - last > GAP_MS) {
    found.push([Math.round(last - from), Math.round(to - last)]);
    longest = Math.max(longest, to - last);
  }
  return { longest: Math.round(longest), found, count: inside.filter((t) => t >= from).length };
}

/** When an output page's video was first seen playing past `past` seconds (wall-clock ms). */
async function playing(app: ElectronApplication, past = 0.5, timeout = 20_000): Promise<number> {
  let at = 0;
  await expect
    .poll(
      async () => {
        for (const page of outputPages(app)) {
          at = await page
            .evaluate(
              (p) =>
                [...document.querySelectorAll('video')].some((v) => !v.paused && v.currentTime > p)
                  ? Date.now()
                  : 0,
              past,
            )
            .catch(() => 0);
          if (at) return at;
        }
        return 0;
      },
      { timeout, intervals: [20], message: 'an output plays the video' },
    )
    .toBeGreaterThan(0);
  return at;
}

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Phase {
  name: string;
  from: number;
  to: number;
  marks: Record<string, number>;
}

async function report(app: ElectronApplication, win: Page, phases: Phase[]) {
  const operator = await readPage(win);
  const outputs = await Promise.all(outputPages(app).map((p) => readPage(p).catch(() => null)));
  const main = await readMain(app);
  let worst = 0;
  for (const phase of phases) {
    const line = {
      phase: phase.name,
      fromEpoch: Math.round(phase.from),
      ms: Math.round(phase.to - phase.from),
      marks: Object.fromEntries(Object.entries(phase.marks).map(([k, v]) => [k, Math.round(v - phase.from)])),
      operatorFrames: operator ? gaps(operator.raf, phase.from, phase.to) : null,
      operatorTimer: operator ? gaps(operator.tick, phase.from, phase.to) : null,
      operatorUnseen: operator
        ? operator.unseen.filter((t) => t >= phase.from && t <= phase.to).length
        : null,
      operatorLong: operator
        ? operator.long
            .filter((f) => f.at >= phase.from && f.at <= phase.to)
            .map((f) => ({ ...f, at: Math.round(f.at - phase.from) }))
        : null,
      mainTimer: gaps(main, phase.from, phase.to),
      outputFrames: outputs.map((o) => (o ? gaps(o.raf, phase.from, phase.to) : null)),
    };
    worst = Math.max(worst, line.operatorFrames?.longest ?? 0);
    console.log(`FREEZE_PROBE ${JSON.stringify(line)}`);
  }
  console.log(`FREEZE_PROBE_WINDOWS ${JSON.stringify(await windows(app))}`);
  return worst;
}

async function start() {
  const folder = test.info().outputPath('profiles');
  mkdirSync(folder, { recursive: true });
  const { app } = await launchApp(ENV, mkdtempSync(join(folder, 'profile-')));
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-freeze-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder freeze clip.webm'), {
    seconds: 40,
    hue: 200,
    tone: 440,
  });
  const [mediaId = ''] = await importAndGetIds(win, [file]);
  expect(mediaId).not.toBe('');
  await win.bringToFront();
  await recordPage(win);
  await recordMain(app);
  await letTimePass(win, 1500, 'the recorders start before anything is asked');
  return { app, win, mediaId };
}

const video = (mediaId: string) => ({
  type: 'setBackground',
  background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
});

/** Then the video again, twice, with the output warm: cleared, a rest, and played. */
async function replays(app: ElectronApplication, win: Page, mediaId: string, phases: Phase[]) {
  for (const round of [2, 3]) {
    await dispatch(win, { type: 'clearLayer', layer: 'background' });
    await letTimePass(win, 2500, 'the cleared output rests before the video again');
    const from = Date.now();
    await dispatch(win, video(mediaId));
    const plays = await playing(app);
    await letTimePass(win, 2000, 'the frames after the video has started are measured');
    phases.push({ name: `video again ${String(round)}`, from, to: Date.now(), marks: { playing: plays } });
  }
}

/** After the app has quit: its log's lines on outputs opening, warming up and drawing, with their wall-clock ms. */
function logLines() {
  const file = test.info().outputPath('drashti-1.log');
  if (!existsSync(file)) return;
  const wanted =
    /Opening output|Warm-up|first painted|first frame|drew on the screen|no first frame|hung|not answering/u;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const at = Date.parse(line.slice(0, 24));
    if (wanted.test(line) && Number.isFinite(at))
      console.log(`FREEZE_PROBE_LOG ${JSON.stringify({ at, line: line.slice(25, 200) })}`);
  }
}

const limit = Number(process.env['FREEZE_MAX_MS'] ?? 500);

test.skip(
  process.platform !== 'darwin' || process.env['DRASHTI_E2E_FREEZE_PROBE'] !== '1',
  'a Mac check, run when asked (DRASHTI_E2E_FREEZE_PROBE=1): L12, K23',
);

/*
 * FREEZE_TRACE=<file> (optional): Chromium's trace of the first test's "open and play" (its GPU process's tasks, the
 * compositors', the video's), a mark in the operator page to find its process by. Read by hand; nothing judged.
 */
const traceFile = process.env['FREEZE_TRACE'] ?? '';
async function startTrace(app: ElectronApplication, win: Page) {
  if (!traceFile) return;
  await app.evaluate(async ({ contentTracing }) => {
    await contentTracing.startRecording({
      included_categories: [
        'toplevel',
        'gpu',
        'gpu.angle',
        'viz',
        'cc',
        'media',
        'blink.user_timing',
        'disabled-by-default-gpu.service',
      ],
      excluded_categories: ['*'],
      recording_mode: 'record-until-full',
      trace_buffer_size_in_kb: 400 * 1024,
    });
  });
  await win.evaluate(() => performance.mark('freeze-probe-operator'));
}
async function stopTrace(app: ElectronApplication) {
  if (!traceFile) return;
  await app.evaluate(async ({ contentTracing }, f) => {
    await contentTracing.stopRecording(f);
  }, traceFile);
  console.log(`FREEZE_PROBE_TRACE ${traceFile}`);
}

test('M1-10 order: the output opens and its video starts at once', async () => {
  test.setTimeout(240_000);
  const { app, win, mediaId } = await start();
  try {
    const phases: Phase[] = [];
    await startTrace(app, win);
    const from = Date.now();
    await setUpScreen(win, 'Main Hall', 0);
    const opened = Date.now();
    await dispatch(win, video(mediaId));
    const sent = Date.now();
    await expect.poll(() => outputPages(app).length, { timeout: 20_000 }).toBeGreaterThan(0);
    for (const page of outputPages(app)) await recordPage(page).catch(() => undefined);
    // The hall draws the show only once its warm-up (8 s at most) and settle (6 s) are over: waited for first, as
    // M1-10 does, so the video's own wait keeps its 20 s on a slow Mac (sc-run3-2's audit; the lead, 16 Dec 21:45). It
    // watches the output page only. The video was asked for at once as before, and the phase still runs from the
    // opening to 3 s after the video plays: the same window, measured as before.
    for (const page of outputPages(app)) await outputReady(page);
    const plays = await playing(app);
    await letTimePass(win, 3000, 'the frames after the video has started are measured');
    phases.push({ name: 'open and play', from, to: Date.now(), marks: { opened, sent, playing: plays } });
    await stopTrace(app);
    await replays(app, win, mediaId, phases);
    const worst = await report(app, win, phases);
    if (limit > 0)
      expect(worst, 'the operator page’s longest time without a frame').toBeLessThanOrEqual(limit);
  } finally {
    await app.close();
    logLines();
  }
});

test('apart: the output opens, settles, then its video starts', async () => {
  test.skip(process.env['FREEZE_PROBE_APART'] !== '1', 'measured only, when asked (FREEZE_PROBE_APART=1)');
  test.setTimeout(240_000);
  const { app, win, mediaId } = await start();
  try {
    const phases: Phase[] = [];
    let from = Date.now();
    await setUpScreen(win, 'Main Hall', 0);
    const opened = Date.now();
    await expect.poll(() => outputPages(app).length, { timeout: 20_000 }).toBeGreaterThan(0);
    for (const page of outputPages(app)) await recordPage(page).catch(() => undefined);
    await letTimePass(win, 6000, 'the output opens and settles, its warm-up measured');
    phases.push({ name: 'open', from, to: Date.now(), marks: { opened } });
    // Past the open phase's window: the hall's warm-up and settle over before its video (as above), the next window
    // started after it.
    for (const page of outputPages(app)) await outputReady(page);
    from = Date.now();
    await dispatch(win, video(mediaId));
    const plays = await playing(app);
    await letTimePass(win, 3000, 'the frames after the video has started are measured');
    phases.push({ name: 'first video', from, to: Date.now(), marks: { playing: plays } });
    await replays(app, win, mediaId, phases);
    const worst = await report(app, win, phases);
    if (limit > 0)
      expect(worst, 'the operator page’s longest time without a frame').toBeLessThanOrEqual(limit);
  } finally {
    await app.close();
    logLines();
  }
});
