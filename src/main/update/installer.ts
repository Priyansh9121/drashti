import { execFile, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, openSync, readSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { formatBytes } from '../../shared/words/format';
import { diskFreeBytes } from '../logs/disk-free';
import { log } from '../logs/log';
import { SYSTEM_HELPERS, windowsRoot } from '../system/helper-paths';

/*
 * Installing a downloaded update (Session 14), only when Drashti quits and
 * only with an admin's say-so (update-service.ts decides when):
 *
 * - Windows: the NSIS installer runs silently (/S) once Drashti has quit,
 *   over the same per-user install, and does not start Drashti again. When
 *   the Drashti running is signed, the installer must be signed (Authenticode,
 *   valid) by the same publisher, or it is refused: checked when an admin
 *   says to install, and again just before it runs. An unsigned Drashti
 *   takes the checked file as it is (its sha512 is from the release). It is
 *   refused while a drive has no room for it (noRoomOn), at the say-so and
 *   again at the quit.
 * - A Mac signed with a Developer ID: the zip is handed to Squirrel.Mac
 *   (Electron's autoUpdater) through a feed on this computer only; Squirrel
 *   checks it is signed by the same developer as the app running, and
 *   installs it as Drashti quits, without restarting it.
 * - An unsigned Mac (Squirrel.Mac refuses an app with no signature): the
 *   file is kept and shown, to install by hand after quitting.
 */

export interface Installer {
  mode: 'at-quit' | 'by-hand';
  /** Get it ready to install when Drashti quits (a Mac: Squirrel.Mac takes it now). */
  prepare(
    file: string,
    version: string,
  ): Promise<{ ok: true } | { ok: false; message: string; /** For the log only. */ cause?: string }>;
  /**
   * Drashti is quitting, and an admin said to install: start it (Windows: the installer), unless refused. `sha512` is
   * the SHA-512 its release names (base64): Windows hashes the file once more, last, just before it runs (D5). One that
   * `waits` was refused for now only: the say-so stands for the next quit.
   */
  atQuit(file: string, sha512: string): { ok: true } | { ok: false; message: string; waits?: true };
}

/** A file's Authenticode signature as Windows sees it: valid or not, and who signed it. */
export interface Authenticode {
  valid: boolean;
  /** The signing certificate's subject ("CN=…, O=…, C=…"), or null when there is none. */
  subject: string | null;
  /** Windows' word for it (Valid, NotSigned, HashMismatch, …), or "unreadable" when it could not be asked. */
  status: string;
}

/** Reading signatures: in the background (when an admin says to install) or at once (at quit). */
export interface SignatureReader {
  read(file: string): Promise<Authenticode>;
  readSync(file: string): Authenticode;
}

/** A certificate subject's parts, by name (CN, O, …); quoted values are unquoted. */
function subjectParts(subject: string): Map<string, string> {
  const parts = new Map<string, string>();
  for (const m of subject.matchAll(/(?:^|,)\s*([A-Za-z0-9.]+)=("(?:[^"]|"")*"|[^,]*)/g)) {
    const raw = (m[2] ?? '').trim();
    const value = raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw;
    parts.set((m[1] ?? '').toUpperCase(), value.trim());
  }
  return parts;
}

/** Whether two signatures are the same publisher: the same name (CN) and organisation (O), whichever certificate. */
export function samePublisher(a: string, b: string): boolean {
  const [pa, pb] = [subjectParts(a), subjectParts(b)];
  const cn = pa.get('CN');
  return cn !== undefined && cn !== '' && cn === pb.get('CN') && pa.get('O') === pb.get('O');
}

/** Whether an installer may run, given the running Drashti's signature (null: unsigned, or not packaged). */
export function installerAllowed(
  own: Authenticode | null,
  theirs: Authenticode,
): { ok: true } | { ok: false; message: string; cause?: string } {
  if (!own?.valid || !own.subject) return { ok: true };
  if (!theirs.valid || !theirs.subject)
    return {
      ok: false,
      // Windows' own word for it, for the log only.
      cause: `its signature: ${theirs.status}`,
      message:
        'The downloaded update has no valid signature, so Drashti will not install it: download Drashti again from its releases page, or ask whoever looks after this computer.',
    };
  if (!samePublisher(own.subject, theirs.subject))
    return {
      ok: false,
      message: `The downloaded update is signed by someone else (${subjectParts(theirs.subject).get('CN') ?? 'a name not given'}), not by Drashti’s publisher, so Drashti will not install it: download Drashti again from its releases page, or ask whoever looks after this computer.`,
    };
  return { ok: true };
}

const SIGNATURE_SCRIPT =
  '$s = Get-AuthenticodeSignature -LiteralPath $env:DRASHTI_SIGNED_FILE; ' +
  '[pscustomobject]@{ status = [string]$s.Status; subject = $(if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { $null }) } | ConvertTo-Json -Compress';
const POWERSHELL_ARGS = [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-Command',
  SIGNATURE_SCRIPT,
];

/** Windows PowerShell itself, by its full path (never one found on PATH). */
function powershell(): string {
  return join(windowsRoot(), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

/**
 * Its environment: this one with the file to check, without PSModulePath (started from
 * PowerShell 7, Windows PowerShell would load 7's modules and fail to check anything).
 */
function powershellEnv(file: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { DRASHTI_SIGNED_FILE: file };
  for (const [key, value] of Object.entries(process.env))
    if (key.toUpperCase() !== 'PSMODULEPATH' && key !== 'DRASHTI_SIGNED_FILE') env[key] = value;
  return env;
}

function parseSignature(stdout: string): Authenticode {
  try {
    const r = JSON.parse(stdout) as { status?: unknown; subject?: unknown };
    const status = typeof r.status === 'string' && r.status !== '' ? r.status : 'unreadable';
    return { valid: status === 'Valid', subject: typeof r.subject === 'string' ? r.subject : null, status };
  } catch {
    return { valid: false, subject: null, status: 'unreadable' };
  }
}

/** Windows' own check of a file's signature (PowerShell's Get-AuthenticodeSignature). */
export const windowsSignatures: SignatureReader = {
  read: (file) =>
    new Promise((resolve) => {
      execFile(
        powershell(),
        POWERSHELL_ARGS,
        { timeout: 30_000, windowsHide: true, env: powershellEnv(file) },
        (_error, stdout) => {
          resolve(parseSignature(stdout));
        },
      );
    }),
  readSync: (file) =>
    parseSignature(
      spawnSync(powershell(), POWERSHELL_ARGS, {
        encoding: 'utf8',
        timeout: 30_000,
        windowsHide: true,
        env: powershellEnv(file),
      }).stdout,
    ),
};

/** Said when the running Drashti's own signature could not be read (sec27c SHOULD-8: the owner's words). */
export const OWN_SIGNATURE_UNREAD =
  'Drashti couldn’t check its own signature, so it didn’t install this update. It will try again; if this keeps happening, download the update from the Drashti website.';

/** Said when the file to install is not the one checked (as update-service.ts says it when an admin says so). */
export const FILE_CHANGED = 'The downloaded file has changed since it was checked: download it again.';

/** A file's SHA-512 (base64), read at once (at quit nothing can wait) and in pieces, never all of it in memory. */
export function sha512Now(file: string): string {
  const hash = createHash('sha512');
  const piece = Buffer.alloc(1024 * 1024);
  const fd = openSync(file, 'r');
  try {
    for (let read = readSync(fd, piece, 0, piece.length, null); read > 0;) {
      hash.update(piece.subarray(0, read));
      read = readSync(fd, piece, 0, piece.length, null);
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest('base64');
}

/** How large Windows' installer is once unpacked, in its own size: 222 MB makes about 601 MB (2.7 times), and a little over. */
const UNPACKED = 3;

/**
 * Room for Windows' installer (alpha.31). It takes the old Drashti away first, then unpacks the new one in the
 * temporary folder (its packed files and a whole copy) and copies that to where Drashti stands: a drive that fills
 * meanwhile would leave no Drashti at all. So each drive has its part free before it may install, all of it where both
 * are one. The old Drashti's own space is not counted on. A drive that cannot be asked refuses nothing. The answer is
 * the drive that is short, or null.
 */
function noRoomOn(
  file: string,
  self: string,
  temp: string,
  freeBytes: (dir: string) => number,
): { drive: string; free: string; needs: string } | null {
  const root = (dir: string) => win32.parse(dir).root.toUpperCase();
  const home = win32.dirname(self);
  const short = (dir: string, copies: number, packed: number) => {
    try {
      const needs = statSync(file).size * (copies * UNPACKED + packed);
      const free = freeBytes(dir);
      if (free >= needs) return null;
      const letter = /^[A-Z](?=:)/.exec(root(dir))?.[0];
      return {
        drive: letter ? `Drive ${letter}` : 'The drive',
        free: formatBytes(free),
        needs: formatBytes(needs),
      };
    } catch {
      return null;
    }
  };
  return root(temp) === root(home) ? short(temp, 2, 1) : (short(temp, 1, 1) ?? short(home, 1, 0));
}

export function windowsInstaller(o: {
  /** The running Drashti's own file, or null when it is not packaged (treated as unsigned). */
  self: string | null;
  signatures: SignatureReader;
  run?: (file: string) => void;
  /** A file's SHA-512 now (base64): sha512Now unless a test says. */
  sha512Of?: (file: string) => string;
  /** The temporary folder the installer unpacks in, and what is free on a folder's drive: this computer's own, unless a test says. */
  temp?: string;
  freeBytes?: (dir: string) => number;
}): Installer {
  // Asked once, when first needed; an answer that could not be read is not kept: asked again next time.
  let own: Authenticode | null | undefined;
  /** Its own signature could not be read (sec27c SHOULD-8, owner's option A): nothing installed, and why. */
  const unread = (): { ok: false; message: string; cause: string } | null => {
    if (own?.status !== 'unreadable') return null;
    own = undefined;
    return { ok: false, message: OWN_SIGNATURE_UNREAD, cause: 'its own signature: unreadable' };
  };
  /** The file holds the bytes its release names now: false when it cannot be read. */
  const releaseBytes = (file: string, sha512: string): boolean => {
    try {
      return (o.sha512Of ?? sha512Now)(file) === sha512;
    } catch {
      return false;
    }
  };
  const noRoom = (file: string) =>
    o.self === null ? null : noRoomOn(file, o.self, o.temp ?? tmpdir(), o.freeBytes ?? diskFreeBytes);
  const run =
    o.run ??
    ((file: string) => {
      // Silent, as an update; no --force-run, so Drashti is not started again by it.
      const child = spawn(file, ['--updated', '/S'], { detached: true, stdio: 'ignore', windowsHide: true });
      // n4's sweep, CRASH 4 (alpha.27): a file taken away between the check and the run (an antivirus) fails to
      // start a moment later. Heard, that is a line in the log rather than a crash at quit.
      child.on('error', () => {
        log.warn('The update installer could not start');
      });
      child.unref();
    });
  return {
    mode: 'at-quit',
    prepare: async (file) => {
      own ??= o.self === null ? null : await o.signatures.read(o.self);
      const refused = unread();
      if (refused) return refused;
      const allowed = own?.valid
        ? installerAllowed(own, await o.signatures.read(file))
        : { ok: true as const };
      if (!allowed.ok) return allowed;
      const no = noRoom(file);
      if (!no) return allowed;
      return {
        ok: false,
        message: `${no.drive} has ${no.free} free, and this update needs ${no.needs} to install. Free up some space, then choose it again.`,
        cause: `not enough free space: ${no.free}, ${no.needs} needed`,
      };
    },
    atQuit: (file, sha512) => {
      own ??= o.self === null ? null : o.signatures.readSync(o.self);
      const refused = unread();
      if (refused) return refused;
      const allowed = own?.valid ? installerAllowed(own, o.signatures.readSync(file)) : { ok: true as const };
      if (!allowed.ok) return allowed;
      // Asked again: a recording can have filled the drive since the say-so.
      const no = noRoom(file);
      if (no)
        return {
          ok: false,
          waits: true,
          message: `${no.drive} had ${no.free} free when Drashti quit, and this update needs ${no.needs} to install. Free up some space before the next quit.`,
        };
      // Last, just before it runs, whoever signed it or not (D5, sec27c §5): the bytes its release names, whatever
      // happened to the file since it was checked by its path (the signature read takes a while). One that cannot be
      // read now is refused too.
      if (!releaseBytes(file, sha512)) return { ok: false, message: FILE_CHANGED };
      run(file);
      return allowed;
    },
  };
}

/** Whether the running Mac app is signed with a Developer ID (an ad-hoc or no signature is not). */
export function signedWithDeveloperId(appBundle: string): boolean {
  // The Mac's own codesign, never one found by its name in PATH (sec27c SHOULD-3).
  const out = spawnSync(SYSTEM_HELPERS.codesign, ['-dv', '--verbose=2', appBundle], {
    encoding: 'utf8',
    timeout: 5000,
  });
  return `${out.stderr}${out.stdout}`.includes('Authority=Developer ID Application');
}

/** The bits of Electron's autoUpdater Squirrel.Mac needs. */
export interface SquirrelUpdater {
  setFeedURL(options: { url: string }): void;
  checkForUpdates(): void;
  on(event: 'update-downloaded' | 'error', listener: (...args: unknown[]) => void): unknown;
  removeAllListeners(event: 'update-downloaded' | 'error'): unknown;
}

export function macInstaller(isSigned: () => boolean, updater: SquirrelUpdater): Installer {
  let feed: Server | null = null;
  // Asked once, when first needed (codesign takes a moment).
  let signedAnswer: boolean | null = null;
  const signed = () => (signedAnswer ??= isSigned());
  return {
    get mode() {
      return signed() ? ('at-quit' as const) : ('by-hand' as const);
    },
    prepare: async (file, version) => {
      if (!signed())
        return {
          ok: false,
          message:
            'This copy of Drashti is not signed with an Apple Developer ID, so a Mac cannot install the update by itself: quit Drashti, open the downloaded file and drag Drashti into Applications.',
        };
      // Squirrel.Mac reads a feed: one that points at the checked file, on this computer only.
      feed?.close();
      const server = createServer((req, res) => {
        const port = (server.address() as AddressInfo).port;
        if (req.url === '/feed') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ url: `http://127.0.0.1:${String(port)}/update.zip`, name: version }));
        } else if (req.url === '/update.zip') {
          // The update's file, gone since it was checked: one answer, never a throw where nothing catches it.
          let size: number;
          try {
            size = statSync(file).size;
          } catch {
            res.writeHead(404);
            res.end();
            return;
          }
          res.writeHead(200, { 'content-type': 'application/zip', 'content-length': size });
          const stream = createReadStream(file);
          // Squirrel stopping part way closes the response; .pipe() would leave the file open (alpha.27).
          // A failed read ends the response, as the phone server's do, instead of throwing in Main.
          res.once('close', () => stream.destroy());
          stream.on('error', () => res.destroy());
          stream.pipe(res);
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      feed = server;
      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
      });
      const port = (server.address() as AddressInfo).port;
      return new Promise((resolve) => {
        updater.removeAllListeners('update-downloaded');
        updater.removeAllListeners('error');
        updater.on('update-downloaded', () => {
          resolve({ ok: true });
        });
        updater.on('error', (error: unknown) => {
          resolve({
            ok: false,
            cause: error instanceof Error ? error.message : 'unknown',
            message:
              'The Mac would not take the update. After the sabha, install it by hand: download it again from the download link in the admin guide, quit Drashti, open the file and drag Drashti into Applications.',
          });
        });
        updater.setFeedURL({ url: `http://127.0.0.1:${String(port)}/feed` });
        updater.checkForUpdates();
      });
    },
    // Squirrel.Mac installs it as Drashti quits, by itself.
    atQuit: () => ({ ok: true }),
  };
}

/** The installer for this computer: Windows, a Mac (signed or not), or the tests' stand-in. */
export function defaultInstaller(o: {
  platform: string;
  isPackaged: boolean;
  execPath: string;
  testLog: string | undefined;
  updater: SquirrelUpdater;
}): Installer {
  if (o.testLog) return testInstaller(o.testLog, o.platform);
  if (o.platform === 'win32')
    return windowsInstaller({ self: o.isPackaged ? o.execPath : null, signatures: windowsSignatures });
  // The running app's bundle: Drashti.app/Contents/MacOS/Drashti, three folders up.
  return macInstaller(
    () => o.isPackaged && signedWithDeveloperId(join(o.execPath, '..', '..', '..')),
    o.updater,
  );
}

/**
 * Tests only (DRASHTI_TEST_UPDATE_INSTALL): installs at quit as Windows does,
 * but writes what it would run into a file instead of running anything.
 */
export function testInstaller(log: string, platform: string): Installer {
  return {
    mode: 'at-quit',
    prepare: () => Promise.resolve({ ok: true }),
    atQuit: (file) => {
      const args = platform === 'win32' ? ['--updated', '/S'] : ['(Squirrel.Mac)'];
      writeFileSync(log, `${JSON.stringify({ file, args, at: new Date().toISOString() })}\n`);
      return { ok: true };
    },
  };
}
