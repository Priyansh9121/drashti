import { base64url, encodeParts, relayError, unbase64url, validateContext } from './protocol';
export type RelayCryptoKey = Awaited<ReturnType<typeof globalThis.crypto.subtle.importKey>>;

export interface RelayIdentity {
  privateKey: RelayCryptoKey;
  publicKey: string;
}
export interface PairBinding {
  origin: string;
  room: string;
  pairingId: string;
  hostKey: string;
  phoneKey: string;
}
const buffer = (value: Uint8Array): ArrayBuffer => new Uint8Array(value).buffer;

export const generateIdentity = async (): Promise<RelayIdentity> => {
  try {
    const pair = await globalThis.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
      'deriveBits',
    ]);
    return {
      privateKey: pair.privateKey,
      publicKey: base64url(new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', pair.publicKey))),
    };
  } catch {
    throw relayError();
  }
};
export const randomId = (bytes = 16): string => {
  if (bytes !== 16 && bytes !== 32) throw relayError();
  return base64url(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
};
export const hkdf = async (
  material: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> => {
  let capturedMaterial: ArrayBuffer | undefined;
  let capturedSalt: ArrayBuffer | undefined;
  let capturedInfo: ArrayBuffer | undefined;
  try {
    if (
      !Number.isInteger(length) ||
      length < 1 ||
      length > 255 * 32 ||
      material.length > 65536 ||
      salt.length > 65536 ||
      info.length > 65536
    )
      throw relayError();
    capturedMaterial = buffer(material);
    capturedSalt = buffer(salt);
    capturedInfo = buffer(info);
    const key = await globalThis.crypto.subtle.importKey('raw', capturedMaterial, 'HKDF', false, [
      'deriveBits',
    ]);
    return new Uint8Array(
      await globalThis.crypto.subtle.deriveBits(
        { name: 'HKDF', hash: 'SHA-256', salt: capturedSalt, info: capturedInfo },
        key,
        length * 8,
      ),
    );
  } catch {
    throw relayError();
  } finally {
    if (capturedMaterial) new Uint8Array(capturedMaterial).fill(0);
    if (capturedSalt) new Uint8Array(capturedSalt).fill(0);
    if (capturedInfo) new Uint8Array(capturedInfo).fill(0);
  }
};
const bindingBytes = (binding: PairBinding): Uint8Array<ArrayBuffer> => {
  validateContext({ origin: binding.origin, room: binding.room, device: binding.pairingId });
  const host = unbase64url(binding.hostKey, 65);
  const phone = unbase64url(binding.phoneKey, 65);
  if (host[0] !== 4 || phone[0] !== 4 || binding.hostKey === binding.phoneKey) throw relayError();
  return encodeParts(
    'pair',
    '1',
    binding.origin,
    binding.room,
    binding.pairingId,
    binding.hostKey,
    binding.phoneKey,
  );
};
const hmacKey = (bytes: Uint8Array): Promise<RelayCryptoKey> =>
  globalThis.crypto.subtle.importKey('raw', buffer(bytes), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
export const pairingProof = async (secret: string, binding: PairBinding): Promise<string> => {
  let bytes: Uint8Array | undefined;
  try {
    const transcript = bindingBytes(binding);
    bytes = unbase64url(secret, 32);
    const key = await hmacKey(bytes);
    return base64url(await authenticate(key, transcript));
  } catch {
    throw relayError();
  } finally {
    bytes?.fill(0);
  }
};
export const verifyPairingProof = async (
  secret: string,
  binding: PairBinding,
  proof: string,
): Promise<boolean> => {
  let bytes: Uint8Array | undefined;
  try {
    const transcript = bindingBytes(binding);
    const capturedProof = unbase64url(proof, 32);
    bytes = unbase64url(secret, 32);
    const key = await hmacKey(bytes);
    return await verifyAuthentication(key, transcript, capturedProof);
  } catch {
    return false;
  } finally {
    bytes?.fill(0);
  }
};
export const sharedSecret = async (
  identity: RelayIdentity,
  peerPublic: string,
): Promise<Uint8Array<ArrayBuffer>> => {
  try {
    const privateKey = identity.privateKey;
    const raw = unbase64url(peerPublic, 65);
    if (raw[0] !== 4) throw relayError();
    const peer = await globalThis.crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    return new Uint8Array(
      await globalThis.crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256),
    );
  } catch {
    throw relayError();
  }
};
export const derivePairKey = async (
  identity: RelayIdentity,
  peerPublic: string,
  secret: string,
  binding: PairBinding,
): Promise<RelayCryptoKey> => {
  let raw: Uint8Array | undefined;
  let derived: Uint8Array | undefined;
  try {
    const transcript = bindingBytes(binding);
    if (!(
      (identity.publicKey === binding.hostKey && peerPublic === binding.phoneKey) ||
      (identity.publicKey === binding.phoneKey && peerPublic === binding.hostKey)
    ))
      throw relayError();
    raw = await sharedSecret(identity, peerPublic);
    derived = await hkdf(raw, unbase64url(secret, 32), encodeParts('pair-key', base64url(transcript)), 32);
    return await hmacKey(derived);
  } catch {
    throw relayError();
  } finally {
    raw?.fill(0);
    derived?.fill(0);
  }
};
export const authenticate = async (
  key: RelayCryptoKey,
  value: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> => {
  try {
    return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, buffer(value)));
  } catch {
    throw relayError();
  }
};
export const verifyAuthentication = async (
  key: RelayCryptoKey,
  value: Uint8Array,
  proof: Uint8Array,
): Promise<boolean> => {
  try {
    return await globalThis.crypto.subtle.verify('HMAC', key, buffer(proof), buffer(value));
  } catch {
    return false;
  }
};
export const aesKey = async (
  material: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
): Promise<RelayCryptoKey> => {
  const bytes = await hkdf(material, salt, info, 32);
  try {
    return await globalThis.crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } catch {
    throw relayError();
  } finally {
    bytes.fill(0);
  }
};
export const digest = async (value: Uint8Array): Promise<string> => {
  try {
    return base64url(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', buffer(value))));
  } catch {
    throw relayError();
  }
};
