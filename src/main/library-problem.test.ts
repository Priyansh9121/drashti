import Database from 'better-sqlite3';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from './db/database';
import {
  folderRefusal,
  isLibraryProblem,
  journalsWritable,
  libraryEmptied,
  libraryProblem,
} from './library-problem';

/* The words for a library that will not open (Sessions 31–36, AI-3): what it means and what to do, never its code. */

const disk = vi.hoisted((): { refuses: { write?: string; remove?: string } } => ({ refuses: {} }));
vi.mock('node:fs', async (real) => {
  const fs = await real<typeof import('node:fs')>();
  const may = (code: string | undefined) => {
    if (code) throw Object.assign(new Error(`${code}: placeholder`), { code });
  };
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      may(disk.refuses.write);
      fs.writeFileSync(...args);
    },
    rmSync: (...args: Parameters<typeof fs.rmSync>) => {
      may(disk.refuses.remove);
      fs.rmSync(...args);
    },
  };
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
    expect(libraryProblem(coded('SQLITE_FULL'))).toContain('free some space');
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
      'This computer’s drive is full. If Drashti is already open, go on with that one.',
    );
    // A virus scanner has the file for a moment, or the system is short of something.
    for (const code of ['EBUSY', 'EMFILE', 'EIO']) expect(refused({ write: code }), code).toBeNull();
    expect(refused({ remove: 'EPERM' })).toBeNull();
  });

  it('a library from a newer Drashti says to install that version again, without its schema numbers', () => {
    const words = libraryProblem(
      new Error('This database was written by a newer Drashti (schema 99; this version knows 42).'),
    );
    expect(words).toContain('newer version of Drashti');
    expect(words).not.toMatch(/schema|99|42/u);
  });
});
