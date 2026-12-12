import { type ChildProcess, execFile } from 'node:child_process';

/*
 * What a slow quit is waiting on (alpha.28, a28-fix-quit-hang, 12 Dec 2026). Under another lane's heavy load,
 * operator-ui :315's app.close() waited ~90 s, and two quits before it 65 s and 38 s. Drashti's log ended with its stops
 * (about 30 ms) and said nothing more. A stopped, starved or loaded picture helper did not do it again here (the
 * handover HANDOVER-fix-quit-hang.md).
 *
 * Playwright's close waits for two things: Drashti's main process has ended, and every copy of its stdout and stderr
 * is closed. Every process Drashti starts holds a copy. So, once, when a quit has already taken long (helpers.ts's
 * SLOW_QUIT_MS), this reads:
 * - which of Drashti's processes are still alive;
 * - which processes anywhere still hold its stdout or stderr;
 * - while the main process is alive, 2 s of its threads' stacks (macOS's `sample`).
 *
 * Never a verdict: nothing here throws into a test, waits in its close or changes what it checks. Windows reads nothing.
 */

/** A command's output, or what went wrong, within `ms`: never throws. */
function run(command: string, args: readonly string[], ms: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: ms, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && !stdout) resolve(`(${command} did not answer: ${error.message.split('\n')[0] ?? ''})`);
      else resolve(`${stdout}${stderr ? `\n${stderr}` : ''}`);
    });
  });
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Our own end of the pipe a child's stream writes into: its file descriptor in this process, if Node shows it. */
function ourFd(stream: unknown): number | null {
  const fd = (stream as { _handle?: { fd?: unknown } } | null)?._handle?.fd;
  return typeof fd === 'number' && fd >= 0 ? fd : null;
}

/**
 * Who a slow quit of `child` waits on (Drashti's main process, which Playwright starts as its process group's leader):
 * whether it is alive, what is alive in its process group, and what holds its stdout or stderr. Quick: said at once.
 */
export async function slowQuitWho(child: ChildProcess): Promise<string> {
  const main = child.pid ?? 0;
  if (process.platform === 'win32' || main <= 0) return '(not read on Windows)';
  const mainAlive = alive(main);
  const table = await run('ps', ['-A', '-o', 'pid=,ppid=,pgid=,ni=,stat=,%cpu=,etime=,comm='], 10_000);
  const group = table
    .split('\n')
    .filter((line) => line.trim().split(/\s+/u)[2] === String(main))
    .map((line) => line.trim());
  // The pipes Playwright reads: their other ends, in Drashti's processes or in any process they were handed to.
  const fds = [ourFd(child.stdout), ourFd(child.stderr)].filter((fd): fd is number => fd !== null);
  const ours =
    fds.length > 0 ? await run('lsof', ['-a', '-p', String(process.pid), '-d', fds.join(',')], 10_000) : '';
  const ends = ours
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/u)[5] ?? '')
    .filter((address) => address.startsWith('0x'));
  const all = ends.length > 0 ? await run('lsof', ['-a', '-U', '-d', '1,2'], 20_000) : '';
  const holders = all.split('\n').filter((line) => ends.some((address) => line.includes(`->${address}`)));
  return [
    `the main process ${String(main)}: ${mainAlive ? 'alive' : 'ended'}`,
    `alive in its process group (pid ppid pgid nice stat %cpu elapsed command):`,
    ...(group.length > 0 ? group : ['(none)']),
    `holding its stdout or stderr (lsof):`,
    ...(holders.length > 0 ? holders : [ends.length > 0 ? '(none)' : '(its pipes not found)']),
  ].join('\n');
}

/** 2 s of the main process's threads' stacks (macOS's `sample`), while it is alive: kept, never said. */
export async function slowQuitStacks(child: ChildProcess): Promise<string> {
  const main = child.pid ?? 0;
  if (process.platform !== 'darwin' || main <= 0) return '(no stacks: not on a Mac)';
  if (!alive(main)) return `(no stacks: the main process ${String(main)} has ended)`;
  return run('sample', [String(main), '2', '-mayDie'], 10_000);
}
