import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreviewMaker } from './previews';

/*
 * A phone's thumbnail that cannot be made at all (robust27 R27-5): its folder refused (EACCES, ENOSPC, a cache
 * folder that is not there), or FFmpeg refused before it starts. Its request is unavailable (null), never left
 * waiting; it lets go of its place, so asking again tries again; the queue goes on to the next; and nothing fails
 * uncaught in the network worker, which would end it and disconnect every phone. Placeholder names and paths only;
 * no program is started (FFmpeg's name here holds a NUL, which spawn refuses at once).
 */

// The previews' folder, refused by the test when it asks; otherwise as it is.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, mkdirSync: vi.fn(fs.mkdirSync) };
});

const FFMPEG = 'placeholder-ffmpeg\0';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-previews-failure-'));
  vi.mocked(mkdirSync).mockReset();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

interface Internal {
  drain(): Promise<void>;
}

/*
 * The maker's drain is wrapped by plain functions here, never a Vitest spy: a spy waits on what its function returns
 * (its settled results), and that would count as catching the very failure these rows look for.
 */

/** What the maker's drain fails with, kept here (the drain is started and not waited for, inside the maker). */
function drainFailures(maker: PreviewMaker): string[] {
  const internal = maker as unknown as Internal;
  const drain = internal.drain.bind(maker);
  const failures: string[] = [];
  internal.drain = () => {
    const task = drain();
    void task.catch((error: unknown) => {
      failures.push(String(error));
    });
    return task;
  };
  return failures;
}

/** The maker's drain fails at its first start, before it runs a job: a stand-in for a failure past every catch. */
function drainFailsOnce(maker: PreviewMaker): { starts: number } {
  const internal = maker as unknown as Internal;
  const drain = internal.drain.bind(maker);
  const seen = { starts: 0 };
  internal.drain = () => {
    seen.starts += 1;
    return seen.starts === 1 ? Promise.reject(new Error('placeholder: the drain failed')) : drain();
  };
  return seen;
}

/** What a request has come to so far: unavailable (null), a file, failed, or still waiting. */
function outcome(request: Promise<string | null>): { now: string } {
  const seen = { now: 'waiting' };
  void request.then(
    (file) => {
      seen.now = file === null ? 'unavailable' : 'file';
    },
    () => {
      seen.now = 'failed';
    },
  );
  return seen;
}

/** Lets every step already begun finish (nothing here waits on a timer or a program). */
async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

/**
 * Runs `body` with what fails uncaught kept for the test: Vitest's own listeners are set aside for its few ticks, so
 * a failure is this test's named assertion, not the whole run's error. They are put back after.
 */
async function keepingUncaught(body: (uncaught: string[]) => Promise<void>): Promise<void> {
  const theirs = process.listeners('unhandledRejection');
  const uncaught: string[] = [];
  const mine = (reason: unknown): void => {
    uncaught.push(String(reason));
  };
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', mine);
  try {
    await body(uncaught);
  } finally {
    process.off('unhandledRejection', mine);
    for (const listener of theirs) process.on('unhandledRejection', listener);
  }
}

describe('a preview that cannot be made at all (robust27 R27-5)', () => {
  it('is unavailable when its folder is refused, the queue goes on, and its drain never fails', async () => {
    const maker = new PreviewMaker(join(dir, 'previews'), FFMPEG);
    const failures = drainFailures(maker);
    vi.mocked(mkdirSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('placeholder: the previews folder was refused'), { code: 'EACCES' });
    });
    // Asked for together: the second waits in the queue behind the first, whose folder is refused.
    const first = outcome(maker.get('generated-one', { path: join(dir, 'one.png'), kind: 'image' }));
    const second = outcome(maker.get('generated-two', { path: join(dir, 'two.mp4'), kind: 'video' }));
    await settle();
    expect({
      first: first.now,
      second: second.now,
      foldersAsked: vi.mocked(mkdirSync).mock.calls.length,
      failures,
    }).toEqual({ first: 'unavailable', second: 'unavailable', foldersAsked: 2, failures: [] });
    // Its place let go: asked again, it is tried again, not handed the first request.
    const again = outcome(maker.get('generated-one', { path: join(dir, 'one.png'), kind: 'image' }));
    await settle();
    expect({ again: again.now, foldersAsked: vi.mocked(mkdirSync).mock.calls.length, failures }).toEqual({
      again: 'unavailable',
      foldersAsked: 3,
      failures: [],
    });
  });

  it('catches its drain where it starts it, should the drain itself ever fail', async () => {
    const maker = new PreviewMaker(join(dir, 'previews'), FFMPEG);
    const drain = drainFailsOnce(maker);
    let first = { now: '' };
    await keepingUncaught(async (uncaught) => {
      first = outcome(maker.get('generated-one', { path: join(dir, 'one.png'), kind: 'image' }));
      await settle();
      expect({ starts: drain.starts, uncaught, first: first.now }).toEqual({
        starts: 1,
        uncaught: [],
        first: 'waiting',
      });
    });
    // The next request's drain takes the one still queued too.
    const second = outcome(maker.get('generated-two', { path: join(dir, 'two.png'), kind: 'image' }));
    await settle();
    expect({ first: first.now, second: second.now }).toEqual({ first: 'unavailable', second: 'unavailable' });
  });
});
