import { DEFAULT_DARK, DEFAULT_LIGHT } from './seeing/approved-appearance-axis';
import type { ElectronApplication, Locator, Page, TestInfo } from '@playwright/test';
import { _electron as electron, expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { cpus, getPriority, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  priorityWords,
  watchWorker,
  workerLagLine,
  workerPriorityLine,
} from '../../../src/main/testing/processes/worker-lag';
import { WARMING_STALE_MS } from '../../../src/main/outputs/watch/heartbeat';
import type { DrashtiBridge } from '../../../src/shared/bridge/bridge';
import type { AccessStandIn } from '../../access-standin';
import { type AccessOptions, letInBeforeStart, sayIfFirstCheckMissed } from './access';
import type { EngineState } from '../../../src/shared/engine/state';
import { sayCrashIps } from '../start-and-quit/crash-ips';
import { instanceLines, logLines, showFaults } from './log-lines';
import { LeftRunning } from './left-running';
import { selectLiveTool } from './seeing/live-tools';
import { pEvidenceWanted } from './p-evidence';
import { slowQuitStacks, slowQuitWho } from './slow-quit';
import { E2E_DPR, sizeAtScale } from './seeing/window-size';

/** Globals inside our pages, for code passed to page.evaluate(). */
export type PageGlobals = typeof globalThis & { drashti: DrashtiBridge };

/** Globals inside an output window: its history of painted engine revisions. */
export type OutputGlobals = typeof globalThis & {
  drashtiPaintLog?: { rev: number; sentAt: number; committedAt: number; paintedAt: number; wallAt: number }[];
  /** Frames that came late since the page loaded. */
  drashtiLateFrames?: number;
};

/**
 * Local runs are quiet: the app never becomes the active app or covers the
 * screen of whoever is using the computer (src/main/windows/quiet.ts). CI
 * runs it as an operator would, unless DRASHTI_E2E_QUIET=1 (to check the
 * quiet mode itself: scripts/quiet-check.mjs). DRASHTI_E2E_LOUD=1 runs
 * locally as CI does, only when the person at the computer has agreed to it.
 */
export const QUIET =
  process.env['DRASHTI_E2E_LOUD'] !== '1' &&
  (process.env['CI'] === undefined || process.env['DRASHTI_E2E_QUIET'] === '1');

/**
 * For a test that needs real focus, a real full-screen output or a whole
 * display: it runs on CI, and is skipped in quiet local runs.
 */
export function needsRealScreen(): void {
  test.skip(QUIET, 'Needs real focus or a full-screen output: runs on CI (or with DRASHTI_E2E_LOUD=1)');
}

/**
 * Environment for the app under test. ELECTRON_RUN_AS_NODE is removed because
 * some parents (for example VS Code's extension host) set it, and it would
 * start Electron as plain Node.
 */
/** Preserve CI's dark/light fixture axis after the owner retired the old catalogue names. */
export const RUN_APPEARANCE =
  process.env['DRASHTI_TEST_APPEARANCE'] === 'black'
    ? DEFAULT_DARK.id
    : process.env['DRASHTI_TEST_APPEARANCE'] === 'white'
      ? DEFAULT_LIGHT.id
      : process.env['DRASHTI_TEST_APPEARANCE'];

function appEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  }
  if (RUN_APPEARANCE !== undefined) env['DRASHTI_TEST_APPEARANCE'] = RUN_APPEARANCE;
  // Explicit per-test choices, including OWN_APPEARANCE's empty override, still take precedence.
  const combined = { ...env, ...extra };
  const choice = combined['DRASHTI_TEST_APPEARANCE'];
  if (choice === 'black' || choice === 'white')
    combined['DRASHTI_TEST_APPEARANCE'] = choice === 'black' ? DEFAULT_DARK.id : DEFAULT_LIGHT.id;
  return combined;
}

/**
 * For a test of what Drashti starts in by itself (Follow the computer, the default, a choice kept over a
 * restart): no test appearance, whatever the run's own switch. CI's Black job (Session 41) starts every other
 * Drashti in Black (DRASHTI_TEST_APPEARANCE=black), which would hide what such a test checks.
 */
export const OWN_APPEARANCE = { DRASHTI_TEST_APPEARANCE: '' } as const;

/**
 * For a test of a library as an operator's starts (Session 50): without Drashti's two placeholder
 * presentations ("Language test slides" and "Sample kirtan (placeholder)", src/main/db/base/seed.ts), which a new
 * library no longer has. Every other Drashti the tests start has them (DRASHTI_TEST_SEED_PLACEHOLDERS, set by
 * launchApp). Whether a library has them is decided at its first start: a restart keeps what it began with,
 * whatever it is given then.
 */
export const NO_PLACEHOLDERS = { DRASHTI_TEST_SEED_PLACEHOLDERS: '' } as const;

/**
 * Launch the built app (out/), with a fresh data folder unless one is given (to test restarts).
 * The setup wizard, which opens by itself on a first start, stays shut unless a test asks for it
 * (DRASHTI_TEST_NO_WIZARD: '0'), Drashti starts as Main without asking (DRASHTI_ROLE), and a new
 * library has the placeholder presentations the tests use (unless NO_PLACEHOLDERS). Keep these
 * screens? (Session 50) is asked only in a test about it (DRASHTI_TEST_KEEP_SCREENS: '1'): elsewhere a
 * screen change stands at once, as before. Displays set themselves (Session 55) only in a test about it
 * (DRASHTI_TEST_AUTO_SCREENS: '1'): elsewhere a test's screens are its own. Quiet locally (see QUIET).
 */
export async function launchApp(
  extraEnv: Record<string, string> = {},
  userDataDir?: string,
  // Let in through a stand-in list before it starts (Session 54, tests/e2e/helpers/access.ts): as the placeholder person
  // unless a spec says otherwise (locked, the owner, another Gmail), on that data folder's own list.
  access: AccessOptions = {},
  // Pixel fixtures can pin a colour space without changing the regular application's defaults.
  chromiumArgs: string[] = [],
): Promise<{ app: ElectronApplication; userData: string; access: AccessStandIn }> {
  const running = currentTest();
  // A Drashti an earlier test left running (leak8): closed first, and that test named.
  await leftRunning.closeAll(running);
  sweepDataFolders(running, userDataDir);
  const userData = userDataDir ?? mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  const version = extraEnv['DRASHTI_TEST_VERSION'];
  const lock = await letInBeforeStart(userData, version ? { version, ...access } : access);
  // A run with classic scrollbars (C014): DRASHTI_E2E_CLASSIC_SCROLLBARS=1 asks AppKit for them in this process only;
  // the Mac's own setting stays as it is. Only a Mac has that request, and no CSS scrollbar stands in for it.
  const classic = process.env['DRASHTI_E2E_CLASSIC_SCROLLBARS'] === '1';
  if (classic && process.platform !== 'darwin')
    throw new Error('DRASHTI_E2E_CLASSIC_SCROLLBARS asks AppKit for classic scrollbars: this Mac only');
  // One device pixel per CSS pixel, as CI's computers draw (GA28b, 13 Dec 2026): DRASHTI_E2E_DPR1=1 asks this run for it.
  // Or as Windows at 125 or 150 %: DRASHTI_E2E_DPR=1.25 (window-size.ts).
  const dpr = E2E_DPR !== '' ? E2E_DPR : process.env['DRASHTI_E2E_DPR1'] === '1' ? '1' : '';
  // Its start, by this computer's clock: a crash report written since is this start's (CRASH-IPS, crash-ips.ts).
  const launchedAt = Date.now();
  const app = await electron.launch({
    // Another build of Drashti can be run instead (an earlier commit's, for audience-pixels.spec.ts).
    args: [
      ...(dpr === '' ? [] : [`--force-device-scale-factor=${dpr}`]),
      ...chromiumArgs,
      process.env['DRASHTI_E2E_APP_DIR'] ?? '.',
      ...(classic ? ['-AppleShowScrollBars', 'Always'] : []),
    ],
    env: appEnv({
      DRASHTI_USER_DATA_DIR: userData,
      DRASHTI_NO_QUIT_CONFIRM: '1',
      DRASHTI_TEST_NO_WIZARD: '1',
      // Put it back's 10 s after Clear all on a clock the test moves on (alpha.27, item 7): no test races its end.
      // launch.spec.ts opens without it, as an installed Drashti does; put-back-offer.spec.ts runs the real clock too.
      DRASHTI_TEST_PUT_BACK: 'held',
      DRASHTI_TEST_KEEP_SCREENS: '0',
      DRASHTI_TEST_AUTO_SCREENS: '0',
      DRASHTI_TEST_QUIET: QUIET ? '1' : '0',
      // A first start asks whether the computer is Main or a node (Session 13): tests are Main
      // unless they say otherwise (tests/e2e/helpers/shows/nodes.ts starts nodes).
      DRASHTI_ROLE: 'main',
      // The placeholder presentations, which a new library starts without (Session 50): the tests' slides.
      DRASHTI_TEST_SEED_PLACEHOLDERS: '1',
      // Stage on at a new library's start, as it was before alpha.22, until a spec turns it (an installed Drashti
      // starts with it off: stage-switch.spec.ts starts so, with '').
      DRASHTI_TEST_STAGE_AT_START: 'on',
      // Calm as every new data folder started before alpha.24, until a spec asks with '' (an installed Drashti's new
      // install starts Lively: motion.spec.ts's new-install test).
      DRASHTI_TEST_MOTION_AT_START: 'calm',
      // CI's Windows keeps the tests' data folders on D:, another drive than its own: said only to a test that asks
      // with '' (hard-disk.strict.ts).
      DRASHTI_TEST_LIBRARY_DRIVE: 'said',
      // Crash files go into the test's own output folder (Session 39), which Playwright keeps only when the
      // test fails (playwright.config.ts, preserveOutput), so a failed run's report carries them.
      ...crashFilesHere(),
      // And its log, line by line, from its first (alpha.21).
      ...logCopyHere(),
      // The stand-in list and this computer's pretend hardware id (Session 54).
      ...lock.env,
      ...extraEnv,
    }),
  });
  if (E2E_DPR !== '') {
    // Playwright's own sizing would draw the page at one pixel to a pixel again (window-size.ts).
    const keepScale = (page: Page): void => {
      page.setViewportSize = async (size) => {
        await sizeAtScale(app, page, size);
      };
    };
    app.windows().forEach(keepScale);
    app.on('window', keepScale);
  }
  if (running) {
    leftRunning.started(app, running);
    app.once('close', () => leftRunning.closed(app));
  }
  sayIfItStops(app, launchedAt);
  redOnAShowFault(app, userData);
  sayIfQuittingIsSlow(app, userData, launchedAt);
  // A first access check with no answer, said in the test's output (Session 55, question 36).
  sayIfFirstCheckMissed(app, userData);
  // The worker's own lateness while it runs (A item 19, src/main/testing/processes/worker-lag.ts): said only past a second.
  sayIfWorkerLate(app, running);
  dataFolderOf.set(app, userData);
  followDataFolder(app, userData, running, userDataDir === undefined);
  return { app, userData, access: lock.standIn };
}

/**
 * Drashtis a test left running (leak8, left-running.ts): rc1's full native #1 found two on CI's Mac for most of a
 * worker's life (1.4-2.0 GB free of 7). Each is closed as a later test starts one, and the test that left it named in a
 * LEFT_RUNNING line; one that will not close is stopped dead, as killApp does.
 */
const leftRunning = new LeftRunning<ElectronApplication, TestInfo>({
  named: (t) => `${basename(t.file)}:${String(t.line)} ${t.title}`.slice(0, 200),
  say: (line) => {
    console.log(line);
  },
  stopDead: (app) => killApp(app),
});

/** A data folder launchApp made, the test that last started a Drashti on it, and how many of those are running. */
interface DataFolder {
  folder: string;
  test: TestInfo;
  open: number;
}

/*
 * Each test's data folders go once the test has passed (Session 54, after the gate of 28 Oct 2026). CI runs every
 * spec in one run, whose temporary folder goes only at its end (tests/global-setup.ts): without this, every test's
 * data folder, about 10 MB (Chromium's GPU caches the most), stays on the CI machine's disk for the whole run, some
 * 7 GB by its 650th test. A failed test's stay, for its report; so does one with a Drashti still running on it (one
 * started again on it counts too), and one a later test starts a Drashti on, which becomes that test's. They go at
 * the next launchApp of a later test (nothing of a test runs after it ends), at once and never waited for: one still
 * held (Windows keeps a quit Drashti's files a moment) is left, as the last test's are, for the run's own folder.
 */
const dataFolders: DataFolder[] = [];

/** Count the Drashtis on a data folder this launchApp made (`made`), or on one made by an earlier launchApp. */
function followDataFolder(
  app: ElectronApplication,
  folder: string,
  test: TestInfo | null,
  made: boolean,
): void {
  if (!test) return;
  let d = dataFolders.find((f) => f.folder === folder);
  if (!d && made) {
    d = { folder, test, open: 0 };
    dataFolders.push(d);
  }
  if (!d) return;
  const followed = d;
  followed.test = test;
  followed.open++;
  app.once('close', () => {
    followed.open--;
  });
}

function sweepDataFolders(running: TestInfo | null, startingOn: string | undefined): void {
  for (let i = dataFolders.length - 1; i >= 0; i--) {
    const d = dataFolders[i];
    if (!d || d.test === running || d.folder === startingOn) continue;
    dataFolders.splice(i, 1);
    if (d.open > 0 || d.test.status !== d.test.expectedStatus) continue;
    try {
      // No retries: each would wait (Node waits longer at each), at the start of a test.
      rmSync(d.folder, { recursive: true, force: true });
    } catch {
      // Still held: the run's own folder takes it at the end.
    }
  }
}

/** The test running now, or null outside one. */
function currentTest(): TestInfo | null {
  try {
    return test.info();
  } catch {
    return null;
  }
}

/** The running test's own folder for crash files, or nothing outside a test. */
function crashFilesHere(): { DRASHTI_TEST_CRASH_DUMPS?: string } {
  try {
    return { DRASHTI_TEST_CRASH_DUMPS: test.info().outputPath('crash-files') };
  } catch {
    return {};
  }
}

/** How many Drashtis each test has started: each start's log copy has its own number. */
const logCopies = new WeakMap<TestInfo, number>();

/**
 * The running test's own copy of this Drashti's log (alpha.21, the owner's Q60-57: three rare flaky tests of
 * alpha.20.1 could not be given a cause, as a failed test kept no log), kept as the crash files are, only when the
 * test fails: drashti-1.log for its first start, drashti-2.log for the next (a node, or a start again). Nothing
 * outside a test.
 */
function logCopyHere(): { DRASHTI_TEST_LOG_COPY?: string } {
  const running = currentTest();
  if (!running) return {};
  const n = (logCopies.get(running) ?? 0) + 1;
  logCopies.set(running, n);
  return { DRASHTI_TEST_LOG_COPY: running.outputPath(`drashti-${String(n)}.log`) };
}

/** Quitting this long is said, with the end of Drashti's own log (a quit that took 60 s once on CI Windows). */
const SLOW_QUIT_MS = 20_000;

/**
 * Closing Drashti: a slow quit is said, and a quit that ends in a crash (a signal, or a crash's exit code) fails
 * the test that closed it (Session 37: quit.spec's restarted Drashti had quit on SIGSEGV unseen since Session 31,
 * as the test passed). A Drashti stopped dead on purpose (killApp, killMainOnly) is never asked.
 */
function sayIfQuittingIsSlow(app: ElectronApplication, userData: string, launchedAt: number): void {
  const close = app.close.bind(app);
  app.close = async () => {
    // Asked for before closing: once closed, Playwright no longer gives it.
    const child = app.process();
    const running = currentTest();
    const timer = setTimeout(() => {
      const tail = existsSync(join(userData, 'logs')) ? logLines(userData).slice(-40).join('\n') : '(no log)';
      console.log(
        `Drashti has taken over ${String(SLOW_QUIT_MS / 1000)} s to quit. The end of its log:\n${tail}`,
      );
      // What it waits on, read once (slow-quit.ts): said here and kept with the test (slow-quit.txt), then the main
      // process's stacks kept too (slow-quit-stacks.txt). The close is not held for them; nothing here fails a test.
      void (async () => {
        const who = await slowQuitWho(child);
        console.log(`What Drashti's slow quit waits on:\n${who}`);
        await running?.attach('slow-quit.txt', {
          body: `${who}\n\nThe end of Drashti's log:\n${tail}\n`,
          contentType: 'text/plain',
        });
        await running?.attach('slow-quit-stacks.txt', {
          body: await slowQuitStacks(child),
          contentType: 'text/plain',
        });
      })().catch(() => undefined);
    }, SLOW_QUIT_MS);
    try {
      await close();
    } finally {
      clearTimeout(timer);
    }
    const crashed = child.signalCode !== null || (child.exitCode !== null && child.exitCode !== 0);
    // Its macOS crash report said first (CRASH-IPS, at most CRASH_IPS_WAIT_MS), so the line is this test's own.
    if (crashed && diedUnasked(app, child.exitCode, child.signalCode))
      await sayCrashReport(app, launchedAt, child.pid);
    if (crashed && !killed.has(app) && quitCrashNoted(child.pid))
      throw new Error(
        `Drashti crashed as it quit: exit code ${String(child.exitCode)}, signal ${String(child.signalCode)}. Run again with DRASHTI_TEST_CRASH_DUMPS to keep its dump (README, "End-to-end tests").`,
      );
  };
}

/** The worker's priority, said once per worker (WORKER_PRIORITY) and in each WORKER_LAG line. */
let workerPriority: string | null = null;

/**
 * The test worker late by a second or more while this Drashti ran (A item 19): a WORKER_LAG line in the test's
 * output, as its Drashti closes, so a starved worker (CI's Windows starts it below normal) is told from a late app.
 * Log only: nothing waits on it, nothing fails by it.
 */
function sayIfWorkerLate(app: ElectronApplication, running: TestInfo | null): void {
  if (workerPriority === null) {
    try {
      workerPriority = priorityWords(getPriority());
    } catch {
      workerPriority = 'unknown';
    }
    console.log(workerPriorityLine(workerPriority, cpus().length, process.platform));
  }
  const stop = watchWorker();
  const named = running ? `${basename(running.file)}:${String(running.line)}` : 'outside a test';
  app.once('close', () => {
    const line = workerLagLine(named, stop(), workerPriority ?? 'unknown', cpus().length);
    if (line) console.log(line);
  });
}

/** Apps the tests stop dead on purpose (killApp). */
const killed = new WeakSet<ElectronApplication>();

/**
 * A death on a Mac that no test asked for (not killApp's or killMainOnly's): on a signal, or with no exit code. Its
 * crash report is then looked for (sayCrashReport).
 */
function diedUnasked(app: ElectronApplication, code: number | null, signal: string | null): boolean {
  return process.platform === 'darwin' && !killed.has(app) && (signal !== null || code === null);
}

/** Each Drashti's crash report, looked for once: the death's exit and a quit after it wait on the same look. */
const crashReports = new WeakMap<ElectronApplication, Promise<void>>();

/**
 * The crash report macOS writes of Drashti's main process (the lead's (i), 17 Dec 2026: alpha.29's CI Mac saw Main
 * die on SIGBUS and SIGSEGV, new since alpha.28, with no stack): one CRASH-IPS line, its exception, faulting address
 * and crashed thread's top frames, or CRASH-IPS none (crash-ips.ts). Waited for at most CRASH_IPS_WAIT_MS. Log only.
 */
function sayCrashReport(
  app: ElectronApplication,
  launchedAt: number,
  pid: number | undefined,
): Promise<void> {
  let looking = crashReports.get(app);
  if (!looking) {
    looking = sayCrashIps({ since: launchedAt, ...(pid === undefined ? {} : { pid }) }).catch(
      () => undefined,
    );
    crashReports.set(app, looking);
  }
  return looking;
}

/**
 * A crash says so in the test's output, with Windows' exit code (0xffff7003
 * is a crash with no crash handler: run again with DRASHTI_TEST_CRASH_DUMPS
 * to keep a dump, README "End-to-end tests"). On a Mac, a death on a signal
 * says its crash report too (CRASH-IPS, sayCrashReport).
 */
function sayIfItStops(app: ElectronApplication, launchedAt: number): void {
  const child = app.process();
  child.once('exit', (code, signal) => {
    if ((code === 0 && signal === null) || killed.has(app)) return;
    const hex = code === null ? '' : ` (0x${(code >>> 0).toString(16)})`;
    console.log(`Drashti stopped unexpectedly: exit code ${String(code)}${hex}, signal ${String(signal)}`);
    if (diedUnasked(app, code, signal)) void sayCrashReport(app, launchedAt, child.pid);
  });
}

/** As Drashti goes: a fault the show went on from fails its test all the same (showFaults). */
function redOnAShowFault(app: ElectronApplication, userData: string): void {
  app.process().once('exit', () => {
    const faults = showFaults(userData);
    if (currentTest()) expect.soft(faults, 'faults in Drashti’s log that the show went on from').toEqual([]);
    else if (faults.length > 0) console.log(faults.join('\n'));
  });
}

/**
 * Press "Use this display" on a display row. If that display holds the
 * operator window, Drashti asks first; agree, as a test needs the output.
 * Keep these screens? (in a test that asks it) is answered Keep.
 */
export async function useDisplay(page: Page, row = page.getByTestId('display-row').first()): Promise<void> {
  await row.getByRole('button', { name: 'Use this display' }).click();
  const confirm = page.getByTestId('cover-confirm');
  const added = page.getByTestId('screen-row').first();
  await expect(confirm.or(added)).toBeVisible();
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Cover the controls' }).click();
  await expect(added).toBeVisible();
  await keepScreens(page);
}

/**
 * Keep these screens? (Session 50), in a test that asks it (DRASHTI_TEST_KEEP_SCREENS: '1'): keep the change
 * waiting, as the operator would with Keep, and wait until the question has gone. Nothing waiting (the tests'
 * own default asks nothing): nothing to do. The main process says a change waits before it answers the change
 * itself, so a change already answered is one this sees.
 */
export async function keepScreens(win: Page): Promise<void> {
  const waiting = await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.pending());
  if (waiting === null) return;
  const question = win.getByTestId('keep-screens');
  await question.getByTestId('keep-screens-keep').click();
  await expect(question).toHaveCount(0);
}

/**
 * The first window showing this page, looked for again every 100 ms until it is there (30 s at most). Not
 * waited for as a "window" event with a test of its address: a window can open before its page's address
 * is known, and an event tested then is passed over for good (a 30 s wait for a window already open, as on
 * the Mac VM in Session 31). If none comes, the error names the windows that are open.
 */
export async function windowShowing(
  app: ElectronApplication,
  is: (p: Page) => boolean,
  what: string,
): Promise<Page> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const found = app.windows().find(is);
    if (found) return found;
    if (Date.now() > deadline) {
      const open = app.windows().map((w) => w.url() || '(no address yet)');
      throw new Error(`No ${what} window after 30 s. Open: ${open.join(', ') || 'none'}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * The operator window's page, found by its page rather than by window order:
 * after a restart the outputs can open first.
 */
export async function operatorPage(app: ElectronApplication): Promise<Page> {
  const page = await windowShowing(app, (p) => p.url().includes('index.html'), 'operator');
  const folder = dataFolderOf.get(app);
  if (folder !== undefined) pageDataFolder.set(page, folder);
  return page;
}

/** Each Drashti's data folder, as launchApp made it, and each operator page's: for a slow start's log. */
const dataFolderOf = new WeakMap<ElectronApplication, string>();
const pageDataFolder = new WeakMap<Page, string>();

/** The lock window's page (Session 54, access by Gmail): Drashti on a computer not let in, before it opens. */
export function lockPage(app: ElectronApplication): Promise<Page> {
  return windowShowing(app, (p) => p.url().includes('lock.html'), 'lock');
}

/**
 * LIVE's own warm-up over, whole: beside the show since alpha.33, it begins only once a hall screen's is over and nobody
 * has pressed for a while, so its picture not being there says nothing before it began.
 */
export async function liveWarmUpOver(win: Page): Promise<void> {
  await expect
    .poll(
      () =>
        win.evaluate(
          () =>
            performance.getEntriesByName('drashti-warm-up:live-end').length > 0 ||
            // Without a graphics chip there is none.
            document.documentElement.dataset['chip'] === 'no',
        ),
      { message: 'LIVE’s own warm-up is over', timeout: 120_000 },
    )
    .toBe(true);
  await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(0);
}

/**
 * Wait until the operator window's page is up and listening to the main process: the status bar
 * shows the version once it is. A notice sent before then (a backup asked for from the menu the
 * moment the window appears) would not be seen.
 */
export async function operatorReady(win: Page): Promise<void> {
  // Up to 30 s (it was 10 s until Session 54): every start now asks the stand-in list first, and a slow CI
  // machine took longer than 10 s for every start once (28 Oct 2026). A start this slow is said in the log,
  // never passed over in silence; here one takes under a second.
  const asked = Date.now();
  try {
    // The window's own line of what it runs on (Electron's version in it), never seen since the status bar went in
    // alpha.28.1 (operator/notices/StatusBar.tsx's AppInfoMark): there once the main process has told the window.
    await expect(win.locator('span[hidden][data-testid="app-info"]')).toContainText(/Electron \d/u, {
      timeout: 30_000,
    });
  } catch (error) {
    sayHowItStarted(
      win,
      `The operator window was not ready ${((Date.now() - asked) / 1000).toFixed(1)} s after it was asked for.`,
    );
    throw error;
  }
  const took = Date.now() - asked;
  if (took > SLOW_START_MS)
    sayHowItStarted(
      win,
      `Slow start: the operator window was ready ${(took / 1000).toFixed(1)} s after it was asked for.`,
    );
}

/**
 * Wait until every window Drashti opens by itself at its start stands, and nothing else, for a test that counts windows
 * from there: the operator window, the hidden sound player, and the hidden worker of the pictures' display copies, empty
 * (launch.spec.ts), which comes only once the operator window has drawn (alpha.31, 33aba85ab), so after operatorReady.
 * The HEVC question's own page, which Playwright lists too, has gone: up to a minute on a slow Mac (secelectron.spec.ts).
 */
export async function startWindowsStand(app: ElectronApplication): Promise<void> {
  await expect
    .poll(
      () =>
        app
          .windows()
          .map((w) => /[^/]+\.html/u.exec(w.url())?.[0] ?? w.url())
          .sort(),
      {
        message: 'the windows of the start, all of them and no other',
        timeout: 60_000,
      },
    )
    .toEqual(['audio.html', 'display-copy.html', 'index.html']);
}

/**
 * A slow or failed start says where its time went (question 36 of Session 54: from its 650th test on, every start on
 * CI's Mac took about 15 s more, and nothing in the test's output said where): this start's own lines in Drashti's
 * log (its phase lines with their times, the operator window's own, access, and any warning), and anything of
 * Drashti's still running on the computer (Drashti, Electron, FFmpeg, a crash handler), as one an earlier test left
 * behind would be.
 */
function sayHowItStarted(win: Page, first: string): void {
  const folder = pageDataFolder.get(win);
  let lines = '(no log)';
  if (folder !== undefined && existsSync(join(folder, 'logs'))) {
    // From this start's first line (log-lines.ts, across the day's files); with none yet, the log's first lines.
    const mine = instanceLines(folder);
    lines = (mine.length > 0 ? mine : logLines(folder)).slice(0, 80).join('\n');
  }
  console.log(
    `${first}\nThis start in Drashti's log:\n${lines}\nStill running on this computer: ${stillRunning()}`,
  );
}

/** Drashti's processes and their helpers running now, with their age (a Mac or Linux; Windows is not looked at). */
function stillRunning(): string {
  if (process.platform === 'win32') return '(not looked at on Windows)';
  const ps = spawnSync('ps', ['-axo', 'pid=,ppid=,etime=,rss=,comm='], { encoding: 'utf8', timeout: 5000 });
  if (ps.status !== 0) return '(could not be read)';
  const rows = ps.stdout.split('\n').filter((r) => /electron|drashti|ffmpeg|crashpad|yt-dlp|deno/iu.test(r));
  return rows.length === 0 ? 'none' : `${String(rows.length)}\n${rows.slice(0, 40).join('\n')}`;
}

/** A start slower than this is said (operatorReady). */
const SLOW_START_MS = 10_000;

/**
 * Choose an application menu item, as the operator would: from the main process's event loop.
 * Playwright's evaluate can otherwise run in the middle of other main-process work (between two
 * rows of a database query), where the item's own query is refused as the connection is busy.
 * setImmediate, never a Node timer (alpha.24, a24-nature-hang): the evaluate runs on a V8 interrupt, and a timer made
 * there, in the middle of Node's own timer code, could leave Main's event loop spinning for good
 * (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
 * An id the application menu has not got throws: a choice that was never made is never taken for one (C049).
 */
export async function chooseMenuItem(app: ElectronApplication, id: string): Promise<void> {
  const found = await app.evaluate(
    ({ Menu }, item) =>
      new Promise<boolean>((resolve) => {
        setImmediate(() => {
          const menuItem = Menu.getApplicationMenu()?.getMenuItemById(item) ?? null;
          menuItem?.click();
          resolve(menuItem !== null);
        });
      }),
    id,
  );
  if (!found) throw new Error(`The application menu has no item "${id}"`);
}

/**
 * An item not offered: the application menu, as it is now, has nothing anywhere in it under the item's id or its name
 * (its label), so there is nothing to choose. The way to say an item is missing, never by choosing it (C049:
 * chooseMenuItem throws on an id the menu has not got). An application with no menu at all fails it.
 */
export async function expectNoMenuItem(app: ElectronApplication, id: string, name: string): Promise<void> {
  const found = await app.evaluate(
    ({ Menu }, wanted) =>
      new Promise<string[] | null>((resolve) => {
        setImmediate(() => {
          const menu = Menu.getApplicationMenu();
          if (!menu) {
            resolve(null);
            return;
          }
          const seen: string[] = [];
          const walk = (items: typeof menu.items): void => {
            for (const item of items) {
              if (item.id === wanted.id || item.label === wanted.name)
                seen.push(`${item.id || '(no id)'} “${item.label}”`);
              if (item.submenu) walk(item.submenu.items);
            }
          };
          walk(menu.items);
          resolve(seen);
        });
      }),
    { id, name },
  );
  expect(found, `the application menu offers no ${id} (“${name}”)`).toEqual([]);
}

/** Stop the app dead, as a crash or power cut would: the whole process tree, with no chance to quit cleanly. */
export async function killApp(app: ElectronApplication): Promise<void> {
  killed.add(app);
  const child = app.process();
  const exited = new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once('exit', () => resolve());
  });
  if (process.platform === 'win32' && child.pid)
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else child.kill('SIGKILL');
  await exited;
}

/**
 * Stop only Drashti's main process dead, as a crash of it would (Session 31): never the programs it started
 * (on Windows too: no /T), which a crash leaves running. Answers once that process has gone. `moment`: waited for
 * first, and the stop comes at once after it.
 */
export async function killMainOnly(app: ElectronApplication, moment?: () => Promise<void>): Promise<void> {
  killed.add(app);
  // Drashti's own main process (on Windows CI the process Playwright started is not it).
  const pid = await app.evaluate(() => process.pid);
  await moment?.();
  if (process.platform === 'win32')
    spawnSync(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'taskkill.exe'), [
      '/PID',
      String(pid),
      '/F',
    ]);
  else process.kill(pid, 'SIGKILL');
  const gone = () => {
    try {
      process.kill(pid, 0);
      return false;
    } catch {
      return true;
    }
  };
  await expect.poll(gone, { timeout: 15_000 }).toBe(true);
}

/**
 * Start the app again on the same data folder. A killed instance can take a
 * moment to let go of the single-instance lock (slow Windows machines), and
 * a second instance started before then quits at once: try a few times.
 */
export async function relaunchApp(
  userDataDir: string,
  extraEnv: Record<string, string> = {},
  access: AccessOptions = {},
  chromiumArgs: string[] = [],
): ReturnType<typeof launchApp> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await launchApp(extraEnv, userDataDir, access, chromiumArgs);
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

/**
 * An output window's page (not the setup wizard's display numbers, which use the same page, nor the Stage preview,
 * alpha.22: a stage screen's page in a window of its own, nor Live's copy, alpha.23: the Lower Thirds studio's
 * picture of what is live, drawn off screen; neither is a screen).
 */
const isOutput = (w: Page) =>
  w.url().includes('output.html') &&
  !w.url().includes('identify=') &&
  !w.url().includes('stagePreview=') &&
  !w.url().includes('liveCopy=');

/** The first output window's page, waiting for it to open. */
export function outputPage(app: ElectronApplication): Promise<Page> {
  return windowShowing(app, isOutput, 'output');
}

/** Every open output window's page. */
export function outputPages(app: ElectronApplication): Page[] {
  return app.windows().filter(isOutput);
}

/**
 * An output ready to draw the show: its fonts in and its GPU warmed up, unseen (Session 27). A window that
 * draws no frames (under another, on a CI computer) takes the warm-up's longest, 8 s; a slow one longer, and
 * a cold start on CI's Mac longer still (flash-29-bright: past 20 s). Waited as long as Main lets a page say
 * it is warming up before it counts it stuck (WARMING_STALE_MS), so a page that never becomes ready still fails.
 */
export async function outputReady(page: Page): Promise<void> {
  await expect(page.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', {
    timeout: WARMING_STALE_MS,
  });
}

/**
 * Create a screen group on a display through the bridge (covering the
 * operator window if it is there; a test needs the output). Returns the new screen's id.
 * The display is the test's (Session 54), as testDisplays chooses them: 0 the main display, 1 the test's first
 * pretend one (DRASHTI_EXTRA_DISPLAYS), 2 its second. Until then it was the display at that place in Drashti's list,
 * so a second monitor plugged in took a test's second screen (Session 53's question 7).
 */
export async function setUpScreen(win: Page, name = 'Main Hall', displayIndex = 0): Promise<string> {
  const displayId = (await testDisplays(win))[displayIndex]?.id ?? -1;
  return win.evaluate(
    async ({ name, displayId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const created = await d.screens.createGroup(name);
      if (!created.ok) throw new Error(created.message);
      const group = created.snapshot.groups.find((g) => g.name === name);
      const assigned = await d.screens.assignDisplay(group?.id ?? '', displayId, { coverOperator: true });
      if (!assigned.ok) throw new Error(assigned.message);
      // Keep these screens? (Session 50), in a test that asks it: kept, as a test needs the output.
      if ((await d.screens.pending()) !== null) await d.screens.keep();
      return assigned.snapshot.groups.find((g) => g.name === name)?.screens[0]?.id ?? '';
    },
    { name, displayId },
  );
}

/** The first pretend display's id (src/main/outputs/setup/electron-outputs.ts, EXTRA_DISPLAY_ID); four at most. */
const PRETEND_DISPLAY_ID = 900_000_000;

/**
 * A display a test puts a screen on: its id, and its place in Drashti's list (the setup wizard's Display numbers).
 * Its place among the test's displays, not this, is setUpScreen's index (Session 54).
 */
export interface TestDisplay {
  id: number;
  index: number;
}

/**
 * The displays a test's screens go on (Session 53): the main display, then the test's pretend ones
 * (DRASHTI_EXTRA_DISPLAYS: copies of the main display, listed after every real one), however many displays
 * this computer has. CI's computers have the main display alone; another real one here (a second monitor
 * plugged in) is passed over, so a test counts and chooses displays as it does on CI, and its windows all sit
 * on one physical screen (on two, the same picture's colours read 1.4–2% apart mid-transition: Session 52).
 * setUpScreen chooses from these too (Session 54).
 */
export async function testDisplays(win: Page): Promise<TestDisplay[]> {
  const displays = await win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.screens.get()).displays.map((d) => ({
      id: d.id,
      primary: d.primary,
    })),
  );
  const main = displays.findIndex((d) => d.primary);
  if (main < 0) throw new Error('no main display');
  const pretend = displays.flatMap((d, index) =>
    d.id >= PRETEND_DISPLAY_ID && d.id < PRETEND_DISPLAY_ID + 4 ? [index] : [],
  );
  return [main, ...pretend].map((index) => ({ id: displays[index]?.id ?? -1, index }));
}

/**
 * The library's sheet, opened from the Library button if it is shut (Session 44: the playlists have the
 * whole left column, and the library opens over it). One space at a time (alpha.27 flowspace27): the Sabha flow's, if
 * open, is shut first by its Close, which brings the Library button back.
 */
export async function openLibrary(win: Page): Promise<Locator> {
  const sheet = win.getByTestId('library-sheet');
  if ((await sheet.count()) === 0) {
    const flowClose = win.getByTestId('sabha-flow-close');
    if ((await flowClose.count()) > 0) await flowClose.click();
    await win.getByTestId('library-button').click();
  }
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * A presentation's slides in the open playlist (Session 55, Part 4: rows under its name, the slides area under the
 * playlist having gone), by the presentation's name on its row: one click on one puts it up.
 */
export function slidesOf(page: Page, name: string | RegExp): Locator {
  return page
    .getByTestId('open-playlist')
    .locator('[data-item-row]')
    .filter({ has: page.getByTestId('playlist-item').filter({ hasText: name }) })
    .getByTestId('slide-thumb');
}

/**
 * Close the open playlist, if one is (Session 55: with none open, the library's chosen presentation shows in the
 * middle as rows; with one open, the playlist has the whole middle).
 */
export async function closePlaylistIfOpen(page: Page): Promise<void> {
  const close = page.getByTestId('playlist-close');
  if ((await close.count()) > 0) await close.click();
  await expect(page.getByTestId('open-playlist')).toHaveCount(0);
}

/** Shut the library's sheet if it is open, so the playlists show again in the left column. */
export async function closeLibrary(win: Page): Promise<void> {
  const sheet = win.getByTestId('library-sheet');
  if ((await sheet.count()) > 0) await win.getByTestId('library-close').click();
  await expect(sheet).toHaveCount(0);
}

/** Import files through the bridge and return the report's targets (library ids), in the order given. */
export async function importAndGetIds(win: Page, files: string[]): Promise<string[]> {
  return win.evaluate(async (paths) => {
    const d = (globalThis as PageGlobals).drashti;
    const result = await d.library.importPaths(paths);
    if (!result.ok) throw new Error(result.message);
    const report = await d.library.getImportReport(result.run.id);
    return paths.map((p) => report?.items.find((i) => i.sourcePath === p)?.target?.id ?? '');
  }, files);
}

/**
 * Drop files from disk onto an element, as a drag from the desktop does. A file
 * input gives the page File objects backed by the real files, so the preload
 * can tell their paths; they are then dropped with a DataTransfer. The
 * presentation list shows its overlay meanwhile; elsewhere (`overlay: false`)
 * the window takes the drop without one.
 */
export async function dropFiles(
  page: Page,
  target: Locator,
  paths: string[],
  {
    overlay = true,
    at,
  }: {
    overlay?: boolean;
    /** Where on the target it lands (the top, middle or bottom of it); by default nowhere in particular. */
    at?: 'top' | 'middle' | 'bottom';
  } = {},
): Promise<void> {
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'e2e-drop-source';
    input.style.display = 'none';
    document.body.appendChild(input);
  });
  await page.setInputFiles('#e2e-drop-source', paths);
  const dataTransfer = await page.evaluateHandle(() => {
    const input = document.getElementById('e2e-drop-source') as HTMLInputElement;
    const dt = new DataTransfer();
    for (const file of Array.from(input.files ?? [])) dt.items.add(file);
    input.remove();
    return dt;
  });
  const box = at ? await target.boundingBox() : null;
  const point = box
    ? {
        clientX: box.x + box.width / 2,
        clientY: box.y + (at === 'top' ? 3 : at === 'bottom' ? box.height - 3 : box.height / 2),
      }
    : {};
  await target.dispatchEvent('dragenter', { dataTransfer, ...point });
  await target.dispatchEvent('dragover', { dataTransfer, ...point });
  if (overlay) await expect(page.getByTestId('drop-overlay')).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer, ...point });
  await expect(page.getByTestId('drop-overlay')).toHaveCount(0);
}

/**
 * Turn on View › Show Books, Templates and Kirtan Details (Session 26a: off to begin with), as an admin
 * would, for tests of the Books tab, templates and the kirtan filters; waits until the window shows them.
 */
export async function showExtras(page: Page): Promise<void> {
  const result = await page.evaluate(() => (globalThis as PageGlobals).drashti.library.setExtras(true));
  if (!result.ok) throw new Error(result.message);
  // Shown once the window has heard: the playlists' Templates tab (the library's Books tab is in its sheet,
  // Session 44, open or not).
  await expect(page.getByTestId('playlist-view-tab-templates')).toBeVisible();
}

/**
 * The sections under LIVE, in their order, by the name each one's fold button goes by (`group-<name>-toggle`):
 * alpha.22 took More tools away and gave each tool a section of its own, and every section is folded at each start
 * (the owner, 24 Nov 2026: "by default it should be collapsed, we can uncollapse it when we want"). Picture in Picture
 * is none of them, in either mode: the button at the top opens its own window (pip-window.ts).
 */
export const LIVE_SECTIONS = [
  'audio',
  'stage',
  'messages',
  // The chat with paired phones (alpha.23).
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
] as const;
export type LiveSection = (typeof LIVE_SECTIONS)[number];

/** Select the named real root in the Tools rail, requiring its body and finite motion to settle. */
export async function openSection(page: Page, section: LiveSection): Promise<void> {
  await selectLiveTool(page, section);
}

/** Type a time of day ("18:30") into a time's drums (ui/numbers/TimeInput.tsx) as a volunteer does: 0630p. */
export async function typeTime(field: Locator, time: string): Promise<void> {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = field.getByRole('spinbutton', { name: 'Hours', exact: true });
  await hours.pressSequentially(`${two(h % 12 || 12)}${two(m)}${h < 12 ? 'a' : 'p'}`);
  await expect(hours).toHaveAttribute('aria-valuenow', String(h));
  await expect(field.getByRole('spinbutton', { name: 'Minutes', exact: true })).toHaveValue(two(m));
}

/** What takes something away for good is held for ("Hold to delete", ui/buttons/HoldButton.tsx): by the mouse, until it is done. */
export async function holdTo(within: Page | Locator, words: string): Promise<void> {
  await within.getByRole('button', { name: `Hold to ${words}`, exact: true }).click({ delay: 1100 });
}

/**
 * Tick a box or choose a radio (`ticked` true), or untick a box, whose state comes back from the main process,
 * and wait until it shows it (Session 53). Such a box showed what the main process saved (a Look's layers and
 * languages, what an Events out address gets), so a click changed it only once the save had come back (since
 * Session 54 those show a click at once, ui/dialogs/saved-setting.ts; the Kirtan dialog's style still waits).
 * Playwright's check() and uncheck() look once, straight after their click, and fail if it has not come back
 * yet ("Clicking the checkbox did not change its state": screen-languages.spec on CI's Windows, Session 52).
 * A click on a box already as wanted would change it back, so this clicks only when the box is not.
 */
export async function setTicked(box: Locator, ticked: boolean): Promise<void> {
  if ((await box.isChecked()) !== ticked) await box.click();
  await expect(box, ticked ? 'the box shows it ticked' : 'the box shows it unticked').toBeChecked({
    checked: ticked,
  });
}

// ---- waits that say what they wait for (Sessions 31–36, TST-6, TST-7) ------------------------------------
// A test waits for a condition (a locator, expect.poll), never for a while: eslint.config.mjs refuses a raw
// waitForTimeout or a sleeping setTimeout in tests/ outside this file. Where time itself is what is tested,
// letTimePass says why; where something must not happen, holdStill keeps checking it does not; before a test
// stops Drashti dead, savedLive and nodeSaved wait for what it saved.

/**
 * Time itself is what is tested (a recording grows, a video plays on, a dissolve is part-way, a file is written
 * slowly): let `ms` pass, saying why. It shows as a step in the report.
 */
export async function letTimePass(page: Page, ms: number, why: string): Promise<void> {
  await test.step(`let ${String(ms)} ms pass: ${why}`, async () => {
    await page.waitForTimeout(ms);
  });
}

/**
 * Something must not happen: `still` stays true for `ms`, asked every 100 ms, and the test fails at once when
 * it does not ("no message was sent", "nothing was imported").
 */
export async function holdStill(
  still: () => boolean | Promise<boolean>,
  ms: number,
  why: string,
): Promise<void> {
  await test.step(`hold still ${String(ms)} ms: ${why}`, async () => {
    const until = Date.now() + ms;
    for (;;) {
      expect(await still(), why).toBe(true);
      const left = until - Date.now();
      if (left <= 0) return;
      await new Promise((resolve) => setTimeout(resolve, Math.min(100, left)));
    }
  });
}

/** What Drashti saved of the show (live-state.json, src/main/recovery/live-state.ts), as far as tests read it. */
export interface SavedLive {
  session?: string;
  slide?: { presentationId?: string; slideIndex?: number } | null;
  background?: { kind?: string; mediaId?: string; startedAt?: number } | null;
  blackout?: boolean;
  audio?: { mediaId?: string; startedAt?: number } | null;
  messages?: { id: string; text: string }[];
  stageMessage?: string | null;
  timers?: { id: string; startedAt: number | null; elapsedMs: number }[];
  /** Where the show is with no slide up (alpha.31). */
  place?: { slideIndex: number } | null;
  lookId?: string | null;
  [more: string]: unknown;
}

/**
 * Wait until Drashti has saved the show as `check` wants it (live-state.json, written in the background as the
 * show changes): before a test stops it dead, so the next start finds it.
 */
export async function savedLive(
  userData: string,
  check: (saved: SavedLive) => boolean,
  timeout = 10_000,
): Promise<SavedLive> {
  const file = join(userData, 'live-state.json');
  const read = (): SavedLive | null => {
    try {
      return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SavedLive) : null;
    } catch {
      return null; // part-written: asked again
    }
  };
  await expect
    .poll(
      () => {
        const saved = read();
        return saved !== null && check(saved);
      },
      { timeout, message: 'Drashti saved the show as the test wants it (live-state.json)' },
    )
    .toBe(true);
  return read() ?? {};
}

/**
 * Wait until a node has saved the show as `check` wants it (node-show.json, its last picture, kept at most a
 * second after it changes): before a test stops the node or its Main.
 */
export async function nodeSaved(
  userData: string,
  check: (state: EngineState) => boolean,
  timeout = 10_000,
): Promise<void> {
  const file = join(userData, 'node-show.json');
  await expect
    .poll(
      () => {
        try {
          if (!existsSync(file)) return false;
          const saved = JSON.parse(readFileSync(file, 'utf8')) as { snapshot?: { state?: EngineState } };
          return saved.snapshot?.state ? check(saved.snapshot.state) : false;
        } catch {
          return false; // part-written: asked again
        }
      },
      { timeout, message: 'the node saved the show as the test wants it (node-show.json)' },
    )
    .toBe(true);
}

/** The slide editor's own window (Session 55, Part 17a): its page. */
export const isSlideEditor = (p: Page): boolean => p.url().includes('slide-editor.html');

/**
 * The slide editor (Session 55, Part 17a: a window of its own, the operator window staying live beside it), once
 * whatever opened it (Edit slides, Edit slides… in a menu) has: its page, and the editor in it, open on its slides.
 */
export async function slideEditorWindow(
  app: ElectronApplication,
  { simple = false }: { simple?: boolean } = {},
): Promise<{ ed: Page; editor: Locator }> {
  const ed = await windowShowing(app, isSlideEditor, 'the slide editor');
  const editor = ed.getByTestId('slide-editor');
  await expect(editor.getByTestId('editor-canvas')).toBeVisible({ timeout: 30_000 });
  // It opens on the few tools used most (alpha.31): every tool, for the specs of each. `simple` leaves it as it opened.
  const more = editor.getByTestId('editor-more');
  if (!simple && (await more.count()) > 0 && (await more.getAttribute('aria-pressed')) === 'false')
    await more.click();
  return { ed, editor };
}

/** Close the slide editor without Save (alpha.30's Cancel): with changes it asks first, with none it closes. */
export async function leaveSlideEditor(editor: Locator): Promise<void> {
  const ask = editor.getByTestId('editor-close');
  await ((await ask.count()) > 0 ? ask : editor.getByTestId('save-slides')).click();
}

/** The slide editor's window closed (saved, thrown away or closed with nothing changed). */
export async function slideEditorClosed(app: ElectronApplication): Promise<void> {
  await expect
    .poll(() => app.windows().some((p) => isSlideEditor(p) && !p.isClosed()), {
      message: 'the slide editor’s window closed',
    })
    .toBe(false);
}

/** One of the editor's groups along its top (Words, Insert, Arrange, Design, Motion, Slides), chosen. */
export async function editorGroup(ed: Page, name: string): Promise<void> {
  const tab = ed.getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** The slide editor's slide as one read of the page: its box in the window, its scale, and whether it is placed. */
export interface EditorSlidePlace {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  placed: boolean;
  /** Where it sits and for what area, said when it is not placed yet. */
  why: string;
}

/**
 * The slide editor's slide, read in one step (so no drawing of the page can come between its parts): where it is in
 * the window, its scale, and whether the editor has placed it for its area as the area is now. The editor places the
 * slide from a size its ResizeObserver measured (useElementSize), which comes a frame and a task after the layout:
 * just after the window is resized the slide still sits where it sat, at its old scale. Fitted, a placed slide is in
 * the middle of its area; zoomed, in the middle where it fits and its margin in from the area's edges where it does
 * not (the margin read from the room the area scrolls over: the slide's place and size and one margin). Null when the
 * editor shows no slide (or its area is not laid out).
 */
function readEditorSlide(): EditorSlidePlace | null {
  const area = document.querySelector<HTMLElement>('[data-testid="editor-canvas-area"]');
  const slide = area?.querySelector<HTMLElement>(':scope > [data-testid="editor-canvas"]');
  if (!area || !slide || area.getClientRects().length === 0) return null;
  const box = slide.getBoundingClientRect();
  const [left = NaN, top = NaN, width = NaN, height = NaN] = [
    slide.style.left,
    slide.style.top,
    slide.style.width,
    slide.style.height,
  ].map((v) => parseFloat(v));
  const room = area.firstElementChild === slide ? null : (area.firstElementChild as HTMLElement | null);
  const along = (at: number, length: number, areaLength: number, roomLength: string | undefined) => {
    const middle = (areaLength - length) / 2;
    const want = roomLength === undefined ? middle : Math.max(parseFloat(roomLength) - at - length, middle);
    return Math.abs(at - want) < 0.01;
  };
  const placed =
    along(left, width, area.clientWidth, room?.style.width) &&
    along(top, height, area.clientHeight, room?.style.height);
  return {
    x: box.left,
    y: box.top,
    width: box.width,
    height: box.height,
    scale: Number(slide.dataset['scale']),
    placed,
    why: `the slide at ${String(left)}, ${String(top)} (${String(width)} × ${String(height)}) in an area of ${String(area.clientWidth)} × ${String(area.clientHeight)}${room ? ', zoomed' : ''}`,
  };
}

/**
 * The slide editor's slide once the editor has placed it for its area as the area is now (see readEditorSlide):
 * where it is in the window, its size and its scale, read together. Polled, as a person would see it settle: never by
 * counting frames, which CI's Mac can draw none of for seconds. Null when the editor shows no slide.
 */
export async function placedEditorSlide(ed: Page): Promise<EditorSlidePlace | null> {
  const last: { read?: EditorSlidePlace | null } = {};
  await expect
    .poll(
      async () => {
        last.read = await ed.evaluate(readEditorSlide);
        return last.read === null || last.read.placed ? 'placed' : last.read.why;
      },
      { message: 'the slide editor placed its slide for its area as it is now' },
    )
    .toBe('placed');
  return last.read ?? null;
}

/**
 * A point on the slide editor's slide (slide pixels) as a point in its window, from the slide's box and scale read
 * together once the editor has placed it for its area as it is now (Session 58: the alpha.17 gate's Show Safe Areas
 * click read the box before the editor caught up with a resize and the scale after, and met nothing).
 */
export async function onEditorSlide(ed: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const slide = await placedEditorSlide(ed);
  if (!slide) throw new Error('the slide editor shows no slide');
  return { x: slide.x + x * slide.scale, y: slide.y + y * slide.scale };
}

/**
 * The slide editor's window at `size` (CSS pixels), its page laid out at exactly that size and, when it shows a
 * slide, the slide placed for it (Session 58: the window's size alone came a frame and a task before the editor's
 * slide moved).
 */
export async function sizeSlideEditor(
  app: ElectronApplication,
  ed: Page,
  size: { width: number; height: number },
): Promise<void> {
  await app.evaluate(({ BrowserWindow }, want) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('slide-editor.html'))
      ?.setContentSize(want.width, want.height);
  }, size);
  await ed.setViewportSize(size);
  await expect.poll(() => ed.evaluate(() => [innerWidth, innerHeight])).toEqual([size.width, size.height]);
  await placedEditorSlide(ed);
}

/**
 * A key that closes the slide editor's window as it goes down (Esc with nothing changed): the window is gone before
 * the key comes up, which then meets no page.
 */
export async function closeSlideEditorByKey(
  app: ElectronApplication,
  ed: Page,
  key = 'Escape',
): Promise<void> {
  await ed.keyboard.down(key);
  await slideEditorClosed(app);
  await ed.keyboard.up(key).catch(() => undefined);
}

/**
 * The colour in the middle of a page's video as it plays, as [r, g, b] (null before a frame): the window for Zoom's
 * picture (zoom-window.spec.ts), and the docs' picture of it, which must not be black (screenshots.spec.ts; alpha.26's
 * picture run on the CI Mac saved a black one while that test passed).
 */
export function videoMiddle(page: Page): Promise<number[] | null> {
  return page.evaluate(() => {
    const v = document.querySelector('video');
    if (!v || v.videoWidth === 0) return null;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 18;
    const g = c.getContext('2d');
    if (!g) return null;
    g.drawImage(v, 0, 0, 32, 18);
    return [...g.getImageData(16, 9, 1, 1).data.slice(0, 3)];
  });
}

// ---- P_EVIDENCE_V1 (P7, native-fail8, 8 Dec 2026): a quit crash's own dump, as values, never a verdict ----

/** Group 7's own file: in a full run its tests' quit crashes are noted, no other test's. */
const P7_FILES = ['tests/e2e/live-column/one-at-a-time.spec.ts'];

/**
 * Asked only where a quit has already crashed and so failed its test (the condition before it in the close above),
 * and only on CI for group 7's own tests (p-evidence.ts: a selection naming the test or its file, or in a full run a
 * test of P7_FILES): the newest minidump in the test's crash-files folder (DRASHTI_TEST_CRASH_DUMPS, crashFilesHere),
 * read here as values, one P_EVIDENCE_V1 line under 2 KB. No wait, no Main call, every step caught; it always answers
 * true, so the crash's own error follows exactly as before.
 */
function quitCrashNoted(mainPid: number | undefined): boolean {
  try {
    const info = test.info();
    // In a full run, only group 7's own file (one-at-a-time:269 and :292), never every test's quit.
    if (!pEvidenceWanted(P7_FILES)) return true;
    const head = { group: 'P7', attempt: info.retry };
    let line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, ...quitDump(info.outputPath('crash-files'), mainPid) })}`;
    const bytes = Buffer.byteLength(line, 'utf8');
    if (bytes >= 2000) line = `P_EVIDENCE_V1 ${JSON.stringify({ ...head, incomplete: true, bytes })}`;
    console.log(line);
  } catch {
    /* Evidence never changes the test. */
  }
  return true;
}

/** The newest .dmp under the folder (three levels at most: Crashpad's new, pending, completed): how many, its age. */
function quitDump(folder: string, mainPid: number | undefined): Record<string, unknown> {
  const dumps: { path: string; at: number }[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 3 || !existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path, depth + 1);
      else if (entry.name.endsWith('.dmp')) dumps.push({ path, at: statSync(path).mtimeMs });
    }
  };
  walk(folder, 0);
  dumps.sort((a, b) => b.at - a.at);
  const newest = dumps[0];
  if (!newest) return { dumps: 0 };
  const size = statSync(newest.path).size;
  const facts =
    size <= 64 * 1024 * 1024 ? minidumpFacts(readFileSync(newest.path), mainPid) : { tooLarge: true };
  return { dumps: dumps.length, ageMs: Math.round(Date.now() - newest.at), size, ...facts };
}

/**
 * A minidump's own facts as values (the format's MINIDUMP_HEADER, its stream directory, and the exception, module
 * list, thread list and misc info streams): the exception's code and flags; whether its first parameter (the fault's
 * address, for a bad access) is in the first 64 KB; the module it happened in, by its file name alone, and the
 * offset there; the crashing thread's place in the thread list; and whether the dump is Drashti's main process's
 * own (its process id). No absolute address, no memory, no path.
 */
function minidumpFacts(b: Buffer, mainPid: number | undefined): Record<string, unknown> {
  const fits = (at: number, length: number) => at >= 0 && at + length <= b.length;
  if (!fits(0, 32) || b.readUInt32LE(0) !== 0x504d444d) return { minidump: false };
  const streams = b.readUInt32LE(8);
  const directory = b.readUInt32LE(12);
  const stream = (type: number) => {
    for (let i = 0; i < Math.min(streams, 512); i++) {
      const at = directory + i * 12;
      if (!fits(at, 12)) return null;
      if (b.readUInt32LE(at) === type) return { size: b.readUInt32LE(at + 4), at: b.readUInt32LE(at + 8) };
    }
    return null;
  };
  const hex = (n: number | bigint) => `0x${n.toString(16)}`;
  const facts: Record<string, unknown> = { minidump: true, streams };
  const misc = stream(15);
  if (misc && fits(misc.at, 12) && (b.readUInt32LE(misc.at + 4) & 1) === 1)
    facts['mainProcess'] = mainPid === undefined ? null : b.readUInt32LE(misc.at + 8) === mainPid;
  const exception = stream(6);
  if (!exception || !fits(exception.at, 48)) return { ...facts, exception: null };
  const threadId = b.readUInt32LE(exception.at);
  const address = b.readBigUInt64LE(exception.at + 24);
  const parameters = b.readUInt32LE(exception.at + 32);
  facts['code'] = hex(b.readUInt32LE(exception.at + 8));
  facts['flags'] = hex(b.readUInt32LE(exception.at + 12));
  facts['parameters'] = parameters;
  facts['firstParameterInFirst64K'] =
    parameters > 0 && fits(exception.at + 40, 8) ? b.readBigUInt64LE(exception.at + 40) < 0x10000n : null;
  facts['module'] = null;
  const modules = stream(4);
  if (modules && fits(modules.at, 4)) {
    const count = b.readUInt32LE(modules.at);
    facts['modules'] = count;
    for (let i = 0; i < Math.min(count, 4096); i++) {
      const at = modules.at + 4 + i * 108;
      if (!fits(at, 108)) break;
      const base = b.readBigUInt64LE(at);
      if (address < base || address >= base + BigInt(b.readUInt32LE(at + 8))) continue;
      const nameAt = b.readUInt32LE(at + 20);
      const length = fits(nameAt, 4) ? Math.min(b.readUInt32LE(nameAt), 1024) : 0;
      const name =
        length > 0 && fits(nameAt + 4, length) ? b.toString('utf16le', nameAt + 4, nameAt + 4 + length) : '';
      facts['module'] = {
        name: (name.split(/[\\/]/u).at(-1) ?? '').slice(0, 48),
        offset: hex(address - base),
      };
      break;
    }
  }
  const threads = stream(3);
  if (threads && fits(threads.at, 4)) {
    const count = b.readUInt32LE(threads.at);
    facts['threads'] = count;
    facts['threadIndex'] = null;
    for (let i = 0; i < Math.min(count, 4096); i++) {
      const at = threads.at + 4 + i * 48;
      if (!fits(at, 4)) break;
      if (b.readUInt32LE(at) === threadId) {
        facts['threadIndex'] = i;
        break;
      }
    }
  }
  return facts;
}
