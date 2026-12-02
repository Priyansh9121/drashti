import Database from 'better-sqlite3';
import { lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './database';
import { MIGRATIONS } from './migrate';

/*
 * The library's copy from before an upgrade (`<file>.v<N>.bak`) holds the library as it was then, a stream key its
 * address ended with included (the oldbak memo). The data folder's narrowing at each start (private-files.ts) runs
 * before Main opens its library, so a copy made at the first start after an upgrade would stay readable by others
 * until the next start. openDatabase makes it this user's only as soon as it is written. Not on Windows: Node's mode
 * is only the read-only flag there, and the data folder's own permissions decide.
 */

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-copy-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(process.platform === 'win32')('the library’s copy from before an upgrade', () => {
  it('is this user’s only as soon as openDatabase makes it, and holds the library as it was', () => {
    const file = join(dir, 'drashti.sqlite');
    const v1 = openDatabase(file, MIGRATIONS.slice(0, 1));
    v1.prepare("INSERT INTO libraries (id, name) VALUES ('l', 'Placeholder library')").run();
    v1.close();
    openDatabase(file).close();
    const copy = join(dir, 'drashti.sqlite.v1.bak');
    expect((lstatSync(copy).mode & 0o777).toString(8)).toBe('600');
    const old = new Database(copy, { readonly: true });
    try {
      expect(old.prepare('SELECT id, name FROM libraries').all()).toEqual([
        { id: 'l', name: 'Placeholder library' },
      ]);
    } finally {
      old.close();
    }
  });
});
