import type { DeviceKind } from '../../../shared/network';
import { PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import type { PhoneRelayApi, PhoneRelayConfig, PhoneRelayOffer, PhoneRelayStatus } from '../../../shared/phone-relay';

export const PHONE_RELAY_POLL_MS = 1000;
export interface RelayUrgentBusy {
  off: boolean;
  cancel: boolean;
  forget: boolean;
}
export interface RelayControllerSnapshot {
  status: PhoneRelayStatus;
  config: PhoneRelayConfig | null;
  offer: PhoneRelayOffer | null;
  busy: boolean;
  pairingPending: boolean;
  urgentBusy: Readonly<RelayUrgentBusy>;
  error: string | null;
  privateGeneration: number;
}
export interface RelayControllerOptions {
  api: PhoneRelayApi;
  isPro(): boolean;
  subscribeMode(listener: () => void): () => void;
  repeat?(callback: () => void, milliseconds: number): () => void;
}

const EMPTY: Readonly<RelayControllerSnapshot> = Object.freeze({
  status: PHONE_RELAY_OFF,
  config: null,
  offer: null,
  busy: false,
  pairingPending: false,
  urgentBusy: Object.freeze({ off: false, cancel: false, forget: false }),
  error: null,
  privateGeneration: 0,
});

/** Inert, fail-closed scaffold. Parent observes the deferred API contracts RED before implementation. */
export class RelayCardController {
  constructor(_options: RelayControllerOptions) { /* No IPC or timers in the scaffold. */ }
  getSnapshot(): Readonly<RelayControllerSnapshot> { return EMPTY; }
  subscribe(_listener: () => void): () => void { return () => {}; }
  start(): void { /* Remains off. */ }
  dispose(): void { /* No live requests exist. */ }
  configure(_endpoint: string): Promise<void> { return Promise.resolve(); }
  setOn(_on: boolean): Promise<void> { return Promise.resolve(); }
  startPairing(_kind: DeviceKind, _name?: string): Promise<void> { return Promise.resolve(); }
  cancelPairing(): Promise<void> { return Promise.resolve(); }
  forget(): Promise<void> { return Promise.resolve(); }
}
