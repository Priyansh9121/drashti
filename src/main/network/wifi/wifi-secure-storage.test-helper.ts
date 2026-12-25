import type { SecureStorage } from '../../stream/key-store';

/**
 * A stand-in for Electron's safeStorage, as key-store.test.ts uses for stream keys: reversible, never the plain text
 * on disk. `available` and `backend` can change during a test; the counts say how often it was asked.
 */
export function standInSecureStorage(available = true, backend?: string) {
  const state = { available, backend, encrypted: 0, decrypted: 0 };
  const storage: SecureStorage = {
    isEncryptionAvailable: () => state.available,
    encryptString: (text) => {
      state.encrypted++;
      return Buffer.from([...Buffer.from(text, 'utf8')].map((byte) => byte ^ 0x5a));
    },
    decryptString: (sealed) => {
      state.decrypted++;
      return Buffer.from([...sealed].map((byte) => byte ^ 0x5a)).toString('utf8');
    },
    getSelectedStorageBackend: () => state.backend ?? 'keychain',
  };
  return { storage, state };
}
