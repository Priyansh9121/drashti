import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../shared/stream/stream';
import { StopList } from '../app/lifecycle';
import { type SecureStorage, StreamKeyStore } from './key-store';
import { QUIT_STREAM_MS, type StreamQuitEnd, streamQuitHold } from './quit-hold';
import { StreamService, type StreamServiceDeps } from './stream-service';
import { STOP_EXIT_MS } from './worker/pipeline';

/*
 * S14 (the lead's decision A and design of 3 Dec 2026): Drashti's quit waits, with a bound, for the stream's workers
 * (and so their FFmpegs) to be gone. The service ends the stream as close() does and says when its workers have gone
 * (endForQuit); will-quit holds its first pass for that (quit-hold.ts), and its next pass stops everything as before,
 * the update's install at quit among them. A made-up key, this computer only; nothing goes live.
 */

vi.mock(import('node:fs'), async (original) => {
  const actual = await original();
  return { ...actual, renameSync: vi.fn(actual.renameSync) };
});
vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-stream-quit-'));
});
const platform = Object.getOwnPropertyDescriptor(process, 'platform') ?? {};
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(process, 'platform', platform);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const profile: StreamProfile = {
  id: 'test-profile',
  name: 'Placeholder profile',
  url: 'rtmp://127.0.0.1:1935/live2',
  preset: 'good',
  camera: null,
  sound: null,
  soundDelayMs: 0,
  mixOwnSound: false,
  hasKey: true,
  more: [],
};

/** A stand-in stream worker: what it was told, and its exit when the test says so. */
function standInWorker() {
  const exits: ((code: number) => void)[] = [];
  return {
    send: vi.fn(),
    sendFrames: vi.fn(),
    onMessage: vi.fn(),
    onExit: (listener: (code: number) => void) => {
      exits.push(listener);
    },
    kill: vi.fn(),
    /** It has gone (its FFmpegs let go and its files closed, as worker.ts exits). */
    exit: () => {
      for (const listener of exits) listener(0);
    },
  };
}

/** The stream service, its workers stand-ins the test ends. */
function service() {
  const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
  keys.set(profile.id, 'made-up');
  const workers: ReturnType<typeof standInWorker>[] = [];
  const webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    postMessage: vi.fn(),
    send: vi.fn(),
  });
  const program = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    getContentSize: () => [1920, 1080],
    destroy: vi.fn(),
  });
  // The stream's sound page, should a row that fails leave the service open (it is never asked while the rows pass).
  const sound = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      postMessage: vi.fn(),
      send: vi.fn(),
    }),
    isDestroyed: () => false,
    destroy: vi.fn(),
  });
  const stateFile = join(dir, 'stream-state.json');
  const stream = new StreamService({
    createProgram: vi.fn(() => program),
    createStreamSound: vi.fn(() => sound),
    platform: 'darwin',
    mediaAccess: () => 'granted',
    askMediaAccess: vi.fn(() => Promise.resolve(true)),
    fakeDevices: false,
    profiles: { get: () => profile, list: () => [profile] },
    settings: { get: (key: string) => (key === 'stream.profileId' ? profile.id : undefined), set: vi.fn() },
    screens: { streamGroup: () => 'stream' },
    keys,
    ffmpegPath: () => join(dir, 'ffmpeg'),
    spawnWorker: () => {
      const worker = standInWorker();
      workers.push(worker);
      return worker;
    },
    stateFile,
    sendToOperator: vi.fn(),
    statusChanged: vi.fn(),
    screensChanged: vi.fn(),
    notice: vi.fn(),
    now: Date.now,
    log: vi.fn(),
  } as unknown as StreamServiceDeps);
  const saved = () => JSON.parse(readFileSync(stateFile, 'utf8')) as { live: boolean; recording: boolean };
  /** Drashti stopped `ago` ms before this start by this computer's clock (below 0: its clock was set back since). */
  const stopped = (was: { live: boolean; recording: boolean }, ago: number) => {
    writeFileSync(stateFile, JSON.stringify({ ...was, profileId: profile.id, at: Date.now() - ago }));
  };
  return { stream, workers, program, saved, stopped };
}

/** Where a wait stands now: its end, or 'waiting'. */
async function where(wait: Promise<StreamQuitEnd> | null): Promise<StreamQuitEnd | 'waiting' | null> {
  if (!wait) return null;
  const soon = new Promise<'waiting'>((resolve) => {
    setTimeout(() => {
      resolve('waiting');
    }, 5);
  });
  return Promise.race([wait, soon]);
}

describe('the stream service at a quit: it ends the stream and says when its workers have gone (S14)', () => {
  it('gives nothing to wait for when no stream worker runs', () => {
    const { stream, workers, program } = service();
    expect(stream.endForQuit()).toBeNull();
    expect(workers).toHaveLength(0);
    expect(program.destroy).not.toHaveBeenCalled();
  });

  it('on air: the stream ends as close() ends it, and the wait is over once its worker has gone, never again', async () => {
    const { stream, workers, saved } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    const [worker] = workers;
    if (!worker) throw new Error('no worker');
    const wait = stream.endForQuit();
    expect(wait).not.toBeNull();
    expect(worker.send).toHaveBeenLastCalledWith({ type: 'stop' });
    expect(saved(), 'not resumed at the next start').toMatchObject({ live: false, recording: false });
    expect(await where(wait), 'while its worker lets its FFmpegs go').toBe('waiting');
    expect(stream.endForQuit(), 'asked again while it waits: the same wait').toBe(wait);
    worker.exit();
    expect(await where(wait)).toBe('gone');
    expect(stream.endForQuit(), 'once over, a later pass of the quit has nothing to wait for').toBeNull();
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(workers, 'a new worker after the wait').toHaveLength(2);
    expect(stream.endForQuit(), 'even then, never waited for again').toBeNull();
  });

  it('waits at most its bound: late when a worker never goes, and never again after', async () => {
    const { stream, workers } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    const asked = performance.now();
    const wait = stream.endForQuit(40);
    expect(await where(wait)).toBe('waiting');
    expect(await wait).toBe('late');
    expect(performance.now() - asked, 'not before its bound').toBeGreaterThanOrEqual(35);
    expect(stream.endForQuit()).toBeNull();
    workers[0]?.exit();
    expect(stream.endForQuit()).toBeNull();
  });

  it('waits for a worker still stopping after the stream ended too, and for every worker', async () => {
    const { stream, workers } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(stream.end()).toMatchObject({ ok: true });
    const [stopping] = workers;
    if (!stopping) throw new Error('no worker');
    expect(stopping.send, 'its worker told to stop').toHaveBeenLastCalledWith({ type: 'stop' });
    expect(stream.goLive()).toMatchObject({ ok: true });
    const [, onAir] = workers;
    if (!onAir) throw new Error('no second worker');
    const wait = stream.endForQuit();
    expect(wait, 'the stopping one is still there').not.toBeNull();
    onAir.exit();
    expect(await where(wait), 'one still stopping').toBe('waiting');
    stopping.exit();
    expect(await where(wait)).toBe('gone');
  });

  it('never waits for a worker that has already gone', () => {
    const { stream, workers } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(stream.end()).toMatchObject({ ok: true });
    workers[0]?.exit();
    expect(stream.endForQuit()).toBeNull();
  });

  it('End and Stop are kept through a moment’s Windows lock; the look each 5 s on air never makes Main wait for one', () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    vi.useFakeTimers();
    const { stream, saved } = service();
    const held = (times: number) => {
      vi.mocked(renameSync).mockClear();
      for (let n = 0; n < times; n++)
        vi.mocked(renameSync).mockImplementationOnce(() => {
          throw Object.assign(new Error('Placeholder: held.'), { code: 'EPERM' });
        });
    };
    stream.setRecordingFolder(dir);
    expect(stream.startRecording()).toMatchObject({ ok: true });
    held(2);
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(saved()).toMatchObject({ live: true, recording: true });
    held(1);
    vi.advanceTimersByTime(5000);
    expect(renameSync, 'refused, the next look is soon').toHaveBeenCalledOnce();
    held(2);
    expect(stream.end()).toMatchObject({ ok: true });
    expect(saved(), 'after a crash now it does not go on air again').toMatchObject({
      live: false,
      recording: true,
    });
    held(2);
    expect(stream.stopRecording()).toMatchObject({ ok: true });
    expect(saved()).toMatchObject({ live: false, recording: false });
    // One that stays refused never stops the stream from ending.
    expect(stream.goLive()).toMatchObject({ ok: true });
    held(4);
    expect(stream.end()).toMatchObject({ ok: true });
    expect(renameSync).toHaveBeenCalledTimes(4);
  });

  it("waits no longer than a worker's own cap needs: its bound is more than that cap", () => {
    expect(QUIT_STREAM_MS).toBeGreaterThan(STOP_EXIT_MS);
    expect(QUIT_STREAM_MS).toBeLessThanOrEqual(5000);
  });
});

describe('will-quit holds its pass for that, and the next pass stops everything as before (S14)', () => {
  /** Drashti's quit as index.ts has it: will-quit's hold first, then the stops, the update's install at quit last. */
  function quitting(wait: () => Promise<StreamQuitEnd> | null) {
    const app = new EventEmitter();
    const ran: string[] = [];
    const logged: [string, string][] = [];
    const held: boolean[] = [];
    const stops = new StopList(() => undefined);
    stops.add('stream', () => {
      ran.push('stream');
    });
    stops.addLast('updates (an install at quit)', () => {
      ran.push('install');
    });
    let asked = 0;
    const quit = () => {
      asked += 1;
      let prevented = false;
      app.emit('will-quit', {
        preventDefault: () => {
          prevented = true;
        },
      });
      held.push(prevented);
    };
    const hold = streamQuitHold({
      wait,
      quitAgain: () => {
        quit();
      },
      now: () => performance.now(),
      log: (level, line) => {
        logged.push([level, line]);
      },
    });
    app.on('will-quit', (event: { preventDefault(): void }) => {
      if (hold(event)) return;
      stops.run();
    });
    return { quit, ran, logged, held, asked: () => asked };
  }

  it('held while the stream’s worker goes, a second Quit held too, then quit again once: the update still installs', async () => {
    const { stream, workers } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    const q = quitting(() => stream.endForQuit());
    q.quit();
    expect(q.held, 'the first pass held').toEqual([true]);
    expect(q.ran, 'nothing stopped yet, nothing installed').toEqual([]);
    q.quit();
    expect(q.held, 'a second Quit while it waits: held too').toEqual([true, true]);
    workers[0]?.exit();
    await new Promise((r) => setTimeout(r, 5));
    expect(q.asked(), 'quit again once').toBe(3);
    expect(q.held, 'the pass after it is not held').toEqual([true, true, false]);
    expect(q.ran, 'every stop as before, the install at quit last').toEqual(['stream', 'install']);
    expect(q.logged).toHaveLength(1);
    expect(q.logged[0]?.[0]).toBe('info');
    expect(q.logged[0]?.[1]).toMatch(/^Quit: the stream's FFmpegs had gone after \d+ ms$/u);
  });

  it('a worker that never goes: quit again at the bound, and the update still installs', async () => {
    const { stream } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    const q = quitting(() => stream.endForQuit(30));
    q.quit();
    expect(q.ran).toEqual([]);
    await new Promise((r) => setTimeout(r, 80));
    expect(q.held).toEqual([true, false]);
    expect(q.ran).toEqual(['stream', 'install']);
    expect(q.logged[0]?.[0]).toBe('warn');
    expect(q.logged[0]?.[1]).toMatch(/^Quit: the stream had not stopped after \d+ ms; quitting without it$/u);
  });

  it('once its wait has settled, no later pass is held, even were the stream given a new worker meanwhile', async () => {
    let asked = 0;
    // A stream that, wrongly, always has a worker to wait for: each wait over at once.
    const q = quitting(() => {
      asked += 1;
      return Promise.resolve<StreamQuitEnd>('gone');
    });
    q.quit();
    await new Promise((r) => setTimeout(r, 5));
    expect(q.held, 'held once, then the pass after it not held').toEqual([true, false]);
    expect(q.ran).toEqual(['stream', 'install']);
    expect(asked, 'never asked again once it settled').toBe(1);
  });

  it('with no stream, the quit is never held', () => {
    const { stream } = service();
    const q = quitting(() => stream.endForQuit());
    q.quit();
    expect(q.held).toEqual([false]);
    expect(q.ran).toEqual(['stream', 'install']);
    expect(q.logged).toEqual([]);
  });
});

describe('index.ts holds will-quit for the stream first (S14)', () => {
  const source = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
  it('will-quit asks the hold before anything else, with the stream’s wait, and quits again with app.quit()', () => {
    const at = source.indexOf("app.on('will-quit', (event) => {");
    expect(at).toBeGreaterThan(0);
    expect(source.slice(at).split('\n')[1]?.trim()).toBe('if (heldForStream(event)) return;');
    expect(source.match(/app\.on\('will-quit'/gu)).toHaveLength(1);
    const made = source.slice(source.indexOf('const heldForStream = streamQuitHold({'), at);
    expect(made).toMatch(/wait: \(\) => streamQuitWait\(\),/u);
    expect(made).toMatch(/quitAgain: \(\) => \{\s+app\.quit\(\);\s+\}/u);
  });
  it('the stream’s wait reaches the quit once start() has made the stream service, right after its stop', () => {
    // will-quit is listened for outside start(), where the stream service is made: a module-level handle, none before.
    expect(source).toMatch(/^let streamQuitWait: \(\) => Promise<StreamQuitEnd> \| null = \(\) => null;/mu);
    const at = source.indexOf("stops.add('stream', () => {");
    expect(at).toBeGreaterThan(0);
    const next = source
      .slice(at)
      .split('\n')
      .slice(1, 4)
      .map((line) => line.trim());
    expect(next).toEqual(['streaming.close();', '});', 'streamQuitWait = () => streaming.endForQuit();']);
  });
  it('the update’s install at quit is one of the stops the next pass runs, after every service', () => {
    const install = /stops\.addLast\('updates \(an install at quit\)', \(\) => \{\s+updates\.quit\(\);/u;
    expect(source).toMatch(install);
  });
});

describe('a start after a stop on air or recording (alpha.31: a clock set back tells nobody how long ago)', () => {
  const MINUTE = 60_000;
  const ON_AIR = { live: true, recording: false };
  const RECORDING = { live: false, recording: true };

  it.each([
    ['on air', ON_AIR, -365 * 24 * 60 * MINUTE],
    ['on air', ON_AIR, -3 * MINUTE],
    ['recording', RECORDING, -3 * MINUTE],
    ['on air', ON_AIR, 6 * MINUTE],
  ])('%s, %o, its time %i ms off: only offered, never by itself', (what, was, ago) => {
    const { stream, workers, saved, stopped } = service();
    stopped(was, ago);
    const told = stream.resumeAfterStop({ cleanQuit: false });
    expect(workers).toHaveLength(0);
    expect(told).toContain(`Drashti stopped unexpectedly while ${what}`);
    expect(told?.includes('more than 5 minutes ago')).toBe(ago > 0);
    expect(stream.status().resume).toMatchObject(was);
    expect(saved(), 'offered once').toMatchObject({ live: false, recording: false });
  });

  it.each([MINUTE, 0, -MINUTE])(
    '%i ms ago (a clock may be put right by a little): on air again by itself',
    (ago) => {
      const { stream, workers, stopped } = service();
      stopped(ON_AIR, ago);
      expect(stream.resumeAfterStop({ cleanQuit: false })).toContain('It went live again by itself');
      expect(workers).toHaveLength(1);
      void stream.endForQuit();
      workers[0]?.exit();
    },
  );

  it.each([
    ['nothing', ''],
    ['only zeros', '\0'.repeat(90)],
  ])(
    'the power went, and the disk has %s of what it saved last: on air again all the same (alpha.33)',
    async (_what, left) => {
      const before = service();
      expect(before.stream.goLive()).toMatchObject({ ok: true });
      const kept = join(dir, 'stream-state.kept.json');
      await vi.waitFor(() => {
        expect(JSON.parse(readFileSync(kept, 'utf8'))).toMatchObject(ON_AIR);
      });
      writeFileSync(join(dir, 'stream-state.json'), left);
      const { stream, workers } = service();
      expect(stream.resumeAfterStop({ cleanQuit: false })).toContain('It went live again by itself');
      expect(workers).toHaveLength(1);
      // Ended, that is kept too: a stop after it never goes on air again.
      void stream.end();
      await vi.waitFor(() => {
        expect(JSON.parse(readFileSync(kept, 'utf8'))).toMatchObject({ live: false });
      });
      for (const worker of [...workers, ...before.workers]) worker.exit();
      void before.stream.endForQuit();
    },
  );
});
