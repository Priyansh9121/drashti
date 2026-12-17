import type * as ChildProcesses from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConvertService } from '../convert/convert-service';
import { frameAtOrBefore } from '../convert/frame-at';
import { keyframeOf } from '../convert/trim-saves';
import { openDatabase } from '../db/database';
import { run } from '../import/deck-converters';
import { writeFrame } from '../media/snapshot';
import { PreviewMaker } from '../network/previews';
import { RenditionMaker } from '../network/renditions';
import { openIndicPipe } from '../speech/indic-pipe';
import { termDeafChild, type TermDeafChild } from '../testing/term-deaf-child';
import { TranslationHelper } from '../translation/translation-helper';
import { ProgramSender } from '../video-out/program-sender';

/*
 * robust27 R27-1, the native children outside the stream pipeline (encwatch2 has the pipeline's): a child Drashti asks
 * to end (SIGTERM) and that never reads it (a wedged FFmpeg, a recogniser deep in its model, a program stuck in a
 * write) is killed (SIGKILL) KILL_AFTER_TERM_MS (3 s) later, so it never outlives its work, and what waited on it
 * settles. Each row's child is a stand-in that ignores SIGTERM (testing/term-deaf-child.ts): nothing is started.
 * Then the files' own words: no ask to end (a bare kill()) is left anywhere in them, and quitting (the main
 * process's stops, the network worker's stop) kills every child still ending.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (original) => {
  const actual = await original<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});
vi.mock('../convert/read-info', () => ({
  PROBE_MS: 30_000,
  readInfo: () => Promise.resolve({ durationMs: 1000, video: null, audio: { codec: 'wmav2' } }),
}));
/**
 * The disk's tidying, the test's own: rm() removes at once (rmSync) and answers, or, while `rmMs` is set, that long
 * later on the stood-in clock (setTimeout). The real rm() answered from the disk's own threads, after as many turns
 * as a busy computer took (Ubuntu CI run 47057537605: what waited had not settled when it was read). While
 * `rmRefused` is set, rm() refuses with that code instead, as Windows does a file still held (EBUSY).
 */
const disk = vi.hoisted(() => ({ rmMs: 0, rmRefused: null as string | null }));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  const { rmSync: removeNow } = await import('node:fs');
  const rm = (...[path, options]: Parameters<typeof actual.rm>): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      const go = () => {
        if (disk.rmRefused !== null) {
          const code = disk.rmRefused;
          reject(Object.assign(new Error(`${code}: resource busy or locked, rm`), { code }));
          return;
        }
        try {
          removeNow(path, options);
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      };
      if (disk.rmMs === 0) go();
      else setTimeout(go, disk.rmMs);
    });
  return { ...actual, rm, default: { ...actual, rm } };
});

/** encwatch2's KILL_AFTER_TERM_MS: how long a child asked to end has before it is killed. */
const KILL_AFTER_TERM_MS = 3000;

const turn = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
/** On the real clock (setInterval is not stood in for here): for work that waits on the disk or a real interval. */
const realWait = (ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      clearInterval(timer);
      resolve();
    }, ms);
  });
async function until(check: () => boolean, what: string): Promise<void> {
  for (let waited = 0; !check(); waited += 20) {
    if (waited > 10_000) throw new Error(`never ${what}`);
    await realWait(20);
  }
}

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-let-go-sites-'));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  spawn.mockReset();
  disk.rmMs = 0;
  disk.rmRefused = null;
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/**
 * The child is asked to end at `askedAtMs` (on the stood-in clock, from now), and, ignoring it, is killed
 * KILL_AFTER_TERM_MS later; `settled` then says whether what waited on it has its answer.
 */
async function askedThenKilled(
  child: TermDeafChild,
  askedAtMs: number,
  settled: () => boolean,
): Promise<void> {
  await vi.advanceTimersByTimeAsync(askedAtMs);
  await turn();
  expect(child.signals, 'asked to end').toEqual(['SIGTERM']);
  await vi.advanceTimersByTimeAsync(KILL_AFTER_TERM_MS);
  for (let i = 0; i < 5; i += 1) await turn();
  // AFTER_EXIT_MS and the like: what reads a child's last words after its exit.
  await vi.advanceTimersByTimeAsync(2500);
  for (let i = 0; i < 5; i += 1) await turn();
  expect({ signals: child.signals, settled: settled() }, 'killed 3 s after, and settled').toEqual({
    signals: ['SIGTERM', 'SIGKILL'],
    settled: true,
  });
}

/** A conversion under way: its service, its stand-in child, and how to close both. */
interface Converting {
  service: ConvertService;
  child: TermDeafChild;
  close: () => void;
}

/** Whether a promise has settled (either way), read without waiting. */
function watched(p: Promise<unknown>): () => boolean {
  let settled = false;
  p.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  return () => settled;
}

describe('robust27 R27-1: a native child that ignores its SIGTERM is killed 3 s later', () => {
  it('a phone preview that took too long (15 s)', async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const maker = new PreviewMaker(dir, 'placeholder-ffmpeg');
    const settled = watched(maker.get('generated', { path: join(dir, 'generated.png'), kind: 'image' }));
    await until(() => spawn.mock.calls.length > 0, 'started');
    await askedThenKilled(child, 15_000, settled);
  });

  it('a picture for a phone at its width that took too long (30 s)', async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    writeFileSync(join(dir, 'generated.mp4'), 'Placeholder video bytes');
    const maker = new RenditionMaker(join(dir, 'sized'), 'placeholder-ffmpeg', {
      freeBytes: () => Promise.resolve(10 * 1024 ** 3),
    });
    const settled = watched(maker.get('generated', { path: join(dir, 'generated.mp4'), kind: 'video' }, 320));
    await until(() => spawn.mock.calls.length > 0, 'started');
    await askedThenKilled(child, 30_000, settled);
  });

  it('a picture for a phone at its width that took too long (30 s), its partial file slow to go', async () => {
    // Killed, the maker removes its partial file before it answers: on a slow disk that takes a while (here 300 ms on
    // the stood-in clock), within what follows a child's exit (askedThenKilled's 2.5 s). What waited still settles.
    disk.rmMs = 300;
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    writeFileSync(join(dir, 'generated.mp4'), 'Placeholder video bytes');
    const maker = new RenditionMaker(join(dir, 'sized'), 'placeholder-ffmpeg', {
      freeBytes: () => Promise.resolve(10 * 1024 ** 3),
    });
    const settled = watched(maker.get('generated', { path: join(dir, 'generated.mp4'), kind: 'video' }, 320));
    await until(() => spawn.mock.calls.length > 0, 'started');
    await askedThenKilled(child, 30_000, settled);
  });

  it('a picture for a phone at its width that took too long (30 s), its partial file refused by the disk (EBUSY)', async () => {
    // Killed, the maker's partial file cannot be removed (Windows: still held, EBUSY). That refusal is not what the
    // request waits on: it settles all the same, with no picture.
    disk.rmRefused = 'EBUSY';
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    writeFileSync(join(dir, 'generated.mp4'), 'Placeholder video bytes');
    const maker = new RenditionMaker(join(dir, 'sized'), 'placeholder-ffmpeg', {
      freeBytes: () => Promise.resolve(10 * 1024 ** 3),
    });
    const request = maker.get('generated', { path: join(dir, 'generated.mp4'), kind: 'video' }, 320);
    const settled = watched(request);
    await until(() => spawn.mock.calls.length > 0, 'started');
    await askedThenKilled(child, 30_000, settled);
    await expect(request, 'no picture').resolves.toBeNull();
  });

  it('a snapshot frame that took too long (30 s)', async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const settled = watched(
      writeFrame('placeholder-ffmpeg', join(dir, 'generated.mp4'), 1000, join(dir, 'frame.png')),
    );
    await askedThenKilled(child, 30_000, settled);
  });

  it('a frame lookup that took too long (15 s)', async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const settled = watched(frameAtOrBefore('placeholder-ffmpeg', join(dir, 'generated.mp4'), 1000));
    await askedThenKilled(child, 15_000, settled);
  });

  it("Trim's keyframe listing that took too long (15 s)", async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const settled = watched(keyframeOf('placeholder-ffmpeg', join(dir, 'generated.mp4'), 1000));
    await askedThenKilled(child, 15_000, settled);
  });

  it("a deck converter's program past its time", async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const settled = watched(run('placeholder-command', [], 1000));
    await askedThenKilled(child, 1000, settled);
  });

  it("a deck converter's program stopped (its import cancelled)", async () => {
    const child = termDeafChild();
    spawn.mockReturnValueOnce(child);
    const stop = new AbortController();
    const settled = watched(run('placeholder-command', [], 60_000, stop.signal));
    stop.abort();
    await askedThenKilled(child, 0, settled);
  });

  describe('a conversion', () => {
    async function converting(): Promise<Converting> {
      const mediaDir = join(dir, 'Media');
      mkdirSync(mediaDir);
      writeFileSync(join(mediaDir, 'sound.wma'), 'Placeholder source bytes');
      const db = openDatabase(join(dir, 'library.sqlite'));
      db.prepare(
        "INSERT INTO media (id, kind, name, path, playable) VALUES ('m', 'audio', 'Placeholder sound.wma', 'sound.wma', 0)",
      ).run();
      const child = termDeafChild();
      spawn.mockImplementationOnce((_command: string, args: readonly string[]) => {
        const part = args.at(-1);
        if (typeof part === 'string') writeFileSync(part, 'Placeholder encoded bytes');
        return child;
      });
      const service = new ConvertService({
        db,
        mediaDir,
        ffmpegPath: () => 'placeholder-ffmpeg',
        busy: () => null,
        freeBytes: () => 100 * 1024 ** 3,
        changed: () => undefined,
        libraryChanged: () => undefined,
        log: () => undefined,
        limits: { afterImportMs: 0 },
      });
      service.convertImported({
        items: [
          {
            issues: [
              {
                severity: 'info',
                code: 'converting-media',
                message: 'Placeholder conversion.',
                fix: { kind: 'convert-media', mediaId: 'm', advice: 'Placeholder advice.' },
              },
            ],
          },
        ],
      });
      await until(() => spawn.mock.calls.length > 0, 'started');
      return {
        service,
        child,
        close: () => {
          service.close();
          db.close();
        },
      };
    }

    it('cancelled', async () => {
      const { service, child, close } = await converting();
      try {
        service.cancel(null);
        await askedThenKilled(child, 0, () => service.list()[0]?.state !== 'converting');
      } finally {
        close();
      }
    });

    it('as Drashti quits (its close)', async () => {
      const { child, close } = await converting();
      close();
      await askedThenKilled(child, 0, () => true);
    });
  });

  it('a recogniser that never said it was ready (90 s)', async () => {
    const child = termDeafChild();
    const opening = openIndicPipe({
      program: '/placeholder/recogniser',
      files: { model: '/pack/model.onnx', tokens: '/pack/tokens.txt', frontend: '/pack/frontend.bin' },
      language: 'gu',
      spawn: () => child as unknown as ChildProcesses.ChildProcess,
      priority: () => undefined,
    });
    await askedThenKilled(child, 90_000, watched(opening));
  });

  it('the translation engine that never said hello', async () => {
    const child = termDeafChild();
    const helper = new TranslationHelper({
      program: '/placeholder/drashti-translate',
      log: { info: () => undefined, warn: () => undefined },
      spawn: () => child,
      lowerPriority: () => undefined,
      helloMs: 1000,
    });
    await askedThenKilled(child, 1000, watched(helper.start()));
  });

  it("video out's program, its input ended and still running 2 s later", async () => {
    const child = termDeafChild();
    const sender = new ProgramSender(
      '/placeholder/drashti-video-out',
      'Hall',
      () => undefined,
      () => undefined,
      (() => child) as unknown as typeof ChildProcesses.spawn,
    );
    sender.stop();
    await askedThenKilled(child, 2000, () => true);
  });
});

describe("robust27 R27-1: the files' own words", () => {
  const source = (file: string) => readFileSync(join(process.cwd(), 'src', 'main', file), 'utf8');

  it('no child in them is only asked to end (a bare kill(), SIGTERM, and nothing after)', () => {
    const files = [
      'network/previews.ts',
      'network/renditions.ts',
      'media/snapshot.ts',
      'convert/frame-at.ts',
      'convert/trim-saves.ts',
      'convert/convert-service.ts',
      'import/deck-converters.ts',
      'speech/indic-pipe.ts',
      'speech/whisper-engine.ts',
      'translation/translation-helper.ts',
      'video-out/program-sender.ts',
    ];
    const bare = files.flatMap((file) =>
      source(file)
        .split('\n')
        .flatMap((line, i) => (/\.kill\(\s*\)/u.test(line) ? [`${file}:${String(i + 1)}`] : [])),
    );
    expect(bare).toEqual([]);
  });

  it("the main process's stops kill every child still ending, after the services' own stops", () => {
    expect(source('index.ts')).toMatch(
      /stops\.addLast\('children let go', \(\) => \{\s*killAllLetGo\(\);\s*\}\);/u,
    );
  });

  it('the network worker, stopped, kills every child still ending before it says it has stopped', () => {
    expect(source('network/worker/run.ts')).toMatch(
      /server\.stop\(message\.reason\)\.then\(\(\) => \{\s*killAllLetGo\(\);\s*send\(\{ type: 'stopped' \}\);/u,
    );
  });
});
