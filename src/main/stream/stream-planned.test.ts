import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamProfile, StreamStatus } from '../../shared/stream/stream';
import { type SecureStorage, StreamKeyStore } from './key-store';
import { StreamService, type StreamServiceDeps } from './stream-service';
import type { FromStreamWorker, WorkerLive, WorkerStatus } from './worker/protocol';

/*
 * S17 (the lead's ruling A): the stream worker says when the stream reconnects only because the Program changed size
 * (a planned restart of the encoder: worker/pipeline-bound.test.ts). The service passes that on in its status, and
 * index.ts gives it to error reports, which then file no incident (error-reports/runtime.test.ts). The words, the badge
 * and Events out are as they were. A made-up key, this computer only; nothing goes live.
 */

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
  dir = mkdtempSync(join(tmpdir(), 'drashti-stream-planned-'));
});
afterEach(() => {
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

/** The stream service, live to the profile's one place, its worker a stand-in whose statuses the test gives. */
function liveService() {
  const keys = new StreamKeyStore(join(dir, 'stream-keys.json'), storage);
  keys.set(profile.id, 'made-up');
  const heard: ((message: FromStreamWorker) => void)[] = [];
  const told: StreamStatus[] = [];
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
    spawnWorker: () => ({
      send: vi.fn(),
      sendFrames: vi.fn(),
      onMessage: (listener: (message: FromStreamWorker) => void) => {
        heard.push(listener);
      },
      onExit: vi.fn(),
      kill: vi.fn(),
    }),
    stateFile: join(dir, 'stream-state.json'),
    sendToOperator: vi.fn(),
    statusChanged: (status: StreamStatus) => {
      told.push(status);
    },
    screensChanged: vi.fn(),
    notice: vi.fn(),
    now: Date.now,
    log: vi.fn(),
  } as unknown as StreamServiceDeps);
  expect(stream.goLive()).toMatchObject({ ok: true });
  expect(heard).toHaveLength(1);
  /** The worker says the stream is in this state, planned or not. */
  const worker = (live: Partial<WorkerLive>) => {
    const whole: WorkerLive = {
      state: 'live',
      since: 1000,
      health: 'good',
      bitrateKbps: 800,
      speed: 1,
      backlogBytes: 0,
      reconnects: 0,
      retryAt: null,
      message: null,
      ...live,
    };
    const status: WorkerStatus = {
      encoder: { name: 'libx264', label: 'x264 (software)', hardware: false },
      encoding: true,
      fps: 30,
      droppedFrames: 0,
      live: whole,
      destinations: [{ id: '', name: 'YouTube', ...whole }],
      recording: {
        state: 'off',
        file: null,
        since: null,
        bytes: 0,
        rate: null,
        freeBytes: null,
        message: null,
      },
      error: null,
      quietMs: 0,
    };
    for (const listener of heard) listener({ type: 'status', status });
  };
  return { stream, worker, told };
}

const RESTARTED = 'The encoder started again, so the connection to YouTube is starting again.';

describe('the stream service passes on a planned reconnect (S17)', () => {
  it('says planned only while the worker does, with the words and state as they were', () => {
    const { stream, worker, told } = liveService();
    // Closed whatever the row finds (reviewer27's NIT-1): a failing row left open asks for the sound page later.
    try {
      worker({});
      expect(stream.status().live.state).toBe('live');
      expect(stream.status().live).not.toHaveProperty('planned');
      worker({ state: 'reconnecting', health: 'reconnecting', message: RESTARTED, planned: true });
      expect(stream.status().live).toMatchObject({
        state: 'reconnecting',
        message: RESTARTED,
        planned: true,
      });
      expect(told.at(-1)?.live.planned).toBe(true);
      // Its new try let go at the bound: reconnecting as before, no longer planned.
      worker({ state: 'reconnecting', health: 'reconnecting', message: 'Connecting to YouTube again…' });
      expect(stream.status().live.state).toBe('reconnecting');
      expect(stream.status().live).not.toHaveProperty('planned');
      expect(told.at(-1)?.live).not.toHaveProperty('planned');
    } finally {
      stream.end();
      stream.close();
    }
  });
});

describe('index.ts gives it to error reports (S17)', () => {
  it('passes the stream status’s planned to the error-report runtime', () => {
    const source = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const calls = source.match(/automaticErrorRuntime\?\.stream\([^)]*\)/gu) ?? [];
    expect(calls).toEqual([
      'automaticErrorRuntime?.stream(status.live.state, status.live.message, status.live.planned === true)',
    ]);
  });
});
