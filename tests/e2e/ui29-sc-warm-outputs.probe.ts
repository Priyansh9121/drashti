import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  setUpScreen,
  testDisplays,
  type PageGlobals,
} from './helpers';
import { logLines } from './log-lines';
import { COMMON, nodeWindow, pairNode } from './nodes';
import { freePort } from './stream-helpers';

/*
 * sc-warm (alpha.29, E188; GitHub's Mac CI, run 49657523580 and sc-cont's triage): several outputs warming up at once
 * on a slower computer, and a reloaded screen. Opt-in only (tests/ui29-sc-warm-speed.playwright.config.ts), never part
 * of the default run; it asserts nothing about timing. Each page's main thread is slowed by CPU throttling from as soon
 * as its window is there; with WOUT_ARGS="--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader" every
 * page draws on software GL, and Main is told there is a chip (as CI's Mac says), so every warm-up runs as there.
 *  - outputs: Main's hall screen and a key and fill pair, and a node's screen, the clock held as deck-native-outputs'
 *    test holds it: each output's time from its window to data-fonts "ready" (outputReady's 20 s), how its warm-up
 *    ended, and any page that crashed.
 *  - reload: a hall screen loaded again once ready (as Main's watchdog reloads one): its time to "ready" again.
 * Each output's longest tasks are kept from its page's start (long tasks, and long animation frames with the scripts in
 * them), and Main's log lines on stuck, hung and reloaded outputs and how each warm-up ended (the watchdog kills an
 * output silent 6 s, 30 s once it has said it is warming, never in the first 15 s: main/outputs/heartbeat.ts).
 * Each says Chromium's own graphics status and WebGL's renderer, and the CPU time every Drashti process used from the
 * first output's window to the last one ready (cores busy on average: what a 3-core CI computer has to give).
 * Environment: WOUT_OUT (folder), WOUT_LABEL (this build's name), WOUT_CPU (default 4), WOUT_ARGS (Chromium switches).
 */

const OUT = process.env['WOUT_OUT'] ?? join(tmpdir(), 'sc-warm-outputs');
const LABEL = process.env['WOUT_LABEL'] ?? 'build';
const CPU = Number(process.env['WOUT_CPU'] ?? '4');
const ARGS = (process.env['WOUT_ARGS'] ?? '').split(' ').filter(Boolean);
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };

const isOutput = (p: Page) =>
  p.url().includes('output.html') &&
  !p.url().includes('identify=') &&
  !p.url().includes('stagePreview=') &&
  !p.url().includes('liveCopy=');

function writer(name: string) {
  mkdirSync(OUT, { recursive: true });
  const row: Record<string, unknown> = { label: LABEL, cpu: CPU, args: ARGS.join(' ') };
  return (key: string, value: unknown) => {
    row[key] = value;
    writeFileSync(join(OUT, `${LABEL}--${name}.json`), JSON.stringify(row, null, 1));
  };
}

/** CPU seconds these processes and every process under them have used so far (ps's time: user and system). */
function cpuSeconds(pids: number[]): number {
  const kids = new Map<number, number[]>();
  const time = new Map<number, number>();
  for (const line of execFileSync('ps', ['-A', '-o', 'pid=,ppid=,time='], { encoding: 'utf8' }).split('\n')) {
    const [pid, ppid, t] = line.trim().split(/\s+/u).map(String);
    if (!pid || !ppid || !t) continue;
    kids.set(Number(ppid), [...(kids.get(Number(ppid)) ?? []), Number(pid)]);
    time.set(
      Number(pid),
      t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0),
    );
  }
  let sum = 0;
  const todo = [...pids];
  for (let pid = todo.pop(); pid !== undefined; pid = todo.pop()) {
    sum += time.get(pid) ?? 0;
    todo.push(...(kids.get(pid) ?? []));
  }
  return sum;
}

/** Chromium's own graphics status (never a test switch's) and WebGL's renderer on this page. */
async function graphics(app: ElectronApplication, page: Page) {
  const status = (await app.evaluate(({ app: a }) => a.getGPUFeatureStatus())) as unknown as Record<
    string,
    string
  >;
  const webgl = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'no WebGL';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
  return { compositing: status['gpu_compositing'], webglStatus: status['webgl'], webgl };
}

async function slow(app: ElectronApplication, page: Page): Promise<void> {
  const cdp = await app.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
}

/** Every page these apps open from now: its long tasks and long animation frames kept from its start, to be read. */
async function keepLongTasks(app: ElectronApplication): Promise<void> {
  await app.context().addInitScript(() => {
    const kept: { long: number[][]; frames: unknown[] } = { long: [], frames: [] };
    (globalThis as { wLong?: typeof kept }).wLong = kept;
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) kept.long.push([Math.round(e.startTime), Math.round(e.duration)]);
      }).observe({ type: 'longtask', buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { scripts?: PerformanceEntry[] })[])
          if (e.duration >= 200)
            kept.frames.push({
              at: Math.round(e.startTime),
              ms: Math.round(e.duration),
              scripts: (e.scripts ?? [])
                .map((x) => x as PerformanceEntry & { invoker?: string; sourceFunctionName?: string })
                .sort((a, b) => b.duration - a.duration)
                .slice(0, 3)
                .map(
                  (x) => `${String(Math.round(x.duration))} ${x.invoker ?? ''} ${x.sourceFunctionName ?? ''}`,
                ),
            });
      }).observe({ type: 'long-animation-frame', buffered: true });
    } catch {
      // Not offered: none kept.
    }
  });
}

/** An output page's longest tasks so far: the five longest, all over 1 s and the time in long tasks. */
async function longTasksOf(page: Page) {
  return page.evaluate(() => {
    const kept = (globalThis as { wLong?: { long: number[][]; frames: { ms: number }[] } }).wLong;
    if (!kept) return null;
    const by = [...kept.long].sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    return {
      longest: by.slice(0, 5).map(([at, ms]) => `${String(ms)}@${String(at)}`),
      over1s: by.filter(([, ms]) => (ms ?? 0) >= 1000).length,
      longMs: by.reduce((sum, [, ms]) => sum + (ms ?? 0), 0),
      frames: [...kept.frames].sort((a, b) => b.ms - a.ms).slice(0, 4),
    };
  });
}

/** Main's log lines on stuck, hung, crashed and reloaded outputs, and how each output's warm-up ended. */
function watchdogLines(userData: string): string[] {
  return logLines(userData)
    .filter((l) => /stuck|hung \(|crashed|reloaded|Warm-up of output/u.test(l))
    .map((l) => l.replace(/^\S+ \[\w+\] /u, '').slice(0, 220));
}

/** An output page's warm-up as its marks say (from its own start), and its root's words now. */
async function warmUpNow(page: Page) {
  return page.evaluate(() => {
    const marks = performance
      .getEntriesByType('mark')
      .filter((m) => m.name.startsWith('drashti-warm-up:'))
      .map((m) => `${m.name.replace('drashti-warm-up:', '')}@${String(Math.round(m.startTime))}`);
    const root = document.querySelector('[data-testid="output-root"]');
    return {
      marks,
      role: root?.getAttribute('data-role') ?? null,
      fonts: root?.getAttribute('data-fonts') ?? null,
      warmUp: root?.getAttribute('data-warm-up') ?? null,
      chipless: root?.getAttribute('data-chipless') ?? null,
    };
  });
}

/** Every output of these apps, slowed as it opens, timed to "ready"; every page that crashes, said. */
function watchOutputs(
  apps: { name: string; app: ElectronApplication }[],
  put: (k: string, v: unknown) => void,
) {
  const t0 = Date.now();
  const pids = apps.map(({ app }) => app.process().pid ?? -1);
  const cpu0 = cpuSeconds(pids);
  const crashes: { app: string; url: string; atMs: number }[] = [];
  const outputs: Record<string, unknown> = {};
  const done: Promise<void>[] = [];
  const seen = new Set<Page>();
  const each = (name: string, app: ElectronApplication, page: Page) => {
    if (seen.has(page)) return;
    seen.add(page);
    page.on('crash', () => {
      crashes.push({ app: name, url: page.url().replace(/^.*\//u, ''), atMs: Date.now() - t0 });
      put('crashes', crashes);
    });
    if (!isOutput(page)) {
      void slow(app, page).catch(() => undefined);
      return;
    }
    const key = `${name}-output${String(Object.keys(outputs).filter((k) => k.startsWith(name)).length + 1)}`;
    outputs[key] = { openedMs: Date.now() - t0 };
    done.push(
      (async () => {
        const opened = Date.now();
        await slow(app, page).catch(() => undefined);
        const ready = await expect(page.getByTestId('output-root'))
          .toHaveAttribute('data-fonts', 'ready', { timeout: 90_000 })
          .then(
            () => Date.now() - opened,
            () => -1,
          );
        outputs[key] = {
          ...(outputs[key] as object),
          readyMs: ready,
          ...(page.isClosed() ? { closed: true } : await warmUpNow(page).catch(() => ({ gone: true }))),
        };
        put('outputs', outputs);
        // A moment on, its settle over and the show drawn: its longest tasks from its start.
        if (!page.isClosed())
          await letTimePass(page, 3000, 'its settle over, the show drawn').catch(() => undefined);
        if (!page.isClosed())
          outputs[key] = { ...(outputs[key] as object), tasks: await longTasksOf(page).catch(() => null) };
        put('outputs', outputs);
      })(),
    );
    put('outputs', outputs);
  };
  for (const { name, app } of apps) {
    for (const w of app.windows()) each(name, app, w);
    app.on('window', (page) => {
      each(name, app, page);
    });
  }
  return {
    crashes,
    outputs,
    settled: async () => {
      await Promise.all(done);
      const cpu = cpuSeconds(pids) - cpu0;
      const wall = (Date.now() - t0) / 1000;
      put('cpu', {
        cpuSeconds: Math.round(cpu * 10) / 10,
        wallSeconds: wall,
        coresBusy: Math.round((cpu / wall) * 100) / 100,
      });
    },
  };
}

test(`several outputs warming up at once, ${String(CPU)}x (${LABEL})`, async () => {
  test.setTimeout(240_000);
  const put = writer('outputs');
  const port = await freePort();
  const main = await launchApp(
    {
      ...COMMON,
      ...WITH_A_CHIP,
      DRASHTI_NODE_PORT: String(port),
      DRASHTI_EXTRA_DISPLAYS: '2',
      DRASHTI_TEST_CLOCK_HOLD: '1',
    },
    undefined,
    {},
    ARGS,
  );
  const node = await launchApp(
    { ...COMMON, ...WITH_A_CHIP, DRASHTI_ROLE: 'node', DRASHTI_TEST_CLOCK_HOLD: '1' },
    undefined,
    {},
    ARGS,
  );
  try {
    await keepLongTasks(main.app);
    await keepLongTasks(node.app);
    const watch = watchOutputs(
      [
        { name: 'main', app: main.app },
        { name: 'node', app: node.app },
      ],
      put,
    );
    const win = await operatorPage(main.app);
    await operatorReady(win);
    put('graphics', await graphics(main.app, win));
    const nodePage = await nodeWindow(node.app);
    const nodeId = await pairNode(
      { app: main.app, win, userData: main.userData, port },
      { app: node.app, page: nodePage, userData: node.userData },
    );
    const hallId = await setUpScreen(win, 'Placeholder Hall', 0);
    await expect
      .poll(async () =>
        win.evaluate(
          async (id) =>
            (await (globalThis as PageGlobals).drashti.screens.get()).nodes.find((n) => n.id === id)?.displays
              .length ?? 0,
          nodeId,
        ),
      )
      .toBeGreaterThanOrEqual(2);
    const pairDisplays = (await testDisplays(win)).slice(1, 3).map((display) => display.id);
    await win.evaluate(
      async ({ hallId, nodeId, pairDisplays }) => {
        const d = (globalThis as PageGlobals).drashti;
        const config = await d.screens.get();
        const hall = config.groups.find((group) => group.screens.some((screen) => screen.id === hallId));
        const display = config.nodes.find((n) => n.id === nodeId)?.displays[1]?.id ?? -1;
        const nodeDisplay = await d.screens.assignNodeDisplay(hall?.id ?? '', nodeId, display);
        if (!nodeDisplay.ok) throw new Error(nodeDisplay.message);
        const made = await d.screens.createGroup('Placeholder switcher');
        if (!made.ok) throw new Error(made.message);
        const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher');
        const role = await d.screens.setGroupRole(group?.id ?? '', 'keyfill');
        if (!role.ok) throw new Error(role.message);
        for (const displayId of pairDisplays) {
          const assigned = await d.screens.assignDisplay(group?.id ?? '', displayId, { coverOperator: true });
          if (!assigned.ok) throw new Error(assigned.message);
        }
      },
      { hallId, nodeId, pairDisplays },
    );
    await expect.poll(() => Object.keys(watch.outputs).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(4);
    await watch.settled();
    put('crashes', watch.crashes);
    put('log', { main: watchdogLines(main.userData), node: watchdogLines(node.userData) });
  } finally {
    await node.app.close().catch(() => undefined);
    await main.app.close().catch(() => undefined);
  }
});

test(`a hall screen loaded again once ready, ${String(CPU)}x (${LABEL})`, async () => {
  test.setTimeout(180_000);
  const put = writer('reload');
  const { app, userData } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', ...WITH_A_CHIP, DRASHTI_TEST_FAKE_DEVICES: '1' },
    undefined,
    {},
    ARGS,
  );
  try {
    await keepLongTasks(app);
    const watch = watchOutputs([{ name: 'main', app }], put);
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Main Hall', 0);
    await expect.poll(() => app.windows().filter(isOutput).length, { timeout: 30_000 }).toBe(1);
    await watch.settled();
    const [page] = app.windows().filter(isOutput) as [Page];
    // Its warm-up over and settled; then loaded again as Main's watchdog loads a failing screen again.
    await expect
      .poll(() => page.evaluate(() => performance.getEntriesByName('drashti-warm-up:output-end').length), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    const asked = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await slow(app, page);
    const readyMs = await expect(page.getByTestId('output-root'))
      .toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 })
      .then(
        () => Date.now() - asked,
        () => -1,
      );
    put('reloaded', { readyMs, ...(await warmUpNow(page)) });
    await letTimePass(page, 3000, 'its settle over, the show drawn');
    put('reloaded', { readyMs, ...(await warmUpNow(page)), tasks: await longTasksOf(page) });
    put('crashes', watch.crashes);
    put('log', { main: watchdogLines(userData) });
  } finally {
    await app.close().catch(() => undefined);
  }
});
