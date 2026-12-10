import type { ElectronApplication, Page } from '@playwright/test';
import { execFile } from 'node:child_process';

/*
 * NEVERMERGE (alpha.28 plan S/drafts/a28-hevc-plan.md, steps 1-2; hevc11, 9 Dec 2026). A measurement only, never picked.
 *
 * The operator window's ~0.3 s stall (6 Dec: a 298.73 ms native task with 1.43 ms of thread CPU) is either the whole
 * machine not running (the CI Mac VM, or paging) or one process waiting on another (a GPU-side wait). Over each measured
 * window this records, on one clock (Date.now() on this machine, ms from the window's start):
 * - a 10 ms heartbeat in the main process, the operator page, the screen's page and this test's own process: each beat
 *   that came BEAT_MS + LATE_MS or later after the one before is a stall [at, ms];
 * - each page's frames (requestAnimationFrame) FRAME_GAP_MS or more apart [at, ms];
 * - every process's CPU seconds each 100 ms (app.getAppMetrics), printed as cores over each stall;
 * - the machine's paging each 500 ms (vm_stat: page-ins, swap-ins/outs, compressions, free pages).
 * Read: every heartbeat late together = the machine (paging if vm_stat moves, else the VM); only the operator page's
 * beat late, its CPU ~0, the others on time = it waits on another process; beats on time with frame gaps = the frames'
 * own path (GPU) is slow.
 */
export const BEAT_MS = 10;
export const LATE_MS = 40;
export const FRAME_GAP_MS = 100;
const CAP = 40;
const CPU_EVERY_MS = 100;
const VM_EVERY_MS = 500;

/** [ms from the window's start when it began, how long]. */
type Stall = [number, number];
interface Beat {
  beats: number;
  late: Stall[];
  frames?: Stall[];
  frameCount?: number;
}
type CpuSample = [number, [number, number][]];
interface MainBeat extends Beat {
  cpu: CpuSample[];
  owners: [number, string][];
}
const VM_KEYS = [
  'Pageins',
  'Pageouts',
  'Swapins',
  'Swapouts',
  'Compressions',
  'Decompressions',
  'Pages free',
];

export interface Beats {
  t0: number;
  app: ElectronApplication;
  pages: [string, Page][];
  runner: Beat;
  runnerTimer: NodeJS.Timeout;
  vm: number[][];
  vmTimer: NodeJS.Timeout;
  swapStart: string;
}

const vmStat = (): Promise<number[] | null> =>
  new Promise((done) => {
    execFile('vm_stat', { timeout: 2000 }, (error, out) => {
      if (error) {
        done(null);
        return;
      }
      done(
        VM_KEYS.map((k) => {
          const m = new RegExp(`^"?${k}"?:\\s+(\\d+)`, 'mu').exec(out);
          return m ? Number(m[1]) : -1;
        }),
      );
    });
  });

const swapUsage = (): Promise<string> =>
  new Promise((done) => {
    execFile('sysctl', ['-n', 'vm.swapusage'], { timeout: 2000 }, (error, out) =>
      done(error ? '' : out.trim().slice(0, 120)),
    );
  });

export async function startBeats(app: ElectronApplication, pages: [string, Page][]): Promise<Beats> {
  const t0 = Date.now();
  const args = { t0, beat: BEAT_MS, late: LATE_MS, gap: FRAME_GAP_MS, cap: CAP, cpuEvery: CPU_EVERY_MS };
  await app.evaluate(async ({ app: a, webContents }, o) => {
    // Main's own turn before its Node timers start: never inside the call (a24-nature-hang, e2e-main-evaluate.test.ts).
    await new Promise<void>((resolve) => setImmediate(resolve));
    const owners = new Map<number, string>();
    for (const w of webContents.getAllWebContents()) {
      const url = w
        .getURL()
        .replace(/^.*\//u, '')
        .replace(/[?#].*$/u, '');
      owners.set(w.getOSProcessId(), url);
    }
    const s = {
      beats: 0,
      late: [] as [number, number][],
      cpu: [] as [number, [number, number][]][],
      owners: a
        .getAppMetrics()
        .map((m): [number, string] => [m.pid, `${m.type}:${owners.get(m.pid) ?? m.name ?? ''}`]),
      timers: [] as NodeJS.Timeout[],
    };
    let last = Date.now();
    s.timers.push(
      setInterval(() => {
        const now = Date.now();
        if (now - last >= o.beat + o.late && s.late.length < o.cap) s.late.push([last - o.t0, now - last]);
        last = now;
        s.beats++;
      }, o.beat),
      setInterval(() => {
        if (s.cpu.length >= 200) return;
        s.cpu.push([
          Date.now() - o.t0,
          a.getAppMetrics().map((m): [number, number] => [m.pid, m.cpu.cumulativeCPUUsage ?? -1]),
        ]);
      }, o.cpuEvery),
    );
    (globalThis as unknown as { a28Beat?: typeof s }).a28Beat = s;
  }, args);
  for (const [, page] of pages)
    await page.evaluate((o) => {
      const s = {
        beats: 0,
        late: [] as [number, number][],
        frames: [] as [number, number][],
        frameCount: 0,
        stop: false,
        timer: 0,
      };
      let last = Date.now();
      s.timer = window.setInterval(() => {
        const now = Date.now();
        if (now - last >= o.beat + o.late && s.late.length < o.cap) s.late.push([last - o.t0, now - last]);
        last = now;
        s.beats++;
      }, o.beat);
      let lastFrame = Date.now();
      const frame = () => {
        if (s.stop) return;
        const now = Date.now();
        if (now - lastFrame >= o.gap && s.frames.length < o.cap)
          s.frames.push([lastFrame - o.t0, now - lastFrame]);
        lastFrame = now;
        s.frameCount++;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      (window as unknown as { a28Beat?: typeof s }).a28Beat = s;
    }, args);
  const runner: Beat = { beats: 0, late: [] };
  let last = Date.now();
  const runnerTimer = setInterval(() => {
    const now = Date.now();
    if (now - last >= BEAT_MS + LATE_MS && runner.late.length < CAP)
      runner.late.push([last - t0, now - last]);
    last = now;
    runner.beats++;
  }, BEAT_MS);
  const vm: number[][] = [];
  const first = await vmStat();
  if (first) vm.push([Date.now() - t0, ...first]);
  const vmTimer = setInterval(() => {
    const at = Date.now() - t0;
    void vmStat().then((row) => {
      if (row && vm.length < 60) vm.push([at, ...row]);
    });
  }, VM_EVERY_MS);
  return { t0, app, pages, runner, runnerTimer, vm, vmTimer, swapStart: await swapUsage() };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Each process's cores over [from, to] (ms from the window's start), from the samples just outside it. */
function coresOver(main: MainBeat, from: number, to: number) {
  const before = [...main.cpu].reverse().find(([at]) => at <= from);
  const after = main.cpu.find(([at]) => at >= to);
  if (!before || !after || after[0] <= before[0]) return null;
  const wall = (after[0] - before[0]) / 1000;
  const name = new Map(main.owners);
  const cores: Record<string, number> = {};
  for (const [pid, sec] of after[1]) {
    const was = before[1].find(([p]) => p === pid)?.[1];
    if (was === undefined || was < 0 || sec < 0) continue;
    const c = round2((sec - was) / wall);
    if (c >= 0.05) cores[name.get(pid) ?? String(pid)] = c;
  }
  return { fromMs: before[0], toMs: after[0], cores };
}

export async function stopBeats(b: Beats) {
  clearInterval(b.runnerTimer);
  clearInterval(b.vmTimer);
  const windowMs = Date.now() - b.t0;
  const main: MainBeat | null = await b.app.evaluate(async () => {
    // Main's own turn before its Node timers stop: never inside the call (a24-nature-hang, e2e-main-evaluate.test.ts).
    await new Promise<void>((resolve) => setImmediate(resolve));
    const s = (globalThis as unknown as { a28Beat?: MainBeat & { timers: NodeJS.Timeout[] } }).a28Beat;
    if (!s) return null;
    for (const t of s.timers) clearInterval(t);
    return { beats: s.beats, late: s.late, cpu: s.cpu, owners: s.owners };
  });
  const pages: Record<string, Beat | null> = {};
  for (const [role, page] of b.pages)
    pages[role] = await page.evaluate(() => {
      const s = (window as unknown as { a28Beat?: Beat & { stop: boolean; timer: number } }).a28Beat;
      if (!s) return null;
      s.stop = true;
      clearInterval(s.timer);
      return { beats: s.beats, late: s.late, frames: s.frames, frameCount: s.frameCount };
    });
  const last = await vmStat();
  if (last) b.vm.push([windowMs, ...last]);
  // Paging: each sample's change from the one before (page-ins, page-outs, swap-ins, swap-outs, compressions,
  // decompressions), with the free pages as they were.
  const vm = b.vm
    .sort((x, y) => (x[0] ?? 0) - (y[0] ?? 0))
    .slice(1)
    .map((row, i) => {
      const prev = b.vm[i] ?? row;
      return [row[0] ?? 0, ...row.slice(1, 7).map((v, k) => v - (prev[k + 1] ?? v)), row[7] ?? -1];
    });
  // Cores over each stall of 100 ms or more, whichever heartbeat or frame clock saw it (at most 12).
  const stalls: { role: string; kind: string; at: number; ms: number }[] = [];
  const add = (role: string, kind: string, list?: Stall[]) => {
    for (const [at, ms] of list ?? []) if (ms >= 100) stalls.push({ role, kind, at, ms });
  };
  add('main', 'beat', main?.late);
  add('runner', 'beat', b.runner.late);
  for (const [role, p] of Object.entries(pages)) {
    add(role, 'beat', p?.late);
    add(role, 'frame', p?.frames);
  }
  stalls.sort((x, y) => y.ms - x.ms);
  const cpu = main ? stalls.slice(0, 12).map((s) => ({ ...s, ...coresOver(main, s.at, s.at + s.ms) })) : [];
  return {
    windowMs,
    beatMs: BEAT_MS,
    lateMs: LATE_MS,
    main: main ? { beats: main.beats, late: main.late } : null,
    runner: b.runner,
    ...pages,
    cpu,
    vmKeys: ['at', 'pageins', 'pageouts', 'swapins', 'swapouts', 'compressions', 'decompressions', 'free'],
    vm,
    swap: [b.swapStart, await swapUsage()],
  };
}
