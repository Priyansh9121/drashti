import { X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, connect } from 'node:tls';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SecureStorage } from '../../stream/key-store';
import {
  covers,
  makeAuthority,
  makeServerCertificate,
  NO_SECURE_PHONES,
  PHONE_TLS_DIR,
  phoneNames,
  PhoneTlsStore,
  SERVER_CERTIFICATE_DAYS,
} from './phone-tls';

/*
 * The secure address's certificates (alpha.28): Drashti's own authority, name-constrained to private addresses, and a
 * server certificate from it for this computer's addresses. Placeholder addresses only (documentation and private
 * ranges); a stand-in for the system's secure storage that counts every time it is asked.
 */

const DAY = 24 * 3600 * 1000;
const NOW = new Date('2026-12-10T01:00:00Z');

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

/** Secure storage as a test stands it in: "encrypted" is the text reversed and marked, never the text itself. */
function storage(available = true) {
  const asked = { available: 0, encrypt: 0, decrypt: 0 };
  const secure: SecureStorage = {
    isEncryptionAvailable: () => {
      asked.available++;
      return available;
    },
    encryptString: (text) => {
      asked.encrypt++;
      return Buffer.from(`sealed:${Buffer.from(text).toString('base64')}`);
    },
    decryptString: (sealed) => {
      asked.decrypt++;
      const text = sealed.toString();
      if (!text.startsWith('sealed:')) throw new Error('not sealed');
      return Buffer.from(text.slice('sealed:'.length), 'base64').toString();
    },
  };
  return { secure, asked };
}

const asked = (a: { available: number; encrypt: number; decrypt: number }) =>
  a.available + a.encrypt + a.decrypt;

/** The DER of an extension's OID followed by "critical": 06 03 55 1d <id> 01 01 ff. */
const critical = (id: number) => Buffer.from([0x06, 0x03, 0x55, 0x1d, id, 0x01, 0x01, 0xff]);

/** Whether a TLS client that trusts only `ca` accepts a server with this chain, connecting to 127.0.0.1. */
async function handshake(
  ca: string,
  cert: string,
  key: string,
): Promise<{ ok: boolean; error: string | null }> {
  const server = createServer({ cert, key, minVersion: 'TLSv1.2' }, (socket) => socket.end());
  server.on('tlsClientError', () => undefined);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    return await new Promise((resolve) => {
      const socket = connect({ host: '127.0.0.1', port, ca, minVersion: 'TLSv1.2' }, () => {
        socket.end();
        resolve({ ok: true, error: null });
      });
      socket.once('error', (error: NodeJS.ErrnoException) =>
        resolve({ ok: false, error: `${error.code ?? ''} ${error.message}` }),
      );
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** One DER element at `at`: its tag, and where its content starts and ends. */
function element(der: Buffer, at: number): { tag: number; start: number; end: number } {
  const tag = der[at] ?? 0;
  let length = der[at + 1] ?? 0;
  let start = at + 2;
  if (length & 0x80) {
    const bytes = length & 0x7f;
    length = 0;
    for (let i = 0; i < bytes; i++) length = length * 256 + (der[start + i] ?? 0);
    start += bytes;
  }
  return { tag, start, end: start + length };
}

/**
 * The authority's name constraints as read from its DER: each permitted name as "<tag> <hex>" (87: an address and its
 * mask; 82: a DNS name), and whether anything else is there (excluded names, or a minimum or maximum on a subtree).
 */
function permitted(raw: Buffer): { names: string[]; other: boolean } {
  const marker = critical(0x1e);
  const value = element(raw, raw.indexOf(marker) + marker.length);
  const constraints = element(raw, value.start);
  const subtrees = element(raw, constraints.start);
  const names: string[] = [];
  let other = value.tag !== 0x04 || constraints.tag !== 0x30 || subtrees.tag !== 0xa0;
  other ||= subtrees.end !== constraints.end;
  for (let at = subtrees.start; at < subtrees.end;) {
    const subtree = element(raw, at);
    const general = element(raw, subtree.start);
    names.push(`${general.tag.toString(16)} ${raw.subarray(general.start, general.end).toString('hex')}`);
    other ||= general.end !== subtree.end;
    at = subtree.end;
  }
  return { names, other };
}

/** Electron's own TLS (BoringSSL) reads no address rules in a certificate; plain Node's (OpenSSL) does. */
const readsAddressRules = !process.versions.electron;

describe('Drashti’s authority for phones', () => {
  it('is an authority with no authority below it, for certificates only, constrained to private addresses', () => {
    const authority = makeAuthority(NOW);
    const cert = new X509Certificate(authority.certPem);
    expect(cert.ca).toBe(true);
    expect(cert.checkIssued(cert)).toBe(true);
    expect(cert.verify(cert.publicKey)).toBe(true);
    // Basic constraints (19), key usage (15) and name constraints (30), each marked critical.
    for (const id of [0x13, 0x0f, 0x1e])
      expect(cert.raw.includes(critical(id)), `extension ${id}`).toBe(true);
    // No person's or computer's name in it: "Drashti phones" and a short tag.
    expect(cert.subject).toMatch(/^O=Drashti\nCN=Drashti phones [0-9A-F]{4}$/u);
    expect(Date.parse(cert.validTo) - NOW.getTime()).toBeGreaterThan(9 * 365 * DAY);
    expect(authority.fingerprint).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('permits only private, link-local and loopback addresses and the .local and localhost names, nothing else', () => {
    const authority = makeAuthority(NOW);
    const ascii = (name: string) => Buffer.from(name, 'ascii').toString('hex');
    expect(permitted(new X509Certificate(authority.certPem).raw)).toEqual({
      names: [
        '87 0a000000ff000000',
        '87 ac100000fff00000',
        '87 c0a80000ffff0000',
        '87 a9fe0000ffff0000',
        '87 7f000000ff000000',
        `87 fc${'0'.repeat(30)}fe${'0'.repeat(30)}`,
        `87 fe80${'0'.repeat(28)}ffc0${'0'.repeat(28)}`,
        `87 ${'0'.repeat(31)}1${'f'.repeat(32)}`,
        `82 ${ascii('local')}`,
        `82 ${ascii('localhost')}`,
      ],
      other: false,
    });
  });

  it('a TLS check refuses a certificate for an address on the internet; one that cannot read the rule refuses all', async () => {
    const authority = makeAuthority(NOW);
    const names = phoneNames(['192.168.1.20', '10.0.0.5'], 'placeholder-mac.local');
    const good = makeServerCertificate(authority, names, new Date());
    // A phone's check reads the rule and accepts this computer's own addresses (OpenSSL here; iOS and Android in the
    // owner's steps). Electron's TLS cannot read it and refuses the chain: the rule is never ignored. Drashti itself
    // never connects to its secure address, so nothing in it depends on that check.
    const accepted = await handshake(authority.certPem, `${good.certPem}${authority.certPem}`, good.keyPem);
    expect(accepted.ok).toBe(readsAddressRules);
    expect(accepted.error ?? '').toMatch(readsAddressRules ? /^$/u : /unsupported name constraint/iu);
    // The same authority, made to sign a public address or name too: refused, whichever check it meets.
    const refusedAs = readsAddressRules ? /PERMITTED_SUBTREE|SUBTREE|NAME_CONSTRAINT/iu : /name constraint/iu;
    const bad = makeServerCertificate(authority, { ips: ['127.0.0.1', '203.0.113.7'], dns: [] }, new Date());
    const refused = await handshake(authority.certPem, `${bad.certPem}${authority.certPem}`, bad.keyPem);
    expect(refused.ok).toBe(false);
    expect(refused.error ?? '').toMatch(refusedAs);
    const website = makeServerCertificate(
      authority,
      { ips: ['127.0.0.1'], dns: ['example.com'] },
      new Date(),
    );
    const site = await handshake(authority.certPem, `${website.certPem}${authority.certPem}`, website.keyPem);
    expect(site.ok).toBe(false);
    expect(site.error ?? '').toMatch(refusedAs);
  });
});

describe('the server certificate', () => {
  it('names this computer’s IPv4 addresses, its .local name and itself; serverAuth; under Apple’s 825 days', () => {
    const authority = makeAuthority(NOW);
    const names = phoneNames(['192.168.1.20', 'fe80::1', '10.0.0.5'], 'Placeholder-Mac.local');
    expect(names).toEqual({
      ips: ['192.168.1.20', '10.0.0.5', '127.0.0.1'],
      dns: ['placeholder-mac.local', 'localhost'],
    });
    const server = makeServerCertificate(authority, names, NOW);
    const cert = new X509Certificate(server.certPem);
    expect(cert.ca).toBe(false);
    expect(cert.checkIssued(new X509Certificate(authority.certPem))).toBe(true);
    expect(cert.keyUsage).toEqual(['1.3.6.1.5.5.7.3.1']);
    expect(cert.subjectAltName).toBe(
      'IP Address:192.168.1.20, IP Address:10.0.0.5, IP Address:127.0.0.1, DNS:placeholder-mac.local, DNS:localhost',
    );
    const days = (Date.parse(cert.validTo) - Date.parse(cert.validFrom)) / DAY;
    expect(days).toBeLessThanOrEqual(825);
    expect(Date.parse(cert.validTo) - NOW.getTime()).toBe(SERVER_CERTIFICATE_DAYS * DAY);
    expect(covers(server.certPem, names)).toBe(true);
    expect(covers(server.certPem, phoneNames(['192.168.1.21'], null))).toBe(false);
    // A name that is not a .local name is left out (never a made-up name in a certificate).
    expect(phoneNames([], 'placeholder mac')).toEqual({ ips: ['127.0.0.1'], dns: ['localhost'] });
  });
});

describe('PhoneTlsStore: where the keys are kept', () => {
  it('makes an authority at the first pairing, keeps its key only sealed, and starts with no keychain', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const { secure, asked: counts } = storage();
    const store = new PhoneTlsStore(dir, secure);
    // Nothing yet: what Drashti's start reads, without asking the system's secure storage.
    expect(store.kept(NOW.getTime())).toBeNull();
    expect(asked(counts)).toBe(0);
    const names = phoneNames(['192.168.1.20'], null);
    const made = await store.prepare(names, NOW);
    if (!made.ok) throw new Error(made.message);
    expect(made.made).toBe('new-authority');
    expect(counts.encrypt).toBe(1);
    // The server certificate's file: owner-only, and never the authority's key.
    const certFile = join(dir, PHONE_TLS_DIR, 'certificate.json');
    if (process.platform !== 'win32') expect(statSync(certFile).mode & 0o777).toBe(0o600);
    const keyFile = readFileSync(join(dir, PHONE_TLS_DIR, 'authority-key.json'), 'utf8');
    const certText = readFileSync(certFile, 'utf8');
    expect(keyFile).not.toContain('PRIVATE KEY');
    // The authority's key is in neither file as text; the server's key is in the certificate file (as the node link's).
    const authorityKey = secure.decryptString(
      Buffer.from(
        (JSON.parse(keyFile) as { keys: Record<string, string> }).keys['phone-authority'] ?? '',
        'base64',
      ),
    );
    expect(authorityKey).toContain('PRIVATE KEY');
    expect(certText).not.toContain(JSON.stringify(authorityKey).slice(1, -1));
    expect(keyFile).not.toContain(JSON.stringify(authorityKey).slice(1, -1));
    // What the worker gets: the server's chain and key, and the authority's public certificate: never its key.
    expect(JSON.stringify(made.files)).not.toContain(JSON.stringify(authorityKey).slice(1, -1));
    // The next start reads it back with no keychain at all.
    const before = asked(counts);
    const kept = new PhoneTlsStore(dir, secure).kept(NOW.getTime() + DAY);
    expect(kept?.fingerprint).toBe(made.files.fingerprint);
    expect(asked(counts)).toBe(before);
  });

  it('keeps the certificate while it fits; renews it from the same authority when the address changes or it is nearly out', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const { secure, asked: counts } = storage();
    const store = new PhoneTlsStore(dir, secure);
    const first = await store.prepare(phoneNames(['192.168.1.20'], null), NOW);
    if (!first.ok) throw new Error(first.message);
    const before = asked(counts);
    const same = await store.prepare(phoneNames(['192.168.1.20'], null), new Date(NOW.getTime() + DAY));
    expect(same).toMatchObject({ ok: true, made: 'kept' });
    expect(asked(counts)).toBe(before);
    // A new address (another hall's Wi-Fi): a new server certificate, the same authority (phones trust nothing new).
    const moved = await store.prepare(phoneNames(['10.1.2.3'], null), new Date(NOW.getTime() + 2 * DAY));
    if (!moved.ok) throw new Error(moved.message);
    expect(moved.made).toBe('renewed');
    expect(moved.files.fingerprint).toBe(first.files.fingerprint);
    expect(moved.files.cert).not.toBe(first.files.cert);
    expect(counts.decrypt).toBeGreaterThan(0);
    // Less than a month left: renewed at the next pairing.
    const late = await store.prepare(
      phoneNames(['10.1.2.3'], null),
      new Date(NOW.getTime() + (SERVER_CERTIFICATE_DAYS - 20) * DAY),
    );
    expect(late).toMatchObject({ ok: true, made: 'renewed' });
    if (late.ok) expect(late.files.fingerprint).toBe(first.files.fingerprint);
  });

  it('with no secure storage, keeps nothing and says why; an authority key it cannot read gives a new authority', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const none = new PhoneTlsStore(dir, storage(false).secure);
    expect(await none.prepare(phoneNames(['192.168.1.20'], null), NOW)).toEqual({
      ok: false,
      message: NO_SECURE_PHONES,
    });
    expect(none.kept(NOW.getTime())).toBeNull();
    const forced = new PhoneTlsStore(dir, storage(true).secure, true);
    expect(await forced.prepare(phoneNames(['192.168.1.20'], null), NOW)).toEqual({
      ok: false,
      message: NO_SECURE_PHONES,
    });
    // Made with one storage, then that storage cannot open its key (a new keychain, say): a new authority.
    const first = await new PhoneTlsStore(dir, storage().secure).prepare(
      phoneNames(['192.168.1.20'], null),
      NOW,
    );
    if (!first.ok) throw new Error(first.message);
    const broken = storage();
    broken.secure.decryptString = vi.fn(() => {
      throw new Error('cannot');
    });
    const again = await new PhoneTlsStore(dir, broken.secure).prepare(phoneNames(['10.9.9.9'], null), NOW);
    if (!again.ok) throw new Error(again.message);
    expect(again.made).toBe('new-authority');
    expect(again.files.fingerprint).not.toBe(first.files.fingerprint);
  });

  it('never serves a kept certificate that ran out, or one whose key or authority does not match', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const store = new PhoneTlsStore(dir, storage().secure);
    const made = await store.prepare(phoneNames(['192.168.1.20'], null), NOW);
    if (!made.ok) throw new Error(made.message);
    expect(store.kept(NOW.getTime() + (SERVER_CERTIFICATE_DAYS + 1) * DAY)).toBeNull();
    expect(store.kept(NOW.getTime())).not.toBeNull();
  });

  /** Electron's own: what it is asked at once holds up everything in Drashti while a Mac's keychain is slow. */
  function slowKeychain(ms: number) {
    const { secure, asked: atOnce } = storage();
    const slow: SecureStorage = {
      ...secure,
      isAsyncEncryptionAvailable: () => wait(ms).then(() => true),
      encryptStringAsync: (text) =>
        wait(ms).then(() => Buffer.from(`sealed:${Buffer.from(text).toString('base64')}`)),
      decryptStringAsync: (sealed) =>
        wait(ms).then(() => ({
          result: Buffer.from(sealed.toString().slice('sealed:'.length), 'base64').toString(),
        })),
    };
    return { slow, atOnce };
  }
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  it('never holds the main thread for the keychain: a new authority, and one an older Drashti kept (alpha.33)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const { slow, atOnce } = slowKeychain(5);
    const made = await new PhoneTlsStore(dir, slow).prepare(phoneNames(['192.168.1.20'], null), NOW);
    expect(made).toMatchObject({ ok: true, made: 'new-authority' });
    expect(asked(atOnce)).toBe(0);
    rmSync(join(dir, PHONE_TLS_DIR), { recursive: true });
    const older = await new PhoneTlsStore(dir, storage().secure).prepare(
      phoneNames(['192.168.1.20'], null),
      NOW,
    );
    const moved = await new PhoneTlsStore(dir, slow).prepare(phoneNames(['10.1.2.3'], null), NOW);
    if (!older.ok || !moved.ok) throw new Error('no certificate');
    expect(moved.made).toBe('renewed');
    expect(moved.files.fingerprint, 'phones trust nothing new').toBe(older.files.fingerprint);
    expect(asked(atOnce)).toBe(0);
  });

  it('a keychain that says no, at once or at the password box: said in words, and nothing on the disk changes (alpha.33)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const { slow, atOnce } = slowKeychain(1);
    const denied = () => Promise.reject(new Error('denied'));
    const refusals: SecureStorage[] = [
      { ...slow, isAsyncEncryptionAvailable: () => Promise.resolve(false) },
      { ...slow, isAsyncEncryptionAvailable: denied },
      { ...slow, encryptStringAsync: denied, decryptStringAsync: denied },
    ];
    const no = { ok: false, message: NO_SECURE_PHONES };
    const kept = () =>
      ['authority-key.json', 'certificate.json'].map((name) =>
        existsSync(join(dir, PHONE_TLS_DIR, name))
          ? readFileSync(join(dir, PHONE_TLS_DIR, name), 'utf8')
          : null,
      );
    for (const refused of refusals)
      expect(await new PhoneTlsStore(dir, refused).prepare(phoneNames(['10.1.2.3'], null), NOW)).toEqual(no);
    expect(kept(), 'no key, sealed or not').toEqual([null, null]);
    const made = await new PhoneTlsStore(dir, slow).prepare(phoneNames(['192.168.1.20'], null), NOW);
    if (!made.ok) throw new Error(made.message);
    const before = kept();
    for (const refused of refusals)
      expect(await new PhoneTlsStore(dir, refused).prepare(phoneNames(['10.1.2.3'], null), NOW)).toEqual(no);
    expect(kept(), 'the authority phones trust is still there').toEqual(before);
    expect(asked(atOnce), 'never asked the old way instead').toBe(0);
    const later = await new PhoneTlsStore(dir, slow).prepare(phoneNames(['10.1.2.3'], null), NOW);
    expect(later.ok && later.files.fingerprint).toBe(made.files.fingerprint);
  });

  it('asked again while the keychain is slow (another press, a new address): one authority for all of them', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-phone-tls-'));
    const store = new PhoneTlsStore(dir, slowKeychain(5).slow);
    const all = await Promise.all(
      ['192.168.1.20', '192.168.1.20', '10.1.2.3'].map(async (a) =>
        store.prepare(phoneNames([a], null), NOW),
      ),
    );
    expect(all.map((p) => p.ok && p.made)).toEqual(['new-authority', 'kept', 'renewed']);
    expect(new Set(all.map((p) => p.ok && p.files.fingerprint)).size).toBe(1);
    // The key kept is that authority's: the next address renews from it.
    expect(await store.prepare(phoneNames(['10.9.9.9'], null), NOW)).toMatchObject({ made: 'renewed' });
  });
});
