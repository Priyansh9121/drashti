import Database from 'better-sqlite3';
import type * as Fs from 'node:fs';
import { chmodSync, lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './database';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from './migrate';

/*
 * The library's copy from before an upgrade (`<file>.v<N>.bak`) holds the library as it was then, a stream key its
 * address ended with included (the oldbak memo). The data folder's narrowing at each start (private-files.ts) runs
 * before Main opens its library, so a copy made at the first start after an upgrade would stay readable by others
 * until the next start. openDatabase makes it this user's only as soon as it is written. Not on Windows: Node's mode
 * is only the read-only flag there, and the data folder's own permissions decide.
 */

/** chmod as Node does it, or refused as for a file this user does not own. */
const refuse = vi.hoisted(() => ({ chmod: false }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    chmodSync: vi.fn((...args: Parameters<typeof Fs.chmodSync>) => {
      if (refuse.chmod) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
      real.chmodSync(...args);
    }),
  };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-copy-'));
});
afterEach(() => {
  refuse.chmod = false;
  vi.mocked(chmodSync).mockClear();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A version-1 library with one row, beside nothing: the next open upgrades it and makes `.v1.bak`. */
function oldLibrary(): string {
  const file = join(dir, 'drashti.sqlite');
  const v1 = openDatabase(file, MIGRATIONS.slice(0, 1));
  v1.prepare("INSERT INTO libraries (id, name) VALUES ('l', 'Placeholder library')").run();
  v1.close();
  return file;
}

const modeOf = (file: string) => (lstatSync(file).mode & 0o777).toString(8);

describe.skipIf(process.platform === 'win32')('the library’s copy from before an upgrade', () => {
  it('is this user’s only as soon as openDatabase makes it, and holds the library as it was', () => {
    const file = oldLibrary();
    const warned: string[] = [];
    openDatabase(file, undefined, { warn: (line) => warned.push(line) }).close();
    const copy = join(dir, 'drashti.sqlite.v1.bak');
    expect(modeOf(copy)).toBe('600');
    expect(warned).toEqual([]);
    const old = new Database(copy, { readonly: true });
    try {
      expect(old.prepare('SELECT id, name FROM libraries').all()).toEqual([
        { id: 'l', name: 'Placeholder library' },
      ]);
    } finally {
      old.close();
    }
  });

  // The lead's condition on this pair: the chmod never fails the open. A copy it cannot narrow stays as SQLite made
  // it, the log says so by its kind only, and the next start's narrowing (private-files.ts) tries again.
  it('a chmod that is refused never fails the open: the library is upgraded, the copy kept, and the log names its kind only', () => {
    const file = oldLibrary();
    const warned: string[] = [];
    vi.mocked(chmodSync).mockClear();
    refuse.chmod = true;
    const db = openDatabase(file, undefined, { warn: (line) => warned.push(line) });
    try {
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
    } finally {
      db.close();
    }
    // Asked, and refused: the copy is there as SQLite made it, whole.
    expect(vi.mocked(chmodSync)).toHaveBeenCalledTimes(1);
    const copy = join(dir, 'drashti.sqlite.v1.bak');
    const old = new Database(copy, { readonly: true });
    try {
      expect(old.prepare('SELECT name FROM libraries').all()).toEqual([{ name: 'Placeholder library' }]);
    } finally {
      old.close();
    }
    expect(warned).toHaveLength(1);
    expect(warned[0]).toContain('the library’s copy from before an upgrade');
    expect(warned[0]).toContain('could not be made this user’s only');
    for (const said of [dir, 'drashti', 'sqlite', '.bak', 'v1', 'EPERM'])
      expect(warned[0]).not.toContain(said);
  });
});

describe('the library’s copy from before an upgrade, on Windows', () => {
  it('is left as SQLite made it: no chmod, nothing logged, the open as before', () => {
    const file = oldLibrary();
    const warned: string[] = [];
    vi.mocked(chmodSync).mockClear();
    openDatabase(file, undefined, { warn: (line) => warned.push(line), platform: 'win32' }).close();
    expect(vi.mocked(chmodSync)).not.toHaveBeenCalled();
    expect(warned).toEqual([]);
  });
});

describe('Main’s library', () => {
  it('opens with a log for the copy’s chmod (src/main/index.ts openLibrary)', () => {
    const main = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(main).toMatch(
      /openDatabase\(libraryFile\(\), undefined, \{\s*warn: \(line\) => \{?\s*log\.warn\(line\)/u,
    );
  });
});
