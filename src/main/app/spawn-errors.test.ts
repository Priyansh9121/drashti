import { spawn } from 'node:child_process';
import { describe, expect, it, type Mock, vi } from 'vitest';
import { youtubeSelfTest } from '../links/youtube-selftest';
import { windowsInstaller } from '../update/installer';

/*
 * n4's sweep, CRASH 4 and 5 (alpha.27): two programs Main starts, where an error can come with nothing listening.
 * Node gives a failed start ('error' on the child: ENOENT, EACCES) and a broken pipe ('error' on its stdin: EPIPE) as
 * events, and one with no listener is thrown where it is emitted: in Main, as an uncaught exception. Each stand-in
 * here is told the error as Node would tell it.
 */

interface Pipe {
  emit(event: string, ...args: unknown[]): boolean;
}
interface StandIn extends Pipe {
  stdin: Pipe;
  unref: Mock;
}

const state = vi.hoisted(() => ({ children: [] as unknown[], warnings: [] as string[] }));

vi.mock('node:child_process', async (importOriginal) => {
  const actual: object = await importOriginal();
  const { EventEmitter } = await import('node:events');
  class Child extends EventEmitter {
    stdout = new EventEmitter();
    stderr = new EventEmitter();
    stdin = Object.assign(new EventEmitter(), { end: vi.fn() });
    unref = vi.fn();
    kill = vi.fn(() => true);
  }
  return {
    ...actual,
    spawn: vi.fn(() => {
      const child = new Child();
      state.children.push(child);
      return child;
    }),
  };
});
vi.mock('../logs/log', () => ({
  log: {
    info: vi.fn(),
    warn: vi.fn((line: string) => {
      state.warnings.push(line);
    }),
    error: vi.fn(),
  },
}));

const last = (): StandIn => state.children.at(-1) as StandIn;
const failed = (code: string) => Object.assign(new Error(`made-up ${code}`), { code });

describe("a program's error at the edges of Drashti is heard, never thrown in Main", () => {
  it('the Windows update installer that cannot start at quit is one line in the log, not a crash', () => {
    state.children.length = 0;
    state.warnings.length = 0;
    const installer = windowsInstaller({
      self: null,
      signatures: {} as never,
      sha512Of: () => 'placeholder',
    });
    expect(installer.atQuit('C:\\Placeholder\\update.exe', 'placeholder')).toEqual({ ok: true });
    // Started as before: on its own, so it outlives Drashti's quit (detached), with no window and nothing piped
    // (hardening's review of forkerrors, NIT-2).
    expect(vi.mocked(spawn).mock.calls.at(-1)).toEqual([
      'C:\\Placeholder\\update.exe',
      ['--updated', '/S'],
      { detached: true, stdio: 'ignore', windowsHide: true },
    ]);
    const child = last();
    expect(child.unref).toHaveBeenCalledTimes(1);
    // An antivirus took the file between the check and the run: Node says so a moment after spawn returns.
    expect(() => child.emit('error', failed('ENOENT'))).not.toThrow();
    expect(state.warnings).toEqual(['The update installer could not start']);
  });

  it("the YouTube self-check (CI only): a program that breaks its input pipe still ends that check, as 'close' says", async () => {
    state.children.length = 0;
    const result = youtubeSelfTest({ ytDlp: '/placeholder/yt-dlp', deno: '/placeholder/deno' }, 'darwin');
    // yt-dlp, Deno, then Deno's sandbox probe: each breaks the pipe its input was written to, then ends.
    for (let started = 1; started <= 3; started++) {
      await vi.waitFor(() => {
        expect(state.children).toHaveLength(started);
      });
      const child = last();
      expect(() => child.stdin.emit('error', failed('EPIPE'))).not.toThrow();
      child.emit('close', 1);
    }
    await expect(result).resolves.toMatchObject({
      passed: false,
      ytDlp: { path: '/placeholder/yt-dlp', version: null },
      deno: { path: '/placeholder/deno', version: null },
      sandbox: null,
    });
  });
});
