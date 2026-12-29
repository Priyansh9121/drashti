import {
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  X509Certificate,
} from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { z } from 'zod';
import { der, toPem } from '../../nodes/certificate';
import { readState, writePrivateState } from '../../files/state-file';
import { StreamKeyStore, type SecureStorage } from '../../stream/key-store';
import { validateCameraTls } from '../../wireless-camera/tls-config';

/*
 * The secure address for Remote and Stage phones (alpha.28). Drashti makes its own small authority, which a phone
 * trusts once (the owner's own step, in the phone's settings), and with it a certificate for this computer's
 * addresses, renewed whenever they change: the phone never has to trust again unless the authority itself is new.
 *
 * The authority can vouch for nothing on the internet. Its name constraints (critical) allow only private
 * addresses (10/8, 172.16/12, 192.168/16, 169.254/16, 127/8, fc00::/7, fe80::/10, ::1) and the names
 * `.local` and `localhost`: a phone that trusts it trusts it for those alone, so its key, were it ever copied, could
 * not stand in for a bank or a mail server.
 *
 * Keys. The authority's key is kept only with the system's secure storage (stream/key-store.ts, as stream keys and
 * camera certificates are) and is read only when the operator pairs a Remote or Stage device: never at start (a Mac
 * may ask for its password then; CI's Intel build waited for ever on that). The server certificate and its key are
 * kept as the node link's identity is (nodes/identity.ts): a private file in the data folder (owner-only), read at
 * start with no keychain. Neither is ever in the library, a backup, a report, the log, or a window; the network
 * worker gets the server certificate, its key and the authority's public certificate, never the authority's key.
 */

/** What the network worker listens with: the server certificate (then the authority), its key, the authority. */
export interface PhoneTlsFiles {
  /** The server certificate, then the authority's: the chain a phone is sent. */
  cert: string;
  key: string;
  /** The authority's certificate (public): what a phone downloads and trusts. */
  authority: string;
  /** SHA-256 of the authority's certificate, hexadecimal: what a phone's settings show to compare. */
  fingerprint: string;
  /** When the server certificate runs out (ms). */
  expiresAt: number;
}

export type PhoneTlsPrepared =
  | { ok: true; files: PhoneTlsFiles; made: 'kept' | 'renewed' | 'new-authority' }
  | { ok: false; message: string };

/** The names a server certificate is for. */
export interface PhoneNames {
  ips: string[];
  dns: string[];
}

export const PHONE_TLS_DIR = 'phone-tls';
const CERTIFICATE_FILE = 'certificate.json';
const AUTHORITY_KEY_FILE = 'authority-key.json';
const AUTHORITY_KEY = 'phone-authority';
const DAY = 24 * 3600 * 1000;
/** Apple's most for a TLS server certificate is 825 days; this stays under it. */
export const SERVER_CERTIFICATE_DAYS = 800;
export const AUTHORITY_YEARS = 10;
/** A server certificate with less than this left is renewed at the next pairing. */
export const RENEW_WITHIN_MS = 30 * DAY;

export const NO_SECURE_PHONES =
  'This computer’s secure storage for passwords is not available, so Drashti cannot keep the key that makes its secure address. Remote and Stage phones pair on the plain address (private Wi-Fi only) until it works.';
export const COULD_NOT_MAKE =
  'Drashti could not make the certificate for its secure address. Remote and Stage phones pair on the plain address (private Wi-Fi only) for now.';

// ---- DER --------------------------------------------------------------------------------

const { tlv, sequence, set, explicit, utf8, octets, bool, bits, oid, integer } = der;

const ECDSA_WITH_SHA256 = '1.2.840.10045.4.3.2';
const COMMON_NAME = '2.5.4.3';
const ORGANIZATION = '2.5.4.10';
const BASIC_CONSTRAINTS = '2.5.29.19';
const KEY_USAGE = '2.5.29.15';
const EXT_KEY_USAGE = '2.5.29.37';
const SERVER_AUTH = '1.3.6.1.5.5.7.3.1';
const SUBJECT_ALT_NAME = '2.5.29.17';
const NAME_CONSTRAINTS = '2.5.29.30';
const SUBJECT_KEY_ID = '2.5.29.14';
const AUTHORITY_KEY_ID = '2.5.29.35';

/** RFC 5280: UTCTime through 2049, GeneralizedTime from 2050. */
function validity(at: Date): Buffer {
  const text = at.toISOString().replace(/[-:T]/gu, '').replace(/\..*$/u, '');
  return at.getUTCFullYear() < 2050
    ? tlv(0x17, Buffer.from(`${text.slice(2)}Z`, 'ascii'))
    : tlv(0x18, Buffer.from(`${text}Z`, 'ascii'));
}

const extension = (id: string, critical: boolean, value: Buffer): Buffer =>
  critical ? sequence(oid(id), bool(true), octets(value)) : sequence(oid(id), octets(value));

/** An IP address as bytes (4 or 16), or null. */
function ipBytes(address: string): Buffer | null {
  const plain = address.replace(/^\[|\]$/gu, '').split('%')[0] ?? '';
  if (isIP(plain) === 4) return Buffer.from(plain.split('.').map(Number));
  if (isIP(plain) !== 6) return null;
  const [head = '', tail = ''] = plain.includes('::') ? plain.split('::') : [plain, ''];
  const part = (text: string) => (text === '' ? [] : text.split(':'));
  const left = part(head);
  const right = part(tail);
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  if (groups.length !== 8) return null;
  return Buffer.concat(groups.map((g) => Buffer.from(parseInt(g, 16).toString(16).padStart(4, '0'), 'hex')));
}

/** A permitted IP range: the address's bytes, then the mask's. */
function ipRange(address: string, prefix: number): Buffer {
  const bytes = ipBytes(address);
  if (!bytes) throw new Error('not an address');
  const mask = Buffer.alloc(bytes.length);
  for (let i = 0; i < prefix; i++) mask[i >> 3] = (mask[i >> 3] ?? 0) | (0x80 >> (i & 7));
  return Buffer.concat([bytes, mask]);
}

/** The private ranges the authority may vouch for (as addresses.ts's isLocalAddress allows), and no others. */
export const PERMITTED_RANGES: readonly [string, number][] = [
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['169.254.0.0', 16],
  ['127.0.0.0', 8],
  ['fc00::', 7],
  ['fe80::', 10],
  ['::1', 128],
];
export const PERMITTED_NAMES: readonly string[] = ['local', 'localhost'];

function nameConstraints(): Buffer {
  const subtrees = [
    ...PERMITTED_RANGES.map(([address, prefix]) => sequence(tlv(0x87, ipRange(address, prefix)))),
    ...PERMITTED_NAMES.map((name) => sequence(tlv(0x82, Buffer.from(name, 'ascii')))),
  ];
  // permittedSubtrees [0], constructed.
  return sequence(tlv(0xa0, Buffer.concat(subtrees)));
}

const keyId = (spki: Buffer): Buffer => createHash('sha1').update(spki).digest();

function serial(): Buffer {
  const bytes = randomBytes(16);
  bytes[0] = ((bytes[0] ?? 0) & 0x7f) | 0x01;
  return integer(bytes);
}

const name = (common: string): Buffer =>
  sequence(set(sequence(oid(ORGANIZATION), utf8('Drashti'))), set(sequence(oid(COMMON_NAME), utf8(common))));

function signed(tbs: Buffer, key: Parameters<typeof sign>[2]): Buffer {
  const algorithm = sequence(oid(ECDSA_WITH_SHA256));
  return sequence(tbs, algorithm, bits(sign('sha256', tbs, key)));
}

const fingerprintOf = (pem: string): string =>
  createHash('sha256').update(new X509Certificate(pem).raw).digest('hex');

/** The authority's fingerprint as a phone's settings show it: pairs of capitals, the first 16 (of 32). */
export const shortFingerprint = (hex: string): string =>
  (hex.toUpperCase().match(/../gu) ?? []).slice(0, 16).join(' ');

/** A new authority (10 years), name-constrained to private addresses and `.local`. */
export function makeAuthority(now = new Date()): { certPem: string; keyPem: string; fingerprint: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const publicBits = new X509PublicKey(spki).bitString;
  // A short tag (never a person's or a computer's name): phones list it, so two computers' are told apart.
  const subject = name(`Drashti phones ${randomBytes(2).toString('hex').toUpperCase()}`);
  const notBefore = new Date(now.getTime() - DAY);
  const notAfter = new Date(now.getTime());
  notAfter.setUTCFullYear(notAfter.getUTCFullYear() + AUTHORITY_YEARS);
  const tbs = sequence(
    explicit(0, integer(Buffer.from([2]))),
    serial(),
    sequence(oid(ECDSA_WITH_SHA256)),
    subject,
    sequence(validity(notBefore), validity(notAfter)),
    subject,
    spki,
    explicit(
      3,
      sequence(
        // An authority, with no authority below it.
        extension(BASIC_CONSTRAINTS, true, sequence(bool(true), integer(Buffer.from([0])))),
        // Certificates only (keyCertSign, cRLSign): never a server itself.
        extension(KEY_USAGE, true, bits(Buffer.from([0x06]), 1)),
        extension(NAME_CONSTRAINTS, true, nameConstraints()),
        extension(SUBJECT_KEY_ID, false, octets(keyId(publicBits))),
      ),
    ),
  );
  const certPem = toPem(signed(tbs, privateKey));
  return {
    certPem,
    keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    fingerprint: fingerprintOf(certPem),
  };
}

/** The public key's bits inside an SPKI (what key identifiers hash). */
class X509PublicKey {
  readonly bitString: Buffer;
  constructor(spki: Buffer) {
    // SEQUENCE { SEQUENCE algorithm, BIT STRING key }: the BIT STRING is the last element; its bytes after the
    // unused-bits byte are the key.
    const readLength = (at: number): { length: number; next: number } => {
      const first = spki[at] ?? 0;
      if (first < 0x80) return { length: first, next: at + 1 };
      const count = first & 0x7f;
      let length = 0;
      for (let i = 0; i < count; i++) length = length * 256 + (spki[at + 1 + i] ?? 0);
      return { length, next: at + 1 + count };
    };
    const outer = readLength(1);
    const algorithm = readLength(outer.next + 1);
    const keyAt = algorithm.next + algorithm.length;
    const key = readLength(keyAt + 1);
    this.bitString = spki.subarray(key.next + 1, key.next + key.length);
  }
}

/** A server certificate for these names, from the authority: 800 days, serverAuth, its own new P-256 key. */
export function makeServerCertificate(
  authority: { certPem: string; keyPem: string },
  names: PhoneNames,
  now = new Date(),
): { certPem: string; keyPem: string } {
  const issuerCert = new X509Certificate(authority.certPem);
  const issuerKey = createPrivateKey(authority.keyPem);
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const issuerSpki = issuerCert.publicKey.export({ type: 'spki', format: 'der' });
  const issuer = issuerSubject(issuerCert.raw);
  const alt: Buffer[] = [];
  for (const ip of names.ips) {
    const bytes = ipBytes(ip);
    if (bytes) alt.push(tlv(0x87, bytes));
  }
  for (const dns of names.dns) alt.push(tlv(0x82, Buffer.from(dns.toLowerCase(), 'ascii')));
  if (alt.length === 0) throw new Error('A server certificate needs a name.');
  const notBefore = new Date(now.getTime() - DAY);
  const notAfter = new Date(now.getTime() + SERVER_CERTIFICATE_DAYS * DAY);
  const tbs = sequence(
    explicit(0, integer(Buffer.from([2]))),
    serial(),
    sequence(oid(ECDSA_WITH_SHA256)),
    issuer,
    sequence(validity(notBefore), validity(notAfter)),
    name('Drashti'),
    spki,
    explicit(
      3,
      sequence(
        extension(BASIC_CONSTRAINTS, true, sequence()),
        // digitalSignature only (the TLS handshake).
        extension(KEY_USAGE, true, bits(Buffer.from([0x80]), 7)),
        extension(EXT_KEY_USAGE, false, sequence(oid(SERVER_AUTH))),
        extension(SUBJECT_ALT_NAME, false, sequence(...alt)),
        extension(SUBJECT_KEY_ID, false, octets(keyId(new X509PublicKey(spki).bitString))),
        // keyIdentifier [0], primitive.
        extension(
          AUTHORITY_KEY_ID,
          false,
          sequence(tlv(0x80, keyId(new X509PublicKey(issuerSpki).bitString))),
        ),
      ),
    ),
  );
  return {
    certPem: toPem(signed(tbs, issuerKey)),
    keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

/** The issuer's subject Name, as its own certificate's DER holds it (byte for byte, as chains are matched). */
function issuerSubject(raw: Buffer): Buffer {
  // Certificate: SEQUENCE { tbs SEQUENCE { [0] version, serial, algorithm, issuer, validity, subject, … } … }
  const element = (at: number): { start: number; end: number; body: number } => {
    const first = raw[at + 1] ?? 0;
    let length = first;
    let body = at + 2;
    if (first >= 0x80) {
      const count = first & 0x7f;
      length = 0;
      for (let i = 0; i < count; i++) length = length * 256 + (raw[at + 2 + i] ?? 0);
      body = at + 2 + count;
    }
    return { start: at, end: body + length, body };
  };
  const tbs = element(element(0).body);
  let at = tbs.body;
  // version [0], serial, algorithm, issuer, validity, subject: the subject is the sixth.
  for (let i = 0; i < 5; i++) at = element(at).end;
  const subject = element(at);
  return raw.subarray(subject.start, subject.end);
}

/** The names a server certificate needs now: this computer's IPv4 addresses, its `.local` name, and itself. */
export function phoneNames(addresses: readonly string[], localName: string | null): PhoneNames {
  const ips = [...new Set([...addresses.filter((a) => isIP(a) === 4), '127.0.0.1'])];
  const dns = ['localhost'];
  if (localName && /^[a-z0-9-]{1,63}\.local$/iu.test(localName)) dns.unshift(localName.toLowerCase());
  return { ips, dns };
}

/** Whether a server certificate is for every one of these names. */
export function covers(certPem: string, names: PhoneNames): boolean {
  try {
    const cert = new X509Certificate(certPem);
    return (
      names.ips.every((ip) => cert.checkIP(ip) !== undefined) &&
      names.dns.every((dns) => cert.checkHost(dns, { subject: 'never', wildcards: false }) !== undefined)
    );
  } catch {
    return false;
  }
}

const fileSchema = z
  .object({
    version: z.literal(1),
    authority: z
      .string()
      .min(1)
      .max(16 * 1024),
    cert: z
      .string()
      .min(1)
      .max(16 * 1024),
    key: z
      .string()
      .min(1)
      .max(16 * 1024),
  })
  .strict();

/**
 * Checked as the camera's certificates are (wireless-camera/tls-config.ts): a current chain the authority signed, for
 * this computer itself, with the key that matches; an authority that is one (and only one), with its constraints.
 */
function checked(raw: z.infer<typeof fileSchema>, now: number): PhoneTlsFiles | null {
  const chain = `${raw.cert.trim()}\n${raw.authority.trim()}\n`;
  const result = validateCameraTls({ origin: 'https://127.0.0.1:1', cert: chain, key: raw.key }, now);
  if (!result.ok) return null;
  try {
    const authority = new X509Certificate(raw.authority);
    if (!authority.ca || !authority.checkIssued(authority) || !authority.verify(authority.publicKey))
      return null;
  } catch {
    return null;
  }
  return {
    cert: result.config.cert,
    key: result.config.key,
    authority: raw.authority,
    fingerprint: fingerprintOf(raw.authority),
    expiresAt: result.expiresAt,
  };
}

/** Keeps the secure address's certificates (see the top of this file). */
export class PhoneTlsStore {
  private readonly dir: string;
  private readonly keys: StreamKeyStore;
  /** The last making, one after another: two at once would each keep an authority over the other's. */
  private making: Promise<unknown> = Promise.resolve();

  constructor(userData: string, storage: SecureStorage, forceUnavailable = false) {
    this.dir = join(userData, PHONE_TLS_DIR);
    this.keys = new StreamKeyStore(
      join(this.dir, AUTHORITY_KEY_FILE),
      storage,
      forceUnavailable,
      NO_SECURE_PHONES,
    );
  }

  private record(): z.infer<typeof fileSchema> | null {
    const read = readState(join(this.dir, CERTIFICATE_FILE), (raw) => {
      const parsed = fileSchema.safeParse(raw);
      return parsed.success ? parsed.data : null;
    });
    return read.status === 'ok' ? read.value : null;
  }

  /** The kept certificate while it is current: never asks the system's secure storage (Drashti's start reads it). */
  kept(now = Date.now()): PhoneTlsFiles | null {
    const record = this.record();
    return record ? checked(record, now) : null;
  }

  /** The kept authority, while it is current and outlives a new server certificate, with its key; else null. */
  private async keptAuthority(now: number): Promise<{ certPem: string; keyPem: string } | null> {
    const record = this.record();
    if (!record) return null;
    try {
      const cert = new X509Certificate(record.authority);
      const from = Date.parse(cert.validFrom);
      const to = Date.parse(cert.validTo);
      if (!cert.ca || !(from <= now) || !(to - now > SERVER_CERTIFICATE_DAYS * DAY)) return null;
      const keyPem = await this.keys.getLater(AUTHORITY_KEY);
      if (!keyPem || !cert.checkPrivateKey(createPrivateKey(keyPem))) return null;
      return { certPem: record.authority, keyPem };
    } catch {
      return null;
    }
  }

  /** The kept certificate, for these names and with a month or more left. */
  private fitting(names: PhoneNames, now: Date): PhoneTlsPrepared | null {
    const kept = this.kept(now.getTime());
    return kept && covers(kept.cert, names) && kept.expiresAt - now.getTime() >= RENEW_WITHIN_MS
      ? { ok: true, files: kept, made: 'kept' }
      : null;
  }

  /**
   * A certificate for these names with a month or more left: the kept one at once, or later a new one from the
   * authority (whose key the system's secure storage is asked for, so only when the operator pairs a Remote or Stage
   * device). With no authority key to be had (none yet, or no longer readable), a new authority, which phones trust
   * again.
   */
  prepare(names: PhoneNames, now = new Date()): PhoneTlsPrepared | Promise<PhoneTlsPrepared> {
    const kept = this.fitting(names, now);
    if (kept) return kept;
    const made = this.making.then(() => this.fitting(names, now) ?? this.make(names, now));
    this.making = made;
    return made;
  }

  private async make(names: PhoneNames, now: Date): Promise<PhoneTlsPrepared> {
    try {
      const status = await this.keys.statusLater();
      if (!status.available) return { ok: false, message: status.message ?? NO_SECURE_PHONES };
      let authority = await this.keptAuthority(now.getTime());
      const made: 'renewed' | 'new-authority' = authority ? 'renewed' : 'new-authority';
      if (!authority) {
        const fresh = makeAuthority(now);
        authority = { certPem: fresh.certPem, keyPem: fresh.keyPem };
      }
      const server = makeServerCertificate(authority, names, now);
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      if (made === 'new-authority') {
        const saved = await this.keys.setLater(AUTHORITY_KEY, authority.keyPem);
        if (!saved.ok) return { ok: false, message: saved.message };
      }
      const record = {
        version: 1 as const,
        authority: authority.certPem,
        cert: server.certPem,
        key: server.keyPem,
      };
      writePrivateState(join(this.dir, CERTIFICATE_FILE), JSON.stringify(record));
      const files = checked(record, now.getTime());
      if (!files) return { ok: false, message: COULD_NOT_MAKE };
      return { ok: true, files, made };
    } catch {
      return { ok: false, message: COULD_NOT_MAKE };
    }
  }
}
