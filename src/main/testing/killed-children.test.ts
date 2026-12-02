import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { type Killable, killAndWait } from './killed-children';

/*
 * The FFmpeg tests' teardown (stream/worker/pipeline.test.ts and rtmps.test.ts): a killed child is gone before its
 * folder is removed, and the wait is bounded. Placeholder Node children stand in for FFmpeg here; nothing else runs.
 */

const running = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
const ended = (child: Killable) => child.exitCode !== null || child.signalCode !== null;

describe('killAndWait', () => {
  it('kills each running child and resolves only once every one has exited', async () => {
    const children = [running(), running(), running()];
    expect(await killAndWait(children)).toBe(true);
    expect(children.map(ended)).toEqual([true, true, true]);
  });

  it('counts a child that has exited already at once, and never kills it again', async () => {
    const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
    await once(child, 'exit');
    const kills: string[] = [];
    const watched: Killable = {
      exitCode: child.exitCode,
      signalCode: child.signalCode,
      pid: child.pid,
      kill: (signal) => {
        kills.push(signal);
        return true;
      },
      once: () => undefined,
    };
    expect(await killAndWait([watched], 60_000)).toBe(true);
    expect(kills).toEqual([]);
  });

  it('gives up at the cap, however many children never exit, and kills each once', async () => {
    const kills: string[] = [];
    const stuck = (): Killable => ({
      exitCode: null,
      signalCode: null,
      pid: 1,
      kill: (signal) => {
        kills.push(signal);
        return true;
      },
      once: () => undefined,
    });
    const startedAt = Date.now();
    expect(await killAndWait([stuck(), stuck(), stuck()], 200)).toBe(false);
    const took = Date.now() - startedAt;
    expect(took).toBeGreaterThanOrEqual(150);
    expect(took).toBeLessThan(5_000);
    expect(kills).toEqual(['SIGKILL', 'SIGKILL', 'SIGKILL']);
  });
});
