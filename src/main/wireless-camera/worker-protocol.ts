import type { CameraSignal, WirelessCameraView } from '../../shared/phones/wireless-camera';
import type { CameraInvitation } from './signaling-hub';
import type { CameraSecureServerOptions } from './secure-server';

export interface CameraKeptInput {
  id: string;
  name: string;
}
export type CameraWorkerRequest =
  | { type: 'start'; requestId: string; options: CameraSecureServerOptions }
  | { type: 'stop'; requestId: string }
  | { type: 'invite'; requestId: string; cameraId: string }
  | { type: 'attach'; requestId: string; cameraId: string; owner: string };
export type ToCameraWorker =
  | CameraWorkerRequest
  | { type: 'cancel'; requestId: string }
  | { type: 'restore'; inputs: CameraKeptInput[] }
  | { type: 'disconnect'; cameraId: string }
  | { type: 'cancel-invitation'; cameraId: string }
  | { type: 'signal'; sessionId: string; owner: string; wire: string }
  | { type: 'playing'; sessionId: string; owner: string; on: boolean }
  | { type: 'release'; sessionId: string; owner: string }
  | { type: 'owner-gone'; owner: string };
export type CameraWorkerAnswer =
  { ok: false } | { ok: true } | { ok: true; invitation: CameraInvitation } | { ok: true; sessionId: string };
export type FromCameraWorker =
  | { type: 'reply'; requestId: string; answer: CameraWorkerAnswer }
  | { type: 'view'; view: WirelessCameraView[] }
  /** An error nobody handled there (its kind only: never its words, which may hold what a phone sent). */
  | { type: 'trouble'; error: string }
  | { type: 'signal'; owner: string; sessionId: string; signal: CameraSignal }
  | { type: 'closed'; owner: string; sessionId: string };
