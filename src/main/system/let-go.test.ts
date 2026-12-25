import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exitFirstChild } from '../testing/processes/exit-first-child';
import { termDeafChild } from '../testing/processes/term-deaf-child';
import { KILL_AFTER_TERM_MS, killAllLetGo, letGo, letGoCount } from './let-go';

/*
 * A native child let go (robust27 R27-1): asked to end (SIGTERM), killed (SIGKILL) KILL_AFTER_TERM_MS later if it has
 * not gone, kept until it has; quitting kills every one still kept, at once. The children are stand-ins
 * (testing/processes/term-deaf-child.ts ignores SIGTERM; exit-first-child.ts obeys it): nothing is started.
 */

const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  killAllLetGo();
  vi.useRealTimers();
});

describe('letGo', () => {
  it('asks a child to end at once, and kills it KILL_AFTER_TERM_MS later if it has not gone', async () => {
    const child = termDeafChild();
    letGo(child);
    expect(child.signals).toEqual(['SIGTERM']);
    expect(letGoCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(KILL_AFTER_TERM_MS - 1);
    expect(child.signals).toEqual(['SIGTERM']);
    await vi.advanceTimersByTimeAsync(1);
    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
    expect(letGoCount()).toBe(0);
    await turn();
    expect(child.signalCode).toBe('SIGKILL');
  });

  it('kills nothing more once the child has gone, and keeps it no longer', async () => {
    const child = exitFirstChild();
    const signals: (NodeJS.Signals | undefined)[] = [];
    const end = child.kill.bind(child);
    child.kill = (signal?: NodeJS.Signals) => {
      signals.push(signal);
      return end(signal);
    };
    letGo(child);
    await turn();
    expect(child.signalCode).toBe('SIGTERM');
    expect(letGoCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(KILL_AFTER_TERM_MS * 2);
    expect(signals).toEqual([undefined]);
  });

  it('asks it to end only termAfterMs from now, when it may still finish by itself', async () => {
    const child = termDeafChild();
    letGo(child, 2000);
    expect(child.signals).toEqual([]);
    expect(letGoCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(child.signals).toEqual(['SIGTERM']);
    await vi.advanceTimersByTimeAsync(KILL_AFTER_TERM_MS);
    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
  });

  it('leaves alone a child that finished by itself before it was asked', async () => {
    const child = termDeafChild();
    letGo(child, 2000);
    child.end(0);
    await vi.advanceTimersByTimeAsync(2000 + KILL_AFTER_TERM_MS);
    expect(child.signals).toEqual([]);
    expect(letGoCount()).toBe(0);
  });

  it('asks once: a child let go twice is not asked again, nor given a second time', async () => {
    const child = termDeafChild();
    letGo(child);
    await vi.advanceTimersByTimeAsync(1000);
    letGo(child);
    await vi.advanceTimersByTimeAsync(KILL_AFTER_TERM_MS - 1000);
    expect(child.signals).toEqual(['SIGTERM', 'SIGKILL']);
  });

  it('leaves alone a child already gone', () => {
    const child = termDeafChild();
    child.exitCode = 0;
    letGo(child);
    expect(child.signals).toEqual([]);
    expect(letGoCount()).toBe(0);
  });
});

describe('killAllLetGo (quitting)', () => {
  it('kills at once every child still kept, asked or not yet, and keeps none', async () => {
    const asked = termDeafChild();
    const notYet = termDeafChild();
    letGo(asked);
    letGo(notYet, 2000);
    expect(killAllLetGo()).toBe(2);
    expect(asked.signals).toEqual(['SIGTERM', 'SIGKILL']);
    expect(notYet.signals).toEqual(['SIGKILL']);
    expect(letGoCount()).toBe(0);
    // Their timers went with them: nothing is asked or killed again.
    await vi.advanceTimersByTimeAsync(2000 + KILL_AFTER_TERM_MS);
    expect(asked.signals).toEqual(['SIGTERM', 'SIGKILL']);
    expect(notYet.signals).toEqual(['SIGKILL']);
    expect(killAllLetGo()).toBe(0);
  });

  it("is what the process's exit runs, once a child has been let go", () => {
    const before = process.listeners('exit').filter((l) => l === killAllLetGo).length;
    letGo(termDeafChild());
    expect(process.listeners('exit').filter((l) => l === killAllLetGo)).toHaveLength(Math.max(1, before));
  });
});
