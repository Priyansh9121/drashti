import Database from 'better-sqlite3';
import type * as Fs from 'node:fs';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './database';
import { LATEST_VERSION, type Migration, MIGRATIONS, schemaVersion } from './migrate';

/** Opens the library; an open that throws fails the row at an expect, not by its error (reviewer27's SHOULD-1). */
function opened(open: () => ReturnType<typeof openDatabase>): ReturnType<typeof openDatabase> {
  try {
    return open();
  } catch (error) {
    expect(error, 'the open threw').toBeUndefined();
    throw new Error('unreachable: the expect above fails first', { cause: error });
  }
}

/*
 * The library's copy from before an upgrade (`<file>.v<N>.bak`) is what going back to the older Drashti needs. It is
 * made only when that name is not there yet. An upgrade that failed (its copy made, the library left as it was), then
 * weeks on the older Drashti, then this one again, used to keep the first attempt's copy: going back after the retry
 * lost those weeks (the oldbak memo's pre-existing gap). A copy made before the library last changed is replaced by
 * one of the library as the upgrade finds it. A copy made since is kept as it is.
 */

/**
 * rename as Node does it, or refused as Windows does for a file another program holds; chmod as Node does it, or
 * refused as for a file this user does not own; and, for a start that stops part way, the clean-up of a half-made
 * copy that is there refused (removing one that is not there still goes through).
 */
const refuse = vi.hoisted(() => ({ rename: false, chmod: false, cleanup: false }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  const refused = () => Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
  return {
    ...real,
    renameSync: vi.fn((...args: Parameters<typeof Fs.renameSync>) => {
      if (refuse.rename) throw refused();
      real.renameSync(...args);
    }),
    chmodSync: vi.fn((...args: Parameters<typeof Fs.chmodSync>) => {
      if (refuse.chmod) throw refused();
      real.chmodSync(...args);
    }),
    rmSync: vi.fn((...args: Parameters<typeof Fs.rmSync>) => {
      const [path] = args;
      if (refuse.cleanup && String(path).endsWith('.new') && real.existsSync(path)) throw refused();
      real.rmSync(...args);
    }),
  };
});

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-fresh-'));
});
afterEach(() => {
  refuse.rename = false;
  refuse.chmod = false;
  refuse.cleanup = false;
  vi.mocked(renameSync).mockClear();
  vi.mocked(chmodSync).mockClear();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const JANUARY = new Date('2026-01-01T00:00:00Z');
const FEBRUARY = new Date('2026-02-01T00:00:00Z');
const MARCH = new Date('2026-03-01T00:00:00Z');

/** An upgrade that fails after its copy is made: the library stays at version 1. */
const FAILS: Migration = {
  version: 2,
  name: 'placeholder step that fails',
  up: 'SELECT * FROM placeholder_missing_table',
};

/**
 * A version-1 library (row l) whose upgrade failed after its copy was made, then used again on the Drashti it came
 * from (row m, which the copy never had).
 */
function failedThenUsed(folder = dir): { file: string; copy: string } {
  const file = join(folder, 'drashti.sqlite');
  const v1 = openDatabase(file, MIGRATIONS.slice(0, 1));
  v1.prepare("INSERT INTO libraries (id, name) VALUES ('l', 'Placeholder library')").run();
  v1.close();
  expect(() => openDatabase(file, [...MIGRATIONS.slice(0, 1), FAILS])).toThrow();
  const copy = join(folder, 'drashti.sqlite.v1.bak');
  expect(existsSync(copy)).toBe(true);
  const again = openDatabase(file, MIGRATIONS.slice(0, 1));
  again.prepare("INSERT INTO libraries (id, name) VALUES ('m', 'Placeholder later')").run();
  again.close();
  return { file, copy };
}

/** The libraries a copy holds, by id. */
function idsIn(file: string): unknown[] {
  const db = new Database(file, { readonly: true });
  try {
    return db.prepare('SELECT id FROM libraries ORDER BY id').pluck().all();
  } finally {
    db.close();
  }
}

/** What lies beside the library under the copies' names: the copies, and anything half made. */
const copiesIn = (folder: string) =>
  readdirSync(folder).filter((name) => name.startsWith('drashti.sqlite.v'));

const modeOf = (file: string) => (lstatSync(file).mode & 0o777).toString(8);

describe('the library’s copy from before an upgrade, made before the library last changed', () => {
  it('is replaced before the upgrade by the library as it is now, this user’s only', () => {
    const { file, copy } = failedThenUsed();
    utimesSync(copy, JANUARY, JANUARY);
    utimesSync(file, FEBRUARY, FEBRUARY);
    expect(idsIn(copy)).toEqual(['l']);
    const warned: string[] = [];
    const db = openDatabase(file, undefined, { warn: (line) => warned.push(line) });
    try {
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
    } finally {
      db.close();
    }
    // Going back now keeps what the older Drashti added after the failed attempt.
    expect(idsIn(copy)).toEqual(['l', 'm']);
    expect(statSync(copy).mtimeMs).toBeGreaterThan(FEBRUARY.getTime());
    if (process.platform !== 'win32') expect(modeOf(copy)).toBe('600');
    expect(copiesIn(dir)).toEqual(['drashti.sqlite.v1.bak']);
    expect(warned).toEqual([]);
  });

  it('counts a change a crash left in the WAL, not yet copied into the library file', () => {
    const { file, copy } = failedThenUsed();
    // Row n, committed just before the older Drashti stopped: in the WAL only.
    const live = new Database(file);
    const crashed = join(dir, 'crashed');
    mkdirSync(crashed);
    try {
      live.pragma('wal_autocheckpoint = 0');
      live.prepare("INSERT INTO libraries (id, name) VALUES ('n', 'Placeholder last')").run();
      copyFileSync(file, join(crashed, 'drashti.sqlite'));
      copyFileSync(`${file}-wal`, join(crashed, 'drashti.sqlite-wal'));
      copyFileSync(copy, join(crashed, 'drashti.sqlite.v1.bak'));
    } finally {
      live.close();
    }
    const left = join(crashed, 'drashti.sqlite');
    const leftCopy = join(crashed, 'drashti.sqlite.v1.bak');
    // The library file before the copy, its WAL after it.
    utimesSync(left, JANUARY, JANUARY);
    utimesSync(leftCopy, FEBRUARY, FEBRUARY);
    utimesSync(`${left}-wal`, MARCH, MARCH);
    openDatabase(left).close();
    expect(idsIn(leftCopy)).toEqual(['l', 'm', 'n']);
  });

  it('a fresh copy that cannot be put in its place never fails the open: the older copy stays, nothing is left beside it, and the log names its kind only', () => {
    const { file, copy } = failedThenUsed();
    utimesSync(copy, JANUARY, JANUARY);
    utimesSync(file, FEBRUARY, FEBRUARY);
    const before = readFileSync(copy);
    refuse.rename = true;
    const warned: string[] = [];
    const db = opened(() => openDatabase(file, undefined, { warn: (line) => warned.push(line) }));
    try {
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
    } finally {
      db.close();
    }
    expect(vi.mocked(renameSync)).toHaveBeenCalledTimes(1);
    expect(readFileSync(copy).equals(before)).toBe(true);
    expect(copiesIn(dir)).toEqual(['drashti.sqlite.v1.bak']);
    expect(warned).toHaveLength(1);
    for (const word of [dir, 'drashti', 'sqlite', '.bak', 'v1', 'EPERM', 'rename'])
      expect(warned[0]).not.toContain(word);
  });

  // integrate27's NIT-1: a start that stops after the copy is written and before its chmod must not leave the library,
  // a stream key included, readable by others. The chmod refused stands for that stop: the copy keeps the mode it
  // was made with.
  it.skipIf(process.platform === 'win32')(
    'a fresh copy is this user’s only from its first byte, before any chmod',
    () => {
      const { file, copy } = failedThenUsed();
      utimesSync(copy, JANUARY, JANUARY);
      utimesSync(file, FEBRUARY, FEBRUARY);
      refuse.chmod = true;
      openDatabase(file).close();
      expect(idsIn(copy)).toEqual(['l', 'm']);
      expect(modeOf(copy)).toBe('600');
    },
  );

  // The lead's condition on oldbak-fresh (integrate27's NIT-1): a start that stops between writing the fresh copy and
  // putting it in place leaves `<copy>.new` beside the library. Neither the start's narrowing of copies nor Restore
  // knew that name, so it must never be readable by others. The chmod, the rename and the clean-up all refused stand
  // for that stop.
  it.skipIf(process.platform === 'win32')(
    'a fresh copy left half done by a start that stopped part way is this user’s only',
    () => {
      const { file, copy } = failedThenUsed();
      utimesSync(copy, JANUARY, JANUARY);
      utimesSync(file, FEBRUARY, FEBRUARY);
      refuse.chmod = true;
      refuse.rename = true;
      refuse.cleanup = true;
      opened(() => openDatabase(file)).close();
      expect(copiesIn(dir)).toEqual(['drashti.sqlite.v1.bak', 'drashti.sqlite.v1.bak.new']);
      expect(modeOf(`${copy}.new`)).toBe('600');
      expect(idsIn(copy)).toEqual(['l']);
    },
  );

  it('a fresh copy half made by a start that stopped part way does not stop the next', () => {
    const { file, copy } = failedThenUsed();
    utimesSync(copy, JANUARY, JANUARY);
    utimesSync(file, FEBRUARY, FEBRUARY);
    writeFileSync(`${copy}.new`, 'placeholder words: half made');
    const warned: string[] = [];
    openDatabase(file, undefined, { warn: (line) => warned.push(line) }).close();
    expect(idsIn(copy)).toEqual(['l', 'm']);
    expect(copiesIn(dir)).toEqual(['drashti.sqlite.v1.bak']);
    expect(warned).toEqual([]);
  });
});

describe('the library’s copy from before an upgrade, made since the library last changed', () => {
  // integrate27's NIT-2: a copy made in the same instant as the library's last change is kept, as before alpha.27.
  it('is kept as it is when made in the same instant as the library’s last change', () => {
    const { file, copy } = failedThenUsed();
    utimesSync(file, FEBRUARY, FEBRUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    const before = readFileSync(copy);
    openDatabase(file).close();
    expect(readFileSync(copy).equals(before)).toBe(true);
    expect(vi.mocked(renameSync)).not.toHaveBeenCalled();
  });

  it('is kept as it is', () => {
    const { file, copy } = failedThenUsed();
    // Made after the library's last change, by its mtime: nothing has been used since that the copy lacks.
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    const before = readFileSync(copy);
    openDatabase(file).close();
    expect(readFileSync(copy).equals(before)).toBe(true);
    expect(statSync(copy).mtimeMs).toBe(FEBRUARY.getTime());
    expect(vi.mocked(renameSync)).not.toHaveBeenCalled();
  });
});
