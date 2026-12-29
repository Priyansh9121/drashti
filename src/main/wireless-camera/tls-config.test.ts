import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeAuthority } from '../stream/testing/made-up-ca';
import type { SecureStorage } from '../stream/key-store';
import { CameraTlsStore, CAMERA_TLS_UNAVAILABLE, validateCameraTls } from './tls-config';
import { pickCameraTls } from './tls-picker';

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'drashti-camera-config-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const config = () => {
  const generated = makeAuthority();
  return {
    origin: 'https://127.0.0.1:8443',
    cert: `${generated.certPem}\n${generated.caPem}`,
    key: generated.keyPem,
  };
};
function storage(available = true) {
  return {
    isEncryptionAvailable: vi.fn(() => available),
    encryptString: vi.fn((text: string) => Buffer.from([...Buffer.from(text)].map((byte) => byte ^ 0x5a))),
    decryptString: vi.fn((bytes: Buffer) =>
      Buffer.from([...bytes].map((byte) => byte ^ 0x5a)).toString('utf8'),
    ),
  } satisfies SecureStorage;
}

describe('operator-supplied camera TLS configuration', () => {
  it('accepts an exact generated DNS SAN for the named-origin route, and rejects other names or wildcard substitution', () => {
    const named = makeAuthority(new Date(), 'camera.example');
    const config = {
      origin: 'https://camera.example:8443',
      cert: `${named.certPem}\n${named.caPem}`,
      key: named.keyPem,
    };
    expect(validateCameraTls(config).ok).toBe(true);
    expect(validateCameraTls({ ...config, origin: 'https://other.camera.example:8443' }).ok).toBe(false);
    const wildcard = makeAuthority(new Date(), '*.camera.example');
    expect(
      validateCameraTls({
        origin: 'https://one.camera.example:8443',
        cert: `${wildcard.certPem}\n${wildcard.caPem}`,
        key: wildcard.keyPem,
      }).ok,
    ).toBe(false);
  });
  it('validates exact origin, SAN, date, chain and matching key without granting browser trust', () => {
    const made = config();
    expect(validateCameraTls(made).ok).toBe(true);
    for (const origin of [
      'http://127.0.0.1:8443',
      'https://localhost:8443',
      `${made.origin}/`,
      `${made.origin}/camera`,
      `${made.origin}?token=placeholder`,
      'https://user:password@127.0.0.1:8443',
      'https://127.0.0.1:0',
    ])
      expect(validateCameraTls({ ...made, origin }).ok, origin).toBe(false);
    expect(validateCameraTls(made, Date.now() + 2 * 86_400_000).ok).toBe(false);
    expect(validateCameraTls(made, Date.now() - 2 * 86_400_000).ok).toBe(false);
    const unrelated = makeAuthority();
    expect(validateCameraTls({ ...made, key: unrelated.keyPem }).ok).toBe(false);
    expect(validateCameraTls({ ...made, cert: `${unrelated.certPem}\n${made.cert}` }).ok).toBe(false);
    expect(validateCameraTls({ ...made, cert: unrelated.caPem }).ok).toBe(false);
    const canonical = validateCameraTls({
      ...made,
      cert: `${made.cert}\n${made.key}`,
      key: `${made.key}\nignored text`,
    });
    if (!canonical.ok) throw new Error('Expected a canonical generated certificate');
    expect(canonical.config.cert).not.toContain('PRIVATE KEY');
    expect(canonical.config.key).not.toContain('ignored text');
  });

  it('keeps credentials OS encrypted, exposes configuration existence without asking the keychain and fails closed', async () => {
    const file = join(directory, 'camera-tls.json');
    const os = storage();
    const store = new CameraTlsStore(file, os);
    const made = config();
    expect(store.configured()).toBe(false);
    expect(os.isEncryptionAvailable).not.toHaveBeenCalled();
    expect(store.save(made, () => false).ok).toBe(false);
    expect(existsSync(file)).toBe(false);
    expect(store.save(made, () => true)).toEqual({ ok: true });
    expect(readFileSync(file, 'utf8')).not.toContain(made.key.trim());
    vi.mocked(os.isEncryptionAvailable).mockClear();
    vi.mocked(os.decryptString).mockClear();
    expect(store.configured()).toBe(true);
    expect(os.isEncryptionAvailable).not.toHaveBeenCalled();
    expect(os.decryptString).not.toHaveBeenCalled();
    expect((await store.read()).ok).toBe(true);
    expect(store.forget(() => false)).toBe(false);
    expect(store.configured()).toBe(true);
    expect(store.forget(() => true)).toBe(true);
    expect(store.configured()).toBe(false);
    const unavailable = new CameraTlsStore(join(directory, 'unavailable.json'), storage(false));
    expect(unavailable.save(made, () => true)).toEqual({ ok: false, message: CAMERA_TLS_UNAVAILABLE });
    expect(existsSync(join(directory, 'unavailable.json'))).toBe(false);
  });

  it('reads only bounded native-selected regular files and rechecks permission between dialogs', async () => {
    const made = config();
    const cert = join(directory, 'generated-cert.pem');
    const key = join(directory, 'generated-key.pem');
    writeFileSync(cert, made.cert);
    writeFileSync(key, made.key);
    const pick = vi.fn((kind: 'certificate' | 'key') => Promise.resolve(kind === 'certificate' ? cert : key));
    expect((await pickCameraTls(made.origin, pick, () => true))?.ok).toBe(true);
    pick.mockClear();
    expect((await pickCameraTls('http://127.0.0.1', pick, () => true))?.ok).toBe(false);
    expect(pick).not.toHaveBeenCalled();
    let allowed = true;
    const revoked = vi.fn(() => {
      allowed = false;
      return Promise.resolve(cert);
    });
    expect((await pickCameraTls(made.origin, revoked, () => allowed))?.ok).toBe(false);
    expect(revoked).toHaveBeenCalledTimes(1);
    const linked = join(directory, 'linked.pem');
    symlinkSync(cert, linked, 'file');
    expect(
      (
        await pickCameraTls(
          made.origin,
          (kind) => Promise.resolve(kind === 'certificate' ? linked : key),
          () => true,
        )
      )?.ok,
    ).toBe(false);
    writeFileSync(cert, 'x'.repeat(128 * 1024 + 1));
    expect((await pickCameraTls(made.origin, pick, () => true))?.ok).toBe(false);
    expect(
      await pickCameraTls(
        made.origin,
        () => Promise.resolve(null),
        () => true,
      ),
    ).toBeNull();
  });
});
