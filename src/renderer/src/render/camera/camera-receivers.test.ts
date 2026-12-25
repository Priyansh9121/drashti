import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  WirelessCameraReceiverEvent,
  WirelessCamerasApi,
  WirelessCamerasStatus,
} from '../../../../shared/phones/wireless-camera-api';
import type { CameraSignal } from '../../../../shared/phones/wireless-camera';
import type { CameraPeerView } from './camera-peer';
import { CameraReceivers, type CameraReceiversDeps } from './camera-receivers';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected the generated test value');
  return value;
}

const CAMERA = '00000000-0000-4000-8000-000000000001';
const SECOND = '00000000-0000-4000-8000-000000000002';
const SESSION = '00000000-0000-4000-8000-000000000003';
const ready: WirelessCamerasStatus = {
  configured: true,
  on: true,
  state: 'connected',
  cameras: [
    { id: CAMERA, name: 'Generated phone A', state: 'ready', receivers: 0 },
    { id: SECOND, name: 'Generated phone B', state: 'ready', receivers: 0 },
  ],
};
afterEach(() => vi.useRealTimers());
function fixture() {
  vi.useFakeTimers();
  let change: ((status: WirelessCamerasStatus) => void) | undefined;
  let event: ((event: WirelessCameraReceiverEvent) => void) | undefined;
  const release = vi.fn<WirelessCamerasApi['release']>(() => Promise.resolve(null));
  const attach = vi.fn<WirelessCamerasApi['attach']>(() => Promise.resolve({ ok: true, sessionId: SESSION }));
  const signal = vi.fn<WirelessCamerasApi['signal']>(() => Promise.resolve(true));
  const playing = vi.fn<WirelessCamerasApi['playing']>(() => Promise.resolve(null));
  const unwatch = vi.fn();
  const api = {
    status: vi.fn(() => Promise.resolve(ready)),
    attach,
    release,
    signal,
    playing,
    onChanged: (listener) => {
      change = listener;
      return unwatch;
    },
    onReceiver: (listener) => {
      event = listener;
      return unwatch;
    },
  } satisfies Pick<
    WirelessCamerasApi,
    'status' | 'attach' | 'release' | 'signal' | 'playing' | 'onChanged' | 'onReceiver'
  >;
  const peers: {
    close: ReturnType<typeof vi.fn>;
    changed(view: CameraPeerView): void;
    send(signal: CameraSignal): boolean;
    sessionId: string;
  }[] = [];
  const peer: CameraReceiversDeps['peer'] = (sessionId, send, changed) => {
    const value = { close: vi.fn(), changed, send, sessionId };
    peers.push(value);
    return {
      close: value.close,
      ended: false,
      receive: vi.fn(() => Promise.resolve(true)),
      offer: vi.fn(() =>
        Promise.resolve(send({ type: 'offer', sessionId, sdp: 'Generated pool-test offer' })),
      ),
    };
  };
  const pool = new CameraReceivers({
    api: () => api,
    peer,
    clock: {
      now: () => Date.now(),
      schedule: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    },
  });
  return {
    pool,
    api,
    peers,
    changed: (status: WirelessCamerasStatus) => change?.(status),
    event: (message: WirelessCameraReceiverEvent) => event?.(message),
    unwatch,
  };
}

describe('one app camera receiver shared across pictures on a page', () => {
  it('reports a current initial query failure without opening a peer or acquiring a lease', async () => {
    const f = fixture();
    f.api.status.mockRejectedValueOnce(new Error('Generated current status failure'));
    f.pool.hold(CAMERA);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.pool.snapshot(CAMERA)).toEqual({ stream: null, state: 'stopped', reason: 'ended' });
    expect(f.api.attach).not.toHaveBeenCalled();
    expect(f.peers).toHaveLength(0);
  });
  it('ignores an older initial status rejection after a newer ready/live event', async () => {
    const f = fixture();
    let rejectInitial: (error: Error) => void = () => {
      throw new Error('Expected a pending initial status request');
    };
    f.api.status.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectInitial = reject;
        }),
    );
    f.pool.hold(CAMERA);
    f.changed(ready);
    await vi.advanceTimersByTimeAsync(0);
    const peer = required(f.peers[0]);
    const stream = {} as MediaStream;
    peer.changed({ stream, state: 'live' });
    expect(f.pool.snapshot(CAMERA)).toEqual({ stream, state: 'live', reason: null });
    rejectInitial(new Error('Generated old status request failure'));
    await vi.advanceTimersByTimeAsync(0);
    expect(f.pool.snapshot(CAMERA)).toEqual({ stream, state: 'live', reason: null });
    expect(peer.close).not.toHaveBeenCalled();
    expect(f.api.release).not.toHaveBeenCalled();
    expect(f.api.attach).toHaveBeenCalledTimes(1);
  });
  it('two pictures share one lease; only the last release closes it after the existing grace period', async () => {
    const f = fixture();
    const one = f.pool.hold(CAMERA);
    const two = f.pool.hold(CAMERA);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.attach).toHaveBeenCalledExactlyOnceWith(CAMERA);
    expect(f.peers).toHaveLength(1);
    const stream = {} as MediaStream;
    required(f.peers[0]).changed({ stream, state: 'live' });
    expect(f.pool.snapshot(CAMERA)).toEqual({ stream, state: 'live', reason: null });
    expect(f.api.playing).toHaveBeenLastCalledWith(SESSION, true);
    one();
    await vi.advanceTimersByTimeAsync(2500);
    expect(f.api.release).not.toHaveBeenCalled();
    two();
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.api.release).toHaveBeenCalledExactlyOnceWith(SESSION);
    expect(required(f.peers[0]).close).toHaveBeenCalledOnce();
    expect(f.unwatch).toHaveBeenCalledTimes(2);
  });

  it('releases a late attachment after its last picture disappeared, without creating an RTC peer', async () => {
    const f = fixture();
    let finish: ((result: { ok: true; sessionId: string }) => void) | undefined;
    f.api.attach.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const letGo = f.pool.hold(CAMERA);
    await vi.advanceTimersByTimeAsync(0);
    letGo();
    await vi.advanceTimersByTimeAsync(2000);
    finish?.({ ok: true, sessionId: SESSION });
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.release).toHaveBeenCalledExactlyOnceWith(SESSION);
    expect(f.peers).toHaveLength(0);
  });

  it('preserves the stopped picture, reconnects the same named input, and ignores old session messages', async () => {
    const f = fixture();
    f.pool.hold(CAMERA);
    await vi.advanceTimersByTimeAsync(0);
    const stream = {} as MediaStream;
    required(f.peers[0]).changed({ stream, state: 'live' });
    f.changed({ ...ready, cameras: ready.cameras.map((camera) => ({ ...camera, state: 'disconnected' })) });
    expect(f.pool.snapshot(CAMERA)).toEqual({ stream, state: 'stopped', reason: 'ended' });
    expect(f.api.release).toHaveBeenCalledWith(SESSION);
    const next = '00000000-0000-4000-8000-000000000004';
    f.api.attach.mockResolvedValueOnce({ ok: true, sessionId: next });
    f.changed(ready);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.api.attach).toHaveBeenCalledTimes(2);
    f.event({ type: 'closed', sessionId: SESSION });
    expect(required(f.peers[1]).close).not.toHaveBeenCalled();
    required(f.peers[1]).changed({ stream, state: 'live' });
    expect(f.pool.snapshot(CAMERA).state).toBe('live');
  });

  it('does not ask for any permission, status or receiver on a page without receiver methods', () => {
    const api = vi.fn(() => null);
    const peer = vi.fn();
    const pool = new CameraReceivers({ api, peer, clock: { now: () => 0, schedule: () => () => undefined } });
    expect(pool.snapshot(null).state).toBe('absent');
    expect(api).not.toHaveBeenCalled();
    pool.hold(CAMERA);
    expect(pool.snapshot(CAMERA).state).toBe('absent');
    expect(peer).not.toHaveBeenCalled();
  });

  it('prunes a closed session from the paced control queue while another valid receiver keeps sending', async () => {
    const f = fixture();
    const otherSession = '00000000-0000-4000-8000-000000000005';
    f.api.attach
      .mockResolvedValueOnce({ ok: true, sessionId: SESSION })
      .mockResolvedValueOnce({ ok: true, sessionId: otherSession });
    f.pool.hold(CAMERA);
    f.pool.hold(SECOND);
    await vi.advanceTimersByTimeAsync(0);
    const ice = (sessionId: string): CameraSignal => ({
      type: 'ice',
      sessionId,
      candidate: { candidate: 'Generated candidate', sdpMid: '0', sdpMLineIndex: 0 },
    });
    for (let index = 0; index < 64; index++) {
      required(f.peers[0]).send(ice(SESSION));
      required(f.peers[1]).send(ice(otherSession));
    }
    const sentBefore = f.api.signal.mock.calls.length;
    f.changed({
      ...ready,
      cameras: ready.cameras.map((camera) =>
        camera.id === CAMERA ? { ...camera, state: 'disconnected' } : camera,
      ),
    });
    await vi.advanceTimersByTimeAsync(4000);
    const after = f.api.signal.mock.calls
      .slice(sentBefore)
      .map(([id, wire]) => ({ id, message: JSON.parse(wire) as CameraSignal }));
    expect(after.some(({ id, message }) => id === SESSION && message.type === 'ice')).toBe(false);
    expect(
      after.filter(({ id, message }) => id === otherSession && message.type === 'ice').length,
    ).toBeGreaterThan(0);
    expect(required(f.peers[1]).close).not.toHaveBeenCalled();
  });
});
