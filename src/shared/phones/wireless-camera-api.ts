import type { LiveFit } from '../engine/state';
import type { CameraSignal, WirelessCameraView } from './wireless-camera';

/** Safe app status excludes the configured origin, certificate, private key and all admission credentials. */
export interface WirelessCamerasStatus {
  configured: boolean;
  on: boolean;
  state: 'off' | 'starting' | 'connected' | 'failed';
  cameras: WirelessCameraView[];
}
/** Pro-only setup view, never a report/engine snapshot. Merely opening it never decrypts saved credentials. */
export interface WirelessCameraConfigView {
  origin: string | null;
  expiresAt: number | null;
}
export type WirelessCamerasResult =
  { ok: true; status: WirelessCamerasStatus } | { ok: false; message: string };
export type WirelessCameraPairingResult =
  | { ok: true; status: WirelessCamerasStatus; pairing: { inputId: string; url: string; expiresAt: number } }
  | { ok: false; message: string };
export type WirelessCameraReceiverResult = { ok: true; sessionId: string } | { ok: false; message: string };
export type WirelessCameraReceiverEvent =
  { type: 'signal'; sessionId: string; signal: CameraSignal } | { type: 'closed'; sessionId: string };

export interface WirelessCamerasApi {
  status(): Promise<WirelessCamerasStatus>;
  onChanged(listener: (status: WirelessCamerasStatus) => void): () => void;
  readConfig(): Promise<WirelessCameraConfigView>;
  configure(origin: string): Promise<WirelessCamerasResult>;
  setOn(on: boolean): Promise<WirelessCamerasResult>;
  forget(): Promise<WirelessCamerasResult>;
  create(name: string, fit: LiveFit): Promise<WirelessCameraPairingResult>;
  pair(inputId: string): Promise<WirelessCameraPairingResult>;
  cancelPairing(inputId: string): Promise<WirelessCamerasResult>;
  disconnect(inputId: string): Promise<WirelessCamerasResult>;
  attach(cameraId: string): Promise<WirelessCameraReceiverResult>;
  signal(sessionId: string, wire: string): Promise<boolean>;
  playing(sessionId: string, on: boolean): Promise<null>;
  release(sessionId: string): Promise<null>;
  onReceiver(listener: (event: WirelessCameraReceiverEvent) => void): () => void;
}
