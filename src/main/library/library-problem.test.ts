import Database from 'better-sqlite3';
import type fs from 'node:fs';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../db/base/database';
import {
  folderRefusal,
  isComputersProblem,
  isLibraryProblem,
  journalsWritable,
  libraryEmptied,
  libraryProblem,
  otherDrive,
  unsavedWords,
} from './library-problem';

/* The words for a library that will not open (Sessions 31–36, AI-3): what it means and what to do, never its code. */

// What the drive refuses, and the room on it, as a test says it is.
const disk = vi.hoisted((): { refuses: { write?: string; remove?: string }; room: number | null } => ({
  refuses: {},
  room: null,
}));
vi.mock('node:fs', async (real) => {
  const own = await real<typeof fs>();
  const may = (code: string | undefined) => {
    if (code) throw Object.assign(new Error(`${code}: placeholder`), { code });
  };
  return {
    ...own,
    writeFileSync: (...args: Parameters<typeof own.writeFileSync>) => {
      may(disk.refuses.write);
      own.writeFileSync(...args);
    },
    rmSync: (...args: Parameters<typeof own.rmSync>) => {
      may(disk.refuses.remove);
      own.rmSync(...args);
    },
    statfsSync: (path: string) =>
      disk.room === null ? own.statfsSync(path) : { bavail: disk.room / 4096, bsize: 4096 },
  };
});
afterEach(() => {
  disk.room = null;
});

const coded = (code: string) => Object.assign(new Error(`${code}: placeholder system text`), { code });

describe('a library that will not open', () => {
  it('says what it means and what to do, never the code or the system’s text', () => {
    for (const code of [
      'SQLITE_CORRUPT',
      'SQLITE_NOTADB',
      'SQLITE_FULL',
      'SQLITE_BUSY',
      'SQLITE_CANTOPEN',
      'EACCES',
      'EWHATEVER',
    ]) {
      const words = libraryProblem(coded(code));
      expect(words).not.toContain(code);
      expect(words).not.toContain('placeholder system text');
      expect(words).toMatch(/^[A-Z].*[:.] .*\.$|^[A-Z][^:]*: .*\.$/u);
    }
    expect(libraryProblem(coded('SQLITE_CORRUPT'))).toContain('put back the last backup');
    expect(libraryProblem(coded('SQLITE_FULL'))).toContain('Free some space');
    expect(libraryProblem('not an error')).toContain('Start Drashti again');
  });

  it('knows SQLite’s longer codes, and a fault of Drashti’s own from the library’s (alpha.31)', () => {
    expect(libraryProblem(coded('SQLITE_CORRUPT_INDEX'))).toContain('The library file is damaged');
    expect(libraryProblem(coded('SQLITE_READONLY_DBMOVED'))).toContain('does not let Drashti open');
    for (const code of ['SQLITE_CORRUPT_VTAB', 'SQLITE_NOTADB', 'SQLITE_IOERR_READ', 'SQLITE_BUSY_SNAPSHOT'])
      expect(isLibraryProblem(coded(code)), code).toBe(true);
    // An older backup would mend none of these.
    for (const code of ['SQLITE_ERROR', 'SQLITE_CONSTRAINT_UNIQUE', 'SQLITE_MISMATCH', 'ENOENT'])
      expect(isLibraryProblem(coded(code)), code).toBe(false);
  });

  it('a full drive is said to be full, though SQLite says a read or a write went wrong (alpha.31)', () => {
    const file = join(tmpdir(), 'drashti.sqlite');
    // What a Mac's full disk gives as the library opens, with its last 5 MB kept back.
    disk.room = 5_160_960;
    for (const code of ['SQLITE_IOERR_SHMSIZE', 'SQLITE_IOERR_WRITE', 'SQLITE_CANTOPEN'])
      expect(libraryProblem(coded(code), file), code).toContain('drive is full. Free some space');
    expect(libraryProblem(coded('SQLITE_CORRUPT'), file)).toContain('damaged');
    disk.room = 60_000_000_000;
    expect(libraryProblem(coded('SQLITE_IOERR_SHMSIZE'), file)).toContain('Start Drashti again');
    expect(libraryProblem(coded('SQLITE_CANTOPEN'), file)).toContain('does not let Drashti open');
    // No folder to ask: as before.
    disk.room = null;
    expect(libraryProblem(coded('SQLITE_IOERR_READ'), join(tmpdir(), 'none', 'x.sqlite'))).toContain(
      'Start Drashti again',
    );
  });

  it('no room, another program or no permission is the computer’s doing: no reason to give a restored library up (alpha.31)', () => {
    const file = join(tmpdir(), 'placeholder.sqlite');
    disk.room = 40_000_000_000;
    for (const code of [
      'SQLITE_FULL',
      'SQLITE_BUSY_RECOVERY',
      'SQLITE_LOCKED',
      'SQLITE_READONLY',
      'ENOSPC',
      'EBUSY',
    ])
      expect(isComputersProblem(coded(code), file), code).toBe(true);
    for (const code of ['SQLITE_CORRUPT', 'SQLITE_NOTADB', 'SQLITE_IOERR_READ'])
      expect(isComputersProblem(coded(code), file), code).toBe(false);
    expect(isComputersProblem(new TypeError('placeholder'), file)).toBe(false);
    // A full Mac's own word for no room.
    disk.room = 5_000_000;
    expect(isComputersProblem(coded('SQLITE_IOERR_SHMSIZE'), file)).toBe(true);
  });

  it('a library emptied where a show has run is no new one; a first start’s, or one an admin moved away, is (alpha.31)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-emptied-'));
    const library = join(dir, 'drashti.sqlite');
    expect(libraryEmptied(library), 'a new data folder').toBe(false);
    writeFileSync(library, '');
    expect(libraryEmptied(library), 'a first start stopped as it made the library').toBe(false);
    writeFileSync(join(dir, 'live-state.json'), '{}');
    expect(libraryEmptied(library), 'emptied').toBe(true);
    writeFileSync(library, 'placeholder');
    expect(libraryEmptied(library), 'a library').toBe(false);
    rmSync(library);
    expect(libraryEmptied(library), 'moved away, as the guide says').toBe(false);
    writeFileSync(`${library}-wal`, 'placeholder');
    expect(libraryEmptied(library), 'gone, its journal left').toBe(true);
  });

  it.skipIf(process.platform === 'win32')(
    'a good library is never refused for a show’s file that cannot be looked at (alpha.31)',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'drashti-emptied-'));
      const data = join(dir, 'data');
      mkdirSync(data);
      writeFileSync(join(data, 'drashti.sqlite'), 'placeholder');
      chmodSync(data, 0o000);
      try {
        expect(libraryEmptied(join(data, 'drashti.sqlite'))).toBe(false);
      } finally {
        chmodSync(data, 0o700);
      }
    },
  );

  it.skipIf(process.platform === 'win32')(
    'a library that was read-only opens once it alone is writable again, whatever its journals kept (alpha.31)',
    () => {
      const library = join(mkdtempSync(join(tmpdir(), 'drashti-read-only-')), 'drashti.sqlite');
      openDatabase(library).close();
      chmodSync(library, 0o444);
      // A start that is refused leaves its journals there, read-only as the library is.
      const refused = new Database(library);
      refused.prepare('SELECT count(*) FROM presentations').get();
      refused.close();
      journalsWritable(library);
      expect(statSync(`${library}-shm`).mode & 0o200, 'a library still read-only: nothing changed').toBe(0);
      chmodSync(library, 0o644);
      journalsWritable(library);
      const db = openDatabase(library);
      db.prepare("INSERT INTO app_meta (key, value) VALUES ('placeholder', '1')").run();
      db.close();
    },
  );

  it('a second start speaks only where the data folder is certain to be the reason (alpha.31)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-folder-'));
    const refused = (refuses: typeof disk.refuses) => {
      disk.refuses = refuses;
      try {
        return folderRefusal(dir);
      } finally {
        disk.refuses = {};
      }
    };
    expect(refused({}), 'another Drashti has it').toBeNull();
    expect(readdirSync(dir), 'nothing left behind').toEqual([]);
    for (const code of ['EACCES', 'EPERM', 'EROFS'])
      expect(refused({ write: code }), code).toContain('ask the admin');
    // Over a show that runs well: never that its library cannot be opened.
    expect(refused({ write: 'ENOSPC' })).toBe(
      'This computer’s drive is full. Free some space on it, then start Drashti again. If Drashti is already open, go on with that one.',
    );
    // A virus scanner has the file for a moment, or the system is short of something.
    for (const code of ['EBUSY', 'EMFILE', 'EIO']) expect(refused({ write: code }), code).toBeNull();
    expect(refused({ remove: 'EPERM' })).toBeNull();
  });

  it('a data folder on another drive: which drive, and whether it is connected; the computer’s own is none', () => {
    const drives = (...connected: string[]) => ({
      systemDrive: 'C:',
      there: (p: string) => connected.includes(p),
    });
    const mac = (folder: string, ...connected: string[]) =>
      otherDrive(folder, { platform: 'darwin', ...drives(...connected) });
    const windows = (folder: string, ...connected: string[]) =>
      otherDrive(folder, { platform: 'win32', ...drives(...connected) });
    expect(mac('/Volumes/Placeholder/Drashti', '/Volumes/Placeholder')).toEqual({
      name: 'Placeholder',
      connected: true,
    });
    expect(mac('/Volumes/Placeholder/Drashti')).toEqual({ name: 'Placeholder', connected: false });
    expect(mac('/Users/placeholder/Library/Application Support/Drashti')).toBeNull();
    expect(windows('D:\\Drashti', 'D:\\')).toEqual({ name: 'D:', connected: true });
    expect(windows('E:\\Drashti')).toEqual({ name: 'E:', connected: false });
    expect(windows('c:\\Users\\Placeholder\\AppData\\Roaming\\Drashti')).toBeNull();
    // The folder in its usual place is a link to one on the drive, which leads nowhere while the drive is away.
    if (process.platform === 'win32') return; // Making a link asks for rights there.
    const link = join(mkdtempSync(join(tmpdir(), 'drashti-link-')), 'Drashti');
    symlinkSync('/Volumes/Placeholder gone/Drashti', link);
    expect(mac(link)).toEqual({ name: 'Placeholder gone', connected: false });
    // And one higher up, with a link of its own on the way.
    const home = join(mkdtempSync(join(tmpdir(), 'drashti-link-')), 'home');
    symlinkSync(link, home);
    expect(mac(join(home, 'Placeholder', 'Drashti'))).toEqual({ name: 'Placeholder gone', connected: false });
  });

  it('a library from a newer Drashti says to install that version again, without its schema numbers', () => {
    const words = libraryProblem(
      new Error('This database was written by a newer Drashti (schema 99; this version knows 42).'),
    );
    expect(words).toContain('newer version of Drashti');
    expect(words).not.toMatch(/schema|99|42/u);
  });
});

describe('a change the library refused while Drashti runs', () => {
  const file = join(tmpdir(), 'drashti.sqlite');
  it('says it was not saved, why, and what to do: never the code or the system’s text', () => {
    disk.room = 1e12;
    const words = {
      SQLITE_FULL: 'drive is full',
      SQLITE_BUSY: 'another program is using',
      SQLITE_BUSY_SNAPSHOT: 'another program is using',
      SQLITE_READONLY_DBMOVED: 'does not let Drashti write',
      SQLITE_CANTOPEN: 'does not let Drashti write',
      SQLITE_IOERR_WRITE: 'After the sabha, start Drashti again',
      SQLITE_CORRUPT: 'After the sabha, start Drashti again',
    };
    for (const [code, part] of Object.entries(words)) {
      const said = unsavedWords(coded(code), file);
      expect(said, code).toContain(part);
      expect(said, code).toMatch(/^Not saved: /u);
      expect(said, code).not.toMatch(/SQLITE|placeholder/u);
    }
    // A Mac's full drive: SQLite says only that something went wrong.
    disk.room = 1_000_000;
    expect(unsavedWords(coded('SQLITE_IOERR_WRITE'), file)).toContain('drive is full');
  });
  it('leaves a fault of Drashti’s own alone', () => {
    expect(unsavedWords(new TypeError('placeholder'), file)).toBeNull();
    expect(unsavedWords(coded('SQLITE_CONSTRAINT_UNIQUE'), file)).toBeNull();
  });
});
