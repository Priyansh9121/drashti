/** Independent relay contract; no production imports or activation. */
export const RELAY_VERSION = 1;
export const MAX_RELAY_PAYLOAD = 32 * 1024;
export const MAX_COUNTER = (1n << 64n) - 1n;
export type RelayRole = 'host' | 'phone';
export const isRelayRole = (role: unknown): role is RelayRole => role === 'host' || role === 'phone';
export interface RelayContext {
  room: string;
  device: string;
  origin: string;
}
export interface RelayFrame {
  version: 1;
  room: string;
  device: string;
  session: string;
  direction: RelayRole;
  counter: string;
  box: string;
}
export const relayError = (): Error => new Error('Relay refused');

export const base64url = (value: Uint8Array): string => {
  let binary = '';
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
};
export const unbase64url = (value: string, length?: number): Uint8Array<ArrayBuffer> => {
  try {
    if (!/^[A-Za-z0-9_-]+$/u.test(value) || value.length > 65536) throw relayError();
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    const decoded = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if ((length !== undefined && decoded.length !== length) || base64url(decoded) !== value)
      throw relayError();
    return decoded;
  } catch {
    throw relayError();
  }
};
/** JSON arrays give length-delimited fields, including embedded delimiters. */
export const encodeParts = (...parts: readonly string[]): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(JSON.stringify(parts));

export const canonicalEndpoint = (value: string, allowReference = false): { url: string; origin: string } => {
  try {
    const url = new URL(value);
    if (
      url.href !== value ||
      /[\s\\%?#]/u.test(value) ||
      url.username !== '' ||
      url.password !== '' ||
      url.pathname !== '/relay/v1'
    )
      throw relayError();
    const reference =
      allowReference &&
      url.hostname === '127.0.0.1' &&
      (url.protocol === 'http:' || url.protocol === 'ws:') &&
      url.port !== '';
    const labels = url.hostname.split('.');
    if (!reference && url.protocol !== 'https:' && url.protocol !== 'wss:') throw relayError();
    if (
      !reference &&
      (labels.length < 2 ||
        labels.every((p) => /^\d+$/u.test(p)) ||
        labels.some((p) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(p)) ||
        /(?:^|\.)(?:localhost|local|internal|test)$/u.test(url.hostname))
    )
      throw relayError();
    const origin = `${reference ? 'http:' : 'https:'}//${url.host}`;
    return { url: `${reference ? 'ws:' : 'wss:'}//${url.host}/relay/v1`, origin };
  } catch {
    throw relayError();
  }
};
export const validateContext = (context: RelayContext): void => {
  unbase64url(context.room, 16);
  unbase64url(context.device, 16);
  const endpoint = canonicalEndpoint(`${context.origin}/relay/v1`);
  if (endpoint.origin !== context.origin) throw relayError();
};
/** Direction-specific constant prefix; each direction also has its own fresh session key. */
export const nonceFor = (role: unknown, counter: bigint): Uint8Array<ArrayBuffer> => {
  if (!isRelayRole(role) || counter < 0n || counter > MAX_COUNTER) throw relayError();
  const bytes = new Uint8Array(12);
  bytes.set([0x44, 0x52, 1, role === 'host' ? 0 : 1]);
  new DataView(bytes.buffer).setBigUint64(4, counter, false);
  return bytes;
};
/** Application kind/length stay inside ciphertext; zero padding has no entropy or secrets. */
export const packPayload = (kind: unknown, payload: Uint8Array): Uint8Array<ArrayBuffer> => {
  if (
    payload.length > MAX_RELAY_PAYLOAD ||
    (kind !== 'confirm' && kind !== 'data') ||
    (kind === 'confirm' && payload.length !== 0)
  )
    throw relayError();
  const bytes = new Uint8Array(Math.ceil((payload.length + 5) / 512) * 512);
  bytes[0] = kind === 'confirm' ? 0 : 1;
  new DataView(bytes.buffer).setUint32(1, payload.length, false);
  bytes.set(payload, 5);
  return bytes;
};
export const unpackPayload = (
  bytes: Uint8Array,
): { kind: 'confirm' | 'data'; payload: Uint8Array<ArrayBuffer> } => {
  if (
    bytes.length < 512 ||
    bytes.length % 512 !== 0 ||
    bytes.length > Math.ceil((MAX_RELAY_PAYLOAD + 5) / 512) * 512
  )
    throw relayError();
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1, false);
  const kind = bytes[0] === 0 ? 'confirm' : bytes[0] === 1 ? 'data' : null;
  if (
    kind === null ||
    length > MAX_RELAY_PAYLOAD ||
    (kind === 'confirm' && length !== 0) ||
    bytes.length !== Math.ceil((length + 5) / 512) * 512 ||
    bytes.subarray(length + 5).some((byte) => byte !== 0)
  )
    throw relayError();
  return { kind, payload: new Uint8Array(bytes.subarray(5, 5 + length)) };
};
export const frameHeader = (frame: {
  version: number;
  room: string;
  device: string;
  session: string;
  direction: unknown;
  counter: string;
}): Uint8Array<ArrayBuffer> => {
  if (
    frame.version !== RELAY_VERSION ||
    !isRelayRole(frame.direction) ||
    !/^(?:0|[1-9]\d{0,19})$/u.test(frame.counter) ||
    BigInt(frame.counter) > MAX_COUNTER
  )
    throw relayError();
  unbase64url(frame.room, 16);
  unbase64url(frame.device, 16);
  unbase64url(frame.session, 32);
  return encodeParts(
    'frame',
    String(frame.version),
    frame.room,
    frame.device,
    frame.session,
    frame.direction,
    frame.counter,
  );
};
