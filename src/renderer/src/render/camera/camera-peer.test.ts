import { describe, expect, it, vi } from 'vitest';
import { CAMERA_ICE_MAX, type CameraSignal } from '../../../../shared/phones/wireless-camera';
import { CameraMediaPeer, type CameraPeerDeps, type CameraRtcPeer } from './camera-peer';

const SESSION = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const wire = (signal: unknown) => JSON.stringify(signal);
const offer = { type: 'offer', sessionId: SESSION, sdp: 'placeholder offer' } as const;
const answer = { type: 'answer', sessionId: SESSION, sdp: 'placeholder answer' } as const;
const ice = {
  type: 'ice',
  sessionId: SESSION,
  candidate: { candidate: 'placeholder candidate', sdpMid: '0', sdpMLineIndex: 0 },
} as const;
class Track extends EventTarget {
  readonly kind: string;
  readyState = 'live';
  muted = true;
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });
  constructor(kind = 'video') {
    super();
    this.kind = kind;
  }
  media(): MediaStreamTrack {
    return this as unknown as MediaStreamTrack;
  }
}
const stream = (track: MediaStreamTrack): MediaStream =>
  ({
    getTracks: () => [track],
    getVideoTracks: () => (track.kind === 'video' ? [track] : []),
    getAudioTracks: () => (track.kind === 'audio' ? [track] : []),
  }) as unknown as MediaStream;
function rtc() {
  const peer = {
    connectionState: 'new' as RTCPeerConnectionState,
    localDescription: null as RTCSessionDescriptionInit | null,
    onicecandidate: null as CameraRtcPeer['onicecandidate'],
    ontrack: null as CameraRtcPeer['ontrack'],
    onconnectionstatechange: null as CameraRtcPeer['onconnectionstatechange'],
    addTransceiver: vi.fn(),
    addTrack: vi.fn(),
    createOffer: vi.fn(() =>
      Promise.resolve({ type: 'offer', sdp: 'placeholder offer' } as RTCSessionDescriptionInit),
    ),
    createAnswer: vi.fn(() =>
      Promise.resolve({ type: 'answer', sdp: 'placeholder answer' } as RTCSessionDescriptionInit),
    ),
    setLocalDescription: vi.fn((description: RTCSessionDescriptionInit) => {
      peer.localDescription = description;
      return Promise.resolve();
    }),
    setRemoteDescription: vi.fn((_description: RTCSessionDescriptionInit) => Promise.resolve()),
    addIceCandidate: vi.fn((_candidate: RTCIceCandidateInit) => Promise.resolve()),
    close: vi.fn(),
  };
  const native = peer as unknown as CameraRtcPeer;
  const deps: CameraPeerDeps = { peer: () => native, stream };
  const state = (connectionState: RTCPeerConnectionState) => {
    peer.connectionState = connectionState;
    peer.onconnectionstatechange?.call(native as RTCPeerConnection, {} as Event);
  };
  const track = (track: Track) => {
    peer.ontrack?.call(native as RTCPeerConnection, { track: track.media() } as RTCTrackEvent);
  };
  const candidate = () => {
    peer.onicecandidate?.call(
      native as RTCPeerConnection,
      {
        candidate: { ...ice.candidate, usernameFragment: null },
      } as RTCPeerConnectionIceEvent,
    );
  };
  return { peer, deps, state, track, candidate };
}
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve: (value: T) => resolve(value) };
}
const transport = () => vi.fn<(signal: CameraSignal) => boolean>(() => true);

describe('WebRTC media session ownership', () => {
  it('a receiver asks only for incoming video and sends its description before synchronously gathered ICE', async () => {
    const native = rtc();
    const send = transport();
    const media = new CameraMediaPeer(SESSION, { role: 'receiver' }, send, vi.fn(), native.deps);
    expect(native.peer.addTransceiver).toHaveBeenCalledExactlyOnceWith('video', { direction: 'recvonly' });
    expect(native.peer.addTrack).not.toHaveBeenCalled();
    native.peer.setLocalDescription.mockImplementation((description) => {
      native.peer.localDescription = description;
      native.candidate();
      return Promise.resolve();
    });
    expect(await media.offer()).toBe(true);
    expect(send.mock.calls.map(([signal]) => signal)).toEqual([offer, ice]);
    expect(await media.offer()).toBe(false);
    expect(native.peer.createOffer).toHaveBeenCalledOnce();
  });

  it('queues early ICE until the one matching answer, and refuses foreign sessions or reversed descriptions', async () => {
    const native = rtc();
    const media = new CameraMediaPeer(SESSION, { role: 'receiver' }, transport(), vi.fn(), native.deps);
    expect(await media.receive(wire({ ...answer, sessionId: OTHER }))).toBe(false);
    expect(await media.receive(wire(offer))).toBe(false);
    expect(await media.receive(wire(ice))).toBe(true);
    expect(native.peer.addIceCandidate).not.toHaveBeenCalled();
    expect(await media.offer()).toBe(true);
    expect(await media.receive(wire(answer))).toBe(true);
    expect(native.peer.setRemoteDescription).toHaveBeenCalledExactlyOnceWith({
      type: 'answer',
      sdp: answer.sdp,
    });
    expect(native.peer.addIceCandidate).toHaveBeenCalledExactlyOnceWith(ice.candidate);
    expect(await media.receive(wire(answer))).toBe(false);
    expect(native.peer.setRemoteDescription).toHaveBeenCalledOnce();
  });

  it('reports a live picture only after connection and unmuted video, retains its stream on loss, and releases on end', () => {
    const native = rtc();
    const changed = vi.fn();
    const media = new CameraMediaPeer(SESSION, { role: 'receiver' }, transport(), changed, native.deps);
    const track = new Track();
    native.track(track);
    const picture = media.snapshot.stream;
    expect(picture?.getVideoTracks()).toEqual([track.media()]);
    expect(picture?.getAudioTracks()).toEqual([]);
    native.state('connected');
    expect(media.snapshot.state).toBe('connecting');
    track.muted = false;
    track.dispatchEvent(new Event('unmute'));
    expect(media.snapshot.state).toBe('live');
    track.muted = true;
    track.dispatchEvent(new Event('mute'));
    expect(media.snapshot).toEqual({ state: 'stopped', stream: picture });
    track.muted = false;
    track.dispatchEvent(new Event('unmute'));
    expect(media.snapshot.state).toBe('live');
    native.state('disconnected');
    expect(media.snapshot).toEqual({ state: 'stopped', stream: picture });
    track.dispatchEvent(new Event('ended'));
    expect(native.peer.close).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(media.snapshot).toEqual({ state: 'stopped', stream: picture });
    media.close();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it('a sender borrows precisely one video track, answers an offer and never stops the shared capture', async () => {
    const native = rtc();
    const send = transport();
    const track = new Track();
    const captured = stream(track.media());
    const media = new CameraMediaPeer(
      SESSION,
      { role: 'sender', stream: captured },
      send,
      vi.fn(),
      native.deps,
    );
    expect(native.peer.addTransceiver).not.toHaveBeenCalled();
    expect(native.peer.addTrack).toHaveBeenCalledExactlyOnceWith(track.media(), captured);
    expect(await media.offer()).toBe(false);
    expect(await media.receive(wire(offer))).toBe(true);
    expect(send).toHaveBeenCalledWith(answer);
    native.state('connected');
    expect(media.snapshot).toEqual({ state: 'live', stream: null });
    media.close();
    expect(track.stop).not.toHaveBeenCalled();
    expect(send).toHaveBeenLastCalledWith({ type: 'stop', sessionId: SESSION });
  });

  it('rejects audio in either direction and a second remote track without retaining it', () => {
    const senderNative = rtc();
    const microphone = new Track('audio');
    expect(
      () =>
        new CameraMediaPeer(
          SESSION,
          { role: 'sender', stream: stream(microphone.media()) },
          transport(),
          vi.fn(),
          senderNative.deps,
        ),
    ).toThrow('video-only');
    expect(senderNative.peer.close).toHaveBeenCalledOnce();
    expect(microphone.stop).not.toHaveBeenCalled();
    const native = rtc();
    const receiver = new CameraMediaPeer(SESSION, { role: 'receiver' }, transport(), vi.fn(), native.deps);
    const video = new Track();
    native.track(video);
    native.track(microphone);
    expect(receiver.snapshot.state).toBe('stopped');
    expect(video.stop).toHaveBeenCalledOnce();
    expect(microphone.stop).toHaveBeenCalledOnce();
    expect(native.peer.close).toHaveBeenCalledOnce();
  });

  it('a stop while a description is pending cannot send it later or revive the media connection', async () => {
    const native = rtc();
    const pending = deferred<RTCSessionDescriptionInit>();
    native.peer.createOffer.mockReturnValue(pending.promise);
    const send = transport();
    const media = new CameraMediaPeer(SESSION, { role: 'receiver' }, send, vi.fn(), native.deps);
    const opening = media.offer();
    await Promise.resolve();
    media.close();
    pending.resolve({ type: 'offer', sdp: 'placeholder late offer' });
    expect(await opening).toBe(false);
    expect(native.peer.setLocalDescription).not.toHaveBeenCalled();
    expect(send.mock.calls.map(([signal]) => signal)).toEqual([{ type: 'stop', sessionId: SESSION }]);
    expect(await media.receive(wire(answer))).toBe(false);
    expect(native.peer.close).toHaveBeenCalledOnce();
  });

  it('bounds gathered and received ICE, and closes failed/full transports without accepting more work', async () => {
    const native = rtc();
    const media = new CameraMediaPeer(SESSION, { role: 'receiver' }, transport(), vi.fn(), native.deps);
    for (let i = 0; i < CAMERA_ICE_MAX; i++) expect(await media.receive(wire(ice))).toBe(true);
    expect(await media.receive(wire(ice))).toBe(false);
    expect(native.peer.close).toHaveBeenCalledOnce();
    expect(await media.offer()).toBe(false);
    const gathered = rtc();
    new CameraMediaPeer(SESSION, { role: 'receiver' }, transport(), vi.fn(), gathered.deps);
    for (let i = 0; i <= CAMERA_ICE_MAX; i++) gathered.candidate();
    expect(gathered.peer.close).toHaveBeenCalledOnce();
    const full = rtc();
    const send = transport().mockReturnValue(false);
    const refused = new CameraMediaPeer(SESSION, { role: 'receiver' }, send, vi.fn(), full.deps);
    expect(await refused.offer()).toBe(false);
    expect(full.peer.close).toHaveBeenCalledOnce();
    expect(await refused.receive(wire(answer))).toBe(false);
  });
});
