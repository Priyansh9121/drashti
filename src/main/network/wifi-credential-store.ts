import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { readWifiJoin, type WifiJoinResult } from '../../shared/wifi-qr';

/** A sibling of the library, never within Media, backups, reports, the network previews or export collections. */
export const WIFI_PRIVATE_DIR = 'wifi-join-private';
const RECORD = 'details.json';
const FAILED =
  'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.';
const runFile = promisify(execFile);
const missing = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

/**
 * Small atomic local records, like the existing private stores, with OS-user access on both platforms. No keychain
 * lookup and no Wi-Fi discovery. Windows ACL work is asynchronous and runs before any credential bytes are written.
 * The public methods serialize so Forget cannot race a pending Save back onto disk. Errors never quote record data.
 */
export class WifiCredentialStore {
  private readonly dir: string;
  private pending: Promise<void> = Promise.resolve();
  private sid: string | null = null;

  constructor(userData: string) {
    this.dir = join(userData, WIFI_PRIVATE_DIR);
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
      const systemRoot = process.env['SystemRoot'];
      if (!systemRoot || !isAbsolute(systemRoot)) throw new Error(FAILED);
      const system = join(systemRoot, 'System32');
      if (this.sid === null) {
        // A shell's PATH can put another whoami ahead of the Windows identity tool.
        const { stdout } = await runFile(join(system, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {
          windowsHide: true,
          timeout: 5000,
          maxBuffer: 8192,
        });
        this.sid = /\bS-1-\d+(?:-\d+)+\b/u.exec(stdout)?.[0] ?? null;
        if (this.sid === null) throw new Error(FAILED);
      }
      // A new directory has inherited ACEs only. Give this user full access, then remove all inherited ACEs.
      // No shell, credential values, account name, keychain or network details are passed to the process.
      await runFile(
        join(system, 'icacls.exe'),
        [this.dir, '/grant:r', `*${this.sid}:(OI)(CI)F`, '/inheritance:r', '/q'],
        {
          windowsHide: true,
          timeout: 5000,
          maxBuffer: 8192,
        },
      );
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
      if (!info.isFile() || info.isSymbolicLink() || info.size > 4096) throw new Error(FAILED);
      if (process.platform !== 'win32') await chmod(file, 0o600);
      const handle = await open(
        file,
        constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW),
      );
      let raw: unknown;
      try {
        raw = JSON.parse(await handle.readFile('utf8'));
      } finally {
        await handle.close();
      }
      if (
        typeof raw !== 'object' ||
        raw === null ||
        !('version' in raw) ||
        raw.version !== 1 ||
        !('details' in raw)
      )
        throw new Error(FAILED);
      const parsed = readWifiJoin(raw.details);
      return parsed.ok ? { ok: true, details: parsed.details } : { ok: false, message: FAILED };
    });
  }

  save(raw: unknown): Promise<WifiJoinResult> {
    const parsed = readWifiJoin(raw);
    if (!parsed.ok) return Promise.resolve(parsed);
    return this.queue(async () => {
      await this.protect(true);
      await this.removeTemps();
      const temp = join(this.dir, `details.${randomUUID()}.tmp`);
      try {
        const handle = await open(temp, 'wx', 0o600);
        try {
          await handle.writeFile(JSON.stringify({ version: 1, details: parsed.details }), 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(temp, join(this.dir, RECORD));
      } finally {
        await unlink(temp).catch((error: unknown) => {
          if (!missing(error)) throw error;
        });
      }
      return { ok: true, details: parsed.details };
    });
  }

  forget(): Promise<WifiJoinResult> {
    return this.queue(async () => {
      if (await this.protect(false)) {
        await unlink(join(this.dir, RECORD)).catch((error: unknown) => {
          if (!missing(error)) throw error;
        });
        await this.removeTemps();
      }
      return { ok: true, details: null };
    });
  }
}
