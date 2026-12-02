import { RELAY_DEVICE_KINDS } from '../../../shared/phone-relay';
import type { DeviceKind } from '../../../shared/network';
import { randomId } from '../../../shared/relay/crypto';
import type { RelayCryptoKey, RelayIdentity } from '../../../shared/relay/crypto';
import type { RelayFrame } from '../../../shared/relay/protocol';
import { relayError, unbase64url, validateContext } from '../../../shared/relay/protocol';
import { RelaySession } from '../../../shared/relay/session';
import type { RelayHello } from '../../../shared/relay/session';

export const RELAY_AUTHORITY_LIMIT = 100;

export interface RelayAuthorityState {
  enabled: boolean;
  networkOn: boolean;
  accessAllowed: boolean;
  workerEpoch: number;
}
export interface RelayAuthorityPeer {
  publicId: string;
  deviceId: string;
  phonePublicKey: string;
  pairKey: RelayCryptoKey;
  keyGeneration: number;
}
export interface RelayAuthorityDevice {
  id: string;
  kind: DeviceKind;
  poster?: boolean;
}
/** All providers are trusted live Main/utility state, not fields decoded from a wire request. */
export interface RelayAuthorityOptions {
  identity: RelayIdentity;
  context: { room: string; origin: string };
  state: () => RelayAuthorityState;
  peer: (publicId: string) => RelayAuthorityPeer | null;
  device: (deviceId: string) => RelayAuthorityDevice | null;
}

declare const CONFIRMED_RELAY: unique symbol;
/** The runtime owner verifies pointer identity; this type alone confers no authority. */
export interface ConfirmedRelayCapability {
  readonly [CONFIRMED_RELAY]: true;
}
export interface RelayPrincipal {
  deviceId: string;
  kind: DeviceKind;
  connectionId: string;
  provenance: 'relay';
  /** Stable paired-device identity for existing per-phone quotas; connectionId separately identifies this session. */
  address: string;
}
export interface RelayAuthorityMessage {
  kind: 'confirm' | 'data';
  payload: Uint8Array<ArrayBuffer>;
}
export interface RelayAuthorityConnection {
  hello: () => RelayHello;
  complete: (peerHello: unknown) => Promise<RelayFrame>;
  receive: (frame: unknown) => Promise<RelayAuthorityMessage>;
  /**
   * Call only as the selected lazy upload job, after scheduling. Never seal and queue frames in advance;
   * if a returned frame cannot be delivered, close this connection instead of continuing its counter stream.
   */
  send: (payload: Uint8Array) => Promise<RelayFrame>;
  capability: () => ConfirmedRelayCapability | null;
  close: () => void;
}
export interface RelayAuthoritySnapshot {
  connections: number;
  pending: number;
  confirmed: number;
}

const record = (value: unknown): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw relayError();
  return value as Record<string, unknown>;
};
const safeGeneration = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const deviceId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/u.test(value);
const publicId = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length !== 22) return false;
  try {
    unbase64url(value, 16);
    return true;
  } catch {
    return false;
  }
};
const stateOf = (raw: unknown): RelayAuthorityState => {
  const value = record(raw);
  const epoch = value['workerEpoch'];
  if (
    value['enabled'] !== true ||
    value['networkOn'] !== true ||
    value['accessAllowed'] !== true ||
    !safeGeneration(epoch)
  )
    throw relayError();
  return { enabled: true, networkOn: true, accessAllowed: true, workerEpoch: epoch };
};
const peerOf = (raw: unknown, expectedId: string): RelayAuthorityPeer => {
  const value = record(raw);
  const id = value['publicId'];
  const device = value['deviceId'];
  const phone = value['phonePublicKey'];
  const generation = value['keyGeneration'];
  if (
    id !== expectedId ||
    !publicId(id) ||
    !deviceId(device) ||
    typeof phone !== 'string' ||
    !safeGeneration(generation)
  )
    throw relayError();
  if (unbase64url(phone, 65)[0] !== 4) throw relayError();
  const key = record(value['pairKey']);
  const algorithm = record(key['algorithm']);
  if (key['type'] !== 'secret' || key['extractable'] !== false || algorithm['name'] !== 'HMAC')
    throw relayError();
  return {
    publicId: id,
    deviceId: device,
    phonePublicKey: phone,
    pairKey: value['pairKey'] as RelayCryptoKey,
    keyGeneration: generation,
  };
};
const deviceOf = (raw: unknown, expectedId: string): RelayAuthorityDevice => {
  const value = record(raw);
  const kind = value['kind'];
  const poster = value['poster'];
  if (
    value['id'] !== expectedId ||
    typeof kind !== 'string' ||
    !RELAY_DEVICE_KINDS.some((value) => value === kind) ||
    (poster !== undefined && poster !== false)
  )
    throw relayError();
  return { id: expectedId, kind: kind as DeviceKind, poster: false };
};

interface Entry {
  publicId: string;
  deviceId: string;
  connectionId: string;
  phonePublicKey: string;
  pairKey: RelayCryptoKey | null;
  keyGeneration: number;
  workerEpoch: number;
  epoch: object;
  closed: boolean;
  session: RelaySession | null;
  capability: ConfirmedRelayCapability | null;
}

/**
 * Memory-only owner of confirmed encrypted connections. No app dispatch, persistence, timer or transport lives here.
 * Main still applies its normal one-time admission/quota and execution-time Simple/Pro/read-scope checks.
 */
export class RelayAuthority {
  readonly #identity: RelayIdentity;
  readonly #context: Readonly<{ room: string; origin: string }>;
  readonly #state: RelayAuthorityOptions['state'];
  readonly #peer: RelayAuthorityOptions['peer'];
  readonly #device: RelayAuthorityOptions['device'];
  readonly #entries = new Map<string, Entry>();
  #capabilities = new WeakMap<object, Entry>();
  #epoch: object = {};

  constructor(options: RelayAuthorityOptions) {
    this.#identity = Object.freeze({
      privateKey: options.identity.privateKey,
      publicKey: options.identity.publicKey,
    });
    this.#context = Object.freeze({ room: options.context.room, origin: options.context.origin });
    this.#state = options.state;
    this.#peer = options.peer;
    this.#device = options.device;
    validateContext({ ...this.#context, device: randomId() });
    if (unbase64url(this.#identity.publicKey, 65)[0] !== 4) throw relayError();
  }

  begin(id: string): Promise<RelayAuthorityConnection> {
    try {
      if (!publicId(id) || this.#entries.has(id) || this.#entries.size >= RELAY_AUTHORITY_LIMIT)
        throw relayError();
      const state = stateOf(this.#state());
      const peer = peerOf(this.#peer(id), id);
      deviceOf(this.#device(peer.deviceId), peer.deviceId);
      // Snapshot primitives/key references and reserve synchronously, before native key generation begins.
      const entry: Entry = {
        publicId: peer.publicId,
        deviceId: peer.deviceId,
        connectionId: randomId(),
        phonePublicKey: peer.phonePublicKey,
        pairKey: peer.pairKey,
        keyGeneration: peer.keyGeneration,
        workerEpoch: state.workerEpoch,
        epoch: this.#epoch,
        closed: false,
        session: null,
        capability: null,
      };
      this.#entries.set(id, entry);
      return this.#create(entry).catch(() => {
        this.#drop(entry);
        throw relayError();
      });
    } catch {
      return Promise.reject(relayError());
    }
  }

  async #create(entry: Entry): Promise<RelayAuthorityConnection> {
    const pairKey = entry.pairKey;
    if (!pairKey) throw relayError();
    const session = await RelaySession.create({
      role: 'host',
      identity: this.#identity,
      pairKey,
      peerPublicKey: entry.phonePublicKey,
      context: { ...this.#context, device: entry.publicId },
    });
    // Store even a late result so dropping an invalidated pending entry also closes its newly created session.
    entry.session = session;
    if (!this.#current(entry)) throw relayError();
    return Object.freeze({
      hello: () => {
        if (!this.#current(entry) || !entry.session) throw relayError();
        return entry.session.hello();
      },
      complete: (hello: unknown) =>
        this.#perform(entry, async (owned) => {
          await owned.complete(hello);
          if (!this.#current(entry)) throw relayError();
          return await owned.confirm();
        }),
      receive: (frame: unknown) => this.#perform(entry, (owned) => owned.open(frame)),
      send: (payload: Uint8Array) => this.#perform(entry, (owned) => owned.send(payload)),
      capability: () => this.#capability(entry),
      close: () => {
        this.#drop(entry);
      },
    });
  }

  async #perform<T>(entry: Entry, action: (session: RelaySession) => Promise<T>): Promise<T> {
    try {
      if (!this.#current(entry) || !entry.session) throw relayError();
      const result = await action(entry.session);
      if (!this.#current(entry)) throw relayError();
      return result;
    } catch {
      this.#drop(entry);
      throw relayError();
    }
  }

  #current(entry: Entry): RelayAuthorityDevice | null {
    try {
      if (entry.closed || entry.epoch !== this.#epoch || this.#entries.get(entry.publicId) !== entry)
        throw relayError();
      const state = stateOf(this.#state());
      const peer = peerOf(this.#peer(entry.publicId), entry.publicId);
      if (
        state.workerEpoch !== entry.workerEpoch ||
        peer.deviceId !== entry.deviceId ||
        peer.keyGeneration !== entry.keyGeneration ||
        peer.phonePublicKey !== entry.phonePublicKey ||
        peer.pairKey !== entry.pairKey ||
        entry.session?.state() === 'closed'
      )
        throw relayError();
      return deviceOf(this.#device(entry.deviceId), entry.deviceId);
    } catch {
      this.#drop(entry);
      return null;
    }
  }

  #capability(entry: Entry): ConfirmedRelayCapability | null {
    if (!this.#current(entry) || entry.session?.state() !== 'confirmed') return null;
    if (entry.capability) return entry.capability;
    const capability = Object.freeze(Object.create(null) as object) as ConfirmedRelayCapability;
    entry.capability = capability;
    this.#capabilities.set(capability, entry);
    return capability;
  }

  principal(raw: unknown): Readonly<RelayPrincipal> | null {
    if (raw === null || typeof raw !== 'object') return null;
    const entry = this.#capabilities.get(raw);
    if (entry?.capability !== raw) return null;
    const device = this.#current(entry);
    if (!device || entry.session?.state() !== 'confirmed') return null;
    return Object.freeze({
      deviceId: entry.deviceId,
      kind: device.kind,
      connectionId: entry.connectionId,
      provenance: 'relay',
      address: `relay:${entry.deviceId}`,
    });
  }

  #drop(entry: Entry): void {
    entry.closed = true;
    if (this.#entries.get(entry.publicId) === entry) this.#entries.delete(entry.publicId);
    if (entry.capability) this.#capabilities.delete(entry.capability);
    entry.capability = null;
    if (entry.session?.state() !== 'closed') entry.session?.close();
    entry.session = null;
    entry.pairKey = null;
  }

  invalidate(): void {
    // Advance the owner epoch before cleanup, so callbacks from pending crypto are already obsolete.
    this.#epoch = {};
    for (const entry of [...this.#entries.values()]) this.#drop(entry);
    this.#capabilities = new WeakMap<object, Entry>();
  }

  /** The caller also removes/replaces the trusted registry grant when revoking a pairing permanently. */
  revoke(id: string): void {
    const entry = this.#entries.get(id);
    if (entry) this.#drop(entry);
  }

  toJSON(): Readonly<RelayAuthoritySnapshot> {
    let confirmed = 0;
    for (const entry of [...this.#entries.values()]) {
      if (this.#current(entry) && entry.session?.state() === 'confirmed') confirmed++;
    }
    const connections = this.#entries.size;
    return Object.freeze({ connections, pending: connections - confirmed, confirmed });
  }
}
