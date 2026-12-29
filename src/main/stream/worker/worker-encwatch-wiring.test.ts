import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { StreamProfile } from '../../../shared/stream/stream';
import { type SecureStorage, StreamKeyStore } from '../key-store';
import { StreamService, type StreamServiceDeps } from '../stream-service';
import { monotonic } from './encoder-watch';
import type * as PipelineModule from './pipeline';
import { type PipelineHooks, STOP_EXIT_MS } from './pipeline';

/*
 * The encoder watchdog's wiring (alpha.27 encwatch; reviewer27's NIT-1, encwatch2). pipeline-encwatch.test.ts drives
 * the watchdog through a pipeline built with a made-up clock, so nothing there fails if the worker stops turning it on
 * or the computer's waking stops reaching it. Here: the worker builds its pipeline with the watchdog on the monotonic
 * clock, and passes 'resume' on; the stream service sends 'resume' to its worker; and the main process's
 * powerMonitor 'resume' tells the stream service. And the worker, stopped, exits once its pipeline says every child
 * it started has gone, and by STOP_EXIT_MS whatever happens (robust27 R27-1). Nothing is started: the worker's pipeline and its port are
 * stand-ins, the service's worker only records, and index.ts is read as text.
 */

const built = vi.hoisted(
  () => [] as { hooks: PipelineHooks; resumed: Mock; stop: Mock; allGone: Mock<() => Promise<void>> }[],
);
vi.mock('./pipeline', async (importOriginal) => ({
  ...(await importOriginal<typeof PipelineModule>()),
  StreamPipeline: class {
    readonly resumed = vi.fn();
    readonly stop = vi.fn();
    readonly allGone = vi.fn(() => Promise.resolve());
    constructor(hooks: PipelineHooks) {
      built.push({ hooks, resumed: this.resumed, stop: this.stop, allGone: this.allGone });
    }
  },
}));

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

describe('the stream worker (worker.ts)', () => {
  const port = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
  const parent = Object.getOwnPropertyDescriptor(process, 'parentPort');
  beforeAll(async () => {
    Object.defineProperty(process, 'parentPort', { configurable: true, value: port });
    await import('./worker');
  });
  afterAll(() => {
    if (parent) Object.defineProperty(process, 'parentPort', parent);
    else Reflect.deleteProperty(process, 'parentPort');
  });

  it('builds its pipeline with the encoder watchdog on, on the monotonic clock', () => {
    expect(built).toHaveLength(1);
    expect(built[0]?.hooks.encoderWatch?.now).toBe(monotonic);
  });

  it('tells its pipeline when the main process says the computer woke', () => {
    expect(built[0]?.resumed).not.toHaveBeenCalled();
    port.emit('message', { data: { type: 'resume' }, ports: [] });
    expect(built[0]?.resumed).toHaveBeenCalledTimes(1);
  });

  it('exits once its pipeline says every child has gone, and at STOP_EXIT_MS whatever happens (robust27 R27-1)', async () => {
    const pipeline = built[0];
    if (!pipeline) throw new Error('no pipeline');
    vi.useFakeTimers();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      // A child that never goes: the worker exits at STOP_EXIT_MS all the same.
      pipeline.allGone.mockReturnValueOnce(new Promise<void>(() => undefined));
      port.emit('message', { data: { type: 'stop' }, ports: [] });
      expect(pipeline.stop).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(STOP_EXIT_MS - 1);
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
      // Every child gone after a second: it exits then, not 3.5 s after the stop.
      exit.mockClear();
      let allGone: () => void = () => undefined;
      pipeline.allGone.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          allGone = resolve;
        }),
      );
      port.emit('message', { data: { type: 'stop' }, ports: [] });
      await vi.advanceTimersByTimeAsync(1000);
      expect(exit).not.toHaveBeenCalled();
      allGone();
      await vi.advanceTimersByTimeAsync(0);
      expect(exit).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
    } finally {
      exit.mockRestore();
      vi.useRealTimers();
    }
  });

  it('exits once Main has heard that the recording closed, else its last word went with it (alpha.33)', async () => {
    const pipeline = built[0];
    if (!pipeline) throw new Error('no pipeline');
    vi.useFakeTimers();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      port.emit('message', { data: { type: 'stop' }, ports: [] });
      pipeline.hooks.recordClosed?.('/made-up/Placeholder.mkv', 1000);
      await vi.advanceTimersByTimeAsync(0);
      expect(exit).not.toHaveBeenCalled();
      port.emit('message', { data: { type: 'recordHeard' }, ports: [] });
      expect(exit).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
      // Never heard (Main hangs): it exits at STOP_EXIT_MS all the same.
      exit.mockClear();
      port.emit('message', { data: { type: 'stop' }, ports: [] });
      pipeline.hooks.recordClosed?.('/made-up/Placeholder.mkv', 1000);
      await vi.advanceTimersByTimeAsync(STOP_EXIT_MS - 1);
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalled();
    } finally {
      exit.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('the stream service (stream-service.ts)', () => {
  const storage: SecureStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  };
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-encwatch-wiring-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  /** A stream service with one profile to a place on this computer, its key saved, and a worker that only records. */
  function service() {
    const profile: StreamProfile = {
      id: 'test-profile',
      name: 'Placeholder profile',
      url: ['rtmp:', '', '127.0.0.1:1935', 'live2'].join('/'),
      preset: 'good',
      camera: null,
      sound: null,
      soundDelayMs: 0,
      mixOwnSound: false,
      hasKey: true,
      more: [],
    };
    const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
    keys.set(profile.id, 'made-up');
    const sent: unknown[] = [];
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
    const stream = new StreamService({
      createProgram: vi.fn(() => program),
      platform: 'darwin',
      mediaAccess: () => 'granted',
      askMediaAccess: vi.fn(() => Promise.resolve(true)),
      fakeDevices: false,
      profiles: { get: () => profile, list: () => [profile] },
      settings: { get: (key: string) => (key === 'stream.profileId' ? profile.id : undefined), set: vi.fn() },
      screens: { streamGroup: () => 'stream' },
      keys,
      ffmpegPath: () => join(dir, 'ffmpeg'),
      spawnWorker: () => ({
        send: (m: unknown) => sent.push(m),
        onMessage: vi.fn(),
        onExit: vi.fn(),
        kill: vi.fn(),
      }),
      stateFile: join(dir, 'stream-state.json'),
      sendToOperator: vi.fn(),
      screensChanged: vi.fn(),
      notice: vi.fn(),
      now: Date.now,
      log: vi.fn(),
    } as unknown as StreamServiceDeps);
    return { stream, sent };
  }

  it('sends its worker "resume" when the computer woke, and nothing while there is no worker', () => {
    const { stream, sent } = service();
    stream.resumed();
    expect(sent).toEqual([]);
    expect(stream.goLive()).toMatchObject({ ok: true });
    const before = sent.length;
    stream.resumed();
    expect(sent.slice(before)).toEqual([{ type: 'resume' }]);
    stream.end();
    stream.close();
  });
});

describe('the main process (index.ts)', () => {
  it('tells the stream service when the computer woke, in its powerMonitor resume handler', () => {
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(index).toContain('stream = new StreamService(');
    const opens = "powerMonitor.on('resume', () => {";
    const at = index.indexOf(opens);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(index.indexOf(opens, at + 1)).toBe(-1);
    const handler = index.slice(at, index.indexOf('\n  });', at));
    expect(handler).toMatch(/^\s*stream\??\.resumed\(\);$/mu);
  });
});
