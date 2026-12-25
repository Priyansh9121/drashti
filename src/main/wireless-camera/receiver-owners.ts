import { randomUUID } from 'node:crypto';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import type {
  WirelessCameraReceiverEvent,
  WirelessCameraReceiverResult,
  WirelessCamerasStatus,
} from '../../shared/phones/wireless-camera-api';
import {
  CAMERA_SIGNAL_MAX_BYTES,
  cameraIdSchema,
  readCameraSignal,
} from '../../shared/phones/wireless-camera';
import type { WirelessCamerasService } from './camera-service';
import { RateLimiter } from '../network/server/limits';

interface Owner {
  id: string;
  event: IpcMainInvokeEvent;
  sessions: Set<string>;
  cameras: Map<string, string>;
  pendingCameras: Set<string>;
  pending: number;
  generation: number;
  closed: Set<string>;
  invalidate: () => void;
}
export interface CameraOwnersDeps {
  service: Pick<
    WirelessCamerasService,
    | 'status'
    | 'onStatus'
    | 'onReceiver'
    | 'onReset'
    | 'attach'
    | 'signal'
    | 'playing'
    | 'release'
    | 'ownerGone'
  >;
  /** Includes Main's immutable page assignment, main frame, access gate and actual screen/preview distinction. */
  allowed(event: IpcMainInvokeEvent): boolean;
  status(contents: WebContents, status: WirelessCamerasStatus): void;
  receiver(contents: WebContents, event: WirelessCameraReceiverEvent): void;
}
const EMPTY: WirelessCamerasStatus = { configured: false, on: false, state: 'off', cameras: [] };

/** A UUID from a renderer never confers ownership: only this exact Main-owned contents/frame has its leases. */
export class CameraReceiverOwners {
  private readonly owners = new Map<WebContents, Owner>();
  private readonly attachments = new RateLimiter(8, 16);
  private readonly messages = new RateLimiter(64, 128);
  private readonly bytes = new RateLimiter(256 * 1024, 1024 * 1024);
  constructor(private readonly deps: CameraOwnersDeps) {
    deps.service.onStatus((status) => {
      for (const owner of [...this.owners.values()])
        this.send(owner, () => deps.status(owner.event.sender, status));
    });
    deps.service.onReceiver((id, event) => this.event(id, event));
    deps.service.onReset(() => this.clear());
  }

  status(event: IpcMainInvokeEvent): WirelessCamerasStatus {
    return this.ensure(event) ? this.deps.service.status() : { ...EMPTY, cameras: [] };
  }

  /** A Main-owned document capability. Receiver reset keeps it; navigation/process retirement never does. */
  document(event: IpcMainInvokeEvent): () => boolean {
    const owner = this.ensure(event);
    return () => owner !== null && this.active(owner);
  }

  async attach(event: IpcMainInvokeEvent, rawId: unknown): Promise<WirelessCameraReceiverResult> {
    const id = cameraIdSchema.safeParse(rawId);
    const owner = this.ensure(event);
    if (!id.success || !owner) return { ok: false, message: 'This camera picture is not available.' };
    const existing = owner.cameras.get(id.data);
    if (existing) return { ok: true, sessionId: existing };
    if (owner.pending >= 8 || owner.pendingCameras.has(id.data) || !this.attachments.take(owner.id))
      return { ok: false, message: 'This camera picture is not available yet.' };
    owner.pending++;
    owner.pendingCameras.add(id.data);
    const issued = owner.generation;
    try {
      const sessionId = await this.deps.service.attach(
        id.data,
        owner.id,
        () => this.active(owner) && owner.generation === issued,
      );
      if (!sessionId || !cameraIdSchema.safeParse(sessionId).success)
        return { ok: false, message: 'This camera picture is not available yet.' };
      if (!this.active(owner) || owner.generation !== issued || owner.closed.delete(sessionId)) {
        this.deps.service.release(owner.id, sessionId);
        return { ok: false, message: 'This camera connection was replaced.' };
      }
      owner.sessions.add(sessionId);
      owner.cameras.set(id.data, sessionId);
      return { ok: true, sessionId };
    } finally {
      owner.pending--;
      owner.pendingCameras.delete(id.data);
      if (owner.pending === 0) owner.closed.clear();
    }
  }

  signal(event: IpcMainInvokeEvent, rawId: unknown, rawWire: unknown): boolean {
    const owner = this.owning(event, rawId);
    if (
      !owner ||
      typeof rawId !== 'string' ||
      typeof rawWire !== 'string' ||
      rawWire.length > CAMERA_SIGNAL_MAX_BYTES
    )
      return false;
    const bytes = Buffer.byteLength(rawWire);
    if (bytes > CAMERA_SIGNAL_MAX_BYTES || !this.messages.take(owner.id) || !this.bytes.take(owner.id, bytes))
      return false;
    return this.deps.service.signal(owner.id, rawId, rawWire);
  }
  playing(event: IpcMainInvokeEvent, rawId: unknown, rawOn: unknown): void {
    const owner = this.owning(event, rawId);
    if (owner && typeof rawId === 'string' && typeof rawOn === 'boolean' && this.messages.take(owner.id))
      this.deps.service.playing(owner.id, rawId, rawOn);
  }
  release(event: IpcMainInvokeEvent, rawId: unknown): void {
    const owner = this.owning(event, rawId);
    if (!owner || typeof rawId !== 'string') return;
    owner.sessions.delete(rawId);
    for (const [id, sessionId] of owner.cameras) if (sessionId === rawId) owner.cameras.delete(id);
    this.deps.service.release(owner.id, rawId);
  }

  clear(): void {
    for (const owner of [...this.owners.values()]) {
      if (!this.active(owner)) {
        this.remove(owner, false);
        continue;
      }
      owner.generation++;
      for (const sessionId of owner.sessions)
        this.send(owner, () => this.deps.receiver(owner.event.sender, { type: 'closed', sessionId }));
      owner.sessions.clear();
      owner.cameras.clear();
      owner.closed.clear();
      this.deps.service.ownerGone(owner.id);
    }
  }

  private event(id: string, event: WirelessCameraReceiverEvent): void {
    const owner = [...this.owners.values()].find((candidate) => candidate.id === id);
    if (!owner) return;
    if (!this.active(owner)) {
      this.remove(owner, false);
      return;
    }
    if (!owner.sessions.has(event.sessionId)) {
      if (event.type === 'closed' && owner.pending > 0 && owner.closed.size < 64)
        owner.closed.add(event.sessionId);
      return;
    }
    if (event.type === 'closed') {
      owner.sessions.delete(event.sessionId);
      for (const [cameraId, sessionId] of owner.cameras)
        if (sessionId === event.sessionId) owner.cameras.delete(cameraId);
    } else {
      const checked = readCameraSignal(JSON.stringify(event.signal));
      if (checked?.sessionId !== event.sessionId) return;
    }
    this.send(owner, () => this.deps.receiver(owner.event.sender, event));
  }

  private owning(event: IpcMainInvokeEvent, rawId: unknown): Owner | null {
    if (typeof rawId !== 'string') return null;
    const owner = this.owners.get(event.sender);
    if (event.senderFrame !== owner?.event.senderFrame) return null;
    if (!this.active(owner)) {
      this.remove(owner, false);
      return null;
    }
    if (!owner.sessions.has(rawId)) return null;
    return owner;
  }

  private ensure(event: IpcMainInvokeEvent): Owner | null {
    try {
      if (!this.deps.allowed(event)) return null;
    } catch {
      return null;
    }
    const known = this.owners.get(event.sender);
    if (known?.event.senderFrame === event.senderFrame && this.active(known)) return known;
    if (known) this.remove(known, false);
    if (this.owners.size >= 64) return null;
    const owner: Owner = {
      id: randomUUID(),
      event,
      sessions: new Set(),
      cameras: new Map(),
      pendingCameras: new Set(),
      pending: 0,
      generation: 0,
      closed: new Set(),
      invalidate: () => this.remove(owner, false),
    };
    this.owners.set(event.sender, owner);
    // did-navigate is Main-frame navigation. No new document can inherit the old document's media lease.
    event.sender.on('did-navigate', owner.invalidate);
    event.sender.once('destroyed', owner.invalidate);
    event.sender.on('render-process-gone', owner.invalidate);
    return owner;
  }

  private active(owner: Owner): boolean {
    if (this.owners.get(owner.event.sender) !== owner) return false;
    try {
      return this.deps.allowed(owner.event);
    } catch {
      return false;
    }
  }

  private send(owner: Owner, run: () => void): void {
    if (!this.active(owner)) {
      this.remove(owner, false);
      return;
    }
    try {
      run();
    } catch {
      this.remove(owner, false);
    }
  }

  private remove(owner: Owner, tell: boolean): void {
    if (this.owners.get(owner.event.sender) !== owner) return;
    if (tell && this.active(owner)) {
      for (const sessionId of owner.sessions) {
        try {
          this.deps.receiver(owner.event.sender, { type: 'closed', sessionId });
        } catch {
          /* The gone document owns no lease. */
        }
      }
    }
    this.owners.delete(owner.event.sender);
    owner.event.sender.removeListener('did-navigate', owner.invalidate);
    owner.event.sender.removeListener('destroyed', owner.invalidate);
    owner.event.sender.removeListener('render-process-gone', owner.invalidate);
    owner.sessions.clear();
    owner.closed.clear();
    owner.cameras.clear();
    owner.pendingCameras.clear();
    this.attachments.forget(owner.id);
    this.messages.forget(owner.id);
    this.bytes.forget(owner.id);
    this.deps.service.ownerGone(owner.id);
  }
}
