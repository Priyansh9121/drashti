import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreviewSource } from './previews';
import { FAILED_MS, RenditionMaker, type RenditionRun, RENDITIONS_KEEP_FREE_BYTES } from './renditions';

/*
 * A device's picture step that cannot be made at all (robust27 R27-5): its folder refused (EACCES, ENOSPC, a cache
 * folder that is not there), or FFmpeg refused before it starts. It counts as not made: its request ends with no
 * picture, never left waiting, and is tried again after a while as any step FFmpeg could not make; the queue goes
 * on to the next; and nothing fails uncaught in the network worker, which would end it and disconnect every phone.
 * FFmpeg is stood in for by a run that writes a file; placeholder names and bytes only.
 */

// The renditions' folder, refused by the test when it asks; otherwise as it is.
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof FsPromises>();
  return { ...fs, mkdir: vi.fn(fs.mkdir) };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-renditions-failure-'));
  mkdirSync(join(dir, 'media'));
  vi.mocked(mkdir).mockReset();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

interface Internal {
  drain(): Promise<void>;
  queue: unknown[];
}

/** A stand-in for FFmpeg: writes a small file where it is told, and counts what it was asked. */
function fakeRun(): RenditionRun & { calls: string[][] } {
  const calls: string[][] = [];
  const run = (args: string[]) => {
    calls.push(args);
    const out = args.at(-1);
    if (out) writeFileSync(out, Buffer.alloc(1000, 1));
    return Promise.resolve(true);
  };
  return Object.assign(run, { calls });
}

/** A placeholder video (a video is never served as it is, so a step is always made). */
function video(name: string): PreviewSource {
  const path = join(dir, 'media', name);
  writeFileSync(path, Buffer.alloc(2000, 7));
  return { path, kind: 'video' };
}

/*
 * The maker's drain is wrapped by plain functions here, never a Vitest spy: a spy waits on what its function returns
 * (its settled results), and that would count as catching the very failure these rows look for.
 */

/** What the maker's drain fails with, kept here (the drain is started and not waited for, inside the maker). */
function drainFailures(maker: RenditionMaker): string[] {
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
function drainFailsOnce(maker: RenditionMaker): { starts: number } {
  const internal = maker as unknown as Internal;
  const drain = internal.drain.bind(maker);
  const seen = { starts: 0 };
  internal.drain = () => {
    seen.starts += 1;
    return seen.starts === 1 ? Promise.reject(new Error('placeholder: the drain failed')) : drain();
  };
  return seen;
}

/** What a request has come to so far: no picture (null), a made step, failed, or still waiting. */
function outcome(request: Promise<{ original: boolean } | null>): { now: string } {
  const seen = { now: 'waiting' };
  void request.then(
    (made) => {
      seen.now = made === null ? 'none' : 'made';
    },
    () => {
      seen.now = 'failed';
    },
  );
  return seen;
}

/** Waits, at most two seconds, until `done`; the test then looks at what it came to either way. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !done(); i++) await new Promise<void>((resolve) => setTimeout(resolve, 10));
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

describe('a device picture that cannot be made at all (robust27 R27-5)', () => {
  it('is no picture when its folder is refused, the queue goes on, and its drain never fails', async () => {
    const run = fakeRun();
    let clock = 1_000_000;
    const maker = new RenditionMaker(join(dir, 'sized'), null, {
      run,
      now: () => clock,
      freeBytes: () => Promise.resolve(RENDITIONS_KEEP_FREE_BYTES * 2),
    });
    const internal = maker as unknown as Internal;
    const failures = drainFailures(maker);
    // The first ask for the folder is held, then refused once the second request waits in the queue behind it.
    let refuse: (error: Error) => void = () => undefined;
    vi.mocked(mkdir).mockImplementationOnce(
      () =>
        new Promise<string | undefined>((_, reject) => {
          refuse = reject;
        }),
    );
    const one = video('one.mp4');
    const first = outcome(maker.get('generated-one', one, 640));
    await vi.waitFor(() => {
      expect(mkdir).toHaveBeenCalledTimes(1);
    });
    const second = outcome(maker.get('generated-two', video('two.mp4'), 640));
    await vi.waitFor(() => {
      expect(internal.queue).toHaveLength(1);
    });
    refuse(Object.assign(new Error('placeholder: the renditions folder was refused'), { code: 'EACCES' }));
    await until(() => first.now !== 'waiting' && second.now !== 'waiting');
    expect({ first: first.now, second: second.now, made: run.calls.length, failures }).toEqual({
      first: 'none',
      second: 'made',
      made: 1,
      failures: [],
    });
    // Its place let go, and not tried again for a while (as a step FFmpeg could not make); then made.
    expect(await maker.get('generated-one', one, 640)).toBeNull();
    expect(mkdir).toHaveBeenCalledTimes(2);
    clock += FAILED_MS + 1;
    const again = await maker.get('generated-one', one, 640);
    expect(again).toMatchObject({ original: false });
    expect(existsSync(again?.file ?? '')).toBe(true);
    expect({ made: run.calls.length, failures }).toEqual({ made: 2, failures: [] });
  });

  it('catches its drain where it starts it, should the drain itself ever fail', async () => {
    const run = fakeRun();
    const maker = new RenditionMaker(join(dir, 'sized'), null, {
      run,
      freeBytes: () => Promise.resolve(RENDITIONS_KEEP_FREE_BYTES * 2),
    });
    const drain = drainFailsOnce(maker);
    let first = { now: '' };
    await keepingUncaught(async (uncaught) => {
      first = outcome(maker.get('generated-one', video('one.mp4'), 640));
      await vi.waitFor(() => {
        expect(drain.starts).toBe(1);
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect({ uncaught, first: first.now }).toEqual({ uncaught: [], first: 'waiting' });
    });
    // The next request's drain takes the one still queued too.
    const second = outcome(maker.get('generated-two', video('two.mp4'), 640));
    await until(() => first.now !== 'waiting' && second.now !== 'waiting');
    expect({ first: first.now, second: second.now, made: run.calls.length }).toEqual({
      first: 'made',
      second: 'made',
      made: 2,
    });
  });
});
