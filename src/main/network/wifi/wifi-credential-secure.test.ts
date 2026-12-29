import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_SECURE_WIFI_STORAGE, WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { traceWifiPrivate } from './wifi-private-trace.test-helper';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';

/* Made up from plain words when the test runs: never a real network's name or password. */
const details = () => ({
  ssid: ['Placeholder', 'hall', 'network'].join(' '),
  password: ['quiet', 'harbour', 'lantern', 'seven'].join('-'),
  authentication: 'WPA' as const,
  hidden: false,
});
const RECORD = 'details.json';
/** Every write is given its refusal check (D6): here nothing refuses. */
const noRefusal = (): null => null;

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-wifi-secure-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

/** The saved file's bytes. */
function savedBytes(): Buffer {
  return readFileSync(join(root, WIFI_PRIVATE_DIR, RECORD));
}

describe('remembered Wi-Fi is kept the way stream keys are (review S1)', () => {
  it('saves only what the system secure storage encrypted: the file never holds the password', async () => {
    const value = details();
    const { storage, state } = standInSecureStorage();
    expect(await new WifiCredentialStore(root, storage).save(value, noRefusal)).toEqual({
      ok: true,
      details: value,
    });
    expect(state.encrypted).toBe(1);
    const bytes = savedBytes();
    for (const text of [value.password, value.ssid]) {
      expect(bytes.includes(Buffer.from(text, 'utf8'))).toBe(false);
      expect(bytes.includes(Buffer.from(text, 'utf16le'))).toBe(false);
      for (const encoding of ['base64', 'hex'] as const)
        expect(bytes.toString('latin1').includes(Buffer.from(text, 'utf8').toString(encoding))).toBe(false);
    }
    // The same owner-only file as before.
    expect(readdirSync(join(root, WIFI_PRIVATE_DIR))).toEqual([RECORD]);
    if (process.platform !== 'win32') {
      expect(statSync(join(root, WIFI_PRIVATE_DIR)).mode & 0o777).toBe(0o700);
      expect(statSync(join(root, WIFI_PRIVATE_DIR, RECORD)).mode & 0o777).toBe(0o600);
    }
    expect(await new WifiCredentialStore(root, storage).read()).toEqual({ ok: true, details: value });
    expect(state.decrypted).toBe(1);
  });

  it('keeps nothing at all without secure storage (never plain text), and says why, as key-store does', async () => {
    const value = details();
    for (const store of [
      new WifiCredentialStore(root, standInSecureStorage(false).storage),
      // Linux without a keyring: safeStorage would only obscure the password.
      new WifiCredentialStore(root, standInSecureStorage(true, 'basic_text').storage),
      // Tests: as if it were missing (DRASHTI_TEST_NO_SAFE_STORAGE).
      new WifiCredentialStore(root, standInSecureStorage().storage, true),
      // Asking the system fails.
      new WifiCredentialStore(root, {
        ...standInSecureStorage().storage,
        isEncryptionAvailable: () => {
          throw new Error('Placeholder failure.');
        },
      }),
    ]) {
      expect(await store.save(value, noRefusal)).toEqual({ ok: false, message: NO_SECURE_WIFI_STORAGE });
      expect(existsSync(join(root, WIFI_PRIVATE_DIR))).toBe(false);
      expect(await store.read()).toEqual({ ok: true, details: null });
    }
  });

  it('does not read a kept record back while secure storage is missing, never returns it, and can still forget it', async () => {
    const value = details();
    const { storage, state } = standInSecureStorage();
    const store = new WifiCredentialStore(root, storage);
    expect((await store.save(value, noRefusal)).ok).toBe(true);
    state.available = false;
    const read = await store.read();
    expect(read).toEqual({ ok: false, message: NO_SECURE_WIFI_STORAGE });
    expect(state.decrypted).toBe(0);
    expect(await store.forget(noRefusal)).toEqual({ ok: true, details: null });
    expect(readdirSync(join(root, WIFI_PRIVATE_DIR))).toEqual([]);
    state.available = true;
    expect(await store.read()).toEqual({ ok: true, details: null });
  });

  it('refuses a record that is not secure storage’s (a plain one, or one it cannot open) without quoting it', async () => {
    const value = details();
    const { storage } = standInSecureStorage();
    const dir = join(root, WIFI_PRIVATE_DIR);
    mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(dir, RECORD), JSON.stringify({ version: 1, details: value }), { mode: 0o600 });
    const plain = await new WifiCredentialStore(root, storage).read();
    expect(plain.ok).toBe(false);
    expect(JSON.stringify(plain)).not.toContain(value.password);
    const failing = new WifiCredentialStore(root, {
      ...storage,
      decryptString: () => {
        throw new Error(value.password);
      },
    });
    expect((await failing.save(value, noRefusal)).ok).toBe(true);
    const unopened = await failing.read();
    expect(unopened.ok).toBe(false);
    expect(JSON.stringify(unopened)).not.toContain(value.password);
    expect(await failing.forget(noRefusal)).toEqual({ ok: true, details: null });
  });
});

it('Phones opens on remembered Wi-Fi, and saves it, with Main never waiting for the keychain (alpha.33)', async () => {
  const value = details();
  const { storage } = standInSecureStorage();
  const atOnce = { isEncryptionAvailable: vi.fn(), encryptString: vi.fn(), decryptString: vi.fn() };
  const store = new WifiCredentialStore(root, {
    ...atOnce,
    isAsyncEncryptionAvailable: () => Promise.resolve(true),
    encryptStringAsync: (text) => Promise.resolve(storage.encryptString(text)),
    decryptStringAsync: (sealed) => Promise.resolve({ result: storage.decryptString(sealed) }),
  });
  expect((await store.save(value, noRefusal)).ok).toBe(true);
  expect(await store.read()).toEqual({ ok: true, details: value });
  for (const asked of Object.values(atOnce)) expect(asked).not.toHaveBeenCalled();
});

describe('reading remembered Wi-Fi starts no PowerShell (review S2)', () => {
  it('sets and verifies the owner-only ACL when saving, and never when reading', async () => {
    const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
    try {
      if (process.platform !== 'win32') {
        // Elsewhere, Windows' own tool is a stand-in that succeeds, under a stand-in system folder.
        const windows = join(root, 'placeholder-windows');
        const system = join(windows, 'System32', 'WindowsPowerShell', 'v1.0');
        mkdirSync(system, { recursive: true });
        writeFileSync(join(system, 'powershell.exe'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
        vi.stubEnv('SystemRoot', windows);
        Object.defineProperty(process, 'platform', { ...actualPlatform, value: 'win32' });
      } else if (!isAbsolute(process.env['SystemRoot'] ?? '')) throw new Error('Native fixture unavailable.');
      const value = details();
      const { storage } = standInSecureStorage();
      const data = join(root, 'data');
      mkdirSync(data);
      const saving = await traceWifiPrivate(async () =>
        (await new WifiCredentialStore(data, storage).save(value, noRefusal)).ok ? 0 : 1,
      );
      const started = (trace: typeof saving) =>
        trace.events.filter(([stage, state]) => stage === 22 && state === 0);
      expect(saving.result, JSON.stringify(saving)).toBe(0);
      // The private folder, then the still-empty file: each set and read back, before any details are written.
      expect(started(saving), JSON.stringify(saving)).toHaveLength(2);
      const reading = await traceWifiPrivate(async () => {
        const read = await new WifiCredentialStore(data, storage).read();
        return read.ok && JSON.stringify(read.details) === JSON.stringify(value) ? 0 : 1;
      });
      expect(reading.result, JSON.stringify(reading)).toBe(0);
      expect(
        reading.events.some(([stage]) => stage === 11),
        JSON.stringify(reading),
      ).toBe(true);
      expect(
        reading.events.filter(([stage]) => stage === 22),
        JSON.stringify(reading),
      ).toEqual([]);
    } finally {
      if (actualPlatform) Object.defineProperty(process, 'platform', actualPlatform);
      vi.unstubAllEnvs();
    }
  });
});
