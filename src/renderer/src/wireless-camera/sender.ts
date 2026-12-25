import {
  cameraCaptureOptionsSchema,
  CAMERA_RECEIVERS_MAX,
  readCameraSignal,
  type CameraCaptureOptions,
  type CameraPhoneMessage,
} from '../../../shared/phones/wireless-camera';
import { CameraMediaPeer, type CameraPeerDeps } from '../render/camera/camera-peer';
import { WirelessCameraCapture } from './capture';

export interface CameraSenderView {
  stream: MediaStream | null;
  state: 'off' | 'starting' | 'ready' | 'live';
  receivers: number;
}
interface Capture {
  start(options: CameraCaptureOptions): Promise<MediaStream>;
  stop(): void;
}
interface PeerEntry {
  peer: CameraMediaPeer;
  live: boolean;
}

/** The phone captures once, only from Start. Each authenticated receiver borrows that one video-only track. */
export class WirelessCameraSender {
  private readonly peers = new Map<string, PeerEntry>();
  private generation = 0;
  private view: CameraSenderView = { stream: null, state: 'off', receivers: 0 };
  private removeEnded: (() => void) | null = null;

  constructor(
    private readonly send: (message: CameraPhoneMessage) => boolean,
    private readonly changed: (view: CameraSenderView) => void,
    private readonly capture: Capture = new WirelessCameraCapture(),
    private readonly peerDeps?: CameraPeerDeps,
  ) {}

  get snapshot(): CameraSenderView {
    return this.view;
  }

  async start(raw: CameraCaptureOptions = {}): Promise<MediaStream> {
    // Invalid new settings leave the current stream alone, as capture.start itself promises.
    const options = cameraCaptureOptionsSchema.parse(raw);
    this.stop();
    const generation = this.generation;
    this.set({ stream: null, state: 'starting', receivers: 0 });
    let stream: MediaStream;
    try {
      stream = await this.capture.start(options);
    } catch (error) {
      if (generation === this.generation) this.set({ stream: null, state: 'off', receivers: 0 });
      throw error;
    }
    if (generation !== this.generation) throw new Error('This camera connection was replaced.');
    const track = stream.getVideoTracks()[0];
    if (!track) {
      this.stop();
      throw new Error('The camera did not provide a picture.');
    }
    const ended = () => {
      if (this.view.stream === stream) this.stop();
    };
    track.addEventListener('ended', ended);
    this.removeEnded = () => track.removeEventListener('ended', ended);
    this.set({ stream, state: 'ready', receivers: 0 });
    if (!this.emit({ type: 'ready', ready: true })) {
      this.stop();
      throw new Error('The camera connection stopped. Reconnect before starting the camera.');
    }
    return stream;
  }

  /** A resumed authenticated socket gets current permission state; it cannot itself start capture. */
  reconnected(): boolean {
    return this.emit({ type: 'ready', ready: this.view.stream !== null });
  }

  async receive(wire: string): Promise<boolean> {
    const signal = readCameraSignal(wire);
    if (!signal || signal.type === 'answer') return false;
    let entry = this.peers.get(signal.sessionId);
    if (!entry && signal.type !== 'offer') return true; // A late ICE/Stop for a closed session has no authority.
    if (!entry) {
      const stream = this.view.stream;
      if (!stream || this.peers.size >= CAMERA_RECEIVERS_MAX) {
        this.emit({ type: 'stop', sessionId: signal.sessionId });
        return true;
      }
      const generation = this.generation;
      let peer: CameraMediaPeer | null = null;
      try {
        peer = new CameraMediaPeer(
          signal.sessionId,
          { role: 'sender', stream },
          (message) => generation === this.generation && this.emit(message),
          (view) => {
            const current = this.peers.get(signal.sessionId);
            if (current?.peer !== peer || generation !== this.generation) return;
            current.live = view.state === 'live';
            if (peer.ended) this.peers.delete(signal.sessionId);
            this.publish();
          },
          this.peerDeps,
        );
      } catch {
        this.emit({ type: 'stop', sessionId: signal.sessionId });
        return false;
      }
      entry = { peer, live: false };
      this.peers.set(signal.sessionId, entry);
      this.publish();
    }
    const accepted = await entry.peer.receive(wire);
    if (!accepted) entry.peer.close();
    return accepted;
  }

  /** Network loss drops all media sessions but keeps this deliberately started local preview for reconnect. */
  connectionLost(): void {
    const all = [...this.peers.values()];
    this.peers.clear();
    for (const entry of all) entry.peer.close();
    this.publish();
  }

  stop(): void {
    this.generation++;
    const all = [...this.peers.values()];
    this.peers.clear();
    for (const entry of all) entry.peer.close();
    this.removeEnded?.();
    this.removeEnded = null;
    this.capture.stop();
    this.emit({ type: 'ready', ready: false });
    this.set({ stream: null, state: 'off', receivers: 0 });
  }

  private emit(message: CameraPhoneMessage): boolean {
    try {
      return this.send(message);
    } catch {
      return false;
    }
  }

  private publish(): void {
    this.set({
      stream: this.view.stream,
      state: this.view.stream
        ? [...this.peers.values()].some((entry) => entry.live)
          ? 'live'
          : 'ready'
        : 'off',
      receivers: this.peers.size,
    });
  }

  private set(view: CameraSenderView): void {
    this.view = view;
    this.changed(view);
  }
}
