import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile } from '../../../shared/stream/stream';
import { type SecureStorage, StreamKeyStore } from '../key-store';
import { StreamService, type StreamServiceDeps } from '../stream-service';
import { StreamPipeline } from '../worker/pipeline';
import type { FromStreamWorker, ToStreamWorker, WorkerRecording, WorkerStatus } from '../worker/protocol';

/*
 * bh-review (16 Dec; the lead's ruling, the same in alpha.28): the worker stopped a recording because the disk was
 * nearly full, and says so in every status after, each second, until it is asked to record again. The operator records
 * again (another folder, or space freed). A status the worker sent before it read that Record, arriving after it, was
 * read as the new recording stopping: Record was let go (Stop recording: "Nothing is being recorded.") while the worker
 * recorded on. Now each Record carries its own number, the worker gives it back in its recording's status, and only a
 * stop with the latest number stops what the operator asked for. A made-up key, this computer only; nothing goes live.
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
  dir = mkdtempSync(join(tmpdir(), 'drashti-stream-record-stale-'));
});
const platform = Object.getOwnPropertyDescriptor(process, 'platform') ?? {};
afterEach(() => {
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

const FULL =
  'The recording stopped: only 1.5 GB is free on that drive, and Drashti keeps 2 GB free. The stream goes on.';

/** The stream service recording to `dir`, its worker a stand-in: what it is sent, and the statuses the test gives. */
function recordingService() {
  const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
  const heard: ((message: FromStreamWorker) => void)[] = [];
  const sent: ToStreamWorker[] = [];
  const notices: string[] = [];
  const page = () => {
    const webContents = Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      postMessage: vi.fn(),
      send: vi.fn(),
    });
    return Object.assign(new EventEmitter(), {
      webContents,
      isDestroyed: () => false,
      getContentSize: () => [1920, 1080],
      destroy: vi.fn(),
    });
  };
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
    keys,
    ffmpegPath: () => join(dir, 'ffmpeg'),
    spawnWorker: () => ({
      send: (message: ToStreamWorker) => {
        sent.push(message);
      },
      sendFrames: vi.fn(),
      onMessage: (listener: (message: FromStreamWorker) => void) => {
        heard.push(listener);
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
  /** The latest Record's number, as the service sent it (none before the fix). */
  const lastAsk = () => (sent.filter((m) => m.type === 'record').at(-1) as { ask?: number } | undefined)?.ask;
  /** The worker says its recording is in this state, about the Record numbered `ask`. */
  const worker = (recording: Partial<WorkerRecording>, ask: number | undefined) => {
    const status: WorkerStatus = {
      encoder: { name: 'libx264', label: 'x264 (software)', hardware: false },
      encoding: true,
      fps: 30,
      droppedFrames: 0,
      live: {
        state: 'off',
        since: null,
        health: 'good',
        bitrateKbps: null,
        speed: null,
        backlogBytes: 0,
        reconnects: 0,
        retryAt: null,
        message: null,
      },
      destinations: [],
      recording: {
        state: 'off',
        file: null,
        since: null,
        bytes: 0,
        rate: null,
        freeBytes: null,
        message: null,
        ...recording,
        ...(ask !== undefined ? { ask } : {}),
      },
      error: null,
      quietMs: 0,
    } as unknown as WorkerStatus;
    for (const listener of heard) listener({ type: 'status', status });
  };
  return { stream, worker, lastAsk, notices };
}

describe('a recording the worker stopped for a full disk, recorded again (bh-review)', () => {
  it('a status from before the new Record does not let it go: the new recording is recorded and can be stopped', () => {
    const { stream, worker, lastAsk, notices } = recordingService();
    try {
      expect(stream.startRecording()).toMatchObject({ ok: true });
      const first = lastAsk();
      const a = join(dir, 'Placeholder recording a.mkv');
      worker({ state: 'recording', file: a, since: 1000 }, first);
      expect(stream.status().recording.state).toBe('recording');
      // The disk nearly full: the worker stops it, and says so each second after.
      worker({ state: 'off', file: a, since: 1000, message: FULL }, first);
      expect(stream.wanted().recording).toBe(false);
      expect(notices).toEqual([FULL]);
      // Recorded again; one of those statuses, sent before the worker read this Record, comes after it.
      expect(stream.startRecording()).toMatchObject({ ok: true });
      const second = lastAsk();
      worker({ state: 'off', file: a, since: 1000, message: FULL }, first);
      console.log(
        `P_EVIDENCE_V1 record-stale asks=${String(first)},${String(second)} wanted=${String(stream.wanted().recording)} state=${stream.status().recording.state} notices=${String(notices.length)}`,
      );
      expect(stream.wanted().recording, 'the new Record is still wanted').toBe(true);
      expect(notices, 'no second "disk is full"').toEqual([FULL]);
      expect(stream.status().recording.state).toBe('starting');
      const b = join(dir, 'Placeholder recording b.mkv');
      worker({ state: 'recording', file: b, since: 5000 }, second);
      // The operator is shown the file's name (the service's status), not its folder.
      expect(stream.status().recording).toMatchObject({ state: 'recording', file: basename(b) });
      expect(stream.stopRecording()).toMatchObject({ ok: true });
    } finally {
      stream.close();
    }
  });

  it('on Windows a report each second never makes Main wait for a scanner’s lock, and the one that ends the recording is kept', () => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    const { stream, worker, lastAsk } = recordingService();
    const kept = () => JSON.parse(readFileSync(join(dir, 'stream-state.json'), 'utf8')) as object;
    /** The file held for the next two moves: how often it was tried while the report was taken. */
    const triesOf = (recording: Partial<WorkerRecording>) => {
      vi.mocked(renameSync).mockReset();
      for (let n = 0; n < 2; n++)
        vi.mocked(renameSync).mockImplementationOnce(() => {
          throw Object.assign(new Error('Placeholder: held.'), { code: 'EPERM' });
        });
      worker(recording, lastAsk());
      return vi.mocked(renameSync).mock.calls.length;
    };
    const file = join(dir, 'Placeholder recording.mkv');
    try {
      expect(stream.startRecording()).toMatchObject({ ok: true });
      for (let second = 0; second < 3; second++)
        expect(triesOf({ state: 'recording', file, since: 1000 }), 'tried once, no wait').toBe(1);
      expect(triesOf({ state: 'off', file, since: 1000, message: FULL }), 'kept at the third try').toBe(3);
      expect(kept()).toMatchObject({ live: false, recording: false });
    } finally {
      stream.close();
    }
  });

  it('the new recording stopping for a full disk is still let go, and said once', () => {
    const { stream, worker, lastAsk, notices } = recordingService();
    try {
      expect(stream.startRecording()).toMatchObject({ ok: true });
      const first = lastAsk();
      worker({ state: 'off', message: FULL }, first);
      expect(stream.wanted().recording).toBe(false);
      expect(stream.startRecording()).toMatchObject({ ok: true });
      // At once, the disk still nearly full (pipeline.record's own check): this Record's stop.
      worker({ state: 'off', message: FULL }, lastAsk());
      expect(stream.wanted().recording).toBe(false);
      expect(notices).toEqual([FULL, FULL]);
      expect(stream.status().recording.state).toBe('off');
      expect(stream.stopRecording()).toMatchObject({ ok: false });
    } finally {
      stream.close();
    }
  });
});

describe('the worker gives each Record its number back (bh-review)', () => {
  it('in the statuses after it, the disk nearly full at once included; none for a Record with none', () => {
    const seen: WorkerStatus[] = [];
    const p = new StreamPipeline({
      status: (status) => {
        seen.push(status);
      },
      log: () => undefined,
      freeBytes: () => 1.5 * 1024 ** 3,
      stallWatch: null,
    });
    try {
      p.record(join(dir, 'Placeholder recording a.mkv'), 2 * 1024 ** 3, undefined, 7);
      expect(seen.at(-1)?.recording).toMatchObject({ state: 'off', ask: 7, message: FULL });
      p.record(join(dir, 'Placeholder recording b.mkv'), 2 * 1024 ** 3, undefined, 8);
      expect(p.status().recording).toMatchObject({ state: 'off', ask: 8, message: FULL });
      p.record(join(dir, 'Placeholder recording c.mkv'), 2 * 1024 ** 3);
      expect(p.status().recording).not.toHaveProperty('ask');
    } finally {
      p.stop();
    }
  });
});
