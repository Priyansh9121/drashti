import type fs from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLibraryProblem, libraryEmptied, libraryProblem } from './library-problem';

/* The words for a library that will not open (Sessions 31–36, AI-3): what it means and what to do, never its code. */

const coded = (code: string) => Object.assign(new Error(`${code}: placeholder system text`), { code });

// The room on the drive, as a test says it is.
let room: number | null = null;
vi.mock('node:fs', async (real) => {
  const own = await real<typeof fs>();
  return {
    ...own,
    statfsSync: (path: string) =>
      room === null ? own.statfsSync(path) : { bavail: room / 4096, bsize: 4096 },
  };
});
afterEach(() => {
  room = null;
});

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

  it('a full drive is said to be full, though SQLite says a read or a write went wrong (alpha.31)', () => {
    const file = join(tmpdir(), 'drashti.sqlite');
    // What a Mac's full disk gives as the library opens, with its last 5 MB kept back.
    room = 5_160_960;
    for (const code of ['SQLITE_IOERR_SHMSIZE', 'SQLITE_IOERR_WRITE', 'SQLITE_CANTOPEN'])
      expect(libraryProblem(coded(code), file), code).toContain('drive is full: free some space');
    expect(libraryProblem(coded('SQLITE_CORRUPT'), file)).toContain('damaged');
    room = 60_000_000_000;
    expect(libraryProblem(coded('SQLITE_IOERR_SHMSIZE'), file)).toContain('Start Drashti again');
    expect(libraryProblem(coded('SQLITE_CANTOPEN'), file)).toContain('does not let Drashti open');
    // No folder to ask: as before.
    room = null;
    expect(libraryProblem(coded('SQLITE_IOERR_READ'), join(tmpdir(), 'none', 'x.sqlite'))).toContain(
      'Start Drashti again',
    );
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

  it('a library from a newer Drashti says to install that version again, without its schema numbers', () => {
    const words = libraryProblem(
      new Error('This database was written by a newer Drashti (schema 99; this version knows 42).'),
    );
    expect(words).toContain('newer version of Drashti');
    expect(words).not.toMatch(/schema|99|42/u);
  });
});
