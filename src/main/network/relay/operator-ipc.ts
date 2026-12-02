import { RELAY_DEVICE_KINDS } from '../../../shared/phone-relay';
import type { IpcMainInvokeEvent } from 'electron';
import { DEVICE_NAME_MAX } from '../../../shared/network';
import type { DeviceKind } from '../../../shared/network';
import { cleanNameSchema } from '../../../shared/rename-name';
import { canonicalEndpoint } from '../../../shared/relay/protocol';
import { PHONE_RELAY_CHANNELS } from '../../../shared/phone-relay';
import { PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import type {
  PhoneRelayConfigResult,
  PhoneRelayOfferResult,
  PhoneRelayResult,
  PhoneRelayStatus,
} from '../../../shared/phone-relay';

export type PhoneRelayChannel = (typeof PHONE_RELAY_CHANNELS)[keyof typeof PHONE_RELAY_CHANNELS];
export type RelayPermission = () => boolean;
export type PhoneRelayReply = PhoneRelayResult | PhoneRelayOfferResult | PhoneRelayConfigResult;
export type PhoneRelayHandler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<PhoneRelayReply>;
export type PhoneRelayHandle = (channel: PhoneRelayChannel, handler: PhoneRelayHandler) => void;

/** Only a Main-owned service implements these operations; a window never supplies a permission callback. */
export interface PhoneRelayOperations {
  read: () => PhoneRelayStatus | Promise<PhoneRelayStatus>;
  readConfig: (permission: RelayPermission) => Promise<PhoneRelayConfigResult>;
  configure: (endpoint: string, permission: RelayPermission) => Promise<PhoneRelayResult>;
  setOn: (on: boolean, permission: RelayPermission) => Promise<PhoneRelayResult>;
  startPairing: (
    kind: DeviceKind,
    name: string | undefined,
    permission: RelayPermission,
  ) => Promise<PhoneRelayOfferResult>;
  cancelPairing: (permission: RelayPermission) => Promise<PhoneRelayResult>;
  /** Must synchronously invalidate sessions/generations before asynchronous deletion can begin. */
  invalidate: () => void;
  forget: (permission: RelayPermission) => Promise<PhoneRelayResult>;
}
export interface PhoneRelayIpcDeps {
  service: PhoneRelayOperations;
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  proMode: () => boolean;
}
/** Fail-closed wiring until a verified store and independently trusted phone client provide the runtime. */
export const unavailablePhoneRelayOperations = (): PhoneRelayOperations => {
  const unavailable = (): Promise<{ ok: false; message: string }> =>
    Promise.resolve({
      ok: false,
      message: 'The trusted phone client and secure relay storage are not configured.',
    });
  return Object.freeze({
    read: () => ({ ...PHONE_RELAY_OFF, reason: 'trusted-client-unavailable' as const }),
    readConfig: unavailable,
    configure: unavailable,
    setOn: unavailable,
    startPairing: unavailable,
    cancelPairing: unavailable,
    invalidate: () => {
      /* An unavailable runtime has no sessions or pending private operations. */
    },
    forget: unavailable,
  });
};
const DENIED = 'Only the operator in Pro Mode can change access from another network.';
const FAILED = 'From any network could not complete that request.';
const denied = (message = DENIED): PhoneRelayReply => ({ ok: false, message });
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const safeStatus = (value: unknown): PhoneRelayStatus | null => {
  const raw = record(value);
  if (!raw) return null;
  const state = raw['state'];
  const reason = raw['reason'];
  const peers = raw['peers'];
  if (
    typeof raw['on'] !== 'boolean' ||
    typeof raw['configured'] !== 'boolean' ||
    typeof raw['canEnable'] !== 'boolean' ||
    typeof peers !== 'number' ||
    !Number.isSafeInteger(peers) ||
    peers < 0 ||
    peers > 100 ||
    (state !== 'off' &&
      state !== 'not-configured' &&
      state !== 'connecting' &&
      state !== 'connected' &&
      state !== 'failed') ||
    (reason !== null &&
      reason !== 'not-configured' &&
      reason !== 'trusted-client-unavailable' &&
      reason !== 'secure-storage-unavailable' &&
      reason !== 'network-off' &&
      reason !== 'connection-failed')
  )
    return null;
  return { on: raw['on'], configured: raw['configured'], canEnable: raw['canEnable'], state, peers, reason };
};

/** Guard both call and completion. Services must consult the provided live lease immediately before committing. */
export const registerPhoneRelayIpc = (handle: PhoneRelayHandle, deps: PhoneRelayIpcDeps): void => {
  let generation = 0;
  let pending = 0;
  const urgentPending = new Set<PhoneRelayChannel>();
  const allowed = (event: IpcMainInvokeEvent, pro: boolean): boolean => {
    try {
      return deps.fromOperator(event) && (!pro || deps.proMode());
    } catch {
      return false;
    }
  };
  for (const [name, channel] of Object.entries(PHONE_RELAY_CHANNELS)) {
    handle(channel, async (event, ...args) => {
      const privateRequest = name !== 'read';
      if (!allowed(event, privateRequest)) return denied();
      const urgent = name === 'forget' || name === 'cancelPairing' || (name === 'setOn' && args[0] === false);
      if (pending >= 8 && !urgent) return denied(FAILED);
      if (urgent && urgentPending.has(channel)) return denied(FAILED);
      const expected = name === 'configure' || name === 'setOn' ? 1 : name === 'startPairing' ? 2 : 0;
      if (
        args.length > expected ||
        ((name === 'configure' || name === 'setOn' || name === 'startPairing') && args.length === 0)
      )
        return denied(FAILED);
      let endpoint: string | undefined;
      let on: boolean | undefined;
      let kind: DeviceKind | undefined;
      let givenName: string | undefined;
      try {
        if (name === 'configure') {
          if (typeof args[0] !== 'string') return denied(FAILED);
          endpoint = canonicalEndpoint(args[0]).url;
        }
        if (name === 'setOn') {
          if (typeof args[0] !== 'boolean') return denied(FAILED);
          on = args[0];
        }
        if (name === 'startPairing') {
          const selected = RELAY_DEVICE_KINDS.find((candidate) => candidate === args[0]);
          if (!selected) return denied(FAILED);
          kind = selected;
          if (args[1] !== undefined) {
            const parsed = cleanNameSchema(DEVICE_NAME_MAX).safeParse(args[1]);
            if (!parsed.success) return denied(FAILED);
            givenName = parsed.data;
          }
        }
      } catch {
        return denied(FAILED);
      }
      // A new configuration/off/Forget supersedes pending private work before any await. Off, Cancel and Forget each own one bounded urgent slot.
      if (
        name === 'configure' ||
        name === 'startPairing' ||
        name === 'cancelPairing' ||
        name === 'forget' ||
        (name === 'setOn' && on === false)
      )
        generation++;
      const issued = generation;
      const permission = (): boolean => issued === generation && allowed(event, privateRequest);
      pending++;
      if (urgent) urgentPending.add(channel);
      try {
        let answer: unknown;
        switch (name) {
          case 'read':
            answer = { ok: true, status: await deps.service.read() };
            break;
          case 'readConfig':
            answer = await deps.service.readConfig(permission);
            break;
          case 'configure':
            if (endpoint === undefined) return denied(FAILED);
            answer = await deps.service.configure(endpoint, permission);
            break;
          case 'setOn':
            if (on === undefined) return denied(FAILED);
            if (!on) deps.service.invalidate();
            answer = await deps.service.setOn(on, permission);
            break;
          case 'startPairing':
            if (kind === undefined) return denied(FAILED);
            answer = await deps.service.startPairing(kind, givenName, permission);
            break;
          case 'cancelPairing':
            answer = await deps.service.cancelPairing(permission);
            break;
          case 'forget':
            deps.service.invalidate();
            answer = await deps.service.forget(permission);
            break;
          default:
            return denied(FAILED);
        }
        if (!permission()) return denied();
        const result = record(answer);
        if (result?.['ok'] !== true) return denied(FAILED);
        if (name === 'readConfig') {
          const config = record(result['config']);
          const value = config?.['endpoint'];
          if (value === null) return { ok: true, config: { endpoint: null } };
          if (typeof value !== 'string') return denied(FAILED);
          return { ok: true, config: { endpoint: canonicalEndpoint(value).url } };
        }
        if (name === 'startPairing') {
          const offer = record(result['offer']);
          if (!offer) return denied(FAILED);
          const url = offer['url'];
          const expiresAt = offer['expiresAt'];
          const offerName = offer['name'];
          const offerKind = RELAY_DEVICE_KINDS.find((candidate) => candidate === offer['kind']);
          if (
            typeof url !== 'string' ||
            url.length > 4096 ||
            typeof expiresAt !== 'number' ||
            !Number.isSafeInteger(expiresAt) ||
            expiresAt <= 0 ||
            typeof offerName !== 'string' ||
            offerName.length > DEVICE_NAME_MAX ||
            !offerKind
          )
            return denied(FAILED);
          const target = new URL(url);
          if (
            target.protocol !== 'https:' ||
            target.username ||
            target.password ||
            target.search ||
            !target.hash
          )
            return denied(FAILED);
          return { ok: true, offer: { url, expiresAt, name: offerName, kind: offerKind } };
        }
        const status = safeStatus(result['status']);
        return status ? { ok: true, status } : denied(FAILED);
      } catch {
        return denied(FAILED);
      } finally {
        pending--;
        if (urgent) urgentPending.delete(channel);
      }
    });
  }
};
