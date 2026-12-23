import {
  accessSync,
  chmodSync,
  constants,
  existsSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, win32 } from 'node:path';
import { diskFreeBytes } from './disk-free';
import { errorCode } from './plain-errors';

/*
 * Why Drashti could not open its library at start, and what to do, in words (Sessions 31–36, AI-3): never
 * SQLite's own text or code, which go to the log. The library is the file drashti.sqlite in the data folder;
 * the admin's guide (section 5, "When the library cannot be opened") says how to put a backup back without
 * the library.
 */

/**
 * Whether the library was emptied, by a power cut or a failing disk: no bytes, or gone with its journal left, in a data
 * folder that a show has run from. SQLite would take it for a new one and open it with nothing in it, without a word
 * (alpha.31). Never at a first start stopped as it made the library, nor after the guide's own steps, which move the
 * library and its journal away.
 */
export function libraryEmptied(file: string): boolean {
  const size = (path: string) => statSync(path, { throwIfNoEntry: false })?.size;
  try {
    const bytes = size(file);
    // Gone after a restore, with nothing to put back: never a new one in its place without a word.
    if (bytes === undefined && size(join(dirname(file), 'library-from-before.json'))) return true;
    if (bytes !== 0 && (bytes !== undefined || !size(`${file}-wal`))) return false;
    return size(join(dirname(file), 'live-state.json')) !== undefined;
  } catch {
    // Not to be looked at: opening it says why.
    return false;
  }
}

/**
 * A library that was read-only once leaves journals beside it that are read-only too, which SQLite never makes writable
 * again: made writable itself (the admin's part), it still could not be opened (alpha.31).
 */
export function journalsWritable(file: string): void {
  const may = (path: string) => {
    try {
      accessSync(path, constants.W_OK);
      return true;
    } catch {
      return false;
    }
  };
  for (const journal of [`${file}-wal`, `${file}-shm`, `${file}-journal`]) {
    const found = statSync(journal, { throwIfNoEntry: false });
    if (!found || may(journal) || !may(file)) continue;
    try {
      chmodSync(journal, found.mode | 0o200);
    } catch {
      // Another user's: opening the library says so.
    }
  }
}

const GUIDE = 'the admin’s guide, section 5, “When the library cannot be opened”';

/** SQLite's own code without its longer end: SQLITE_CORRUPT_INDEX is SQLITE_CORRUPT. */
const codeOf = (error: unknown): string | null => {
  const code = errorCode(error);
  return code === null ? null : (/^SQLITE_[A-Z]+/u.exec(code)?.[0] ?? code);
};

/** Whether the library file itself, or the drive it is on, is what went wrong: never a fault of Drashti's own. */
export const isLibraryProblem = (error: unknown): boolean =>
  /^SQLITE_(?:CORRUPT|NOTADB|FULL|BUSY|LOCKED|READONLY|PERM|CANTOPEN|AUTH|IOERR)$/u.test(codeOf(error) ?? '');

/**
 * As little room as this is a full drive (bytes). A Mac still says about 5 MB are free when it takes nothing more, and
 * SQLite then says a read or a write went wrong (SQLITE_IOERR_SHMSIZE), or that it cannot open the file: never that the
 * drive is full. Its words would have a backup put back over a library that is whole.
 */
const NO_ROOM = 50_000_000;
function noRoom(file: string): boolean {
  try {
    return diskFreeBytes(dirname(file)) < NO_ROOM;
  } catch {
    return false;
  }
}

/** This computer's doing (no room, another program, no permission): the library itself may be whole. */
export const isComputersProblem = (error: unknown, file: string): boolean =>
  /^(?:SQLITE_(?:FULL|BUSY|LOCKED|READONLY|PERM|CANTOPEN|AUTH)|ENOSPC|EDQUOT|EBUSY|EACCES|EPERM|EROFS|EMFILE|ENFILE)$/u.test(
    codeOf(error) ?? '',
  ) ||
  (codeOf(error) === 'SQLITE_IOERR' && noRoom(file));

/** What a library that will not open means, and what to do next. `file`: the library, for the room on its drive. */
export function libraryProblem(error: unknown, file?: string): string {
  const said = codeOf(error);
  const code =
    (said === 'SQLITE_IOERR' || said === 'SQLITE_CANTOPEN') && file !== undefined && noRoom(file)
      ? 'SQLITE_FULL'
      : said;
  const text = error instanceof Error ? error.message : '';
  if (text.includes('written by a newer Drashti'))
    return 'This library was saved by a newer version of Drashti, which this one cannot read: install the newer version again (the admin’s guide, section 2).';
  switch (code) {
    case 'SQLITE_CORRUPT':
    case 'SQLITE_NOTADB':
      return `The library file is damaged: ask the admin to put back the last backup (${GUIDE}).`;
    case 'SQLITE_FULL':
    case 'ENOSPC':
      return 'This computer’s drive is full: free some space on it, then start Drashti again.';
    case 'SQLITE_BUSY':
    case 'SQLITE_LOCKED':
    case 'EBUSY':
      return 'Another program is using the library file: restart the computer, then start Drashti again.';
    case 'SQLITE_READONLY':
    case 'SQLITE_PERM':
    case 'SQLITE_CANTOPEN':
    case 'SQLITE_AUTH':
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return 'This computer does not let Drashti open its own library file: ask the admin.';
    default:
      return `Start Drashti again. If this shows again, ask the admin to put back the last backup (${GUIDE}).`;
  }
}

/**
 * A change that the library file, or the drive it is on, refused while Drashti runs: what it means and what to do next.
 * Null for a fault of Drashti's own. `file`: as above.
 */
export function unsavedWords(error: unknown, file: string): string | null {
  if (!isLibraryProblem(error)) return null;
  const code = codeOf(error);
  if (code === 'SQLITE_FULL' || ((code === 'SQLITE_IOERR' || code === 'SQLITE_CANTOPEN') && noRoom(file)))
    return 'Not saved: this computer’s drive is full. Free some space on it, then try again.';
  if (code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED')
    return 'Not saved: another program is using the library file. Close that program, then try again.';
  if (isComputersProblem(error, file))
    return 'Not saved: this computer does not let Drashti write to its own library file. Ask the admin.';
  return `Not saved: the library file could not be written. After the sabha, start Drashti again. If this shows again, ask the admin to put back the last backup (${GUIDE}).`;
}

/** Where the data folder really is: through every link on the way, those that lead nowhere just now included. */
function whereItIs(dir: string): string {
  let at = dir;
  for (let links = 0; links < 20; links++) {
    try {
      return realpathSync(at);
    } catch {
      // Not there: on through the last link on the way, if there is one.
    }
    let next: string | null = null;
    for (let part = at; next === null && part !== dirname(part); part = dirname(part))
      try {
        next = join(resolve(dirname(part), readlinkSync(part)), at.slice(part.length));
      } catch {
        // No link.
      }
    if (next === null) return at;
    at = next;
  }
  return at;
}

/**
 * The drive that the data folder is on, when that is not the computer's own, and whether it is connected (alpha.31).
 * Pulled out while Drashti runs, it takes Drashti with it: SQLite reads its journal's index straight from the drive.
 */
export function otherDrive(
  dir: string,
  on: { platform: string; systemDrive: string; there: (path: string) => boolean } = {
    platform: process.platform,
    systemDrive: process.env['SystemDrive'] ?? 'C:',
    there: existsSync,
  },
): { name: string; connected: boolean } | null {
  const folder = whereItIs(dir);
  const root =
    on.platform === 'win32'
      ? win32.parse(win32.normalize(folder)).root
      : on.platform === 'darwin'
        ? (/^\/Volumes\/[^/]+/u.exec(folder)?.[0] ?? '')
        : '';
  const name = root.replace(/^\/Volumes\//u, '').replace(/\\$/u, '');
  if (name === '' || name.toUpperCase() === on.systemDrive.toUpperCase()) return null;
  return { name, connected: on.there(root) };
}

/**
 * The single-instance lock refused: why, when the data folder cannot be written (copied there by another user of the
 * computer, say), as no other Drashti may run then and this one would go without a word (alpha.31). Null when the folder
 * can be written, so another Drashti has the lock, or when nothing certain can be said.
 */
export function folderRefusal(dir: string): string | null {
  // Its own name for each start: two at once never meet at one file.
  const probe = join(dir, `drashti-may-write-${String(process.pid)}`);
  try {
    writeFileSync(probe, '');
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOSPC')
      return 'This computer’s drive is full. If Drashti is already open, go on with that one.';
    return code === 'EACCES' || code === 'EPERM' || code === 'EROFS'
      ? 'This computer does not let Drashti write to its own folder: ask the admin.'
      : null;
  }
  try {
    rmSync(probe, { force: true });
  } catch {
    // Held for a moment (a virus scanner): an empty file stays.
  }
  return null;
}
