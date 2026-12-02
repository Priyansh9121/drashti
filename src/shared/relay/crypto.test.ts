import { describe, expect, it } from 'vitest';
import {
  authenticate,
  derivePairKey,
  generateIdentity,
  hkdf,
  pairingProof,
  randomId,
  sharedSecret,
  verifyAuthentication,
  verifyPairingProof,
} from './crypto';
import type { PairBinding } from './crypto';
import { base64url, encodeParts, unbase64url } from './protocol';

const hex = (value: string): Uint8Array =>
  Uint8Array.from(value.match(/../gu) ?? [], (pair) => Number.parseInt(pair, 16));
const asHex = (value: Uint8Array): string =>
  Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');

describe('native relay cryptography', () => {
  it('captures HKDF salt and info before asynchronous key import', async () => {
    const material = new Uint8Array(32).fill(1);
    const salt = new Uint8Array(32).fill(2);
    const info = new Uint8Array([3]);
    const expected = await hkdf(material, salt, info, 32);
    const pending = hkdf(material, salt, info, 32);
    salt.fill(9);
    info.fill(9);
    expect(await pending).toEqual(expected);
  });
  it('captures the pairing transcript before asynchronous HMAC import', async () => {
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
    const expected = await pairingProof(secret, binding);
    const captured = { ...binding };
    const pending = pairingProof(secret, binding);
    binding.origin = 'https://changed.example';
    expect(await pending).toBe(expected);
    const checking = verifyPairingProof(secret, captured, expected);
    captured.origin = 'https://changed.example';
    expect(await checking).toBe(true);
  });
  it('captures the private key reference before asynchronous peer import', async () => {
    const identity = await generateIdentity();
    const peer = await generateIdentity();
    const replacement = await generateIdentity();
    const expected = await sharedSecret(identity, peer.publicKey);
    const pending = sharedSecret(identity, peer.publicKey);
    identity.privateKey = replacement.privateKey;
    expect(await pending).toEqual(expected);
  });
  it('matches RFC5869 appendix A.1 HKDF-SHA256 known answer', async () => {
    // https://www.rfc-editor.org/rfc/rfc5869.html#appendix-A.1
    const actual = await hkdf(
      new Uint8Array(22).fill(0x0b),
      hex('000102030405060708090a0b0c'),
      hex('f0f1f2f3f4f5f6f7f8f9'),
      42,
    );
    expect(asHex(actual)).toBe(
      '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865',
    );
  });
  it('creates nonextractable P256 identities and agrees both ways', async () => {
    const host = await generateIdentity();
    const phone = await generateIdentity();
    expect(host.privateKey.extractable).toBe(false);
    expect(unbase64url(host.publicKey, 65)[0]).toBe(4);
    expect(await sharedSecret(host, phone.publicKey)).toEqual(await sharedSecret(phone, host.publicKey));
    await expect(globalThis.crypto.subtle.exportKey('jwk', host.privateKey)).rejects.toThrow();
    await expect(sharedSecret(host, base64url(new Uint8Array(65)))).rejects.toThrow('Relay refused');
  });
  it('authenticates both static keys and full pairing context, agrees on a nonextractable pair key', async () => {
    const host = await generateIdentity();
    const phone = await generateIdentity();
    const secret = randomId(32);
    const binding: PairBinding = {
      origin: 'https://relay.example',
      room: randomId(),
      pairingId: randomId(),
      hostKey: host.publicKey,
      phoneKey: phone.publicKey,
    };
    const proof = await pairingProof(secret, binding);
    expect(await verifyPairingProof(secret, binding, proof)).toBe(true);
    for (const changed of [
      { ...binding, origin: 'https://other.example' },
      { ...binding, room: randomId() },
      { ...binding, hostKey: phone.publicKey },
      { ...binding, phoneKey: host.publicKey },
      { ...binding, pairingId: randomId() },
    ])
      expect(await verifyPairingProof(secret, changed, proof)).toBe(false);
    expect(await verifyPairingProof(randomId(32), binding, proof)).toBe(false);
    const hostKey = await derivePairKey(host, phone.publicKey, secret, binding);
    const phoneKey = await derivePairKey(phone, host.publicKey, secret, binding);
    const message = encodeParts('placeholder');
    const mac = await authenticate(hostKey, message);
    expect(await verifyAuthentication(phoneKey, message, mac)).toBe(true);
    expect(hostKey.extractable).toBe(false);
    expect(await verifyAuthentication(phoneKey, encodeParts('other'), mac)).toBe(false);
  });
});
