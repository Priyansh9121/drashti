import type * as NodeFs from 'node:fs';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ChildEntry, Leftovers, parsePs, parseWindows, type ProcessFacts } from './leftovers';

/*
 * Programs left running by a crash (Session 31, ROB-3): only the very one written down is stopped at the
 * next start (the same id, start time and program), never a process that got its id since, never Drashti.
 */

/** The files Main's thread stood still for until they were on the disk. */
const waitedFor = vi.hoisted(() => [] as string[]);
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if ((args[2] as { flush?: boolean } | undefined)?.flush === true) waitedFor.push(String(args[0]));
      fs.writeFileSync(...args);
    },
  };
});

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const FFMPEG = '/Applications/Drashti.app/Contents/Resources/ffmpeg/ffmpeg';

/** A record whose system is a table the test sets: what is running, and what was stopped. */
function setUp(running: Map<number, ProcessFacts>, ownPid = 1, showing: number[] = []) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-leftovers-'));
  const stopped: number[] = [];
  const asked: number[][] = [];
  const said: string[] = [];
  const look = (pids: readonly number[]) => {
    asked.push([...pids]);
    const found = new Map<number, ProcessFacts>();
    for (const p of pids) {
      const f = running.get(p);
      if (f) found.set(p, f);
    }
    return found;
  };
  const leftovers = new Leftovers({
    file: join(dir, 'started-programs.json'),
    facts: (pids) => Promise.resolve(look(pids)),
    factsNow: look,
    stop: (e: ChildEntry) => {
      stopped.push(e.pid);
      running.delete(e.pid);
    },
    alive: (pid) => running.has(pid),
    showsWindow: (pids) => {
      asked.push([...pids]);
      return new Set(pids.filter((p) => showing.includes(p)));
    },
    ownPid,
    log: (_level, message) => said.push(message),
  });
  return { leftovers, stopped, asked, said };
}

describe('programs left running by the last run', () => {
  it('stops the very one written down, says so, and starts the record afresh', async () => {
    const running = new Map([[4704, { startedAt: 1_000, path: FFMPEG }]]);
    const { leftovers, stopped, said } = setUp(running);
    // A Save as MP4's part-file beside where it was to go.
    const part = join(dir, '.0d1b.mp4');
    writeFileSync(part, 'a part written so far');
    await leftovers.started(4704, 'conversion', { partFile: part });
    expect(leftovers.entries()).toEqual([
      { pid: 4704, startedAt: 1_000, path: FFMPEG, what: 'conversion', group: false, partFile: part },
    ]);
    // The next start: still running, the same one.
    expect(leftovers.stopLeft()).toBe(1);
    expect(stopped).toEqual([4704]);
    expect(said).toEqual([
      'Stopped a conversion left running by the last run (process 4704)',
      'Removed a part-file left by the last run',
    ]);
    expect(existsSync(part)).toBe(false);
    expect(leftovers.entries()).toEqual([]);
  });

  it('never stops a process that got the id since (started later, or another program)', async () => {
    const running = new Map([
      [4704, { startedAt: 1_000, path: FFMPEG }],
      [5100, { startedAt: 2_000, path: FFMPEG }],
    ]);
    const { leftovers, stopped, said } = setUp(running);
    await leftovers.started(4704, 'conversion');
    await leftovers.started(5100, 'yt-dlp', { group: true });
    // Both ended; the system gave 4704 to a program started later, and 5100 to another program.
    running.set(4704, { startedAt: 9_000, path: FFMPEG });
    running.set(5100, { startedAt: 2_000, path: '/usr/bin/some-other-program' });
    expect(leftovers.stopLeft()).toBe(0);
    expect(stopped).toEqual([]);
    expect(said).toEqual([]);
    expect(leftovers.entries()).toEqual([]);
  });

  it('never stops a PowerPoint or Keynote left running that shows a window: someone is using it now (Session 54, C review)', async () => {
    const POWERPOINT = '/Applications/Microsoft PowerPoint.app/Contents/MacOS/Microsoft PowerPoint';
    const KEYNOTE = '/Applications/Keynote.app/Contents/MacOS/Keynote';
    const running = new Map([
      [4800, { startedAt: 1_000, path: POWERPOINT }],
      [4900, { startedAt: 1_000, path: KEYNOTE }],
      [5000, { startedAt: 1_000, path: FFMPEG }],
    ]);
    const { leftovers, stopped, said, asked } = setUp(running, 1, [4800]);
    await leftovers.started(4800, 'PowerPoint');
    await leftovers.started(4900, 'Keynote');
    await leftovers.started(5000, 'conversion');
    asked.length = 0;
    expect(leftovers.stopLeft()).toBe(2);
    expect(stopped).toEqual([4900, 5000]);
    // Only the apps are asked about their windows.
    expect(asked).toEqual([
      [4800, 4900, 5000],
      [4800, 4900],
    ]);
    expect(said).toContain(
      'Left PowerPoint, left running by the last run, as it was: it shows a window, so someone is using it (process 4800)',
    );
    expect(leftovers.entries()).toEqual([]);
  });

  it('never stops Drashti itself, and asks the system nothing when nothing is written down', async () => {
    const running = new Map([
      [77, { startedAt: 5, path: '/Applications/Drashti.app/Contents/MacOS/Drashti' }],
    ]);
    const { leftovers, stopped, asked } = setUp(running, 77);
    expect(leftovers.stopLeft()).toBe(0);
    expect(asked).toEqual([]);
    await leftovers.started(77, 'conversion');
    expect(leftovers.stopLeft()).toBe(0);
    expect(stopped).toEqual([]);
  });

  it('forgets a program once it ends, and never writes one down that ended before the system answered', async () => {
    const running = new Map([[4704, { startedAt: 1_000, path: FFMPEG }]]);
    const { leftovers } = setUp(running);
    await leftovers.started(4704, 'conversion');
    leftovers.forget(4704);
    expect(leftovers.entries()).toEqual([]);
    // Ended while the system was being asked: never written down.
    const late = leftovers.started(4704, 'conversion');
    leftovers.forget(4704);
    await late;
    expect(leftovers.entries()).toEqual([]);
    // Not running at all: nothing written.
    await leftovers.started(999, 'conversion');
    expect(leftovers.entries()).toEqual([]);
  });

  /** The pids another Drashti would find on the disk. */
  const onDisk = () =>
    (
      JSON.parse(readFileSync(join(dir, 'started-programs.json'), 'utf8')) as { children: ChildEntry[] }
    ).children.map((e) => e.pid);

  it('never holds Main for the disk as one starts or ends: a conversion ends as a show goes up (alpha.33)', async () => {
    const many = Array.from({ length: 40 }, (_, i) => 5000 + i);
    const { leftovers } = setUp(new Map(many.map((pid) => [pid, { startedAt: 1_000, path: FFMPEG }])));
    waitedFor.length = 0;
    await Promise.all(many.map((pid) => leftovers.started(pid, 'conversion')));
    expect(onDisk().sort()).toEqual(many);
    // All but the last end in the same moment.
    for (const pid of many.slice(0, -1)) leftovers.forget(pid);
    expect(waitedFor).toEqual([]);
    await leftovers.settled();
    expect(onDisk()).toEqual(many.slice(-1));
  });

  it('is on the disk before Drashti has quit, whatever was still being saved', async () => {
    const running = new Map([1, 2, 3].map((n) => [4700 + n, { startedAt: 1_000, path: FFMPEG }]));
    const { leftovers } = setUp(running);
    await leftovers.started(4701, 'conversion');
    await leftovers.started(4702, 'yt-dlp');
    leftovers.forget(4701);
    leftovers.quitting();
    expect(onDisk()).toEqual([4702]);
    // Its own end comes once Drashti is quitting: nothing waits for a later moment then.
    leftovers.forget(4702);
    expect(onDisk()).toEqual([]);
    await leftovers.settled();
    expect(onDisk()).toEqual([]);
  });

  it('on Windows, where each question starts a PowerShell, asks once for all begun within a second, and never for one that ended', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    vi.useFakeTimers();
    try {
      const running = new Map(
        [1, 2, 3, 4, 5].map((n): [number, ProcessFacts] => [100 + n, { startedAt: n, path: FFMPEG }]),
      );
      const { leftovers, asked } = setUp(running);
      // A file being converted: FFmpeg looks at it and ends, then makes its parts side by side.
      const begun = [leftovers.started(101, 'conversion')];
      leftovers.forget(101);
      await vi.advanceTimersByTimeAsync(300);
      begun.push(...[102, 103, 104, 105].map((pid) => leftovers.started(pid, 'conversion')));
      leftovers.forget(103);
      // Each has run on for a moment first; then the second in which the question is still open to more.
      await vi.advanceTimersByTimeAsync(1300);
      await Promise.all(begun);
      expect(asked).toEqual([[102, 104, 105]]);
      expect(leftovers.entries().map((e) => e.pid)).toEqual([102, 104, 105]);
      // All ended before the second is over: nothing is asked.
      const short = leftovers.started(101, 'conversion');
      leftovers.forget(101);
      await vi.advanceTimersByTimeAsync(1000);
      await short;
      expect(asked).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      if (platform) Object.defineProperty(process, 'platform', platform);
    }
  });

  it('reads what macOS’s ps and Windows PowerShell say', () => {
    const ps = parsePs(
      [
        ' 4704 Sat Oct 17 11:17:52 2026     /Users/me/Drashti/vendor/ffmpeg/darwin-arm64/ffmpeg',
        '    1 Fri Oct  9 21:07:44 2026     /sbin/launchd',
        'garbage',
      ].join('\n'),
    );
    expect(ps.get(4704)).toEqual({
      startedAt: new Date(2026, 9, 17, 11, 17, 52).getTime(),
      path: '/Users/me/Drashti/vendor/ffmpeg/darwin-arm64/ffmpeg',
    });
    expect(ps.get(1)?.startedAt).toBe(new Date(2026, 9, 9, 21, 7, 44).getTime());
    expect(ps.size).toBe(2);
    const win = parseWindows(
      '5100|2026-10-17T00:17:52.1234560Z|C:\\Program Files\\Drashti\\resources\\ffmpeg\\ffmpeg.exe\r\nbad line\r\n',
    );
    expect(win.get(5100)).toEqual({
      startedAt: Date.parse('2026-10-17T00:17:52.123Z'),
      path: 'C:\\Program Files\\Drashti\\resources\\ffmpeg\\ffmpeg.exe',
    });
    expect(win.size).toBe(1);
  });
});
