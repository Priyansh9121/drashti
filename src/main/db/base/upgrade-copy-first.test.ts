import Database from 'better-sqlite3';
import type * as Fs from 'node:fs';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from './database';
import { LATEST_VERSION, MIGRATIONS, schemaVersion } from './migrate';

/*
 * The library's copy from before an upgrade (`<file>.v<N>.bak`) is the way back from it, and it holds the library as
 * it was, a stream key its address ended with included (the oldbak memo). gatekeeper27's rows L1 and L3, from
 * upgrade27c's UP-SHOULD-1 and UP-SHOULD-2:
 * - L1: the first copy is this user's only before a byte of the library is in it, as a fresh copy's `.new` already
 *   is. A power cut between VACUUM INTO and the chmod must not leave it readable by others.
 * - L2: a link with the copy's name is never written through, whether what it points to is there or not: a copy of
 *   the library takes its place (the lead's 14:31 ruling of the decision sheet, L2 A).
 * - L3: a copy already there is the way back only when it is whole: a start that stopped while it was written, or
 *   before a byte was in it, leaves one that is not, and the next upgrading start makes it again.
 */

/** chmod as Node does it, with the copy's mode as the chmod finds it; or a chmod that never comes (a power cut). */
const watch = vi.hoisted(() => ({
  modes: [] as string[],
  skipChmod: false,
  spoilCopy: false,
  spoilFresh: false,
}));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    chmodSync: vi.fn((...args: Parameters<typeof Fs.chmodSync>) => {
      watch.modes.push((real.lstatSync(args[0]).mode & 0o777).toString(8));
      if (watch.skipChmod) return;
      real.chmodSync(...args);
    }),
    // A first copy that VACUUM INTO cannot write: a page of bytes that are no database is put in it (SQLite refuses
    // it, SQLITE_NOTADB; a byte or two it would write over).
    openSync: vi.fn((...args: Parameters<typeof Fs.openSync>) => {
      const fd = real.openSync(...args);
      if (watch.spoilCopy && String(args[0]).endsWith('.bak')) real.writeSync(fd, Buffer.alloc(4096, 7));
      // The same for a fresh copy's `.new` (a full disk, say): a whole copy cannot be made in its place.
      if (watch.spoilFresh && String(args[0]).endsWith('.bak.new')) real.writeSync(fd, Buffer.alloc(4096, 7));
      return fd;
    }),
  };
});

const JANUARY = new Date('2026-01-01T00:00:00Z');
const FEBRUARY = new Date('2026-02-01T00:00:00Z');

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-copy-first-'));
});
afterEach(() => {
  watch.modes = [];
  watch.skipChmod = false;
  watch.spoilCopy = false;
  watch.spoilFresh = false;
  vi.mocked(chmodSync).mockClear();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A version-1 library with one row: the next open upgrades it and keeps `.v1.bak` beside it. */
function oldLibrary(): { file: string; copy: string } {
  const file = join(dir, 'drashti.sqlite');
  const v1 = openDatabase(file, MIGRATIONS.slice(0, 1));
  v1.prepare("INSERT INTO libraries (id, name) VALUES ('l', 'Placeholder library')").run();
  v1.close();
  return { file, copy: join(dir, 'drashti.sqlite.v1.bak') };
}

/**
 * A whole copy of the version-1 library, made as openDatabase makes one. Opened to write, so its close leaves no WAL
 * beside the library: a WAL newer than the copy would make it a copy made before the library last changed.
 */
function wholeCopyOf(file: string, copy: string): void {
  const v1 = new Database(file);
  try {
    v1.prepare('VACUUM INTO ?').run(copy);
  } finally {
    v1.close();
  }
}

/** The libraries a copy holds, by id: it opens as a library would. */
function idsIn(file: string): unknown[] {
  const db = new Database(file, { readonly: true });
  try {
    return db.prepare('SELECT id FROM libraries ORDER BY id').pluck().all();
  } finally {
    db.close();
  }
}

/** The library's own version, read without upgrading it. */
function versionOf(file: string): unknown {
  const db = new Database(file, { readonly: true });
  try {
    return db.pragma('user_version', { simple: true });
  } finally {
    db.close();
  }
}

const modeOf = (file: string) => (lstatSync(file).mode & 0o777).toString(8);

describe.skipIf(process.platform === 'win32')(
  'L1: the first copy is this user’s only before the library is in it',
  () => {
    it('when the chmod comes, the copy is already this user’s only', () => {
      const { file, copy } = oldLibrary();
      openDatabase(file).close();
      expect(watch.modes).toEqual(['600']);
      expect(modeOf(copy)).toBe('600');
      expect(idsIn(copy)).toEqual(['l']);
    });

    it('a power cut before the chmod leaves a copy nobody else can read', () => {
      const { file, copy } = oldLibrary();
      watch.skipChmod = true;
      openDatabase(file).close();
      expect(modeOf(copy)).toBe('600');
      expect(idsIn(copy)).toEqual(['l']);
    });
  },
);

describe('L1: a first copy that cannot be made', () => {
  it('fails the open as it always has, and leaves no copy behind for the next start to take as the way back', () => {
    const { file, copy } = oldLibrary();
    watch.spoilCopy = true;
    expect(() => openDatabase(file).close()).toThrow();
    expect(existsSync(copy)).toBe(false);
    expect(readdirSync(dir).filter((name) => name.includes('.bak'))).toEqual([]);
    expect(versionOf(file)).toBe(1);
    // The next start makes it whole, and upgrades.
    watch.spoilCopy = false;
    const db = openDatabase(file);
    try {
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
    } finally {
      db.close();
    }
    expect(idsIn(copy)).toEqual(['l']);
  });
});

describe('L3: a copy already there is the way back only when it is whole', () => {
  it('a copy cut short (a start that stopped while it was written) is made again, whole, before the upgrade', () => {
    const { file, copy } = oldLibrary();
    wholeCopyOf(file, copy);
    truncateSync(copy, 4096);
    // Made after the library's last change, by its date: only its being whole says it is not the way back.
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    openDatabase(file).close();
    expect(() => idsIn(copy)).not.toThrow();
    expect(idsIn(copy)).toEqual(['l']);
    expect(versionOf(copy)).toBe(1);
  });

  it('an empty copy (a start that stopped before a byte of the library was in it) is made again, whole', () => {
    const { file, copy } = oldLibrary();
    writeFileSync(copy, '');
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    openDatabase(file).close();
    expect(() => idsIn(copy)).not.toThrow();
    expect(idsIn(copy)).toEqual(['l']);
  });

  it('a whole file of another version under this version’s name is made again, as the library is now', () => {
    const { file, copy } = oldLibrary();
    const other = new Database(copy);
    other.pragma('user_version = 7');
    other.exec('CREATE TABLE libraries (id TEXT, name TEXT)');
    other.close();
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    openDatabase(file).close();
    expect(versionOf(copy)).toBe(1);
    expect(idsIn(copy)).toEqual(['l']);
  });

  for (const [what, damage] of [
    ['not SQLite’s at its start', (header: Buffer) => header.fill(0, 0, 16)],
    ['a page size SQLite never writes', (header: Buffer) => header.writeUInt16BE(3, 16)],
  ] as const) {
    it(`a copy whose header is damaged (${what}) is made again, whole`, () => {
      const { file, copy } = oldLibrary();
      wholeCopyOf(file, copy);
      const bytes = readFileSync(copy);
      damage(bytes);
      writeFileSync(copy, bytes);
      utimesSync(file, JANUARY, JANUARY);
      utimesSync(copy, FEBRUARY, FEBRUARY);
      openDatabase(file).close();
      expect(() => idsIn(copy)).not.toThrow();
      expect(idsIn(copy)).toEqual(['l']);
      expect(versionOf(copy)).toBe(1);
    });
  }

  it('a whole copy of this version, made since the library last changed, is kept as it is', () => {
    const { file, copy } = oldLibrary();
    wholeCopyOf(file, copy);
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    const before = lstatSync(copy, { bigint: true }).ino;
    openDatabase(file).close();
    expect(lstatSync(copy, { bigint: true }).ino).toBe(before);
    expect(idsIn(copy)).toEqual(['l']);
  });
});

describe.skipIf(process.platform === 'win32')(
  'L2: a link with the copy’s name is never written through',
  () => {
    it('a link to nothing: the library is not copied to where it points, and a copy of its own takes its place', () => {
      const { file, copy } = oldLibrary();
      mkdirSync(join(dir, 'Elsewhere'));
      const target = join(dir, 'Elsewhere', 'placeholder-target');
      symlinkSync(target, copy);
      expect(() => openDatabase(file).close()).not.toThrow();
      expect(existsSync(target)).toBe(false);
      expect(lstatSync(copy).isFile()).toBe(true);
      expect(modeOf(copy)).toBe('600');
      expect(idsIn(copy)).toEqual(['l']);
    });

    it('a link to a whole copy elsewhere is not the way back: a copy of its own takes its place, and that file is left as it is', () => {
      const { file, copy } = oldLibrary();
      mkdirSync(join(dir, 'Elsewhere'));
      const target = join(dir, 'Elsewhere', 'placeholder-target');
      wholeCopyOf(file, target);
      const before = readFileSync(target);
      symlinkSync(target, copy);
      utimesSync(file, JANUARY, JANUARY);
      utimesSync(target, FEBRUARY, FEBRUARY);
      expect(() => openDatabase(file).close()).not.toThrow();
      expect(lstatSync(copy).isFile()).toBe(true);
      expect(modeOf(copy)).toBe('600');
      expect(idsIn(copy)).toEqual(['l']);
      expect(readFileSync(target).equals(before)).toBe(true);
    });
  },
);

// reviewer27's SHOULD-2 (the lead's ruling (a)): a copy that is not whole, or a link, is no way back. When a whole one
// cannot be made in its place, the open fails as it does with no copy at all (firstCopy), and the library is not
// upgraded. A whole copy that is only older keeps today's rule: it stays, and the upgrade goes on
// (upgrade-copy-fresh.test.ts).
describe('SHOULD-2: no way back, no upgrade', () => {
  it('a copy cut short, when a whole one cannot be made: the open fails and the library is not upgraded', () => {
    const { file, copy } = oldLibrary();
    wholeCopyOf(file, copy);
    truncateSync(copy, 4096);
    utimesSync(file, JANUARY, JANUARY);
    utimesSync(copy, FEBRUARY, FEBRUARY);
    watch.spoilFresh = true;
    expect(() => openDatabase(file).close()).toThrow();
    expect(versionOf(file)).toBe(1);
    expect(lstatSync(copy).size).toBe(4096);
    expect(existsSync(`${copy}.new`)).toBe(false);
  });

  it.skipIf(process.platform === 'win32')(
    'a link with the copy’s name, when a whole copy cannot be made: the open fails and the library is not upgraded',
    () => {
      const { file, copy } = oldLibrary();
      mkdirSync(join(dir, 'Elsewhere'));
      const target = join(dir, 'Elsewhere', 'placeholder-target');
      symlinkSync(target, copy);
      watch.spoilFresh = true;
      expect(() => openDatabase(file).close()).toThrow();
      expect(versionOf(file)).toBe(1);
      expect(lstatSync(copy, { throwIfNoEntry: false })?.isSymbolicLink()).toBe(true);
      expect(existsSync(target)).toBe(false);
      expect(existsSync(`${copy}.new`)).toBe(false);
    },
  );
});
