import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import type { StreamProfile, StreamResult, StreamStatus } from '../../shared/stream/stream';
import { streamEvents } from '../events/sources';
import { endStream } from './end-stream';
import { type SecureStorage, StreamKeyStore } from './key-store';
import { StreamService, type StreamServiceDeps } from './stream-service';
import {
  DRAIN_MS,
  type FromStreamWorker,
  type ToStreamWorker,
  type WorkerLive,
  type WorkerStatus,
} from './worker/protocol';

/*
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19, on S/proposals/endtail27.md): End stream lets each place on air
 * take what was encoded before End. The service says 'ending' meanwhile (LiveState's own, which nothing set before),
 * keeps the worker and the stream's page until the worker says the places have drained (or its bound), then says
 * 'off' and lets the worker go as before. Events out says the stream ended once. A made-up key, this computer only;
 * the worker is a stand-in the test speaks for, and nothing goes live.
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
  dir = mkdtempSync(join(tmpdir(), 'drashti-stream-endtail-'));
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

const offLive = (): WorkerLive => ({
  state: 'off',
  since: null,
  health: 'off',
  bitrateKbps: null,
  speed: null,
  backlogBytes: 0,
  reconnects: 0,
  retryAt: null,
  message: null,
});

/** What a worker reports, its one place in this state. */
function workerStatus(state: WorkerLive['state']): WorkerStatus {
  const live: WorkerLive = {
    ...offLive(),
    state,
    since: state === 'live' ? Date.now() : null,
    health: state === 'live' ? 'good' : state === 'off' ? 'off' : 'reconnecting',
  };
  return {
    encoder: { name: 'libx264', label: 'Software (x264)', hardware: false },
    encoding: true,
    fps: 30,
    droppedFrames: 0,
    live,
    destinations: state === 'off' ? [] : [{ ...live, id: '', name: 'YouTube' }],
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
}

/** A stand-in stream worker: what it was told, and what it says when the test says so. */
function standInWorker() {
  const listeners: ((message: FromStreamWorker) => void)[] = [];
  const exits: ((code: number) => void)[] = [];
  const worker = {
    send: vi.fn<(message: ToStreamWorker) => void>(),
    sendFrames: vi.fn(),
    onMessage: (listener: (message: FromStreamWorker) => void) => {
      listeners.push(listener);
    },
    onExit: (listener: (code: number) => void) => {
      exits.push(listener);
    },
    kill: vi.fn(),
    says: (message: FromStreamWorker) => {
      for (const listener of listeners) listener(message);
    },
    exit: () => {
      for (const listener of exits) listener(0);
    },
    told: () => worker.send.mock.calls.map(([m]) => m.type),
    /** The number its last endLive carried. */
    endId: () => {
      const last = worker.send.mock.calls.map(([m]) => m).findLast((m) => m.type === 'endLive');
      return (last as { id?: number } | undefined)?.id;
    },
  };
  return worker;
}

function service(extra: Partial<StreamServiceDeps> = {}) {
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
  const sound = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      postMessage: vi.fn(),
      send: vi.fn(),
    }),
    isDestroyed: () => false,
    destroy: vi.fn(),
  });
  const statuses: StreamStatus[] = [];
  const createProgram = vi.fn(() => program);
  const stream = new StreamService({
    createProgram,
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
    stateFile: join(dir, 'stream-state.json'),
    sendToOperator: vi.fn(),
    statusChanged: (status: StreamStatus) => {
      statuses.push(structuredClone(status));
    },
    screensChanged: vi.fn(),
    notice: vi.fn(),
    now: Date.now,
    log: vi.fn(),
    ...extra,
  } as unknown as StreamServiceDeps);
  /** Events out's stream lines across every status told, in order. */
  const events = () =>
    statuses
      .flatMap((s, i) => streamEvents(statuses[i - 1] ?? null, s))
      .filter((e) => e.kind.startsWith('stream.'));
  return { stream, workers, program, createProgram, statuses, events };
}

/** On air: the service asked, its worker says its place is live. */
async function onAir(extra: Partial<StreamServiceDeps> = {}) {
  const s = service(extra);
  expect(s.stream.goLive()).toMatchObject({ ok: true });
  const worker = s.workers[0];
  if (!worker) throw new Error('no worker');
  worker.says({ type: 'status', status: workerStatus('live') });
  // The stream's page opens for it (once the system's access is checked).
  await vi.waitFor(() => {
    expect(s.createProgram).toHaveBeenCalledOnce();
  });
  expect(s.stream.status().live.state).toBe('live');
  return { ...s, worker };
}

describe('End while on air: the service waits for the places to take their last seconds (endtail27)', () => {
  it('R4: End says ending until the worker says the places have drained, then off; Events out says the stream ended once', async () => {
    const { stream, worker, events } = await onAir();
    expect(stream.end()).toMatchObject({ ok: true });
    expect(stream.status().live.state, 'the places still take what was encoded before End').toBe('ending');
    // Its places still drain: what the worker reports meanwhile changes nothing.
    worker.says({ type: 'status', status: workerStatus('off') });
    expect(stream.status().live.state).toBe('ending');
    expect(events(), 'not ended yet').toEqual([{ kind: 'stream.started', data: { places: 1 } }]);
    // A drained answer to another End is not this one's.
    worker.says({ type: 'drained', id: (worker.endId() ?? 0) + 1 });
    expect(stream.status().live.state).toBe('ending');
    worker.says({ type: 'drained', id: worker.endId() ?? -1 });
    expect(stream.status().live.state).toBe('off');
    expect(events()).toEqual([
      { kind: 'stream.started', data: { places: 1 } },
      { kind: 'stream.ended', data: {} },
    ]);
    stream.close();
  });

  it('R5: the worker is told to end the stream with End’s own number, and is not stopped until it says the places have drained', async () => {
    const { stream, worker } = await onAir();
    stream.end();
    expect(worker.told().at(-1)).toBe('endLive');
    expect(typeof worker.endId(), 'End’s own number').toBe('number');
    expect(worker.told(), 'not stopped while its places drain').not.toContain('stop');
    expect(worker.kill).not.toHaveBeenCalled();
    worker.says({ type: 'drained', id: worker.endId() ?? -1 });
    expect(worker.told().at(-1), 'stopped once drained: nothing else wants it').toBe('stop');
    stream.close();
  });

  it('R3′: with nothing recording, the stream’s page stays open (so the encoder is still given pictures) until the places have drained', async () => {
    const { stream, worker, program } = await onAir();
    stream.end();
    expect(program.destroy, 'the page still feeds the encoder').not.toHaveBeenCalled();
    worker.says({ type: 'drained', id: worker.endId() ?? -1 });
    expect(program.destroy).toHaveBeenCalledOnce();
    stream.close();
  });

  it('drained() resolves once End’s drain is over, and at once when nothing is ending', async () => {
    const { stream, worker } = await onAir();
    const drained = (stream as unknown as { drained?: () => Promise<void> }).drained;
    expect(typeof drained, 'the service says when End’s drain is over').toBe('function');
    stream.end();
    let over = false;
    void drained?.call(stream).then(() => {
      over = true;
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(over).toBe(false);
    worker.says({ type: 'drained', id: worker.endId() ?? -1 });
    await vi.waitFor(() => {
      expect(over).toBe(true);
    });
    await expect(drained?.call(stream)).resolves.toBeUndefined();
    stream.close();
  });
});

describe('End’s drain never holds the stream or a quit (endtail27 guards)', () => {
  it('End with no place on air (the worker never said live) ends at once and stops the worker at once, as before', () => {
    const { stream, workers } = service();
    expect(stream.goLive()).toMatchObject({ ok: true });
    workers[0]?.says({ type: 'status', status: workerStatus('connecting') });
    expect(stream.end()).toMatchObject({ ok: true });
    expect(stream.status().live.state).toBe('off');
    expect(workers[0]?.told().at(-1)).toBe('stop');
    stream.close();
  });

  it('a quit while the places drain stops the worker at once and the stream is off', async () => {
    const { stream, worker } = await onAir();
    stream.end();
    stream.close();
    expect(worker.told().at(-1)).toBe('stop');
    expect(stream.status().live.state).toBe('off');
  });

  it('going live again while the places drain goes live', async () => {
    const { stream } = await onAir();
    stream.end();
    expect(stream.goLive()).toMatchObject({ ok: true });
    expect(stream.status().live.state).toBe('starting');
    stream.close();
  });

  it('a worker that goes while the places drain is not started again, and the stream is off', async () => {
    const { stream, worker, workers } = await onAir();
    stream.end();
    worker.exit();
    await new Promise((r) => setTimeout(r, 1100));
    expect(workers).toHaveLength(1);
    expect(stream.status().live.state).toBe('off');
    stream.close();
  });

  it('a worker that goes while the places drain lets the stream’s page go: it no longer captures for the stream, and closes (review11)', async () => {
    const { stream, worker, program } = await onAir();
    program.webContents.emit('did-finish-load');
    const capturing = () =>
      program.webContents.send.mock.calls
        .filter(([channel]) => channel === IPC.stream.context)
        .map(([, context]) => (context as { capturing?: boolean }).capturing);
    stream.end();
    expect(capturing().at(-1), 'the page still feeds the encoder while the places drain').toBe(true);
    expect(program.destroy).not.toHaveBeenCalled();
    worker.exit();
    expect(stream.status().live.state).toBe('off');
    expect(capturing().at(-1), 'told it no longer captures for the stream').toBe(false);
    expect(program.destroy, 'nothing needs the page once its worker is gone').toHaveBeenCalledOnce();
    stream.close();
  });

  it('a worker that never says drained: Main lets the places go at DRAIN_MS and a second past End, not a millisecond before, and YouTube’s end then goes ahead', async () => {
    // Main's own backstop (end()): the worker's DRAIN_MS and a second. Its margin is not exported: pinned here, once.
    const MARGIN_MS = 1000;
    const BACKSTOP_MS = DRAIN_MS + MARGIN_MS;
    const { stream, worker, events } = await onAir();
    vi.useFakeTimers();
    try {
      const streamEnded = vi.fn<(profileId: string) => void>();
      const warn = vi.fn<(line: string) => void>();
      // End as Main's handler makes it (index.ts): YouTube's end waits on drained(), with no bound of its own.
      expect(
        endStream({
          end: () => stream.end(),
          profileInUse: () => profile.id,
          streamEnded,
          drained: () => stream.drained(),
          warn,
        }),
      ).toMatchObject({ ok: true });
      await vi.advanceTimersByTimeAsync(BACKSTOP_MS - 1);
      expect(stream.status().live.state, 'still ending a millisecond before the backstop').toBe('ending');
      expect(worker.told(), 'the worker is kept while its places may still drain').not.toContain('stop');
      expect(streamEnded, 'YouTube’s end waits for the drain').not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(stream.status().live.state, 'let go at the backstop, the worker never having said drained').toBe(
        'off',
      );
      expect(worker.told().at(-1), 'the worker stopped: nothing else wants it').toBe('stop');
      expect(
        streamEnded,
        'YouTube’s end of the broadcast goes ahead at the backstop, never waiting on for ever',
      ).toHaveBeenCalledExactlyOnceWith(profile.id);
      expect(warn).not.toHaveBeenCalled();
      expect(events()).toEqual([
        { kind: 'stream.started', data: { places: 1 } },
        { kind: 'stream.ended', data: {} },
      ]);
    } finally {
      stream.close();
      vi.useRealTimers();
    }
  });
});

/*
 * The owner's ruling of 10 Dec 2026: End stream on a slow computer waits up to 30 s for the recording to finish
 * draining ('ending', "Finishing the recording…" in the Stream panel), with a way to stop waiting.
 */
describe('Stop waiting while End lets the places finish (the owner, 10 Dec 2026)', () => {
  const stopWaiting = (stream: StreamService) =>
    (stream as unknown as { stopWaiting: () => StreamResult }).stopWaiting();

  it('RED: the worker is told to stop waiting, the stream is off at once, the worker and the stream’s page go, Events out says the stream ended once, and YouTube’s end goes ahead', async () => {
    const { stream, worker, program, events } = await onAir();
    const streamEnded = vi.fn<(profileId: string) => void>();
    endStream({
      end: () => stream.end(),
      profileInUse: () => profile.id,
      streamEnded,
      drained: () => stream.drained(),
      warn: () => undefined,
    });
    expect(stream.status().live.state).toBe('ending');
    expect(stopWaiting(stream)).toMatchObject({ ok: true });
    expect(worker.told().slice(-2), 'told to cut its drain, then stopped: nothing else wants it').toEqual([
      'stopWaiting',
      'stop',
    ]);
    expect(stream.status().live.state).toBe('off');
    expect(program.destroy).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      expect(streamEnded).toHaveBeenCalledExactlyOnceWith(profile.id);
    });
    // The worker's late drained answer changes nothing.
    worker.says({ type: 'drained', id: worker.endId() ?? -1 });
    expect(events()).toEqual([
      { kind: 'stream.started', data: { places: 1 } },
      { kind: 'stream.ended', data: {} },
    ]);
    stream.close();
  });

  it('RED: with nothing ending (its drain over just before), there is nothing to stop waiting for: nothing changes', async () => {
    const { stream, worker } = await onAir();
    expect(stopWaiting(stream)).toMatchObject({ ok: true });
    expect(worker.told()).not.toContain('stopWaiting');
    expect(stream.status().live.state).toBe('live');
    stream.close();
  });
});

it('sends End before optional completion metadata, and a metadata failure cannot block it', async () => {
  const { stream, worker } = await onAir({
    completionWatchUrl: () => {
      expect(worker.told()).toContain('endLive');
      throw new Error('Optional metadata unavailable');
    },
  });
  expect(stream.end()).toMatchObject({ ok: true });
  expect(stream.status().live.state).toBe('ending');
  worker.says({ type: 'drained', id: worker.endId() ?? -1 });
  expect(stream.status().live.state).toBe('off');
  stream.close();
});
