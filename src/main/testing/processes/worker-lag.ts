/*
 * Tests only (tests/e2e/helpers/helpers.ts launchApp; a-liveans, A item 19, a28-windows-timing.md §1). The test worker's own
 * lateness, said in the log. On CI's Windows the worker runs below normal, and S5 failed by 9.8 s while the app
 * answered in 20 ms: the worker had been starved (rc6 48194268409). Each Drashti a test starts is watched from its
 * launch to its close, and a WORKER_LAG line is printed when the worker's own loop was late by WORKER_LAG_FROM_MS or
 * more. Its `elu` (the loop's busy share) tells the two kinds apart: LOW, the worker waited to be given a processor
 * (starved); HIGH, it held itself (a spawnSync of PowerShell or FFmpeg, a large picture compared). A late app prints
 * nothing. Node's own measures only: no app change, no verdict change.
 *
 * `elu` is over the whole life, so one spike in a long life reads low either way (rc 48264552106: S5's 2 s spike,
 * elu 0.19 over 59 s). The line also gives the worst step of WORKER_STEP_MS: a tick every step, and the step whose
 * tick came latest is kept, with how late (worstMs) and its own busy share (worstElu). worstElu is the one that
 * classes a spike: near 1, the worker held itself; low, it waited (starved). `elu` stays as it was, whole-life, so
 * lines read before and after compare.
 */
import { constants } from 'node:os';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

/** A WORKER_LAG line is printed from this much lateness (ms) of the worker's loop. */
export const WORKER_LAG_FROM_MS = 1000;

/** The sampler's step (ms): a tick each step; the latest tick's step is the worst. */
export const WORKER_STEP_MS = 500;

/** One step: how late its tick came (ms), and the loop's busy share over the step, 0 to 1. */
export interface LagStep {
  lateMs: number;
  elu: number;
}

/** The worse of the worst so far and a step: the later tick (the first of equals). */
export function worseStep(worst: LagStep | null, step: LagStep): LagStep {
  return worst === null || step.lateMs > worst.lateMs ? step : worst;
}

/** The worker over one Drashti's life. */
export interface LagReading {
  /** The worker's loop at its latest (ms). */
  maxMs: number;
  /** Its 99th percentile (ms). */
  p99Ms: number;
  /** Its loop's busy share over the WHOLE life, 0 to 1 (Node's event loop utilisation). */
  elu: number;
  /** The worst step: how late its tick came (ms). */
  worstMs: number;
  /** The worst step's own busy share, 0 to 1: high, the worker held itself; low, it waited (starved). */
  worstElu: number;
  /** The worker's own processor time (user and system, ms). */
  workerCpuMs: number;
  /** How long it was watched (ms). */
  wallMs: number;
}

/** The WORKER_LAG line for a test, or null when the worker was never late by WORKER_LAG_FROM_MS. */
export function workerLagLine(test: string, r: LagReading, priority: string, cpus: number): string | null {
  if (!(r.maxMs >= WORKER_LAG_FROM_MS)) return null;
  return `WORKER_LAG ${JSON.stringify({
    test,
    maxMs: Math.round(r.maxMs),
    p99Ms: Math.round(r.p99Ms),
    elu: Math.round(r.elu * 100) / 100,
    worstMs: Math.round(r.worstMs),
    worstElu: Math.round(r.worstElu * 100) / 100,
    workerCpuMs: Math.round(r.workerCpuMs),
    wallMs: Math.round(r.wallMs),
    priority,
    cpus,
  })}`;
}

/** Said once by each worker: its priority (CI's Windows starts it below normal) and the processors it has. */
export function workerPriorityLine(priority: string, cpus: number, platform: NodeJS.Platform): string {
  return `WORKER_PRIORITY ${JSON.stringify({ priority, cpus, platform })}`;
}

/** os.getPriority's value in words, as Windows names its classes (another value: its nice number). */
export function priorityWords(value: number): string {
  const p = constants.priority;
  const words = new Map<number, string>([
    [p.PRIORITY_LOW, 'idle'],
    [p.PRIORITY_BELOW_NORMAL, 'below normal'],
    [p.PRIORITY_NORMAL, 'normal'],
    [p.PRIORITY_ABOVE_NORMAL, 'above normal'],
    [p.PRIORITY_HIGH, 'high'],
    [p.PRIORITY_HIGHEST, 'realtime'],
  ]);
  return words.get(value) ?? `nice ${String(value)}`;
}

/**
 * Watch the worker's own loop from now; the function returned stops it and gives the reading (the same after). The
 * step's timer is unref'd: it never keeps a worker running.
 */
export function watchWorker(stepMs = WORKER_STEP_MS): () => LagReading {
  const delays = monitorEventLoopDelay({ resolution: 20 });
  delays.enable();
  const loopFrom = performance.eventLoopUtilization();
  const cpuFrom = process.cpuUsage();
  const from = performance.now();
  let stepFrom = loopFrom;
  let stepAt = from;
  let worst: LagStep | null = null;
  // The step just ended: its tick due stepMs after the last, its busy share since the last.
  const take = (): void => {
    const now = performance.now();
    const loopNow = performance.eventLoopUtilization();
    worst = worseStep(worst, {
      lateMs: Math.max(0, now - stepAt - stepMs),
      elu: performance.eventLoopUtilization(loopNow, stepFrom).utilization,
    });
    stepFrom = loopNow;
    stepAt = now;
  };
  const ticks = setInterval(take, stepMs);
  ticks.unref();
  let read: LagReading | null = null;
  return () => {
    if (read) return read;
    clearInterval(ticks);
    delays.disable();
    take();
    const last = worst ?? { lateMs: 0, elu: 0 };
    const cpu = process.cpuUsage(cpuFrom);
    read = {
      maxMs: delays.max / 1e6,
      p99Ms: delays.percentile(99) / 1e6,
      elu: performance.eventLoopUtilization(loopFrom).utilization,
      worstMs: last.lateMs,
      worstElu: last.elu,
      workerCpuMs: (cpu.user + cpu.system) / 1000,
      wallMs: performance.now() - from,
    };
    return read;
  };
}
