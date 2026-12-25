import type * as ChildProcesses from 'node:child_process';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { termDeafChild, type TermDeafChild } from '../testing/processes/term-deaf-child';
import { PROGRAM_END_MS, type ToVideoOutWorker } from './protocol';
import { STOP_KILL_MS } from './video-out-service';

/*
 * The video-out process stopped (robust27 R27-1, the lead's review of robfix-1): its program (drashti-video-out)
 * ends by itself at its input's end, stopping its Syphon server or letting go of its Spout sender
 * (tools/video-out/). The process waits for that, a moment (300 ms) at the least and PROGRAM_END_MS (1.5 s) at
 * most, before main's STOP_KILL_MS (2 s): its exit kills a program still there (system/let-go.ts), so a program
 * stuck in a write never outlives it, and one ending as it should is never cut short. The program is a stand-in
 * (testing/processes/term-deaf-child.ts: it ignores SIGTERM; nothing is started); the process's exit is the test's, which kills
 * what let-go.ts still keeps, as the real exit does.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (original) => {
  const actual = await original<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

let tell: (data: ToVideoOutWorker) => void = () => undefined;
let exits: (number | string | null | undefined)[] = [];
let parent: PropertyDescriptor | undefined;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.resetModules();
  exits = [];
  const port = new EventEmitter();
  Object.assign(port, { postMessage: () => undefined });
  tell = (data) => {
    port.emit('message', { data, ports: [] });
  };
  parent = Object.getOwnPropertyDescriptor(process, 'parentPort');
  Object.defineProperty(process, 'parentPort', { configurable: true, value: port });
  await import('./worker');
  // The same let-go.ts the process just loaded: its exit kills every child it still keeps.
  const { killAllLetGo } = await import('../system/let-go');
  vi.spyOn(process, 'exit').mockImplementation(((code?: number | string | null) => {
    exits.push(code);
    killAllLetGo();
  }) as typeof process.exit);
});

afterEach(() => {
  vi.restoreAllMocks();
  if (parent) Object.defineProperty(process, 'parentPort', parent);
  else Reflect.deleteProperty(process, 'parentPort');
  spawn.mockReset();
  vi.useRealTimers();
});

/** Video out on by its program (Syphon here), then stopped. */
function startThenStop(child: TermDeafChild): void {
  spawn.mockReturnValueOnce(child);
  tell({
    type: 'start',
    sender: { way: 'syphon', program: '/placeholder/drashti-video-out' },
    name: 'Placeholder hall',
  });
  tell({ type: 'stop' });
}

describe('the video-out process stopped waits for its program to end by itself (robust27 R27-1)', () => {
  it('a program that ends 800 ms after its input ends is never signalled, and the process exits once it has', async () => {
    const child = termDeafChild();
    child.stdin.on('finish', () => {
      setTimeout(() => {
        child.end(0);
      }, 800);
    });
    startThenStop(child);
    await vi.advanceTimersByTimeAsync(799);
    await turn();
    expect({ exits, signals: child.signals }, 'still ending').toEqual({ exits: [], signals: [] });
    await vi.advanceTimersByTimeAsync(1);
    await turn();
    expect({ exits, signals: child.signals }, 'ended by itself').toEqual({ exits: [0], signals: [] });
  });

  it('a program that never ends (stuck in a write) is killed as the process exits, 1.5 s after', async () => {
    const child = termDeafChild();
    startThenStop(child);
    await vi.advanceTimersByTimeAsync(1499);
    await turn();
    expect({ exits, signals: child.signals }, 'still waited for').toEqual({ exits: [], signals: [] });
    await vi.advanceTimersByTimeAsync(1);
    await turn();
    expect({ exits, signals: child.signals }, 'killed at the exit').toEqual({
      exits: [0],
      signals: ['SIGKILL'],
    });
  });

  it('a sender with no program (the tests’ stand-in): the process exits a moment (300 ms) later, as before', async () => {
    // Nothing is written: no frame comes.
    tell({
      type: 'start',
      sender: { way: 'stand-in', file: '/placeholder/stand-in.json' },
      name: 'Placeholder hall',
    });
    tell({ type: 'stop' });
    await vi.advanceTimersByTimeAsync(299);
    await turn();
    expect(exits, 'a moment').toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await turn();
    expect({ exits, started: spawn.mock.calls.length }).toEqual({ exits: [0], started: 0 });
  });

  it('waits PROGRAM_END_MS at most (1.5 s, as above), below main’s STOP_KILL_MS', () => {
    expect(PROGRAM_END_MS).toBe(1500);
    expect(PROGRAM_END_MS).toBeLessThan(STOP_KILL_MS);
  });
});
