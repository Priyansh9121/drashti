import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  CAMERA_ICE_MAX,
  CAMERA_INPUTS_MAX,
  CAMERA_INVITATION_MS,
  CAMERA_RECEIVERS_MAX,
  type CameraServerMessage,
  type CameraSignal,
} from '../../shared/phones/wireless-camera';
import { CameraSignalingHub } from './signaling-hub';

const wire = (value: unknown): string => JSON.stringify(value);
const offer = (sessionId: string): CameraSignal => ({ type: 'offer', sessionId, sdp: 'placeholder offer' });
const answer = (sessionId: string): CameraSignal => ({
  type: 'answer',
  sessionId,
  sdp: 'placeholder answer',
});
const ice = (sessionId: string): CameraSignal => ({
  type: 'ice',
  sessionId,
  candidate: { candidate: 'placeholder candidate', sdpMid: '0', sdpMLineIndex: 0 },
});
function connection() {
  const messages: CameraServerMessage[] = [];
  return {
    messages,
    close: vi.fn(),
    send: vi.fn((message: CameraServerMessage) => {
      messages.push(message);
      return true;
    }),
  };
}
function receiver() {
  return { signal: vi.fn<(message: CameraSignal) => void>(), closed: vi.fn() };
}
function joined(hub: CameraSignalingHub, name = 'Placeholder camera') {
  const invitation = hub.invite(name);
  if (!invitation) throw new Error('Expected an invitation');
  const phone = connection();
  const lease = hub.admit(wire({ type: 'join', invitation: invitation.secret }), phone);
  const paired = phone.messages[0];
  if (!lease || paired?.type !== 'paired' || !paired.credential) throw new Error('Expected admission');
  return { invitation, phone, lease, credential: paired.credential, id: paired.cameraId };
}
const ready = (hub: CameraSignalingHub, name?: string) => {
  const phone = joined(hub, name);
  expect(phone.lease.receive(wire({ type: 'ready', ready: true }))).toBe(true);
  return phone;
};
function attached(hub: CameraSignalingHub, cameraId: string) {
  const client = receiver();
  const lease = hub.attach(cameraId, client);
  if (!lease) throw new Error('Expected a receiver');
  return { client, lease };
}

describe('camera-only authenticated signaling', () => {
  it('ends an invitation when its time has gone by, whatever the computer’s clock is set to meanwhile (alpha.31)', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 5, 17, 9) });
    try {
      const hub = new CameraSignalingHub(vi.fn());
      const late = hub.invite('Placeholder late');
      if (!late) throw new Error('Expected an invitation');
      expect(late.expiresAt).toBe(Date.now() + CAMERA_INVITATION_MS);
      vi.setSystemTime(Date.now() - 3_600_000);
      vi.advanceTimersByTime(CAMERA_INVITATION_MS);
      expect(hub.admit(wire({ type: 'join', invitation: late.secret }), connection())).toBeNull();
      // Main takes one only with its end ahead by its own clock (camera-service.ts).
      const next = hub.invite('Placeholder next');
      if (!next) throw new Error('Expected an invitation');
      expect(next.expiresAt).toBe(Date.now() + CAMERA_INVITATION_MS);
      expect(hub.admit(wire({ type: 'join', invitation: next.secret }), connection())).not.toBeNull();
      // Asleep with the steady clock standing: over by the computer's own.
      const slept = hub.invite('Placeholder slept');
      if (!slept) throw new Error('Expected an invitation');
      vi.setSystemTime(Date.now() + CAMERA_INVITATION_MS);
      expect(hub.admit(wire({ type: 'join', invitation: slept.secret }), connection())).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('requires a fresh one-use invitation, camera permission readiness and bounded unique names', () => {
    let now = 100;
    const hub = new CameraSignalingHub(vi.fn(), () => now);
    const phone = joined(hub);
    expect(hub.attach(phone.id, receiver())).toBeNull();
    expect(hub.view()).toEqual([
      { id: phone.id, name: 'Placeholder camera', state: 'waiting', receivers: 0 },
    ]);
    expect(hub.admit(wire({ type: 'join', invitation: phone.invitation.secret }), connection())).toBeNull();
    expect(hub.invite('PLACEHOLDER CAMERA')).toBeNull();
    expect(hub.invite('')).toBeNull();
    expect(phone.lease.receive(wire({ type: 'ready', ready: true }))).toBe(true);
    expect(hub.attach(phone.id, receiver())).not.toBeNull();
    const expired = hub.invite('Placeholder expired');
    if (!expired) throw new Error('Expected an invitation');
    now += CAMERA_INVITATION_MS;
    expect(hub.admit(wire({ type: 'join', invitation: expired.secret }), connection())).toBeNull();
    for (let i = 2; i < CAMERA_INPUTS_MAX; i++) expect(hub.invite(`Placeholder ${i}`)).not.toBeNull();
    expect(hub.invite('Placeholder excess')).toBeNull();
    const view = wire(hub.view());
    expect(view).not.toContain(phone.invitation.secret);
    expect(view).not.toContain(phone.credential);
    expect(view).not.toContain('sdp');
  });

  it('routes simultaneous cameras by authenticated socket and Main-owned session, never payload identity', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const left = ready(hub, 'Placeholder left');
    const right = ready(hub, 'Placeholder right');
    const first = attached(hub, left.id);
    const second = attached(hub, right.id);
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(true);
    expect(second.lease.signal(wire(offer(second.lease.sessionId)))).toBe(true);
    expect(left.phone.messages.at(-1)).toEqual(offer(first.lease.sessionId));
    expect(right.phone.messages.at(-1)).toEqual(offer(second.lease.sessionId));
    expect(left.lease.receive(wire(answer(second.lease.sessionId)))).toBe(true);
    expect(left.lease.receive(wire({ ...answer(first.lease.sessionId), cameraId: right.id }))).toBe(false);
    expect(first.client.signal).not.toHaveBeenCalled();
    expect(second.client.signal).not.toHaveBeenCalled();
    // Invalid socket messages revoke only that camera, so pair a replacement left and leave right untouched.
    expect(left.phone.close).toHaveBeenCalledOnce();
    expect(right.phone.close).not.toHaveBeenCalled();
    expect(right.lease.receive(wire(answer(second.lease.sessionId)))).toBe(true);
    expect(second.client.signal).toHaveBeenCalledWith(answer(second.lease.sessionId));
    second.lease.playing(true);
    expect(hub.view().find((camera) => camera.id === right.id)?.state).toBe('streaming');
  });

  it('rejects wrong directions, duplicate descriptions, early answers and a forged receiver session', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const phone = ready(hub);
    const first = attached(hub, phone.id);
    expect(phone.lease.receive(wire(answer(first.lease.sessionId)))).toBe(false);
    expect(phone.lease.receive(wire(offer(first.lease.sessionId)))).toBe(false);
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(true);
    expect(phone.lease.receive(wire(answer(first.lease.sessionId)))).toBe(true);
    expect(phone.lease.receive(wire(answer(first.lease.sessionId)))).toBe(false);
    expect(first.client.signal).toHaveBeenCalledOnce();
    const second = attached(hub, phone.id);
    expect(second.lease.signal(wire(offer(randomUUID())))).toBe(false);
    expect(second.client.closed).toHaveBeenCalledOnce();
    expect(first.client.closed).not.toHaveBeenCalled();
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(false);
    expect(first.client.closed).toHaveBeenCalledOnce();
  });

  it('bounds independent receivers and ICE from each side, and releases a rejected receiver immediately', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const phone = ready(hub);
    const first = attached(hub, phone.id);
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(true);
    for (let i = 0; i < CAMERA_ICE_MAX; i++) {
      expect(first.lease.signal(wire(ice(first.lease.sessionId)))).toBe(true);
      expect(phone.lease.receive(wire(ice(first.lease.sessionId)))).toBe(true);
    }
    expect(first.lease.signal(wire(ice(first.lease.sessionId)))).toBe(false);
    expect(first.client.closed).toHaveBeenCalledOnce();
    for (let i = 0; i < CAMERA_RECEIVERS_MAX; i++) expect(hub.attach(phone.id, receiver())).not.toBeNull();
    expect(hub.attach(phone.id, receiver())).toBeNull();
    expect(hub.view()[0]?.receivers).toBe(CAMERA_RECEIVERS_MAX);
  });

  it('resuming replaces every old lease and late old-socket close cannot disconnect the replacement', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const phone = ready(hub);
    const oldReceiver = attached(hub, phone.id);
    expect(oldReceiver.lease.signal(wire(offer(oldReceiver.lease.sessionId)))).toBe(true);
    const replacement = connection();
    const resumed = hub.admit(
      wire({ type: 'resume', cameraId: phone.id, credential: phone.credential }),
      replacement,
    );
    if (!resumed) throw new Error('Expected a resumed camera');
    expect(phone.phone.close).toHaveBeenCalledOnce();
    expect(oldReceiver.client.closed).toHaveBeenCalledOnce();
    expect(phone.lease.receive(wire({ type: 'ready', ready: true }))).toBe(false);
    phone.lease.closed();
    expect(oldReceiver.lease.signal(wire(ice(oldReceiver.lease.sessionId)))).toBe(false);
    expect(replacement.close).not.toHaveBeenCalled();
    expect(resumed.receive(wire({ type: 'ready', ready: true }))).toBe(true);
    expect(hub.view()[0]).toMatchObject({ id: phone.id, state: 'ready', receivers: 0 });
    expect(replacement.messages).toEqual([{ type: 'paired', cameraId: phone.id }]);
  });

  it('late ICE and answers from a closed receiver leave the phone and another live receiver intact', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const phone = ready(hub);
    const first = attached(hub, phone.id);
    const second = attached(hub, phone.id);
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(true);
    expect(second.lease.signal(wire(offer(second.lease.sessionId)))).toBe(true);
    expect(phone.lease.receive(wire(answer(second.lease.sessionId)))).toBe(true);
    second.lease.playing(true);
    first.lease.close();
    expect(first.client.closed).toHaveBeenCalledOnce();
    expect(phone.lease.receive(wire(ice(first.lease.sessionId)))).toBe(true);
    expect(phone.lease.receive(wire(answer(first.lease.sessionId)))).toBe(true);
    expect(phone.phone.close).not.toHaveBeenCalled();
    expect(second.client.closed).not.toHaveBeenCalled();
    expect(phone.lease.receive(wire(ice(second.lease.sessionId)))).toBe(true);
    expect(second.client.signal).toHaveBeenLastCalledWith(ice(second.lease.sessionId));
    expect(hub.view()[0]).toMatchObject({ state: 'streaming', receivers: 1 });
  });

  it('disconnect, reinvite and forget synchronously revoke credentials and late receiver operations', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const phone = ready(hub);
    const first = attached(hub, phone.id);
    hub.disconnect(phone.id);
    expect(
      hub.admit(wire({ type: 'resume', cameraId: phone.id, credential: phone.credential }), connection()),
    ).toBeNull();
    expect(first.lease.signal(wire(offer(first.lease.sessionId)))).toBe(false);
    first.lease.playing(true);
    expect(hub.view()[0]?.state).toBe('disconnected');
    const invitation = hub.reinvite(phone.id);
    if (!invitation) throw new Error('Expected another invitation');
    expect(invitation.secret).not.toBe(phone.invitation.secret);
    expect(hub.rename(phone.id, 'Placeholder renamed')).toBe(true);
    expect(hub.invite('PLACEHOLDER RENAMED')).toBeNull();
    hub.forget(phone.id);
    expect(hub.admit(wire({ type: 'join', invitation: invitation.secret }), connection())).toBeNull();
    expect(hub.view()).toEqual([]);
    expect(first.client.closed).toHaveBeenCalledOnce();
  });

  it('stopping capture revokes all receiver routes, and transport backpressure drops only its camera', () => {
    const hub = new CameraSignalingHub(vi.fn());
    const left = ready(hub, 'Placeholder left');
    const right = ready(hub, 'Placeholder right');
    const first = attached(hub, left.id);
    const second = attached(hub, left.id);
    expect(left.lease.receive(wire({ type: 'ready', ready: false }))).toBe(true);
    expect(first.client.closed).toHaveBeenCalledOnce();
    expect(second.client.closed).toHaveBeenCalledOnce();
    expect(hub.attach(left.id, receiver())).toBeNull();
    expect(left.lease.receive(wire({ type: 'ready', ready: true }))).toBe(true);
    const fresh = attached(hub, left.id);
    left.phone.send.mockReturnValue(false);
    expect(fresh.lease.signal(wire(offer(fresh.lease.sessionId)))).toBe(false);
    expect(fresh.client.closed).toHaveBeenCalledOnce();
    expect(left.phone.close).toHaveBeenCalledOnce();
    expect(right.phone.close).not.toHaveBeenCalled();
    expect(hub.view().find((camera) => camera.id === right.id)?.state).toBe('ready');
    hub.stop();
    expect(hub.view()).toEqual([]);
    expect(right.phone.close).toHaveBeenCalledOnce();
    expect(right.lease.receive(wire({ type: 'ready', ready: true }))).toBe(false);
  });
});
