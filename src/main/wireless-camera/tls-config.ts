import { createPrivateKey, X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';
import { StreamKeyStore, type SecureStorage } from '../stream/key-store';

export interface CameraTlsConfig {
  origin: string;
  cert: string;
  key: string;
}
export type CameraTlsResult =
  { ok: true; config: CameraTlsConfig; expiresAt: number } | { ok: false; message: string };
const INVALID = 'Choose a current certificate and matching private key for the secure camera address.';
export const CAMERA_TLS_UNAVAILABLE =
  'Secure storage is not available on this computer. Drashti cannot keep the camera connection private until it is working.';
const schema = z
  .object({
    origin: z.string().min(1).max(300),
    cert: z
      .string()
      .min(1)
      .max(128 * 1024),
    key: z
      .string()
      .min(1)
      .max(64 * 1024),
  })
  .strict();

const serverUsage = (usages: readonly string[] | undefined): boolean =>
  usages?.includes('1.3.6.1.5.5.7.3.1') ?? true;

/** Validation proves the supplied name/key/date binding; it cannot grant trust in a phone's browser. */
export function validateCameraTls(raw: unknown, now = Date.now()): CameraTlsResult {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: INVALID };
  const config = parsed.data;
  try {
    const origin = new URL(config.origin);
    if (
      origin.protocol !== 'https:' ||
      origin.origin !== config.origin ||
      origin.username ||
      origin.password ||
      Number(origin.port || 443) < 1 ||
      Number(origin.port || 443) > 65535
    )
      return { ok: false, message: INVALID };
    const certificates = config.cert.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/gu);
    if (!certificates || certificates.length > 10) return { ok: false, message: INVALID };
    const chain = certificates.map((pem) => new X509Certificate(pem));
    const leaf = chain[0];
    if (!leaf || leaf.ca) return { ok: false, message: INVALID };
    for (const certificate of chain) {
      const from = Date.parse(certificate.validFrom);
      const to = Date.parse(certificate.validTo);
      if (!Number.isFinite(from) || !Number.isFinite(to) || from > now || to <= now)
        return { ok: false, message: INVALID };
    }
    for (let i = 0; i < chain.length - 1; i++) {
      const certificate = chain[i];
      const issuer = chain[i + 1];
      if (
        !certificate ||
        !issuer ||
        !issuer.ca ||
        !certificate.checkIssued(issuer) ||
        !certificate.verify(issuer.publicKey)
      )
        return { ok: false, message: INVALID };
    }
    const host = origin.hostname.replace(/^\[|\]$/gu, '');
    const named = isIP(host)
      ? leaf.checkIP(host)
      : leaf.checkHost(host, { subject: 'never', wildcards: false });
    if (!named || !serverUsage(leaf.keyUsage)) return { ok: false, message: INVALID };
    const key = createPrivateKey(config.key);
    if (!leaf.checkPrivateKey(key)) return { ok: false, message: INVALID };
    const type = key.asymmetricKeyType;
    if (type === 'rsa') {
      const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
      if (bits < 2048 || bits > 4096) return { ok: false, message: INVALID };
    } else if (type === 'ec') {
      if (!['prime256v1', 'secp384r1'].includes(key.asymmetricKeyDetails?.namedCurve ?? ''))
        return { ok: false, message: INVALID };
    } else return { ok: false, message: INVALID };
    return {
      ok: true,
      config: {
        origin: origin.origin,
        cert: chain.map((certificate) => certificate.toString()).join('\n'),
        key: key.export({ type: 'pkcs8', format: 'pem' }).toString(),
      },
      expiresAt: Math.min(...chain.map((certificate) => Date.parse(certificate.validTo))),
    };
  } catch {
    return { ok: false, message: INVALID };
  }
}

/** Reuses the app's private, atomic, OS-encrypted key store; opening a dialog never decrypts or asks the keychain. */
export class CameraTlsStore {
  private readonly keys: StreamKeyStore;
  constructor(file: string, storage: SecureStorage, unavailable = false) {
    this.keys = new StreamKeyStore(file, storage, unavailable, CAMERA_TLS_UNAVAILABLE);
  }
  configured(): boolean {
    return this.keys.has('camera-tls');
  }
  save(raw: unknown, allowed: () => boolean): { ok: true } | { ok: false; message: string } {
    const checked = validateCameraTls(raw);
    if (!checked.ok) return checked;
    if (!allowed())
      return { ok: false, message: 'Only the operator in Pro Mode can change camera connections.' };
    try {
      return this.keys.set('camera-tls', JSON.stringify(checked.config));
    } catch {
      return { ok: false, message: CAMERA_TLS_UNAVAILABLE };
    }
  }
  /** Only an explicit Start from Pro Mode calls this; credentials never go to a renderer. */
  async read(): Promise<CameraTlsResult> {
    const raw = await this.keys.getLater('camera-tls');
    if (!raw) return { ok: false, message: CAMERA_TLS_UNAVAILABLE };
    try {
      return validateCameraTls(JSON.parse(raw) as unknown);
    } catch {
      return { ok: false, message: INVALID };
    }
  }
  forget(allowed: () => boolean): boolean {
    if (!allowed()) return false;
    try {
      this.keys.remove('camera-tls');
      return true;
    } catch {
      return false;
    }
  }
}
