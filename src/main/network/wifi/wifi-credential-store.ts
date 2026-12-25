import { constants } from 'node:fs';
import {
  chmod,
  lstat,
  mkdir,
  open,
  readdir,
  rename as renameOnce,
  unlink as unlinkOnce,
} from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { protectWifiWindows } from './wifi-windows-acl';
import type { SecureStorage } from '../../stream/key-store';
import { readWifiJoin, type WifiJoinResult } from '../../../shared/phones/wifi-qr';
import { throughLockLater } from '../../files/state-file';

/*
 * The details' every move into place and every removal (save, its temp cleanup, Forget) waits through a moment's
 * Windows lock as a private save does (codex win27 WIN27-G5, privfiles27 F4; state-file.ts throughLockLater: 25, 50,
 * 100 ms, off Main's thread), then its error stands. Any other error stands at once, and elsewhere nothing waits.
 */
const rename = (from: string, to: string) => throughLockLater(() => renameOnce(from, to));
const unlink = (file: string) => throughLockLater(() => unlinkOnce(file));

/** A sibling of the library, never within Media, backups, reports, the network previews or export collections. */
export const WIFI_PRIVATE_DIR = 'wifi-join-private';
const RECORD = 'details.json';
/** The most bytes a record may hold: a sealed one is far smaller. */
const RECORD_MOST = 4096;
const FAILED =
  'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.';
export const NO_SECURE_WIFI_STORAGE =
  'This computer’s secure storage for passwords is not available, so Drashti will not remember the Wi-Fi details (they would have to be kept as plain text). Phones can still join the Wi-Fi from their own settings.';
const missing = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

/**
 * Small atomic local records, like the existing private stores, with OS-user access on both platforms. The details
 * are kept the way stream keys are (stream/key-store.ts): only what the system's secure storage (Electron safeStorage)
 * encrypted is written, and without secure storage nothing is kept at all, never as plain text. No Wi-Fi discovery.
 * On Windows the owner-only ACL is set and read back only when saving, before any bytes are written; reading and
 * forgetting start no PowerShell. The public methods serialize so Forget cannot race a pending Save back onto disk.
 * Errors never quote record data.
 */
export class WifiCredentialStore {
  private readonly dir: string;
  private pending: Promise<void> = Promise.resolve();

  constructor(
    userData: string,
    private readonly storage: SecureStorage,
    /** Tests only: behave as if secure storage were missing (DRASHTI_TEST_NO_SAFE_STORAGE). */
    private readonly forceUnavailable = false,
  ) {
    this.dir = join(userData, WIFI_PRIVATE_DIR);
  }

  /** Whether secure storage can keep the details here, asked as key-store.ts's status() asks it. */
  private secure(): boolean {
    if (this.forceUnavailable) return false;
    try {
      return (
        this.storage.isEncryptionAvailable() && this.storage.getSelectedStorageBackend?.() !== 'basic_text'
      );
    } catch {
      return false;
    }
  }

  private queue(run: () => Promise<WifiJoinResult>): Promise<WifiJoinResult> {
    const task = this.pending.then(run).catch((): WifiJoinResult => ({ ok: false, message: FAILED }));
    this.pending = task.then(() => undefined);
    return task;
  }

  private async protect(create: boolean): Promise<boolean> {
    if (create) await mkdir(this.dir, { recursive: true, mode: 0o700 });
    let info;
    try {
      info = await lstat(this.dir);
    } catch (error) {
      if (missing(error)) return false;
      throw error;
    }
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(FAILED);
    if (process.platform === 'win32') {
      if (create) await protectWifiWindows(this.dir);
    } else {
      if (info.uid !== process.getuid?.()) throw new Error(FAILED);
      await chmod(this.dir, 0o700);
    }
    return true;
  }

  private async removeTemps(): Promise<void> {
    for (const file of await readdir(this.dir)) {
      if (/^details\.[0-9a-f-]+\.tmp$/u.test(file)) await unlink(join(this.dir, file));
    }
  }

  read(): Promise<WifiJoinResult> {
    return this.queue(async () => {
      if (!(await this.protect(false))) return { ok: true, details: null };
      const file = join(this.dir, RECORD);
      let info;
      try {
        info = await lstat(file);
      } catch (error) {
        if (missing(error)) return { ok: true, details: null };
        throw error;
      }
      if (!info.isFile() || info.isSymbolicLink() || info.size > RECORD_MOST) throw new Error(FAILED);
      if (!this.secure()) return { ok: false, message: NO_SECURE_WIFI_STORAGE };
      // No link followed, and no wait on a pipe put in its place (n1nb): the open returns at once, and the
      // opened file's own look below refuses anything that is not a plain file.
      const handle = await open(
        file,
        constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK),
      );
      let raw: unknown;
      try {
        // The file opened decides, not the name looked at above (sec27c NIT-1): its own type and size, its mode
        // changed through it, and no more than a record's bytes read from it.
        const opened = await handle.stat();
        if (!opened.isFile() || opened.size > RECORD_MOST) throw new Error(FAILED);
        if (process.platform !== 'win32') await handle.chmod(0o600);
        const bytes = Buffer.alloc(RECORD_MOST + 1);
        let length = 0;
        let got = 0;
        do {
          ({ bytesRead: got } = await handle.read(bytes, length, bytes.length - length, length));
          length += got;
        } while (got > 0 && length < bytes.length);
        if (length > RECORD_MOST) throw new Error(FAILED);
        raw = JSON.parse(bytes.toString('utf8', 0, length));
      } finally {
        await handle.close();
      }
      if (
        typeof raw !== 'object' ||
        raw === null ||
        !('version' in raw) ||
        raw.version !== 1 ||
        !('details' in raw) ||
        typeof raw.details !== 'string'
      )
        throw new Error(FAILED);
      // Only secure storage's own encryption opens; a plain or foreign record fails closed and can be forgotten.
      const opened: unknown = JSON.parse(this.storage.decryptString(Buffer.from(raw.details, 'base64')));
      const parsed = readWifiJoin(opened);
      return parsed.ok ? { ok: true, details: parsed.details } : { ok: false, message: FAILED };
    });
  }

  /**
   * `refused` is asked when the write's turn comes in the queue (sec27c SHOULD-1), and again just before the record is
   * put in place (lead review NIT-B1): a request let in by the IPC's check can wait behind another while the mode, the
   * window or access changes. What it refuses then is not done, and is the answer. It has no default (D6): a caller
   * cannot leave the check out, and one given none fails closed.
   */
  save(raw: unknown, refused: () => WifiJoinResult | null): Promise<WifiJoinResult> {
    const parsed = readWifiJoin(raw);
    if (!parsed.ok) return Promise.resolve(parsed);
    return this.queue(async () => {
      const no = refused();
      if (no) return no;
      if (!this.secure()) return { ok: false, message: NO_SECURE_WIFI_STORAGE };
      let sealed: string;
      try {
        sealed = this.storage.encryptString(JSON.stringify(parsed.details)).toString('base64');
      } catch {
        return { ok: false, message: NO_SECURE_WIFI_STORAGE };
      }
      await this.protect(true);
      await this.removeTemps();
      const temp = join(this.dir, `details.${randomUUID()}.tmp`);
      try {
        const handle = await open(temp, 'wx', 0o600);
        try {
          // A Windows token's default owner need not equal its user. Secure the empty file before writing bytes.
          if (process.platform === 'win32') await protectWifiWindows(temp);
          await handle.writeFile(JSON.stringify({ version: 1, details: sealed }), 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        // Asked again just before the record is put in place (lead review NIT-B1): on Windows the folder's and the
        // file's protection take seconds. Refused now, the temporary copy goes (below) and nothing is kept.
        const late = refused();
        if (late) return late;
        await rename(temp, join(this.dir, RECORD));
      } finally {
        await unlink(temp).catch((error: unknown) => {
          if (!missing(error)) throw error;
        });
      }
      return { ok: true, details: parsed.details };
    });
  }

  /** `refused`: as for save(), asked when its turn comes and just before the record goes. */
  forget(refused: () => WifiJoinResult | null): Promise<WifiJoinResult> {
    return this.queue(async () => {
      const no = refused();
      if (no) return no;
      if (await this.protect(false)) {
        // Asked again just before the record goes (lead review NIT-B1).
        const late = refused();
        if (late) return late;
        await unlink(join(this.dir, RECORD)).catch((error: unknown) => {
          if (!missing(error)) throw error;
        });
        await this.removeTemps();
      }
      return { ok: true, details: null };
    });
  }
}
