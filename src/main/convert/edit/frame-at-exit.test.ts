import { spawn } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exitFirstChild, type ExitFirstChild } from '../../testing/processes/exit-first-child';
import { frameAtOrBefore } from './frame-at';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

/*
 * A frame lookup answers only once its FFmpeg has gone (review 9): Trim's cut (index.ts's frameAt) and the snapshot's
 * read then open the same file, and on Windows a file an FFmpeg still has open cannot be moved or deleted. Let go
 * (asked to end, then killed 3 s later), it is waited for, but never for ever: past the kill, the answer comes anyway.
 */

/** A stand-in FFmpeg that, asked to end, takes `exitMs` to go (never, for null). */
function slowToGo(exitMs: number | null): ExitFirstChild & { asked: number } {
  const child = Object.assign(exitFirstChild(), { asked: 0 });
  child.kill = () => {
    child.asked += 1;
    if (exitMs !== null && child.asked === 1)
      setTimeout(() => {
        child.end(null);
      }, exitMs);
    return true;
  };
  return child;
}

const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

/** FFmpeg's showinfo: the time base, then a frame at 1 s and one at 2 s (past the 1.25 s asked). */
function framesPast(child: ExitFirstChild): void {
  child.stderr.write('[Parsed_showinfo_0 @ 0x1] config in time_base: 1/1000, frame_rate: 25/1\n');
  child.stderr.write('[Parsed_showinfo_0 @ 0x1] n:   0 pts:   1000 pts_time:1\n');
  child.stderr.write('[Parsed_showinfo_0 @ 0x1] n:   1 pts:   2000 pts_time:2\n');
}

function watched(p: Promise<number | null>): () => { settled: boolean; value: number | null } {
  const state = { settled: false, value: null as number | null };
  void p.then((value) => {
    state.settled = true;
    state.value = value;
  });
  return () => state;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(spawn).mockReset();
});

describe('a frame lookup and its FFmpeg', () => {
  it('answers once FFmpeg has exited, not as it is asked to end', async () => {
    const child = slowToGo(800);
    vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
    const state = watched(frameAtOrBefore('placeholder-ffmpeg', 'placeholder.mp4', 1250));
    framesPast(child);
    for (let i = 0; i < 5; i += 1) await turn();
    expect(child.asked, 'asked to end').toBe(1);
    await vi.advanceTimersByTimeAsync(500);
    for (let i = 0; i < 5; i += 1) await turn();
    expect(state().settled, 'still going at 500 ms').toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    for (let i = 0; i < 5; i += 1) await turn();
    expect(state(), 'gone at 800 ms: the frame before 1.25 s').toEqual({ settled: true, value: 1000 });
  });

  it('never waits for ever: one that does not go is answered past its kill', async () => {
    const child = slowToGo(null);
    vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
    const state = watched(frameAtOrBefore('placeholder-ffmpeg', 'placeholder.mp4', 1250));
    framesPast(child);
    for (let i = 0; i < 5; i += 1) await turn();
    await vi.advanceTimersByTimeAsync(3500);
    for (let i = 0; i < 5; i += 1) await turn();
    expect(state().settled, 'waiting past the kill (3 s)').toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    for (let i = 0; i < 5; i += 1) await turn();
    expect(state()).toEqual({ settled: true, value: 1000 });
  });

  it('one that has already ended (its close) is answered at once', async () => {
    const child = slowToGo(null);
    vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
    const state = watched(frameAtOrBefore('placeholder-ffmpeg', 'placeholder.mp4', 1250));
    child.end(1);
    for (let i = 0; i < 10; i += 1) await turn();
    expect(state()).toEqual({ settled: true, value: null });
  });

  it('one that never started is answered at once', async () => {
    const child = slowToGo(null);
    vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
    const state = watched(frameAtOrBefore('placeholder-ffmpeg', 'placeholder.mp4', 1250));
    child.failToStart();
    for (let i = 0; i < 10; i += 1) await turn();
    expect(state()).toEqual({ settled: true, value: null });
  });
});
