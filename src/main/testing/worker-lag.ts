/*
 * Tests only (tests/e2e/helpers.ts launchApp; a-liveans, A item 19, a28-windows-timing.md §1). The test worker's own
 * lateness, said in the log. On CI's Windows the worker runs below normal, and S5 failed by 9.8 s while the app
 * answered in 20 ms: the worker had been starved (rc6 48194268409). Each Drashti a test starts is watched from its
 * launch to its close, and a WORKER_LAG line is printed when the worker's own loop was late by WORKER_LAG_FROM_MS or
 * more. Its `elu` (the loop's busy share) tells the two kinds apart: LOW, the worker waited to be given a processor
 * (starved); HIGH, it held itself (a spawnSync of PowerShell or FFmpeg, a large picture compared). A late app prints
 * nothing. Node's own measures only: no app change, no verdict change.
 */
import { constants } from 'node:os';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

/** A WORKER_LAG line is printed from this much lateness (ms) of the worker's loop. */
export const WORKER_LAG_FROM_MS = 1000;

/** The worker over one Drashti's life. */
export interface LagReading {
  /** The worker's loop at its latest (ms). */
  maxMs: number;
  /** Its 99th percentile (ms). */
  p99Ms: number;
  /** Its loop's busy share, 0 to 1 (Node's event loop utilisation). */
  elu: number;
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

/** Watch the worker's own loop from now; the function returned stops it and gives the reading (the same after). */
export function watchWorker(): () => LagReading {
  const delays = monitorEventLoopDelay({ resolution: 20 });
  delays.enable();
  const loopFrom = performance.eventLoopUtilization();
  const cpuFrom = process.cpuUsage();
  const from = performance.now();
  let read: LagReading | null = null;
  return () => {
    if (read) return read;
    delays.disable();
    const cpu = process.cpuUsage(cpuFrom);
    read = {
      maxMs: delays.max / 1e6,
      p99Ms: delays.percentile(99) / 1e6,
      elu: performance.eventLoopUtilization(loopFrom).utilization,
      workerCpuMs: (cpu.user + cpu.system) / 1000,
      wallMs: performance.now() - from,
    };
    return read;
  };
}
