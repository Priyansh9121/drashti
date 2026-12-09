import { constants } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  priorityWords,
  watchWorker,
  worseStep,
  WORKER_LAG_FROM_MS,
  workerLagLine,
  workerPriorityLine,
} from './worker-lag';

/*
 * The test worker's own lateness, said in the log (a-liveans, A item 19, a28-windows-timing.md §1): S5 failed by 9.8 s
 * while the app answered in 20 ms, because the worker was starved. A WORKER_LAG line tells that case (late, its loop
 * idle: elu low) from a worker that blocked itself (elu high) and from a late app (no line at all). The whole-life
 * `elu` cannot class one spike in a long life (rc 48264552106: S5's 2 s spike read 0.19 over 59 s), so the line also
 * gives the worst 500 ms step: how late its tick came (worstMs) and its own busy share (worstElu).
 */

const reading = {
  maxMs: 9800.4,
  p99Ms: 1200.2,
  elu: 0.0812,
  worstMs: 9750.2,
  worstElu: 0.0412,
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
      'WORKER_LAG {"test":"video-cue-cost.spec.ts:293","maxMs":9800,"p99Ms":1200,"elu":0.08,"worstMs":9750,' +
        '"worstElu":0.04,"workerCpuMs":310,"wallMs":65000,"priority":"below normal","cpus":4}',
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
  it('keeps the step whose tick came latest, with its own busy share: a starved step stays starved', () => {
    let worst = null;
    for (const step of [
      { lateMs: 3, elu: 0.9 },
      { lateMs: 2000, elu: 0.05 },
      { lateMs: 300, elu: 0.99 },
      { lateMs: 2000, elu: 0.97 },
    ]) {
      worst = worseStep(worst, step);
    }
    // The first of two equally late steps is kept.
    expect(worst).toEqual({ lateMs: 2000, elu: 0.05 });
  });

  it('sees its own loop held: late by about as long, and busy, over its life and in its worst step', async () => {
    const stop = watchWorker(100);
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
    // A second watch around the hold only, read before anything waits: its worst step is the hold, whatever the
    // system does to this process before or after it (review10, A6 follow-up 2).
    const held = watchWorker(100);
    while ((Date.now() < until || spent() < 300) && Date.now() < cap) {
      // Held.
    }
    const h = held();
    await new Promise((resolve) => setTimeout(resolve, 80));
    const r = stop();
    expect(r.maxMs).toBeGreaterThanOrEqual(250);
    expect(r.elu).toBeGreaterThan(0.3);
    // Over the life: some step's tick came late by most of the hold.
    expect(r.worstMs).toBeGreaterThanOrEqual(150);
    // Around the hold: its one step, its tick (due at 100 ms) late by the rest of the hold, and that step busy.
    expect(h.worstMs).toBeGreaterThanOrEqual(150);
    expect(h.worstElu).toBeGreaterThan(0.6);
    expect(r.workerCpuMs).toBeGreaterThanOrEqual(300);
    expect(r.wallMs).toBeGreaterThanOrEqual(400);
    // Read once: a second read is the same reading.
    expect(stop()).toEqual(r);
  });
});
