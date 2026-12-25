import type * as ChildProcesses from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ExitFirstChild, exitFirstChild } from '../../../testing/processes/exit-first-child';
import type { MoviePlan, PlannedSlide } from '../plan';
import { standInMovie } from './stand-in-baker';

/*
 * The stand-in movie (tests only, Session 54, C2) when FFmpeg fails and its exit is told before its last words are
 * read, as a busy computer may (a22-exitreaders, after x58): FFmpeg here is a stand-in that ends that way
 * (testing/processes/exit-first-child.ts), its input let go at its exit as Node does. Its reason is in what the stand-in says
 * all the same, whether FFmpeg fails once it has every frame or after its first. Nothing is started or made.
 * When a frame cannot be made, drawn or written (n4-stream-errors §3 #7), FFmpeg is killed, and the stand-in fails
 * only once it has gone: it is not left running with the movie open, waiting for frames that never come.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

/** One still slide, a second long. */
const SLIDE: PlannedSlide = {
  index: 0,
  transitionName: '',
  transitionMs: 0,
  groups: [],
  steps: [{ byClick: false, startMs: 0, endMs: 0, holdMs: null, still: true }],
  advanceMs: 1000,
  endlessUntilMs: null,
};
/** That slide alone: 30 frames, each bigger than the pipe takes before it waits. */
const PLAN: MoviePlan = { baker: 'stand-in', settleMs: 0, slides: [SLIDE] };
const REASON = 'Placeholder: the movie could not be written here';
const WORDS = `The stand-in could not make the movie: ${REASON}`;

afterEach(() => {
  spawn.mockReset();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The stand-in's movie, or what it threw, or that it was still waiting after 5 s (it should take milliseconds). */
async function outcome(): Promise<unknown> {
  const made = standInMovie('placeholder-ffmpeg', PLAN, 'placeholder.mp4').then(
    () => 'made',
    (error: unknown) => error,
  );
  return Promise.race([made, sleep(5000).then(() => 'still waiting after 5 s')]);
}

/**
 * An FFmpeg that takes its first frame, then fails: `before` happens first, then its exit (told before its words),
 * `exitAfterMs` later.
 */
function failingAfterFirstFrame(before?: (child: ExitFirstChild) => void, exitAfterMs = 0): ExitFirstChild {
  let frames = 0;
  const child = exitFirstChild({
    taken: () => {
      frames += 1;
      if (frames !== 1) return;
      setImmediate(() => {
        before?.(child);
        const end = () => {
          child.end(1, { stderr: `${REASON}\n` });
        };
        if (exitAfterMs > 0) setTimeout(end, exitAfterMs);
        else end();
      });
    },
  });
  return child;
}

describe('the stand-in movie, when FFmpeg’s exit is told before its last words are read', () => {
  it('says why FFmpeg could not make it', async () => {
    const children: ExitFirstChild[] = [];
    spawn.mockImplementation(() => {
      const child = exitFirstChild();
      children.push(child);
      // It takes every frame, then fails at the end, saying why.
      child.stdin.once('finish', () => {
        child.end(1, { stderr: `${REASON}\n` });
      });
      return child;
    });
    await expect(standInMovie('placeholder-ffmpeg', PLAN, 'placeholder.mp4')).rejects.toThrow(WORDS);
    expect(children).toHaveLength(1);
  });

  it('stops at once and says why when FFmpeg fails after its first frame (its input gone at its exit)', async () => {
    spawn.mockImplementation(() => failingAfterFirstFrame());
    const result = await outcome();
    expect(result).toBeInstanceOf(Error);
    expect(String(result)).toContain(WORDS);
  });

  it('the same when what is being written fails first (EPIPE, its exit told a moment later): nothing is left unhandled', async () => {
    spawn.mockImplementation(() =>
      failingAfterFirstFrame((child) => {
        child.stdin.destroy(Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
      }, 50),
    );
    const result = await outcome();
    expect(result).toBeInstanceOf(Error);
    expect(String(result)).toContain(WORDS);
  });
});

const BROKEN = 'Placeholder: this frame could not be made';

/** Two slides, half a second each; the second cannot be read when its first frame (the 16th) is drawn. */
const UNDRAWABLE: MoviePlan = {
  ...PLAN,
  slides: [
    { ...SLIDE, advanceMs: 500 },
    Object.defineProperty({ ...SLIDE, index: 1, advanceMs: 500 }, 'steps', {
      get: () => {
        throw new Error(BROKEN);
      },
    }),
  ],
};

/**
 * The stand-in's movie of `plan`, FFmpeg a stand-in that takes every frame and ends only when killed (each frame
 * handed first to `writing`, which may throw): what it threw, and in order what FFmpeg did and when the stand-in
 * failed.
 */
async function failing(
  plan: MoviePlan,
  writing?: (n: number) => void,
): Promise<{ result: unknown; heard: string[] }> {
  const heard: string[] = [];
  spawn.mockImplementation(() => {
    const child = exitFirstChild();
    child.on('exit', (_code: number | null, signal: NodeJS.Signals | null) => {
      heard.push(`FFmpeg exited (${String(signal)})`);
    });
    child.on('close', () => {
      heard.push('FFmpeg closed');
    });
    if (writing) {
      const writeFrame = child.stdin.write.bind(child.stdin);
      let n = 0;
      child.stdin.write = ((frame: Buffer) => {
        n += 1;
        writing(n);
        return writeFrame(frame);
      }) as typeof child.stdin.write;
    }
    return child;
  });
  const made = standInMovie('placeholder-ffmpeg', plan, 'placeholder.mp4').then(
    () => 'made',
    (error: unknown) => {
      heard.push('the stand-in failed');
      return error;
    },
  );
  const result = await Promise.race([made, sleep(5000).then(() => 'still waiting after 5 s')]);
  return { result, heard };
}

describe('the stand-in movie, when a frame cannot be made (n4-stream-errors §3 #7)', () => {
  it('a frame that cannot be written (its write throws): FFmpeg is killed, and the stand-in fails once it has gone', async () => {
    const { result, heard } = await failing(PLAN, (n) => {
      if (n === 2) throw new Error(BROKEN);
    });
    expect(String(result)).toBe(`Error: ${BROKEN}`);
    expect(heard).toEqual(['FFmpeg exited (SIGKILL)', 'FFmpeg closed', 'the stand-in failed']);
  });

  it('a frame that cannot be drawn (its slide cannot be read mid-movie): the same', async () => {
    const { result, heard } = await failing(UNDRAWABLE);
    expect(String(result)).toBe(`Error: ${BROKEN}`);
    expect(heard).toEqual(['FFmpeg exited (SIGKILL)', 'FFmpeg closed', 'the stand-in failed']);
  });
});
