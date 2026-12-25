import {
  CAMERA_SESSION_PROTOCOL,
  CAMERA_SILENT_MS,
  readCameraPhoneMessage,
  readCameraServerMessage,
  type CameraPhoneMessage,
  type CameraCaptureOptions,
} from '../../../shared/phones/wireless-camera';
import { WirelessCameraSender, type CameraSenderView } from './sender';
import { CameraSignalQueue } from '../render/camera/camera-signal-queue';

export interface CameraResume {
  cameraId: string;
  credential: string;
}
export interface CameraResumeStore {
  read(): CameraResume | null;
  write(resume: CameraResume): void;
  clear(): void;
}
export interface CameraPhoneView {
  connection: 'off' | 'connecting' | 'connected' | 'disconnected' | 'unavailable';
  capture: CameraSenderView;
}
type Socket = Pick<
  WebSocket,
  | 'readyState'
  | 'bufferedAmount'
  | 'protocol'
  | 'onopen'
  | 'onmessage'
  | 'onerror'
  | 'onclose'
  | 'send'
  | 'close'
>;
interface CameraPhoneDeps {
  secure(): boolean;
  visible(): boolean;
  socket(url: string, protocol: string): Socket;
  store: CameraResumeStore;
}
const MAX_BUFFERED = 256 * 1024;
const STORE_KEY = 'drashti.camera-resume';
export const cameraResumeStore: CameraResumeStore = {
  read: () => {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null');
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      const wire = readCameraPhoneMessage(JSON.stringify({ type: 'resume', ...value }));
      return wire?.type === 'resume' ? { cameraId: wire.cameraId, credential: wire.credential } : null;
    } catch {
      return null;
    }
  },
  write: (resume) => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(resume));
    } catch {
      /* Memory-only resume still works. */
    }
  },
  clear: () => {
    try {
      sessionStorage.removeItem(STORE_KEY);
    } catch {
      /* No cached credential remains accessible to this page. */
    }
  },
};
const browser: CameraPhoneDeps = {
  secure: () => globalThis.isSecureContext,
  visible: () => document.visibilityState === 'visible',
  socket: (url, protocol) => new WebSocket(url, protocol),
  store: cameraResumeStore,
};

/** One trusted-origin tab. Pairing never asks for camera permission; only its explicit startCamera call does. */
export class CameraPhoneClient {
  private readonly endpoint: string;
  readonly sender: WirelessCameraSender;
  private socket: Socket | null = null;
  private queue: CameraSignalQueue | null = null;
  private generation = 0;
  private wanted = false;
  private paired = false;
  private invitation: string | null = null;
  private resume: CameraResume | null = null;
  private reconnect: ReturnType<typeof setTimeout> | null = null;
  private silence: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private view: CameraPhoneView;

  constructor(
    origin: string,
    private readonly changed: (view: CameraPhoneView) => void,
    private readonly deps: CameraPhoneDeps = browser,
    makeSender: (
      send: (message: CameraPhoneMessage) => boolean,
      changed: (view: CameraSenderView) => void,
    ) => WirelessCameraSender = (send, changed) => new WirelessCameraSender(send, changed),
  ) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin)
      throw new Error('Open the secure camera link from Drashti.');
    url.protocol = 'wss:';
    url.pathname = '/camera-signal';
    this.endpoint = url.href;
    this.sender = makeSender(
      (message) => this.send(message),
      (capture) => this.set({ ...this.view, capture }),
    );
    this.view = { connection: 'off', capture: this.sender.snapshot };
  }

  get snapshot(): CameraPhoneView {
    return this.view;
  }

  connect(invitation: string | null = null): void {
    this.sender.stop();
    this.closeSocket();
    this.wanted = true;
    this.failures = 0;
    this.invitation = invitation;
    this.resume = invitation === null ? this.deps.store.read() : null;
    if (invitation !== null) {
      const admitted = readCameraPhoneMessage(JSON.stringify({ type: 'join', invitation }));
      if (admitted?.type !== 'join') {
        this.unavailable();
        return;
      }
      this.deps.store.clear();
    }
    if (!this.deps.secure() || (!this.invitation && !this.resume)) {
      this.unavailable();
      return;
    }
    this.open();
  }

  startCamera(options: CameraCaptureOptions = {}): Promise<MediaStream> {
    if (!this.paired || !this.deps.visible())
      return Promise.reject(new Error('Reconnect this page before starting the camera.'));
    return this.sender.start(options);
  }

  stopCamera(): void {
    this.sender.stop();
  }

  /** Hidden/closed pages stop capture immediately; returning to the tab may reconnect, never recapture by itself. */
  hidden(): void {
    this.sender.stop();
    this.closeSocket();
    this.set({ ...this.view, connection: 'disconnected' });
  }

  visible(): void {
    if (this.wanted && this.resume && this.deps.visible()) this.open();
  }

  close(): void {
    this.wanted = false;
    this.sender.stop();
    this.closeSocket();
    this.set({ ...this.view, connection: 'off' });
  }

  private open(): void {
    if (!this.wanted || !this.deps.visible() || this.socket) return;
    const generation = ++this.generation;
    const admission: CameraPhoneMessage | null = this.invitation
      ? { type: 'join', invitation: this.invitation }
      : this.resume
        ? { type: 'resume', ...this.resume }
        : null;
    if (!admission) {
      this.unavailable();
      return;
    }
    this.set({ ...this.view, connection: 'connecting' });
    let socket: Socket;
    try {
      socket = this.deps.socket(this.endpoint, CAMERA_SESSION_PROTOCOL);
    } catch {
      this.unavailable();
      return;
    }
    this.socket = socket;
    this.queue = new CameraSignalQueue(
      (message) => this.sendRaw(message),
      () => this.unavailable(),
    );
    const current = () => this.socket === socket && this.generation === generation && this.wanted;
    const lost = (code: number) => {
      this.queue?.close();
      this.queue = null;
      this.socket = null;
      this.paired = false;
      this.sender.connectionLost();
      if (code === 1008 || !this.resume) {
        this.unavailable();
        return;
      }
      this.set({ ...this.view, connection: 'disconnected' });
      if (!this.deps.visible()) return;
      const delay = [1000, 3000, 8000, 15000][Math.min(this.failures++, 3)] ?? 15000;
      this.reconnect = setTimeout(() => {
        this.reconnect = null;
        this.open();
      }, delay);
    };
    // A Wi-Fi that breaks for long closes nothing by itself: silence is all this page would ever notice of it.
    const heard = () => {
      if (this.silence) clearTimeout(this.silence);
      this.silence = setTimeout(() => {
        if (!current()) return;
        socket.close();
        lost(1006);
      }, CAMERA_SILENT_MS);
    };
    heard();
    socket.onopen = () => {
      if (!current()) return;
      if (socket.protocol !== CAMERA_SESSION_PROTOCOL || !this.sendRaw(admission)) this.unavailable();
    };
    socket.onmessage = (event) => {
      if (!current()) return;
      heard();
      if (typeof event.data !== 'string') {
        this.unavailable();
        return;
      }
      const message = readCameraServerMessage(event.data);
      if (!message) {
        this.unavailable();
        return;
      }
      if (message.type === 'here') return;
      if (message.type === 'paired') {
        if (this.paired || (admission.type === 'resume' && message.cameraId !== admission.cameraId)) {
          this.unavailable();
          return;
        }
        const credential = message.credential ?? this.resume?.credential;
        if (!credential) {
          this.unavailable();
          return;
        }
        this.resume = { cameraId: message.cameraId, credential };
        this.invitation = null;
        this.deps.store.write(this.resume);
        this.paired = true;
        this.failures = 0;
        this.set({ ...this.view, connection: 'connected' });
        if (!this.sender.reconnected()) this.unavailable();
        return;
      }
      if (!this.paired) {
        this.unavailable();
        return;
      }
      void this.sender
        .receive(JSON.stringify(message))
        .then((accepted) => {
          if (current() && !accepted) this.unavailable();
        })
        .catch(() => {
          if (current()) this.unavailable();
        });
    };
    socket.onerror = () => {
      /* close owns the bounded reconnect, including a TLS/network failure. */
    };
    socket.onclose = (event) => {
      if (current()) lost(event.code);
    };
  }

  private send(message: CameraPhoneMessage): boolean {
    return this.paired && (this.queue?.enqueue(message) ?? false);
  }
  private sendRaw(message: CameraPhoneMessage): boolean {
    const socket = this.socket;
    if (socket?.readyState !== 1) return false;
    const wire = JSON.stringify(message);
    if (socket.bufferedAmount + new TextEncoder().encode(wire).byteLength > MAX_BUFFERED) return false;
    try {
      socket.send(wire);
      return true;
    } catch {
      return false;
    }
  }

  private unavailable(): void {
    this.wanted = false;
    this.queue?.close();
    this.queue = null;
    this.sender.stop();
    this.closeSocket();
    this.resume = null;
    this.invitation = null;
    this.deps.store.clear();
    this.set({ ...this.view, connection: 'unavailable' });
  }

  private closeSocket(): void {
    this.generation++;
    this.queue?.close();
    this.queue = null;
    if (this.reconnect) clearTimeout(this.reconnect);
    this.reconnect = null;
    if (this.silence) clearTimeout(this.silence);
    this.silence = null;
    const socket = this.socket;
    this.socket = null;
    this.paired = false;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    socket.close(1000);
  }

  private set(view: CameraPhoneView): void {
    this.view = view;
    this.changed(view);
  }
}
