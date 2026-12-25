import type {
  WirelessCameraReceiverEvent,
  WirelessCamerasApi,
  WirelessCamerasStatus,
} from '../../../../shared/phones/wireless-camera-api';
import {
  cameraIdSchema,
  readCameraSignal,
  type CameraSignal,
} from '../../../../shared/phones/wireless-camera';
import { CameraMediaPeer, type CameraPeerView } from './camera-peer';
import { CameraSignalQueue, type CameraQueueClock } from './camera-signal-queue';
import type { InputCapture } from '../video/video-input';
import { cameraControlClock } from '../../../../shared/phones/camera-control-clock';

type Peer = Pick<CameraMediaPeer, 'offer' | 'receive' | 'close' | 'ended'>;
export type CameraReceiverApi = Pick<
  WirelessCamerasApi,
  'status' | 'attach' | 'release' | 'signal' | 'playing' | 'onChanged' | 'onReceiver'
>;
export interface CameraReceiversDeps {
  api(): CameraReceiverApi | null;
  peer(
    sessionId: string,
    send: (signal: CameraSignal) => boolean,
    changed: (view: CameraPeerView) => void,
  ): Peer;
  clock: CameraQueueClock;
}
const OPENING: InputCapture = { stream: null, state: 'opening', reason: null };
const ABSENT: InputCapture = { stream: null, state: 'absent', reason: null };
interface Entry {
  id: string;
  users: number;
  generation: number;
  view: InputCapture;
  ready: boolean;
  pending: boolean;
  sessionId: string | null;
  peer: Peer | null;
  playing: boolean | null;
  retry: (() => void) | null;
  release: (() => void) | null;
}

/** One receiver per camera per page, shared by LIVE, previews, PiP and Stage's actual output; never a local camera. */
export class CameraReceivers {
  private readonly entries = new Map<string, Entry>();
  private readonly sessions = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private api: CameraReceiverApi | null = null;
  private queue: CameraSignalQueue | null = null;
  private unwatch: (() => void) | null = null;
  private status: WirelessCamerasStatus | null = null;
  private revision = 0;
  private inFlight = 0;
  constructor(private readonly deps: CameraReceiversDeps) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot(id: string | null): InputCapture {
    return id === null ? ABSENT : (this.entries.get(id)?.view ?? OPENING);
  }

  hold(id: string): () => void {
    if (!cameraIdSchema.safeParse(id).success) return () => undefined;
    let entry = this.entries.get(id);
    if (!entry) {
      entry = {
        id,
        users: 0,
        generation: 0,
        view: OPENING,
        ready: false,
        pending: false,
        sessionId: null,
        peer: null,
        playing: null,
        retry: null,
        release: null,
      };
      this.entries.set(id, entry);
    }
    const held = entry;
    held.users++;
    held.release?.();
    held.release = null;
    this.watch();
    this.follow(held);
    return () => {
      if (--held.users > 0) return;
      held.release = this.deps.clock.schedule(2000, () => {
        if (!this.current(held) || held.users > 0) return;
        this.close(held);
        this.entries.delete(id);
        if (this.entries.size === 0) this.unwatch?.();
        this.changed();
      });
    };
  }

  private current(entry: Entry): boolean {
    return this.entries.get(entry.id) === entry;
  }
  private available(entry: Entry): boolean {
    return entry.ready;
  }
  private changed(): void {
    for (const listener of this.listeners) listener();
  }
  private set(entry: Entry, view: InputCapture): void {
    entry.view = view;
    this.changed();
  }

  private watch(): void {
    if (this.unwatch) return;
    const api = this.deps.api();
    if (!api) {
      for (const entry of this.entries.values()) this.set(entry, ABSENT);
      return;
    }
    this.api = api;
    let active = true;
    const revision = this.revision;
    const status = api.onChanged((view) => {
      if (active) {
        this.revision++;
        this.accept(view);
      }
    });
    const receiver = api.onReceiver((event) => {
      if (active) this.receive(event);
    });
    this.unwatch = () => {
      active = false;
      status();
      receiver();
      this.queue?.close();
      this.queue = null;
      this.unwatch = null;
      this.api = null;
      this.status = null;
      this.revision++;
    };
    void api
      .status()
      .then((view) => {
        if (active && this.revision === revision) this.accept(view);
      })
      .catch(() => {
        if (active && this.revision === revision)
          this.accept({ configured: false, on: false, state: 'off', cameras: [] });
      });
  }

  private accept(status: WirelessCamerasStatus): void {
    this.status = status;
    for (const entry of this.entries.values()) this.follow(entry);
  }

  private follow(entry: Entry): void {
    if (!this.current(entry)) return;
    if (!this.api) {
      this.set(entry, ABSENT);
      return;
    }
    if (!this.status) return;
    const camera = this.status.cameras.find((camera) => camera.id === entry.id);
    entry.ready = this.status.on && (camera?.state === 'ready' || camera?.state === 'streaming');
    if (!entry.ready) {
      this.close(entry);
      this.set(entry, { ...entry.view, state: 'stopped', reason: 'ended' });
    } else if (!entry.peer && !entry.pending && !entry.retry) void this.open(entry);
  }

  private async open(entry: Entry): Promise<void> {
    const api = this.api;
    if (!api || !entry.ready || !this.current(entry) || entry.pending || entry.peer) return;
    entry.pending = true;
    const issued = ++entry.generation;
    let sessionId: string | null = null;
    try {
      const result = await api.attach(entry.id);
      if (result.ok && cameraIdSchema.safeParse(result.sessionId).success) sessionId = result.sessionId;
      if (!this.current(entry) || entry.generation !== issued || !this.available(entry) || this.api !== api) {
        if (sessionId) void api.release(sessionId).catch(() => undefined);
        return;
      }
      if (!sessionId) {
        this.retry(entry);
        return;
      }
      entry.sessionId = sessionId;
      this.sessions.set(sessionId, entry);
      const bound = sessionId;
      const peer = this.deps.peer(
        bound,
        (signal) => this.current(entry) && entry.sessionId === bound && this.control(signal),
        (view) => {
          if (!this.current(entry) || entry.sessionId !== bound) return;
          this.set(entry, {
            stream: view.stream ?? entry.view.stream,
            state: view.state === 'connecting' ? 'opening' : view.state,
            reason: view.state === 'stopped' ? 'ended' : null,
          });
          const playing = view.state === 'live';
          if (playing !== entry.playing) {
            entry.playing = playing;
            void api.playing(bound, playing).catch(() => undefined);
          }
          if (entry.peer?.ended) {
            this.close(entry);
            this.retry(entry);
          }
        },
      );
      entry.peer = peer;
      if (!(await peer.offer()) && this.current(entry) && entry.sessionId === bound) {
        this.close(entry);
        this.retry(entry);
      }
    } catch {
      if (this.current(entry) && entry.generation === issued) {
        this.close(entry);
        this.retry(entry);
      } else if (sessionId) void api.release(sessionId).catch(() => undefined);
    } finally {
      if (entry.generation === issued) entry.pending = false;
    }
  }

  private retry(entry: Entry): void {
    if (!this.current(entry)) return;
    this.set(entry, { ...entry.view, state: 'stopped', reason: 'ended' });
    if (!entry.ready || entry.retry) return;
    entry.retry = this.deps.clock.schedule(3000, () => {
      entry.retry = null;
      if (this.current(entry) && entry.ready) void this.open(entry);
    });
  }

  private control(signal: CameraSignal): boolean {
    this.queue ??= new CameraSignalQueue(
      (message) => {
        if (message.type === 'ready') return false;
        const entry = this.sessions.get(message.sessionId);
        const api = this.api;
        if (!entry || !api) return true; // Obsolete queued work owns no route.
        if (this.inFlight >= 64) return false;
        this.inFlight++;
        void api
          .signal(message.sessionId, JSON.stringify(message))
          .then((accepted) => {
            if (!accepted && this.current(entry) && entry.sessionId === message.sessionId) {
              this.close(entry);
              this.retry(entry);
            }
          })
          .catch(() => {
            if (this.current(entry) && entry.sessionId === message.sessionId) {
              this.close(entry);
              this.retry(entry);
            }
          })
          .finally(() => {
            this.inFlight--;
          });
        return true;
      },
      () => {
        this.queue = null;
        for (const entry of this.entries.values()) {
          this.close(entry);
          this.retry(entry);
        }
      },
      this.deps.clock,
    );
    return this.queue.enqueue(signal);
  }

  private receive(event: WirelessCameraReceiverEvent): void {
    const entry = this.sessions.get(event.sessionId);
    if (!entry || !this.current(entry)) return;
    if (event.type === 'closed') {
      this.close(entry);
      this.retry(entry);
      return;
    }
    const checked = readCameraSignal(JSON.stringify(event.signal));
    if (checked?.sessionId !== event.sessionId) return;
    void entry.peer?.receive(JSON.stringify(checked)).then((accepted) => {
      if (!accepted && entry.sessionId === event.sessionId) {
        this.close(entry);
        this.retry(entry);
      }
    });
  }

  private close(entry: Entry): void {
    entry.generation++;
    entry.pending = false;
    entry.retry?.();
    entry.retry = null;
    const sessionId = entry.sessionId;
    const peer = entry.peer;
    if (sessionId) this.queue?.enqueue({ type: 'stop', sessionId });
    entry.peer = null;
    entry.sessionId = null;
    entry.playing = null;
    if (sessionId) {
      this.sessions.delete(sessionId);
      void this.api?.release(sessionId).catch(() => undefined);
    }
    peer?.close();
  }
}

export function browserCameraReceivers(api: () => CameraReceiverApi | null): CameraReceivers {
  return new CameraReceivers({
    api,
    peer: (sessionId, send, changed) => new CameraMediaPeer(sessionId, { role: 'receiver' }, send, changed),
    clock: cameraControlClock,
  });
}
