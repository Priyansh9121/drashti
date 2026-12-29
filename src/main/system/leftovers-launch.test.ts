import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { preparationLaunch } from '../convert/lighter-copies/preparation-launch';
import { Leftovers } from './leftovers';

/*
 * A conversion a crash left running (alpha.33): on a Mac its FFmpeg is started by /bin/sh, which lowers its priority and
 * then becomes it. The system's real words here, with a program that waits in FFmpeg's place.
 */
let dir = '';
let child: ChildProcess | null = null;
afterEach(() => {
  child?.kill('SIGKILL');
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const record = () =>
  new Leftovers({ file: join(dir, 'started-programs.json'), ownPid: 1, log: () => undefined });

it.skipIf(process.platform === 'win32')(
  'stops at the next start an FFmpeg that was started at a lowered priority',
  async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-leftovers-launch-'));
    const { file, args } = preparationLaunch(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)']);
    child = spawn(file, args, { stdio: 'ignore' });
    const ended = once(child, 'exit');
    const running = record();
    await running.started(child.pid, 'conversion');
    await vi.waitFor(() => expect(running.entries()).toHaveLength(1));
    // Drashti stopped dead here, long after it became FFmpeg.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(record().stopLeft()).toBe(1);
    expect((await ended)[1]).toBe('SIGKILL');
  },
  20_000,
);

it('asks the system nothing about one that ended at once, and keeps no list of those', async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-leftovers-launch-'));
  const facts = vi.fn(() => Promise.resolve(new Map<number, { startedAt: number; path: string }>()));
  const leftovers = new Leftovers({
    file: join(dir, 'started-programs.json'),
    facts,
    log: () => undefined,
  });
  // A thousand headers read as a library is looked through: on Windows each question is a PowerShell.
  await Promise.all(
    Array.from({ length: 1000 }, (_, at) => {
      const started = leftovers.started(10_000 + at, 'conversion');
      leftovers.forget(10_000 + at);
      return started;
    }),
  );
  expect(facts).not.toHaveBeenCalled();
  expect(leftovers.entries()).toEqual([]);
}, 20_000);
