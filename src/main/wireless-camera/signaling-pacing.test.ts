import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  CAMERA_ICE_MAX,
  CAMERA_RECEIVERS_MAX,
  type CameraPhoneMessage,
} from '../../shared/phones/wireless-camera';
import {
  CameraSignalQueue,
  type CameraQueueClock,
} from '../../renderer/src/render/camera/camera-signal-queue';
import { CameraSignalingHub } from './signaling-hub';

class Clock {
  at = 100;
  readonly pending = new Set<{ at: number; run: () => void }>();
  readonly clock: CameraQueueClock = {
    now: () => this.at,
    schedule: (ms, run) => {
      const task = { at: this.at + ms, run };
      this.pending.add(task);
      return () => {
        this.pending.delete(task);
      };
    },
  };
  advance(ms: number): void {
    const end = this.at + ms;
    for (let i = 0; i < 10_000; i++) {
      const task = [...this.pending].sort((a, b) => a.at - b.at)[0];
      if (!task || task.at > end) {
        this.at = end;
        return;
      }
      this.at = task.at;
      this.pending.delete(task);
      task.run();
    }
    throw new Error('The signaling queue did not make progress.');
  }
}
const ice = (sessionId: string): CameraPhoneMessage => ({
  type: 'ice',
  sessionId,
  candidate: { candidate: 'placeholder candidate', sdpMid: '0', sdpMLineIndex: 0 },
});

describe('simultaneous bounded camera signaling', () => {
  it('delivers every valid answer and maximum ICE burst for eight receivers without tripping the actual phone limiter', () => {
    const clock = new Clock();
    const hub = new CameraSignalingHub(vi.fn(), () => clock.at);
    const invitation = hub.invite('Placeholder phone');
    if (!invitation) throw new Error('Expected an invitation');
    const close = vi.fn();
    const phone = hub.admit(JSON.stringify({ type: 'join', invitation: invitation.secret }), {
      send: () => true,
      close,
    });
    if (!phone) throw new Error('Expected a phone');
    expect(phone.receive(JSON.stringify({ type: 'ready', ready: true }))).toBe(true);
    const receivers = Array.from({ length: CAMERA_RECEIVERS_MAX }, () => {
      const signal = vi.fn();
      const closed = vi.fn();
      const lease = hub.attach(invitation.cameraId, { signal, closed });
      if (!lease) throw new Error('Expected a receiver');
      expect(
        lease.signal(JSON.stringify({ type: 'offer', sessionId: lease.sessionId, sdp: 'placeholder offer' })),
      ).toBe(true);
      return { lease, signal, closed };
    });
    const failed = vi.fn();
    const delivered: CameraPhoneMessage[] = [];
    const queue = new CameraSignalQueue(
      (message) => {
        delivered.push(message);
        return phone.receive(JSON.stringify(message));
      },
      failed,
      clock.clock,
    );
    for (const { lease } of receivers) {
      expect(queue.enqueue({ type: 'answer', sessionId: lease.sessionId, sdp: 'placeholder answer' })).toBe(
        true,
      );
      for (let i = 0; i < CAMERA_ICE_MAX; i++) expect(queue.enqueue(ice(lease.sessionId))).toBe(true);
    }
    expect(delivered.length).toBeLessThan(CAMERA_RECEIVERS_MAX * (CAMERA_ICE_MAX + 1));
    clock.advance(20_000);
    expect(delivered).toHaveLength(CAMERA_RECEIVERS_MAX * (CAMERA_ICE_MAX + 1));
    for (const { lease, signal, closed } of receivers) {
      expect(signal).toHaveBeenCalledTimes(CAMERA_ICE_MAX + 1);
      expect(closed).not.toHaveBeenCalled();
      lease.playing(true);
    }
    expect(failed).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(hub.view()[0]).toMatchObject({ state: 'streaming', receivers: CAMERA_RECEIVERS_MAX });
    expect(clock.pending.size).toBe(0);
  });

  it('Stop prunes that session before queued ICE, while capture Stop discards all obsolete queued work immediately', () => {
    const clock = new Clock();
    const send = vi.fn(() => true);
    const queue = new CameraSignalQueue(send, vi.fn(), clock.clock);
    const first = randomUUID();
    const second = randomUUID();
    for (let i = 0; i < 60; i++) queue.enqueue(ice(first));
    queue.enqueue(ice(second));
    queue.enqueue({ type: 'stop', sessionId: first });
    expect(send).toHaveBeenLastCalledWith({ type: 'stop', sessionId: first });
    const stoppedAt = send.mock.calls.length;
    clock.advance(1000);
    expect(send.mock.calls.slice(stoppedAt)).toEqual([[ice(second)]]);
    for (let i = 0; i < 60; i++) queue.enqueue(ice(second));
    queue.enqueue({ type: 'ready', ready: false });
    const captureStoppedAt = send.mock.calls.length;
    clock.advance(20_000);
    expect(send).toHaveBeenLastCalledWith({ type: 'ready', ready: false });
    expect(send).toHaveBeenCalledTimes(captureStoppedAt);
    expect(clock.pending.size).toBe(0);
  });

  it('rejects credential messages, bounds queue growth and releases a failed transport without later sends', () => {
    const clock = new Clock();
    const send = vi.fn(() => true);
    const failed = vi.fn();
    const queue = new CameraSignalQueue(send, failed, clock.clock);
    expect(queue.enqueue({ type: 'join', invitation: 'placeholder'.padEnd(43, '-') })).toBe(false);
    const sessionId = randomUUID();
    let rejected = false;
    for (let i = 0; i < 1000; i++)
      if (!queue.enqueue(ice(sessionId))) {
        rejected = true;
        break;
      }
    expect(rejected).toBe(true);
    expect(failed).toHaveBeenCalledOnce();
    const before = send.mock.calls.length;
    clock.advance(60_000);
    expect(send).toHaveBeenCalledTimes(before);
    expect(clock.pending.size).toBe(0);
    const full = new CameraSignalQueue(() => false, failed, clock.clock);
    expect(full.enqueue(ice(sessionId))).toBe(false);
    expect(full.enqueue(ice(sessionId))).toBe(false);
    expect(failed).toHaveBeenCalledTimes(2);
  });
});
