import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { LiveFit } from '../../shared/engine/state';
import {
  cameraIdSchema,
  CAMERA_INPUTS_MAX,
  CAMERA_INVITATION_MS,
  readCameraPhoneMessage,
  readCameraSignal,
  wirelessCameraDevice,
  wirelessCameraId,
  type WirelessCameraView,
} from '../../shared/phones/wireless-camera';
import type {
  WirelessCameraConfigView,
  WirelessCameraPairingResult,
  WirelessCameraReceiverEvent,
  WirelessCamerasResult,
  WirelessCamerasStatus,
} from '../../shared/phones/wireless-camera-api';
import {
  videoInputNameSchema,
  type VideoInputResult,
  type VideoInputsView,
} from '../../shared/video-and-sound/video-inputs';
import type { CameraTlsStore, CameraTlsConfig, CameraTlsResult } from './tls-config';
import { CameraWorkerClient } from './worker-client';
import type { CameraKeptInput } from './worker-protocol';
import type { CameraWorkerProcess } from './worker-process';

interface Inputs {
  view(): VideoInputsView;
  add(fields: { name: string; device: string; fit: LiveFit }): VideoInputResult;
}
export interface CameraServiceDeps {
  store: CameraTlsStore;
  inputs: Inputs;
  webDir: string;
  /** Native Pro-only certificate/key selection; permission must be rechecked after each await and before reading. */
  pick(origin: string, allowed: () => boolean): Promise<CameraTlsResult | null>;
  spawn?: () => CameraWorkerProcess;
  log?(line: string): void;
}
const NO = 'Only the operator in Pro Mode can change camera connections.';
const FAILED = 'The camera connection could not be completed. Check the secure camera setup and try again.';
const OFF = 'Start secure camera connections before pairing a phone or tablet.';
const viewSchema = z
  .array(
    z
      .object({
        id: cameraIdSchema,
        name: videoInputNameSchema,
        state: z.enum(['waiting', 'ready', 'streaming', 'disconnected']),
        receivers: z.number().int().min(0).max(8),
      })
      .strict(),
  )
  .max(CAMERA_INPUTS_MAX);
const failed = (message = FAILED): { ok: false; message: string } => ({ ok: false, message });

/** App-owned setup and named inputs. TLS and camera signaling remain in the dedicated utility process. */
export class WirelessCamerasService {
  private readonly worker: CameraWorkerClient;
  private configured: boolean;
  private state: WirelessCamerasStatus['state'] = 'off';
  private runtime: { config: CameraTlsConfig; expiresAt: number } | null = null;
  private generation = 0;
  private configuring = false;
  private views: WirelessCameraView[] = [];
  private readonly pairing = new Map<string, object>();
  private readonly statusListeners = new Set<(status: WirelessCamerasStatus) => void>();
  private readonly receiverListeners = new Set<(owner: string, event: WirelessCameraReceiverEvent) => void>();
  private readonly resetListeners = new Set<() => void>();

  constructor(private readonly deps: CameraServiceDeps) {
    this.configured = deps.store.configured();
    this.worker = new CameraWorkerClient(
      {
        view: (raw) => {
          const checked = viewSchema.safeParse(raw);
          if (!checked.success) return;
          this.views = checked.data;
          this.publish();
        },
        signal: (owner, sessionId, signal) => {
          for (const listener of this.receiverListeners)
            listener(owner, { type: 'signal', sessionId, signal });
        },
        closed: (owner, sessionId) => {
          for (const listener of this.receiverListeners) listener(owner, { type: 'closed', sessionId });
        },
        trouble: (error) => deps.log?.(`Wireless cameras: an error nobody handled (${error}); they go on`),
        failed: () => {
          this.generation++;
          this.state = 'failed';
          this.runtime = null;
          this.views = [];
          this.reset();
          this.publish();
        },
      },
      deps.spawn,
    );
  }

  status(): WirelessCamerasStatus {
    return {
      configured: this.configured,
      on: this.state === 'connected',
      state: this.state,
      cameras: this.kept().map((input) => {
        const current = this.views.find((view) => view.id === input.id);
        return { ...input, state: current?.state ?? 'disconnected', receivers: current?.receivers ?? 0 };
      }),
    };
  }
  configView(): WirelessCameraConfigView {
    return { origin: this.runtime?.config.origin ?? null, expiresAt: this.runtime?.expiresAt ?? null };
  }
  onStatus(listener: (status: WirelessCamerasStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }
  onReceiver(listener: (owner: string, event: WirelessCameraReceiverEvent) => void): () => void {
    this.receiverListeners.add(listener);
    return () => {
      this.receiverListeners.delete(listener);
    };
  }
  onReset(listener: () => void): () => void {
    this.resetListeners.add(listener);
    return () => {
      this.resetListeners.delete(listener);
    };
  }

  syncInputs(): void {
    const kept = this.kept();
    const ids = new Set(kept.map((input) => input.id));
    for (const id of this.pairing.keys()) if (!ids.has(id)) this.pairing.delete(id);
    this.worker.restore(kept);
    this.publish();
  }

  async configure(origin: string, allowed: () => boolean): Promise<WirelessCamerasResult> {
    if (!allowed()) return failed(NO);
    if (this.configuring || this.state === 'starting')
      return failed('Finish the current camera setup first.');
    this.configuring = true;
    const issued = ++this.generation;
    const current = () => this.generation === issued && allowed();
    try {
      const picked = await this.deps.pick(origin, current);
      if (!current()) return failed(NO);
      if (picked === null) return { ok: true, status: this.status() };
      if (!picked.ok) return picked;
      const saved = this.deps.store.save(picked.config, current);
      if (!saved.ok) return saved;
      this.configured = true;
      return await this.enable(picked.config, picked.expiresAt, issued, current);
    } catch {
      return failed();
    } finally {
      this.configuring = false;
    }
  }

  async setOn(on: boolean, allowed: () => boolean): Promise<WirelessCamerasResult> {
    if (!allowed()) return failed(NO);
    if (!on) {
      await this.stop();
      return { ok: true, status: this.status() };
    }
    if (this.state === 'connected') return { ok: true, status: this.status() };
    if (this.configuring || this.state === 'starting')
      return failed('Finish the current camera setup first.');
    const issued = ++this.generation;
    const current = () => this.generation === issued && allowed();
    this.configuring = true;
    const checked = await this.deps.store.read().finally(() => {
      this.configuring = false;
    });
    if (!current()) return failed(NO);
    if (!checked.ok) return checked;
    return this.enable(checked.config, checked.expiresAt, issued, current);
  }

  async forget(allowed: () => boolean): Promise<WirelessCamerasResult> {
    if (!allowed()) return failed(NO);
    const stopping = this.stop();
    const issued = this.generation;
    await stopping;
    if (this.generation !== issued || !allowed()) return failed(NO);
    if (!this.deps.store.forget(allowed)) return failed();
    this.configured = false;
    this.publish();
    return { ok: true, status: this.status() };
  }

  async stop(): Promise<void> {
    this.generation++;
    this.state = 'off';
    this.runtime = null;
    this.views = [];
    this.pairing.clear();
    this.reset();
    this.publish();
    await this.worker.stop();
  }

  close(): void {
    this.generation++;
    this.state = 'off';
    this.runtime = null;
    this.views = [];
    this.pairing.clear();
    this.reset();
    this.worker.close();
  }

  async create(name: string, fit: LiveFit, allowed: () => boolean): Promise<WirelessCameraPairingResult> {
    if (!allowed()) return failed(NO);
    if (this.state !== 'connected') return failed(OFF);
    if (this.kept().length >= CAMERA_INPUTS_MAX)
      return failed('Remove a wireless camera input before adding another.');
    const cameraId = randomUUID();
    const made = this.deps.inputs.add({ name, device: wirelessCameraDevice(cameraId), fit });
    if (!made.ok) return made;
    this.syncInputs();
    const input = made.view.inputs.find((item) => item.device === wirelessCameraDevice(cameraId));
    return input ? this.pair(input.id, allowed) : failed();
  }

  async pair(inputId: string, allowed: () => boolean): Promise<WirelessCameraPairingResult> {
    if (!allowed()) return failed(NO);
    const runtime = this.runtime;
    if (this.state !== 'connected' || !runtime) return failed(OFF);
    const input = this.deps.inputs.view().inputs.find((item) => item.id === inputId);
    const cameraId = input ? wirelessCameraId(input.device) : null;
    if (!cameraId) return failed('That wireless camera input is no longer listed.');
    const issued = this.generation;
    const token = {};
    this.pairing.set(cameraId, token);
    const current = () =>
      this.generation === issued &&
      this.pairing.get(cameraId) === token &&
      this.kept().some((input) => input.id === cameraId) &&
      allowed();
    const invitation = await this.worker.invite(cameraId, current);
    if (!current()) {
      if (this.pairing.get(cameraId) === token) {
        this.pairing.delete(cameraId);
        this.worker.cancelInvitation(cameraId);
      }
      return failed(NO);
    }
    if (
      invitation?.cameraId !== cameraId ||
      !readCameraPhoneMessage(JSON.stringify({ type: 'join', invitation: invitation.secret })) ||
      !Number.isSafeInteger(invitation.expiresAt) ||
      invitation.expiresAt <= Date.now() ||
      invitation.expiresAt > Date.now() + CAMERA_INVITATION_MS
    )
      return failed();
    const url = new URL('/camera', runtime.config.origin);
    url.hash = new URLSearchParams({ invite: invitation.secret }).toString();
    return {
      ok: true,
      status: this.status(),
      pairing: { inputId, url: url.href, expiresAt: invitation.expiresAt },
    };
  }

  disconnect(inputId: string): WirelessCamerasResult {
    const input = this.deps.inputs.view().inputs.find((item) => item.id === inputId);
    const cameraId = input ? wirelessCameraId(input.device) : null;
    if (!cameraId) return failed('That wireless camera input is no longer listed.');
    this.pairing.delete(cameraId);
    this.worker.disconnect(cameraId);
    return { ok: true, status: this.status() };
  }

  cancelPairing(inputId: string): WirelessCamerasResult {
    const input = this.deps.inputs.view().inputs.find((item) => item.id === inputId);
    const cameraId = input ? wirelessCameraId(input.device) : null;
    if (!cameraId) return failed('That wireless camera input is no longer listed.');
    this.pairing.delete(cameraId);
    this.worker.cancelInvitation(cameraId);
    return { ok: true, status: this.status() };
  }

  cancelPairings(): void {
    for (const cameraId of this.pairing.keys()) this.worker.cancelInvitation(cameraId);
    this.pairing.clear();
  }

  async attach(cameraId: string, owner: string, allowed: () => boolean): Promise<string | null> {
    if (!allowed() || this.state !== 'connected' || !this.kept().some((input) => input.id === cameraId))
      return null;
    const issued = this.generation;
    return this.worker.attach(
      cameraId,
      owner,
      () => this.generation === issued && this.kept().some((input) => input.id === cameraId) && allowed(),
    );
  }
  signal(owner: string, sessionId: string, wire: string): boolean {
    const checked = readCameraSignal(wire);
    return checked?.sessionId === sessionId && this.worker.signal(owner, sessionId, wire);
  }
  playing(owner: string, sessionId: string, on: boolean): void {
    this.worker.playing(owner, sessionId, on);
  }
  release(owner: string, sessionId: string): void {
    this.worker.release(owner, sessionId);
  }
  ownerGone(owner: string): void {
    this.worker.ownerGone(owner);
  }

  private async enable(
    config: CameraTlsConfig,
    expiresAt: number,
    issued: number,
    allowed: () => boolean,
  ): Promise<WirelessCamerasResult> {
    this.reset();
    await this.worker.stop();
    if (this.generation !== issued || !allowed()) return failed(NO);
    this.runtime = { config, expiresAt };
    this.state = 'starting';
    this.publish();
    const origin = new URL(config.origin);
    const started = await this.worker.start(
      {
        origin: config.origin,
        port: Number(origin.port || 443),
        webDir: this.deps.webDir,
        tls: { cert: config.cert, key: config.key },
      },
      this.kept(),
      allowed,
    );
    if (this.generation !== issued) return failed(NO);
    if (!started || !allowed()) {
      await this.worker.stop();
      if (this.generation === issued) {
        this.runtime = null;
        this.state = 'failed';
        this.views = [];
        this.publish();
      }
      return failed();
    }
    this.state = 'connected';
    this.publish();
    return { ok: true, status: this.status() };
  }

  private kept(): CameraKeptInput[] {
    const out: CameraKeptInput[] = [];
    for (const input of this.deps.inputs.view().inputs) {
      const id = wirelessCameraId(input.device);
      if (id && !out.some((other) => other.id === id)) out.push({ id, name: input.name });
      if (out.length >= CAMERA_INPUTS_MAX) break;
    }
    return out;
  }
  private publish(): void {
    const view = this.status();
    for (const listener of this.statusListeners) listener(view);
  }
  private reset(): void {
    for (const listener of this.resetListeners) listener();
  }
}
