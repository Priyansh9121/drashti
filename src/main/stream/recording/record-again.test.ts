import { EventEmitter, once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, type WriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../../shared/stream/stream';
import { type SecureStorage, StreamKeyStore } from '../key-store';
import { StreamService, type StreamServiceDeps } from '../stream-service';
import { StreamPipeline } from '../worker/pipeline';
import type { FromStreamWorker, ToStreamWorker, WorkerLive } from '../worker/protocol';

/*
 * Record and Stop pressed quickly, and a recording whose worker stops: on a slow computer the worker takes a second
 * and more to come up, and all of this happens before it has read a word. Stand-ins; nothing goes live.
 */

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-record-again-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const GB = 1024 ** 3;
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
const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

interface Worker {
  sent: ToStreamWorker[];
  exit: () => void;
  says: (message: FromStreamWorker) => void;
}

/** The stream service recording to `dir`: each worker it starts, what it was sent, and its going. */
function service() {
  const workers: Worker[] = [];
  const page = () =>
    Object.assign(new EventEmitter(), {
      webContents: Object.assign(new EventEmitter(), {
        isDestroyed: () => false,
        postMessage: vi.fn(),
        send: vi.fn(),
      }),
      isDestroyed: () => false,
      getContentSize: () => [1920, 1080],
      destroy: vi.fn(),
    });
  const stream = new StreamService({
    createProgram: page,
    createStreamSound: page,
    platform: 'darwin',
    mediaAccess: () => 'granted',
    askMediaAccess: () => Promise.resolve(true),
    fakeDevices: false,
    profiles: { get: () => profile, list: () => [profile] },
    settings: {
      get: (key: string) =>
        key === 'stream.profileId' ? profile.id : key === 'stream.recordingFolder' ? dir : undefined,
      set: vi.fn(),
    },
    screens: { streamGroup: () => 'stream' },
    keys: new StreamKeyStore(join(dir, 'stream-keys.json'), storage),
    ffmpegPath: () => join(dir, 'ffmpeg'),
    spawnWorker: () => {
      const gone: (() => void)[] = [];
      const heard: ((message: FromStreamWorker) => void)[] = [];
      const worker: Worker = {
        sent: [],
        says: (message) => {
          for (const listener of heard) listener(message);
        },
        exit: () => {
          for (const listener of gone) listener();
        },
      };
      workers.push(worker);
      return {
        send: (message: ToStreamWorker) => worker.sent.push(message),
        sendFrames: vi.fn(),
        onMessage: (listener: (message: FromStreamWorker) => void) => heard.push(listener),
        onExit: (listener: () => void) => gone.push(listener),
        kill: vi.fn(),
      };
    },
    stateFile: join(dir, 'stream-state.json'),
    sendToOperator: vi.fn(),
    statusChanged: vi.fn(),
    screensChanged: vi.fn(),
    notice: vi.fn(),
    now: () => new Date(2026, 11, 29, 16, 10).getTime(),
    log: vi.fn(),
  } as unknown as StreamServiceDeps);
  return { stream, workers };
}

const records = (worker: Worker | undefined) => (worker?.sent ?? []).filter((m) => m.type === 'record');

const pipelines: StreamPipeline[] = [];
afterEach(async () => {
  closed.mockClear();
  for (const p of pipelines.splice(0)) {
    p.stop();
    await p.allGone();
  }
});
const closed = vi.fn<(file: string, elapsedMs: number) => void>();
const pipeline = () => {
  const p = new StreamPipeline({
    recordClosed: closed,
    status: () => undefined,
    log: () => undefined,
    freeBytes: () => 9 * GB,
    stallWatch: null,
  });
  pipelines.push(p);
  return p;
};

describe('Record, Stop and Record again before the first worker has read a word', () => {
  it('each recording has a name of its own, so the last one is recorded', () => {
    const { stream, workers } = service();
    expect(stream.startRecording()).toMatchObject({ ok: true });
    expect(stream.stopRecording()).toMatchObject({ ok: true });
    expect(stream.startRecording()).toMatchObject({ ok: true });
    const asked = workers.map((w) => records(w)[0]);
    // The workers come up at last, the first one first, each reading what it was sent.
    const [first, last] = [pipeline(), pipeline()];
    const say = (p: StreamPipeline, m: ToStreamWorker | undefined) => {
      if (m?.type === 'record') p.record(m.file, m.keepFreeBytes);
    };
    say(first, asked[0]);
    first.stopRecording();
    say(last, asked[1]);
    expect(last.status().recording).toMatchObject({ state: 'recording', message: null });
    stream.close();
  });
});

describe('a worker that stops before its first word', () => {
  it('its recording is asked of the next worker, as one under way is', async () => {
    vi.useFakeTimers();
    const { stream, workers } = service();
    expect(stream.startRecording()).toMatchObject({ ok: true });
    expect(records(workers[0])).toHaveLength(1);
    workers[0]?.exit();
    await vi.advanceTimersByTimeAsync(1000);
    expect(workers).toHaveLength(2);
    expect(records(workers[1])).toHaveLength(1);
    stream.close();
  });
});

describe('a worker that stops while it is on air and records', () => {
  it('neither is said to go on until the next worker says so', () => {
    vi.useFakeTimers();
    const { stream, workers } = service();
    expect(stream.setKey(profile.id, 'made-up-key-for-this-test')).toMatchObject({ ok: true });
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(stream.startRecording()).toMatchObject({ ok: true });
    const place: WorkerLive = {
      ...{ state: 'live', since: 1, health: 'good', bitrateKbps: 3000, speed: 1, backlogBytes: 0 },
      ...{ reconnects: 0, retryAt: null, message: null },
    };
    workers[0]?.says({
      type: 'status',
      status: {
        ...{ encoder: null, encoding: true, fps: 30, droppedFrames: 0, live: place, error: null, quietMs: 0 },
        destinations: [{ id: '', name: 'YouTube', ...place }],
        recording: {
          ...{ state: 'recording', file: join(dir, 'Placeholder.mkv'), since: 1, bytes: 50_000 },
          ...{ rate: 1, freeBytes: 9 * GB, message: null, ask: 1 },
        },
      },
    });
    expect(stream.status()).toMatchObject({ live: { state: 'live' }, recording: { state: 'recording' } });
    workers[0]?.exit();
    expect(stream.status()).toMatchObject({
      live: { state: 'reconnecting', health: 'reconnecting', destinations: [{ state: 'reconnecting' }] },
      recording: { state: 'starting', since: null, bytes: 0 },
    });
    stream.close();
  });
});

/** The file the pipeline writes its recording to now. */
const fileOf = (p: StreamPipeline) => (p as unknown as { recordFile: WriteStream }).recordFile;

describe('the files a recording leaves', () => {
  it('a finished one is told by its name, so the operator is offered it', async () => {
    const p = pipeline();
    const file = join(dir, 'Placeholder recording.mkv');
    p.record(file, 2 * GB);
    const out = fileOf(p);
    out.write('Placeholder');
    p.stopRecording();
    await once(out, 'close');
    expect(closed.mock.calls.map(([told]) => told)).toEqual([file]);
  });

  it('none when it was stopped before its first picture: an empty one plays nowhere', async () => {
    const p = pipeline();
    const file = join(dir, 'Placeholder recording.mkv');
    p.record(file, 2 * GB);
    expect(existsSync(file)).toBe(true);
    const out = fileOf(p);
    p.stopRecording();
    await once(out, 'close');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('one that fails as its last bytes are written never stops the recording begun since', async () => {
    const p = pipeline();
    p.record(join(dir, 'Placeholder first.mkv'), 2 * GB);
    const before = fileOf(p);
    before.write('Placeholder');
    p.stopRecording();
    const next = join(dir, 'Placeholder second.mkv');
    p.record(next, 2 * GB);
    before.destroy(Object.assign(new Error('Placeholder: the drive is gone.'), { code: 'EIO' }));
    await new Promise<void>((resolve) => {
      before.once('close', () => {
        resolve();
      });
    });
    expect(p.status().recording).toMatchObject({ state: 'recording', file: next, message: null });
    expect(readFileSync(next)).toHaveLength(0);
  });
});
