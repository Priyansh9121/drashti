import { constants } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  priorityWords,
  watchWorker,
  WORKER_LAG_FROM_MS,
  workerLagLine,
  workerPriorityLine,
} from './worker-lag';

/*
 * The test worker's own lateness, said in the log (a-liveans, A item 19, a28-windows-timing.md §1): S5 failed by 9.8 s
 * while the app answered in 20 ms, because the worker was starved. A WORKER_LAG line tells that case (late, its loop
 * idle: elu low) from a worker that blocked itself (elu high) and from a late app (no line at all).
 */

const reading = {
  maxMs: 9800.4,
  p99Ms: 1200.2,
  elu: 0.0812,
  workerCpuMs: 310.4,
  wallMs: 65_000.3,
};

describe('the WORKER_LAG line', () => {
  it('says nothing while the worker was never a second late', () => {
    expect(WORKER_LAG_FROM_MS).toBe(1000);
    expect(workerLagLine('a.spec.ts:1', { ...reading, maxMs: 999.9 }, 'below normal', 4)).toBeNull();
    expect(workerLagLine('a.spec.ts:1', { ...reading, maxMs: Number.NaN }, 'below normal', 4)).toBeNull();
  });

  it('says how late, how busy its own loop was, its processor time, its priority and the processors', () => {
    expect(workerLagLine('video-cue-cost.spec.ts:293', reading, 'below normal', 4)).toBe(
      'WORKER_LAG {"test":"video-cue-cost.spec.ts:293","maxMs":9800,"p99Ms":1200,"elu":0.08,' +
        '"workerCpuMs":310,"wallMs":65000,"priority":"below normal","cpus":4}',
    );
    expect(workerLagLine('b.spec.ts:9', { ...reading, maxMs: 1000 }, 'normal', 2)).toContain('"maxMs":1000');
  });

  it('the worker’s priority in words, as Windows names its classes', () => {
    const p = constants.priority;
    expect(priorityWords(p.PRIORITY_LOW)).toBe('idle');
    expect(priorityWords(p.PRIORITY_BELOW_NORMAL)).toBe('below normal');
    expect(priorityWords(p.PRIORITY_NORMAL)).toBe('normal');
    expect(priorityWords(p.PRIORITY_ABOVE_NORMAL)).toBe('above normal');
    expect(priorityWords(p.PRIORITY_HIGH)).toBe('high');
    expect(priorityWords(p.PRIORITY_HIGHEST)).toBe('realtime');
    expect(priorityWords(5)).toBe('nice 5');
    expect(workerPriorityLine('below normal', 4, 'win32')).toBe(
      'WORKER_PRIORITY {"priority":"below normal","cpus":4,"platform":"win32"}',
    );
  });
});

describe('watching the worker', () => {
  it('sees its own loop held: late by about as long, and busy', async () => {
    const stop = watchWorker();
    await new Promise((resolve) => setTimeout(resolve, 60));
    // The worker's own loop held, as a spawnSync of PowerShell holds it: 300 ms of the clock AND of the processor, so a
    // test process the system sets aside meanwhile (a busy CI runner) holds it longer, never less (review10 SHOULD), up
    // to 20 s of the clock at most.
    const until = Date.now() + 300;
    const cap = Date.now() + 20_000;
    const cpuFrom = process.cpuUsage();
    const spent = () => {
      const c = process.cpuUsage(cpuFrom);
      return (c.user + c.system) / 1000;
    };
    while ((Date.now() < until || spent() < 300) && Date.now() < cap) {
      // Held.
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
    const r = stop();
    expect(r.maxMs).toBeGreaterThanOrEqual(250);
    expect(r.elu).toBeGreaterThan(0.3);
    expect(r.workerCpuMs).toBeGreaterThanOrEqual(300);
    expect(r.wallMs).toBeGreaterThanOrEqual(400);
    // Read once: a second read is the same reading.
    expect(stop()).toEqual(r);
  });
});
