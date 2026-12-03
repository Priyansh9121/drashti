import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { writePrivateState } from '../state-file';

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
}

export type KeyResult = { ok: true } | { ok: false; message: string };

const fileSchema = z.object({ version: z.literal(1), keys: z.record(z.string(), z.string()) });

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
  ) {}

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

  /**
   * What a window is told (Session 58, Q58-37: opening Stream asked for the laptop's password, twice): never asks the
   * system's secure storage. Its last answer this run; before one, keys are offered, and a storage that cannot keep
   * them is said when a key is saved (its refusal says so, and this from then on).
   */
  known(): { available: boolean; message: string | null } {
    if (this.forceUnavailable) return { available: false, message: this.unavailable };
    return this.answered ?? { available: true, message: null };
  }

  private read(): Record<string, string> {
    if (!existsSync(this.file)) return {};
    try {
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.file, 'utf8')));
      return parsed.success ? parsed.data.keys : {};
    } catch {
      return {};
    }
  }

  private write(keys: Record<string, string>): void {
    writePrivateState(this.file, JSON.stringify({ version: 1, keys }), `${this.file}.tmp`);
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
    const others = Object.entries(this.read()).filter(([id]) => !remove.includes(id));
    this.write({ ...Object.fromEntries(others), ...encrypted });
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

  remove(profileId: string): void {
    const keys = this.read();
    if (!(profileId in keys)) return;
    const { [profileId]: _gone, ...rest } = keys;
    this.write(rest);
  }
}
