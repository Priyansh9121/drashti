import { RELAY_DEVICE_KINDS } from '../../../shared/phone-relay';
import { DEVICE_NAME_MAX, PAIRING_CODE_TTL_MS } from '../../../shared/network';
import type { DeviceKind } from '../../../shared/network';
import { cleanNameSchema } from '../../../shared/rename-name';
import { derivePairKey, randomId, verifyPairingProof } from '../../../shared/relay/crypto';
import type { PairBinding, RelayCryptoKey, RelayIdentity } from '../../../shared/relay/crypto';
import { relayError, validateContext } from '../../../shared/relay/protocol';
export interface RelayOffer {
  pairingId: string;
  secret: string;
  hostKey: string;
  room: string;
  origin: string;
  expiresAt: number;
}
export interface PairedRelayDevice {
  deviceId: string;
  kind: DeviceKind;
  name: string;
  phoneKey: string;
  pairKey: RelayCryptoKey;
}
interface OfferState {
  offer: RelayOffer;
  kind: DeviceKind;
  name: string;
  attempts: number;
  busy: boolean;
}

/** Operator-side, memory-only offer. No persistence/device repository mutation occurs here. */
export class RelayPairing {
  private offer: OfferState | undefined;
  private readonly identity: RelayIdentity;
  private readonly context: { room: string; origin: string };
  constructor(
    identity: RelayIdentity,
    context: { room: string; origin: string },
    private readonly now: () => number = Date.now,
  ) {
    validateContext({ ...context, device: randomId() });
    this.identity = { ...identity };
    this.context = { ...context };
  }
  begin(kind: DeviceKind, name: string): RelayOffer {
    // Chat invitations have separate existing authority/day/cap semantics; not individual offers.
    const parsed = cleanNameSchema(DEVICE_NAME_MAX).safeParse(name);
    if (!RELAY_DEVICE_KINDS.some((value) => value === kind) || !parsed.success) throw relayError();
    const offer: RelayOffer = {
      pairingId: randomId(),
      secret: randomId(32),
      hostKey: this.identity.publicKey,
      ...this.context,
      expiresAt: this.now() + PAIRING_CODE_TTL_MS,
    };
    this.offer = { offer, kind, name: parsed.data, attempts: 0, busy: false };
    return { ...offer };
  }
  cancel(): void {
    this.offer = undefined;
  }
  accept(rawBinding: PairBinding, proof: string): Promise<PairedRelayDevice> {
    const state = this.offer;
    if (!state || state.busy || !this.current(state)) return Promise.reject(relayError());
    // Reserve before the first await. A second call cannot consume or overwrite this reservation.
    state.busy = true;
    const binding = { ...rawBinding };
    state.attempts++;
    return this.finish(state, binding, proof)
      .catch(() => {
        throw relayError();
      })
      .finally(() => {
        if (this.offer === state) {
          state.busy = false;
          if (state.attempts >= 10 || !this.current(state)) this.offer = undefined;
        }
      });
  }
  private current(state: OfferState): boolean {
    return this.offer === state && state.attempts <= 10 && state.offer.expiresAt > this.now();
  }
  private async finish(state: OfferState, binding: PairBinding, proof: string): Promise<PairedRelayDevice> {
    const offer = state.offer;
    if (
      binding.origin !== offer.origin ||
      binding.room !== offer.room ||
      binding.pairingId !== offer.pairingId ||
      binding.hostKey !== offer.hostKey ||
      !(await verifyPairingProof(offer.secret, binding, proof))
    )
      throw relayError();
    if (!this.current(state)) throw relayError();
    const pairKey = await derivePairKey(this.identity, binding.phoneKey, offer.secret, binding);
    if (!this.current(state)) throw relayError();
    // Consume before handing authority to the caller. The caller must still apply access/operator/device ACLs.
    this.offer = undefined;
    return { deviceId: randomId(), kind: state.kind, name: state.name, phoneKey: binding.phoneKey, pairKey };
  }
}
