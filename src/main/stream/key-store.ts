import { existsSync, rmSync } from 'node:fs';
import { z } from 'zod';
import { readJsonText, writePrivateState } from '../files/state-file';

/*
 * Stream keys, kept with the system's secure storage (Electron safeStorage:
 * the macOS keychain, Windows DPAPI). Only the encrypted key is written, to
 * a file of its own in Drashti's data folder: never the library (so never a
 * backup), never the log or diagnostics. When secure storage is not
 * available, a key is not kept at all: never as plain text.
 *
 * A key is read back only in the main process, only to go live, and is
 * never sent to a window.
 */

/** The part of Electron's safeStorage used here (a stand-in in unit tests). */
export interface SecureStorage {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
  /** Linux only: 'basic_text' means there is no keyring, and keys would be readable. */
  getSelectedStorageBackend?(): string;
  /** The same three, asked off the main thread (askedLater): Electron's own always has them. */
  isAsyncEncryptionAvailable?(): Promise<boolean>;
  encryptStringAsync?(plainText: string): Promise<Buffer>;
  decryptStringAsync?(encrypted: Buffer): Promise<{ result: string }>;
}

/**
 * Secure storage asked with the main thread never waiting (alpha.33): a Mac's keychain may take seconds or ask for a
 * password, and all that time nothing moved, Next included (10.8 s at an iMac's first pairing). It opens what
 * encryptString sealed. A test's stand-in may answer at once.
 */
export const askedLater = (storage: SecureStorage) => ({
  available: async (): Promise<boolean> => {
    try {
      return (
        ((await storage.isAsyncEncryptionAvailable?.()) ?? storage.isEncryptionAvailable()) &&
        storage.getSelectedStorageBackend?.() !== 'basic_text'
      );
    } catch {
      return false;
    }
  },
  encrypt: async (plainText: string): Promise<Buffer> =>
    (await storage.encryptStringAsync?.(plainText)) ?? storage.encryptString(plainText),
  decrypt: async (sealed: Buffer): Promise<string> =>
    (await storage.decryptStringAsync?.(sealed))?.result ?? storage.decryptString(sealed),
});

export type KeyResult = { ok: true } | { ok: false; message: string };

const fileSchema = z.object({
  version: z.literal(1),
  keys: z.record(z.string(), z.string()),
  /**
   * Keys written inside a library transaction, for its token (ytsafe27): they count only once the library kept that
   * transaction (its mark, KEYS_KEPT_SETTING, holds the token), so a COMMIT that fails, or Drashti stopping before it,
   * leaves the keys as they were. A key removed is null. Older Drashti reads `keys` alone.
   */
  next: z.object({ token: z.string(), keys: z.record(z.string(), z.string().nullable()) }).optional(),
});
type KeyFile = z.infer<typeof fileSchema>;

/** The library's mark of the last transaction it kept with keys (a setting: its token only, never a key). */
export const KEYS_KEPT_SETTING = 'stream.keysKept';

/** Whether the library kept the transaction with this token, by its mark in the library's settings. */
export const keptBy =
  (settings: { get(name: string): unknown }) =>
  (token: string): boolean =>
    settings.get(KEYS_KEPT_SETTING) === token;

/** These keys with these changes made: a key set, or removed when null. */
const changed = (
  keys: Record<string, string>,
  changes: Record<string, string | null>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries({ ...keys, ...changes }).filter((entry): entry is [string, string] => entry[1] !== null),
  );

export const NO_SECURE_STORAGE =
  'This computer’s secure storage for passwords is not available, so Drashti will not save a stream key (it would have to be kept as plain text) and cannot go live from here. Go live from a computer where it works, or get the system’s keychain working and paste the key again.';

export class StreamKeyStore {
  constructor(
    private readonly file: string,
    private readonly storage: SecureStorage,
    /** Tests only: behave as if secure storage were missing. */
    private readonly forceUnavailable = false,
    /** What to say when secure storage is missing (events out keep their addresses here too: Session 28). */
    private readonly unavailable = NO_SECURE_STORAGE,
    /** Stream keys: whether the library kept a transaction (keptBy). Without it, keys are written as they are. */
    private readonly kept?: (token: string) => boolean,
  ) {}

  /** The library transaction whose key writes are kept for it (within), or null. */
  private group: string | null = null;

  /** The system's last answer this run (set when it is asked), or null while it has not been. */
  private answered: { available: boolean; message: string | null } | null = null;

  /**
   * Whether keys can be kept here, and why not: asks the system's secure storage, which on a Mac opens the keychain
   * (it may ask for the computer's password). Only to save a key and to go live.
   */
  status(): { available: boolean; message: string | null } {
    if (this.forceUnavailable) return { available: false, message: this.unavailable };
    let available: boolean;
    try {
      available =
        this.storage.isEncryptionAvailable() && this.storage.getSelectedStorageBackend?.() !== 'basic_text';
    } catch {
      available = false;
    }
    this.answered = available ? { available, message: null } : { available, message: this.unavailable };
    return this.answered;
  }

  /** status(), with the main thread never waiting (askedLater). */
  async statusLater(): Promise<{ available: boolean; message: string | null }> {
    if (this.forceUnavailable) return this.status();
    const available = await askedLater(this.storage).available();
    this.answered = { available, message: available ? null : this.unavailable };
    return this.answered;
  }

  /**
   * What a window is told (Session 58, Q58-37: opening Stream asked for the laptop's password, twice): never asks the
   * system's secure storage. Its last answer this run; before one, keys are offered, and a storage that cannot keep
   * them is said when a key is saved (its refusal says so, and this from then on).
   */
  known(): { available: boolean; message: string | null } {
    if (this.forceUnavailable) return { available: false, message: this.unavailable };
    return this.answered ?? { available: true, message: null };
  }

  private stored(): Omit<KeyFile, 'version'> {
    if (!existsSync(this.file)) return { keys: {} };
    try {
      // Read to a bound (sec27c SHOULD-6): a file past it is not read, as one that cannot be.
      const parsed = fileSchema.safeParse(JSON.parse(readJsonText(this.file)));
      return parsed.success ? parsed.data : { keys: {} };
    } catch {
      return { keys: {} };
    }
  }

  /** The keys as they stand: a transaction's only once the library kept it. */
  private read(): Record<string, string> {
    const { keys, next } = this.stored();
    return next && this.kept?.(next.token) ? changed(keys, next.keys) : keys;
  }

  private write(file: Omit<KeyFile, 'version'>): void {
    writePrivateState(this.file, JSON.stringify({ version: 1, ...file }), { beside: `${this.file}.tmp` });
  }

  /** Keys set (or removed: null) in one write; within a transaction, kept for it, the keys before left as they are. */
  private change(changes: Record<string, string | null>): void {
    if (this.group === null) {
      this.write({ keys: changed(this.read(), changes) });
      return;
    }
    const { keys, next } = this.stored();
    this.write({
      keys,
      next: { token: this.group, keys: { ...(next?.token === this.group ? next.keys : {}), ...changes } },
    });
  }

  /**
   * `work`'s key writes kept for the library transaction with this token (StreamService.together, which marks the
   * library with it inside the transaction): they count once the library kept it, never if it did not. A store that
   * cannot ask the library writes them as they are.
   */
  within<T>(token: string, work: () => T): T {
    if (!this.kept) return work();
    this.group = token;
    try {
      return work();
    } finally {
      this.group = null;
    }
  }

  /** A transaction's keys kept for good or let go, as the library says: one write, and only when there are some. */
  settle(): void {
    if (this.stored().next) this.write({ keys: this.read() });
  }

  has(profileId: string): boolean {
    return profileId in this.read();
  }

  /** Every id kept, in the order first kept. */
  ids(): string[] {
    return Object.keys(this.read());
  }

  /** Keep a profile's key, encrypted; refused (and nothing kept) without secure storage. */
  set(profileId: string, key: string): KeyResult {
    return this.replace({ [profileId]: key });
  }

  /**
   * Keep these keys, encrypted, and remove those, in one write: all of it or none (pairsafe27 PS1: a new sign-in
   * client kept as the old sign-in goes). Every key is encrypted first, so a refusal (no secure storage, or its
   * encryption) writes nothing; a failed write leaves the file as it was (a new file, then renamed over it).
   */
  replace(keep: Record<string, string>, remove: readonly string[] = []): KeyResult {
    const status = this.status();
    if (!status.available) return { ok: false, message: status.message ?? this.unavailable };
    const encrypted: Record<string, string> = {};
    for (const [id, key] of Object.entries(keep)) {
      try {
        encrypted[id] = this.storage.encryptString(key).toString('base64');
      } catch {
        return { ok: false, message: this.unavailable };
      }
    }
    this.change({ ...Object.fromEntries(remove.map((id) => [id, null])), ...encrypted });
    return { ok: true };
  }

  /** A profile's key, for going live (main process only); null when there is none or it cannot be read. */
  get(profileId: string): string | null {
    if (!this.status().available) return null;
    const stored = this.read()[profileId];
    if (stored === undefined) return null;
    try {
      return this.storage.decryptString(Buffer.from(stored, 'base64'));
    } catch {
      return null;
    }
  }

  /** get(), with the main thread never waiting (askedLater). */
  async getLater(id: string): Promise<string | null> {
    if (!(await this.statusLater()).available) return null;
    const stored = this.read()[id];
    if (stored === undefined) return null;
    try {
      return await askedLater(this.storage).decrypt(Buffer.from(stored, 'base64'));
    } catch {
      return null;
    }
  }

  /** set(), with the main thread never waiting (askedLater). */
  async setLater(id: string, key: string): Promise<KeyResult> {
    const status = await this.statusLater();
    if (!status.available) return { ok: false, message: status.message ?? this.unavailable };
    let sealed: Buffer;
    try {
      sealed = await askedLater(this.storage).encrypt(key);
    } catch {
      return { ok: false, message: this.unavailable };
    }
    this.change({ [id]: sealed.toString('base64') });
    return { ok: true };
  }

  /**
   * A profile's key goes. So does a write of the file cut short beside it (F6): it may still hold the key, kept by a
   * save that never moved into place. A write that does go removes it first anyway.
   */
  remove(profileId: string): void {
    if (!(profileId in this.read())) {
      rmSync(`${this.file}.tmp`, { force: true });
      return;
    }
    this.change({ [profileId]: null });
  }
}
