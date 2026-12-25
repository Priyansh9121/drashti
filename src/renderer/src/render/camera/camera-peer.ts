import {
  acceptsCameraSignal,
  CAMERA_ICE_MAX,
  readCameraSignal,
  type CameraSignal,
} from '../../../../shared/phones/wireless-camera';

export interface CameraPeerView {
  state: 'connecting' | 'live' | 'stopped';
  /** Only the receiver owns this stream. A sender borrows the phone's one capture without stopping it. */
  stream: MediaStream | null;
}
export type CameraRtcPeer = Pick<
  RTCPeerConnection,
  | 'connectionState'
  | 'localDescription'
  | 'onicecandidate'
  | 'ontrack'
  | 'onconnectionstatechange'
  | 'addTransceiver'
  | 'addTrack'
  | 'createOffer'
  | 'createAnswer'
  | 'setLocalDescription'
  | 'setRemoteDescription'
  | 'addIceCandidate'
  | 'close'
>;
export interface CameraPeerDeps {
  peer(): CameraRtcPeer;
  stream(track: MediaStreamTrack): MediaStream;
}
const browser: CameraPeerDeps = {
  // Direct LAN media only. No third party receives addresses, credentials or media through a STUN/TURN service.
  peer: () => new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' }),
  stream: (track) => new MediaStream([track]),
};
type CameraPeerOptions = { role: 'receiver' } | { role: 'sender'; stream: MediaStream };

/**
 * One video-only media session. Admission and routing belong to Main's authenticated signaling hub. This class
 * never requests a camera, changes the show, retries a failed session or accepts a different session's answer.
 */
export class CameraMediaPeer {
  private readonly peer: CameraRtcPeer;
  private readonly role: 'receiver' | 'sender';
  private closed = false;
  private offered = false;
  private described = false;
  private localSent = false;
  private localCount = 0;
  private remoteCount = 0;
  private readonly localIce: CameraSignal[] = [];
  private readonly remoteIce: RTCIceCandidateInit[] = [];
  private work: Promise<boolean> = Promise.resolve(true);
  private view: CameraPeerView = { state: 'connecting', stream: null };
  private remoteTrack: MediaStreamTrack | null = null;
  private seenLive = false;
  private removeTrackListeners: (() => void) | null = null;

  constructor(
    private readonly sessionId: string,
    options: CameraPeerOptions,
    private readonly send: (signal: CameraSignal) => boolean,
    private readonly changed: (view: CameraPeerView) => void,
    deps: CameraPeerDeps = browser,
  ) {
    if (!readCameraSignal(JSON.stringify({ type: 'stop', sessionId })))
      throw new Error('A camera connection could not be opened.');
    this.role = options.role;
    this.peer = deps.peer();
    this.peer.onicecandidate = (event) => {
      if (this.closed || !event.candidate) return;
      if (++this.localCount > CAMERA_ICE_MAX) {
        this.finish(true);
        return;
      }
      const candidate = event.candidate;
      const signal: CameraSignal = {
        type: 'ice',
        sessionId,
        candidate: {
          candidate: candidate.candidate,
          sdpMid: candidate.sdpMid,
          sdpMLineIndex: candidate.sdpMLineIndex,
          ...(candidate.usernameFragment === null ? {} : { usernameFragment: candidate.usernameFragment }),
        },
      };
      if (this.localSent) this.emit(signal);
      else this.localIce.push(signal);
    };
    this.peer.ontrack = (event) => {
      if (this.closed) {
        event.track.stop();
        return;
      }
      if (this.role !== 'receiver' || event.track.kind !== 'video' || this.remoteTrack) {
        event.track.stop();
        this.finish(true);
        return;
      }
      const track = event.track;
      this.remoteTrack = track;
      this.view = { state: 'connecting', stream: deps.stream(track) };
      const state = () => this.mediaState();
      const ended = () => this.finish(true);
      track.addEventListener('mute', state);
      track.addEventListener('unmute', state);
      track.addEventListener('ended', ended);
      this.removeTrackListeners = () => {
        track.removeEventListener('mute', state);
        track.removeEventListener('unmute', state);
        track.removeEventListener('ended', ended);
      };
      this.mediaState();
    };
    this.peer.onconnectionstatechange = () => {
      if (this.closed) return;
      if (this.peer.connectionState === 'failed' || this.peer.connectionState === 'closed') this.finish(true);
      else this.mediaState();
    };
    try {
      if (options.role === 'receiver') this.peer.addTransceiver('video', { direction: 'recvonly' });
      else {
        const tracks = options.stream.getVideoTracks();
        if (
          tracks.length !== 1 ||
          options.stream.getAudioTracks().length !== 0 ||
          tracks[0]?.readyState !== 'live'
        )
          throw new Error('The camera did not provide a video-only picture.');
        this.peer.addTrack(tracks[0], options.stream);
      }
    } catch (error) {
      this.finish(false);
      throw error;
    }
  }

  get snapshot(): CameraPeerView {
    return this.view;
  }

  get ended(): boolean {
    return this.closed;
  }

  private active(): boolean {
    return !this.closed;
  }

  /** Only a receiver creates the offer. Duplicate or late calls cannot renegotiate a replaced media session. */
  offer(): Promise<boolean> {
    if (this.closed || this.role !== 'receiver' || this.offered) return Promise.resolve(false);
    this.offered = true;
    return this.enqueue(async () => {
      const description = await this.peer.createOffer();
      if (!this.active()) return false;
      await this.peer.setLocalDescription(description);
      if (!this.active()) return false;
      return this.description('offer');
    });
  }

  receive(wire: string): Promise<boolean> {
    const signal = readCameraSignal(wire);
    if (
      this.closed ||
      !signal ||
      !acceptsCameraSignal(signal, this.sessionId, this.role === 'receiver' ? 'phone' : 'receiver')
    )
      return Promise.resolve(false);
    if (signal.type === 'stop') {
      this.finish(false);
      return Promise.resolve(true);
    }
    if (signal.type === 'ice' && ++this.remoteCount > CAMERA_ICE_MAX) {
      this.finish(true);
      return Promise.resolve(false);
    }
    return this.enqueue(async () => {
      if (signal.type === 'ice') {
        if (this.described) await this.peer.addIceCandidate(signal.candidate);
        else this.remoteIce.push(signal.candidate);
        return !this.closed;
      }
      if (this.described || (signal.type === 'answer' && !this.localSent)) return false;
      if (signal.type === 'offer') this.offered = true;
      await this.peer.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
      if (!this.active()) return false;
      this.described = true;
      for (const candidate of this.remoteIce.splice(0)) {
        await this.peer.addIceCandidate(candidate);
        if (!this.active()) return false;
      }
      if (this.role === 'sender') {
        const answer = await this.peer.createAnswer();
        if (!this.active()) return false;
        await this.peer.setLocalDescription(answer);
        if (!this.active()) return false;
        return this.description('answer');
      }
      return true;
    });
  }

  close(): void {
    this.finish(true);
  }

  private enqueue(run: () => Promise<boolean>): Promise<boolean> {
    const work = this.work.then(async () => {
      if (this.closed) return false;
      try {
        return await run();
      } catch {
        this.finish(true);
        return false;
      }
    });
    this.work = work;
    return work;
  }

  private description(type: 'offer' | 'answer'): boolean {
    const sdp = this.peer.localDescription?.sdp;
    if (!sdp || !this.emit({ type, sessionId: this.sessionId, sdp })) return false;
    this.localSent = true;
    for (const signal of this.localIce.splice(0)) if (!this.emit(signal)) return false;
    return true;
  }

  private emit(signal: CameraSignal): boolean {
    if (this.closed) return false;
    try {
      if (readCameraSignal(JSON.stringify(signal)) && this.send(signal)) return true;
    } catch {
      // A failed or full signaling connection cannot retain a media session.
    }
    this.finish(false);
    return false;
  }

  private mediaState(): void {
    if (this.closed) return;
    const connected = this.peer.connectionState === 'connected';
    const live =
      connected &&
      (this.role === 'sender' || (this.remoteTrack?.readyState === 'live' && !this.remoteTrack.muted));
    if (live) this.seenLive = true;
    const state = live
      ? 'live'
      : this.seenLive || this.peer.connectionState === 'disconnected'
        ? 'stopped'
        : 'connecting';
    this.view = { ...this.view, state };
    this.changed(this.view);
  }

  private finish(tellPeer: boolean): void {
    if (this.closed) return;
    this.closed = true;
    this.peer.onicecandidate = null;
    this.peer.ontrack = null;
    this.peer.onconnectionstatechange = null;
    this.removeTrackListeners?.();
    this.removeTrackListeners = null;
    this.localIce.length = 0;
    this.remoteIce.length = 0;
    this.peer.close();
    this.remoteTrack?.stop();
    this.view = { ...this.view, state: 'stopped' };
    if (tellPeer) {
      try {
        this.send({ type: 'stop', sessionId: this.sessionId });
      } catch {
        // Closing does not depend on a transport being able to report the stop.
      }
    }
    this.changed(this.view);
  }
}
