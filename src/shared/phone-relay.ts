import type { DeviceKind } from './network';

/** Explicit allowlist independent of legacy LAN roles pending removal integration. */
export const RELAY_DEVICE_KINDS = ['remote', 'stage'] as const satisfies readonly DeviceKind[];

/** Safe operator status. No endpoint, pairing URL, key, admission ticket or local path belongs here. */
export interface PhoneRelayStatus {
  on: boolean;
  configured: boolean;
  canEnable: boolean;
  state: 'off' | 'not-configured' | 'connecting' | 'connected' | 'failed';
  peers: number;
  reason:
    | 'not-configured'
    | 'trusted-client-unavailable'
    | 'secure-storage-unavailable'
    | 'network-off'
    | 'connection-failed'
    | null;
}

/** Returned only to an authenticated Pro operator request, never generic status or diagnostics. */
export interface PhoneRelayOffer {
  url: string;
  expiresAt: number;
  kind: DeviceKind;
  name: string;
}
export interface PhoneRelayConfig {
  endpoint: string | null;
}
export type PhoneRelayResult = { ok: true; status: PhoneRelayStatus } | { ok: false; message: string };
export type PhoneRelayOfferResult = { ok: true; offer: PhoneRelayOffer } | { ok: false; message: string };
export type PhoneRelayConfigResult = { ok: true; config: PhoneRelayConfig } | { ok: false; message: string };

export interface PhoneRelayApi {
  read: () => Promise<PhoneRelayResult>;
  readConfig: () => Promise<PhoneRelayConfigResult>;
  configure: (endpoint: string) => Promise<PhoneRelayResult>;
  setOn: (on: boolean) => Promise<PhoneRelayResult>;
  startPairing: (kind: DeviceKind, name?: string) => Promise<PhoneRelayOfferResult>;
  cancelPairing: () => Promise<PhoneRelayResult>;
  forget: () => Promise<PhoneRelayResult>;
}

export const PHONE_RELAY_CHANNELS = {
  read: 'phone-relay:read',
  readConfig: 'phone-relay:read-config',
  configure: 'phone-relay:configure',
  setOn: 'phone-relay:set-on',
  startPairing: 'phone-relay:start-pairing',
  cancelPairing: 'phone-relay:cancel-pairing',
  forget: 'phone-relay:forget',
} as const;

export const PHONE_RELAY_OFF: Readonly<PhoneRelayStatus> = Object.freeze({
  on: false,
  configured: false,
  canEnable: false,
  state: 'not-configured',
  peers: 0,
  reason: 'not-configured',
});
