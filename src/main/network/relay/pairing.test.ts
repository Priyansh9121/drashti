import { createHmac } from 'node:crypto';
import { encodeParts, unbase64url } from '../../../shared/relay/protocol';
import { describe, expect, it } from 'vitest';
import { generateIdentity, pairingProof, randomId } from '../../../shared/relay/crypto';
import type { DeviceKind } from '../../../shared/network';
import type { RelayOffer } from './pairing';
import { RelayPairing } from './pairing';

const fixture = async () => {
  let now = 1000;
  const host = await generateIdentity();
  const phone = await generateIdentity();
  const pairing = new RelayPairing(host, { room: randomId(), origin: 'https://relay.example' }, () => now);
  const bind = (offer: RelayOffer) => ({
    origin: offer.origin,
    room: offer.room,
    pairingId: offer.pairingId,
    hostKey: offer.hostKey,
    phoneKey: phone.publicKey,
  });
  return {
    pairing,
    bind,
    setNow: (value: number) => {
      now = value;
    },
  };
};

describe('operator-issued encrypted relay pairing', () => {
  it('refuses removed announcement and separate chat invitation authority', async () => {
    const { pairing } = await fixture();
    for (const kind of ['announcements', 'chat']) {
      expect(() => pairing.begin(kind as DeviceKind, 'Placeholder')).toThrow('Relay refused');
    }
  });
  it('matches Node HMAC on the exact canonical pairing transcript', async () => {
    const host = await generateIdentity();
    const phone = await generateIdentity();
    const secret = randomId(32);
    const binding = {
      origin: 'https://relay.example',
      room: randomId(),
      pairingId: randomId(),
      hostKey: host.publicKey,
      phoneKey: phone.publicKey,
    };
    const proof = await pairingProof(secret, binding);
    const expected = createHmac('sha256', Buffer.from(unbase64url(secret, 32)))
      .update(
        encodeParts(
          'pair',
          '1',
          binding.origin,
          binding.room,
          binding.pairingId,
          binding.hostKey,
          binding.phoneKey,
        ),
      )
      .digest('base64url');
    expect(proof).toBe(expected);
  });
  it('keeps operator kind/name and accepts one valid proof exactly once', async () => {
    const { pairing, bind } = await fixture();
    const offer = pairing.begin('remote', 'Placeholder phone');
    const binding = bind(offer);
    expect(offer.expiresAt).toBe(121000);
    const proof = await pairingProof(offer.secret, binding);
    const paired = await pairing.accept(binding, proof);
    expect(paired.kind).toBe('remote');
    expect(paired.name).toBe('Placeholder phone');
    expect(paired.phoneKey).toBe(binding.phoneKey);
    expect(paired.pairKey.extractable).toBe(false);
    await expect(pairing.accept(binding, proof)).rejects.toThrow('Relay refused');
  });
  it('reserves one-use authority synchronously against concurrent valid proofs', async () => {
    const { pairing, bind } = await fixture();
    const offer = pairing.begin('remote', 'Placeholder');
    const binding = bind(offer);
    const proof = await pairingProof(offer.secret, binding);
    const results = await Promise.allSettled([
      pairing.accept(binding, proof),
      pairing.accept(binding, proof),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('refuses an offer that expires while native proof verification is pending', async () => {
    const { pairing, bind, setNow } = await fixture();
    const offer = pairing.begin('remote', 'Placeholder');
    const binding = bind(offer);
    const proof = await pairingProof(offer.secret, binding);
    const pending = pairing.accept(binding, proof);
    setNow(offer.expiresAt);
    await expect(pending).rejects.toThrow('Relay refused');
  });
  it('expires at the exact two-minute boundary and cancels in-flight acceptance', async () => {
    const { pairing, bind, setNow } = await fixture();
    const offer = pairing.begin('remote', 'Placeholder');
    const binding = bind(offer);
    const proof = await pairingProof(offer.secret, binding);
    setNow(offer.expiresAt);
    await expect(pairing.accept(binding, proof)).rejects.toThrow('Relay refused');
    setNow(1000);
    const next = pairing.begin('remote', 'Placeholder');
    const nextBinding = bind(next);
    const nextProof = await pairingProof(next.secret, nextBinding);
    const pending = pairing.accept(nextBinding, nextProof);
    pairing.cancel();
    await expect(pending).rejects.toThrow('Relay refused');
  });
  it('drops an offer after ten wrong proofs and supersedes old offers', async () => {
    const { pairing, bind } = await fixture();
    const offer = pairing.begin('remote', 'Placeholder');
    const binding = bind(offer);
    const good = await pairingProof(offer.secret, binding);
    for (let i = 0; i < 10; i++)
      await expect(pairing.accept(binding, randomId(32))).rejects.toThrow('Relay refused');
    await expect(pairing.accept(binding, good)).rejects.toThrow('Relay refused');
    const old = pairing.begin('remote', 'Placeholder');
    const oldBinding = bind(old);
    const oldProof = await pairingProof(old.secret, oldBinding);
    pairing.begin('stage', 'Other placeholder');
    await expect(pairing.accept(oldBinding, oldProof)).rejects.toThrow('Relay refused');
  });
});
