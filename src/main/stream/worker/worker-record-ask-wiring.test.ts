import { EventEmitter } from 'node:events';
import type * as FsModule from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../../shared/stream/stream';
import { type SecureStorage, StreamKeyStore } from '../key-store';
import { StreamService, type StreamServiceDeps } from '../stream-service';
import type { FromStreamWorker, ToStreamWorker, WorkerStatus } from './protocol';

/*
 * The Record's number through the worker itself (sc-rvmaxk-2's surviving mutant on 301cf3411a; the lead's follow-up,
 * 17 Dec). stream-record-stale.test.ts gives the service its statuses by hand, and builds a pipeline by hand, so nothing
 * there fails if worker.ts stops passing a Record's `ask` on to its pipeline. Then every stop the worker reports would
 * read as one from before: a recording the disk stopped would stay "Starting…" with no word to the operator. Here the
 * worker's own message handler (worker.ts, its pipeline real) records for a stream service whose worker carries only
 * Record and Stop recording, each way a moment later as on its port. The disk's free space is a stand-in: nothing is
 * filled. A made-up key, this computer only; nothing goes live.
 */

const disk = vi.hoisted(() => ({ free: 0 }));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof FsModule>();
  // The worker's pipeline reads the disk's free space with statfsSync (the service reads it otherwise).
  const statfsSync = () => ({ bavail: Math.floor(disk.free / 4096), bsize: 4096 });
  return { ...actual, default: { ...actual, statfsSync }, statfsSync };
});

vi.mock('electron', () => ({
  dialog: {},
  MessageChannelMain: class {
    port1 = Object.assign(new EventEmitter(), { close: vi.fn(), start: vi.fn() });
    port2 = {};
  },
}));

const GB = 1024 ** 3;
const FULL =
  'The recording stopped: only 1.5 GB is free on that drive, and Drashti keeps 2 GB free. The stream goes on.';

/** The worker's port to the main process: what it posts reaches the service a moment later. */
let toService: ((message: FromStreamWorker) => void) | null = null;
const posted: FromStreamWorker[] = [];
const port = Object.assign(new EventEmitter(), {
  postMessage: (message: FromStreamWorker) => {
    posted.push(message);
    setImmediate(() => toService?.(message));
  },
});
const parent = Object.getOwnPropertyDescriptor(process, 'parentPort');
beforeAll(async () => {
  Object.defineProperty(process, 'parentPort', { configurable: true, value: port });
  await import('./worker');
});
afterAll(() => {
  if (parent) Object.defineProperty(process, 'parentPort', parent);
  else Reflect.deleteProperty(process, 'parentPort');
});

const storage: SecureStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-worker-record-ask-'));
});
afterEach(() => {
  toService = null;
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

/** The stream service recording to `dir`; its worker is worker.ts, given only Record and Stop recording. */
function service() {
  const sent: ToStreamWorker[] = [];
  const notices: string[] = [];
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
    createProgram: vi.fn(page),
    createStreamSound: vi.fn(page),
    platform: 'darwin',
    mediaAccess: () => 'granted',
    askMediaAccess: vi.fn(() => Promise.resolve(true)),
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
    spawnWorker: () => ({
      send: (message: ToStreamWorker) => {
        sent.push(message);
        // Only what a recording needs: no FFmpeg is started (no 'start', so no encoder), nothing goes live.
        if (message.type === 'record' || message.type === 'stopRecording')
          setImmediate(() => port.emit('message', { data: message, ports: [] }));
      },
      sendFrames: vi.fn(),
      onMessage: (listener: (message: FromStreamWorker) => void) => {
        toService = listener;
      },
      onExit: vi.fn(),
      kill: vi.fn(),
    }),
    stateFile: join(dir, 'stream-state.json'),
    sendToOperator: vi.fn(),
    statusChanged: vi.fn(),
    screensChanged: vi.fn(),
    notice: (message: string) => {
      notices.push(message);
    },
    now: Date.now,
    log: vi.fn(),
  } as unknown as StreamServiceDeps);
  const asks = () => sent.flatMap((m) => (m.type === 'record' ? [m.ask] : []));
  return { stream, notices, asks };
}

/** Both ways across the port, and the worker's answer back. */
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

const lastStatus = (): WorkerStatus | undefined =>
  posted.flatMap((m) => (m.type === 'status' ? [m.status] : [])).at(-1);

describe('a Record through the stream worker itself (worker.ts)', () => {
  it('its own disk-full stop is told to the operator; a status from before the next Record is not', async () => {
    const { stream, notices, asks } = service();
    try {
      // The disk nearly full: the worker refuses the Record at once, and says so about that Record.
      disk.free = 1.5 * GB;
      expect(stream.startRecording()).toMatchObject({ ok: true });
      await settle();
      const stale = lastStatus();
      console.log(
        `P_EVIDENCE_V1 worker-record-ask asks=${asks().join(',')} worker-ask=${String(stale?.recording.ask)} wanted=${String(stream.wanted().recording)} notices=${String(notices.length)}`,
      );
      expect(stream.wanted().recording, 'the disk stopped it: no longer wanted').toBe(false);
      expect(notices, 'the operator is told, once').toEqual([FULL]);
      expect(stream.status().recording.state).toBe('off');
      expect(stale?.recording).toMatchObject({ state: 'off', message: FULL, ask: asks()[0] });

      // Room again, and Record again. One of the worker's statuses about the first, in flight, comes after it.
      disk.free = 10 * GB;
      expect(stream.startRecording()).toMatchObject({ ok: true });
      if (stale) toService?.({ type: 'status', status: stale });
      expect(stream.wanted().recording, 'the new Record is still wanted').toBe(true);
      expect(notices, 'nothing said again').toEqual([FULL]);
      await settle();
      expect(lastStatus()?.recording).toMatchObject({ state: 'recording', ask: asks()[1] });
      expect(stream.status().recording.state).toBe('recording');
      expect(stream.stopRecording()).toMatchObject({ ok: true });
      await settle();
      expect(lastStatus()?.recording.state).toBe('off');
    } finally {
      stream.close();
    }
  });
});
