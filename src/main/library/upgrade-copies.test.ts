import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Db, openDatabase } from '../db/database';
import { LATEST_VERSION, type Migration, MIGRATIONS, schemaVersion } from '../db/migrate';
import { keyInAddress } from '../../shared/stream-schema';
import { removeUpgradeCopies, UPGRADE_COPY_DAYS, type UpgradeCopiesFs } from './upgrade-copies';

/*
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, openDatabase) is the library as it was that
 * day, a stream key its address ended with included: halfsave's Save key moves the key out of the library, never out
 * of the copy. The owner's item 17, OLDBAK (B), D = 14 days: Drashti removes the copy once the update is known good,
 * that is, at a start that is not the upgrading one, after a clean quit, once the copy is 14 days old. The copy from
 * before an upgrade counts its 14 days from that upgrade, whatever date it had (the lead's 11:1x rows); older
 * versions' copies keep their own dates. Copies a restore kept in Backups/ are the user's own and stay. The hardening
 * memo's rows 4 to 8 (reports/n-hardening-a27-oldbak.md), and its Windows rows: a copy another program holds stays,
 * the start goes on.
 *
 * The key is made of words at run time, never key-like text in the source.
 */

const KEY = ['placeholder', 'words', 'for', 'one', 'stream'].join('-');
const OTHER_KEY = ['other', 'placeholder', 'words', 'for', 'a', 'place'].join('-');
const PROFILE_ADDRESS = `rtmp://a.rtmp.youtube.com/live2/${KEY}`;
const PLACE_ADDRESS = `rtmps://live-api-s.facebook.com:443/rtmp/${OTHER_KEY}`;

const DAY = 24 * 60 * 60 * 1000;
const ALPHA25_SCHEMA = 94;

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-copies-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const libraryIn = (folder: string) => join(folder, 'drashti.sqlite');
const copyIn = (folder: string, version = ALPHA25_SCHEMA) =>
  join(folder, `drashti.sqlite.v${String(version)}.bak`);

/** An alpha.25 library (schema 094) with a profile and one more place, each address ending in its key. */
function alpha25Library(folder = dir): string {
  const file = libraryIn(folder);
  const db = openDatabase(
    file,
    MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA),
  );
  try {
    db.prepare("INSERT INTO stream_profiles (id, name, rtmp_url) VALUES ('p', 'Placeholder profile', ?)").run(
      PROFILE_ADDRESS,
    );
    db.prepare("INSERT INTO stream_destinations (id, profile_id, url, position) VALUES ('d', 'p', ?, 1)").run(
      PLACE_ADDRESS,
    );
  } finally {
    db.close();
  }
  return file;
}

/** Opened as alpha.27 opens it: whether openDatabase said this open upgraded it. */
function openAsThisDrashti(file: string): { db: Db; upgraded: boolean } {
  let upgraded = false;
  const db = openDatabase(file, undefined, {
    onUpgrade: () => {
      upgraded = true;
    },
  });
  return { db, upgraded };
}

/** halfsave's Save key for every place whose address ends with its key: the address is kept without it. */
function moveKeys(db: Db): void {
  const rows = [
    ...db.prepare('SELECT id, rtmp_url AS url, 1 AS profile FROM stream_profiles').all(),
    ...db.prepare('SELECT id, url, 0 AS profile FROM stream_destinations').all(),
  ] as { id: string; url: string; profile: number }[];
  for (const row of rows) {
    const moved = keyInAddress(row.url);
    if (!moved) continue;
    const table = row.profile ? 'stream_profiles' : 'stream_destinations';
    const column = row.profile ? 'rtmp_url' : 'url';
    db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(moved.address, row.id);
  }
}

/** Every file under `folder`, Backups/ included, whose raw bytes hold `text` as UTF-8 (the library's encoding). */
function filesHolding(folder: string, text: string): string[] {
  const needle = Buffer.from(text, 'utf8');
  const found: string[] = [];
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (readFileSync(path).includes(needle)) found.push(relative(folder, path));
    }
  };
  walk(folder);
  return found.sort();
}

/** What a start leaves that only a stopped write would: a journal, a WAL, a half-made or temporary copy. */
const leftovers = (folder: string) =>
  readdirSync(folder).filter((name) => /-journal$|-wal$|\.new$|\.scrubbing$|\.tmp$/u.test(name));

/** The copy dated `days` ago. */
function aged(file: string, days: number, now: number): void {
  const at = new Date(now - days * DAY);
  utimesSync(file, at, at);
}

interface Said {
  info: string[];
  warn: string[];
}

function logged(): Said & { log: { info(line: string): void; warn(line: string): void } } {
  const said: Said = { info: [], warn: [] };
  return {
    ...said,
    log: {
      info: (line) => said.info.push(line),
      warn: (line) => said.warn.push(line),
    },
  };
}

/** No path, no file name, no version and no error code in a log line: the kind only. */
function namesKindOnly(line: string, folder: string): void {
  for (const word of [folder, 'drashti', 'sqlite', '.bak', 'v94', 'EBUSY', 'EPERM', 'unlink', 'rmSync'])
    expect(line, line).not.toContain(word);
}

/** An alpha.25 library upgraded as alpha.27 does at its first start, its keys then moved by Save key. */
function upgradedAndMoved(folder = dir): { file: string; copy: string; upgraded: boolean } {
  const file = alpha25Library(folder);
  const { db, upgraded } = openAsThisDrashti(file);
  try {
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    moveKeys(db);
  } finally {
    db.close();
  }
  return { file, copy: copyIn(folder), upgraded };
}

describe('the library’s copy from before an upgrade, known good (OLDBAK (B), D = 14 days)', () => {
  it('waits 14 days', () => {
    expect(UPGRADE_COPY_DAYS).toBe(14);
  });

  it('control row: after the upgrade and the keys’ move, the copy holds the keys and no other file does', () => {
    // That the open said it upgraded is the row below's.
    const { copy } = upgradedAndMoved();
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
    expect(filesHolding(dir, OTHER_KEY)).toEqual(['drashti.sqlite.v94.bak']);
  });

  it('goes at a clean start 14 days on: then no file in the data folder holds either key, and nothing is left beside it', () => {
    const { copy } = upgradedAndMoved();
    const now = Date.now();
    aged(copy, UPGRADE_COPY_DAYS, now);
    const said = logged();
    // A later start: the library already this Drashti's, so this open upgrades nothing.
    const { db, upgraded } = openAsThisDrashti(libraryIn(dir));
    db.close();
    expect(upgraded).toBe(false);
    removeUpgradeCopies({ dir, version: LATEST_VERSION, upgraded, cleanQuit: true, now, log: said.log });
    expect(existsSync(copy)).toBe(false);
    expect(filesHolding(dir, KEY)).toEqual([]);
    expect(filesHolding(dir, OTHER_KEY)).toEqual([]);
    expect(leftovers(dir)).toEqual([]);
    expect(said.warn).toEqual([]);
    expect(said.info).toHaveLength(1);
    namesKindOnly(said.info[0] ?? '', dir);
  });

  it('every older version’s copy goes, never one of this version or a name that is not a copy’s', () => {
    upgradedAndMoved();
    const now = Date.now();
    const others = [
      'drashti.sqlite.v90.bak',
      `drashti.sqlite.v${String(LATEST_VERSION)}.bak`,
      'drashti.sqlite.v94.bak.new',
      'other.sqlite.v94.bak',
      'drashti.sqlite.v94.bak.notes',
    ];
    for (const name of others) writeFileSync(join(dir, name), 'placeholder');
    for (const name of ['drashti.sqlite.v94.bak', ...others]) aged(join(dir, name), 30, now);
    removeUpgradeCopies({
      dir,
      version: LATEST_VERSION,
      upgraded: false,
      cleanQuit: true,
      now,
      log: logged().log,
    });
    expect(
      readdirSync(dir)
        .filter((name) => name !== 'drashti.sqlite')
        .sort(),
    ).toEqual(
      [
        `drashti.sqlite.v${String(LATEST_VERSION)}.bak`,
        'drashti.sqlite.v94.bak.new',
        'drashti.sqlite.v94.bak.notes',
        'other.sqlite.v94.bak',
      ].sort(),
    );
  });

  it('a copy a restore kept in Backups/ is the user’s own: it stays, whatever its age', () => {
    const kept = join(dir, 'Backups', 'Library before restore 2026-11-01');
    mkdirSync(kept, { recursive: true });
    const { copy } = upgradedAndMoved(kept);
    const now = Date.now();
    aged(copy, 60, now);
    removeUpgradeCopies({
      dir,
      version: LATEST_VERSION,
      upgraded: false,
      cleanQuit: true,
      now,
      log: logged().log,
    });
    expect(existsSync(copy)).toBe(true);
  });
});

describe('not yet known good: the copy stays', () => {
  it('openDatabase says it upgraded on the upgrading open only, whether or not that open made the copy', () => {
    expect(upgradedAndMoved().upgraded).toBe(true);
    // Already this Drashti's: no upgrade.
    const again = openAsThisDrashti(libraryIn(dir));
    again.db.close();
    expect(again.upgraded).toBe(false);
    // A new library: made, not upgraded.
    const fresh = join(dir, 'new');
    mkdirSync(fresh);
    const made = openAsThisDrashti(libraryIn(fresh));
    made.db.close();
    expect(made.upgraded).toBe(false);
  });

  it('at the upgrading start, which made the copy', () => {
    const { copy, upgraded } = upgradedAndMoved();
    const now = Date.now();
    removeUpgradeCopies({ dir, version: LATEST_VERSION, upgraded, cleanQuit: true, now, log: logged().log });
    expect(existsSync(copy)).toBe(true);
  });

  // The memo's upgrade-path risk: a failed upgrade's copy (or one Restore put back with its old date) already beside
  // a 094 library. That start upgrades without making a copy, and the copy is already older than 14 days: keyed on
  // "made no copy", this start would remove the only way back for the library it has just upgraded.
  it('at the start that upgrades a library whose copy was already there, older than 14 days: this start made none', () => {
    const file = alpha25Library();
    const copy = copyIn(dir);
    const now = Date.now();
    // The copy from a failed attempt 20 days ago, the library unchanged since 30 days ago: the copy is newer than
    // the library, so openDatabase keeps it as it is and makes none.
    writeFileSync(copy, readFileSync(file));
    aged(file, 30, now);
    aged(copy, 20, now);
    // Made none: the same file, its bytes as they were (its date is the upgrade's from here on, by the rows below).
    const before = { file: statSync(copy, { bigint: true }).ino, bytes: readFileSync(copy) };
    const { db, upgraded } = openAsThisDrashti(file);
    db.close();
    expect(statSync(copy, { bigint: true }).ino).toBe(before.file);
    expect(readFileSync(copy).equals(before.bytes)).toBe(true);
    removeUpgradeCopies({ dir, version: LATEST_VERSION, upgraded, cleanQuit: true, now, log: logged().log });
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toContain('drashti.sqlite.v94.bak');
    // Kept because this start upgraded, not because it made a copy.
    expect(upgraded).toBe(true);
  });

  it('after a last run that did not quit cleanly (a crash or a power cut): the user may be about to go back', () => {
    const { copy } = upgradedAndMoved();
    const now = Date.now();
    aged(copy, 30, now);
    removeUpgradeCopies({
      dir,
      version: LATEST_VERSION,
      upgraded: false,
      cleanQuit: false,
      now,
      log: logged().log,
    });
    expect(existsSync(copy)).toBe(true);
  });

  it('while the copy is younger than 14 days', () => {
    const { copy } = upgradedAndMoved();
    const now = Date.now();
    aged(copy, UPGRADE_COPY_DAYS - 1 / 24, now);
    removeUpgradeCopies({
      dir,
      version: LATEST_VERSION,
      upgraded: false,
      cleanQuit: true,
      now,
      log: logged().log,
    });
    expect(existsSync(copy)).toBe(true);
  });

  it('while the copy is dated after now (a clock set back)', () => {
    const { copy } = upgradedAndMoved();
    const now = Date.now();
    aged(copy, -30, now);
    removeUpgradeCopies({
      dir,
      version: LATEST_VERSION,
      upgraded: false,
      cleanQuit: true,
      now,
      log: logged().log,
    });
    expect(existsSync(copy)).toBe(true);
  });
});

/*
 * The way back from this upgrade (the lead's 11:1x): the copy from before it stays at least 14 days from the upgrade,
 * whatever its own date. Here it was already there, dated 20 days ago (a failed attempt's copy, newer than the library,
 * so openDatabase keeps it and makes none): by its own date it would go at the next clean start, days after the
 * upgrade. Only that copy: an older version's copy keeps its own date and goes as before.
 */
describe('the way back from this upgrade: 14 days from the upgrade, whatever the copy’s own date', () => {
  /** An alpha.25 library whose copy was already there, 20 days old, beside an older version's copy, 20 days old. */
  function keptOldCopies(folder = dir): { file: string; copy: string; older: string } {
    const file = alpha25Library(folder);
    const copy = copyIn(folder);
    const older = copyIn(folder, ALPHA25_SCHEMA - 1);
    const now = Date.now();
    writeFileSync(copy, readFileSync(file));
    writeFileSync(older, readFileSync(file));
    aged(file, 30, now);
    aged(copy, 20, now);
    aged(older, 20, now);
    return { file, copy, older };
  }

  /** That library upgraded as alpha.27 does at its first start, its keys then moved: when the upgrade ended. */
  function upgradeKeepingOldCopies(): { copy: string; older: string; olderDate: number; upgradedBy: number } {
    const { file, copy, older } = keptOldCopies();
    const olderDate = statSync(older).mtimeMs;
    const { db, upgraded } = openAsThisDrashti(file);
    const upgradedBy = Date.now();
    try {
      expect(upgraded).toBe(true);
      expect(schemaVersion(db)).toBe(LATEST_VERSION);
      moveKeys(db);
    } finally {
      db.close();
    }
    return { copy, older, olderDate, upgradedBy };
  }

  const startAt = (now: number) => {
    const said = logged();
    removeUpgradeCopies({ dir, version: LATEST_VERSION, upgraded: false, cleanQuit: true, now, log: said.log });
    return said;
  };

  it('row 1: a clean start within 14 days of the upgrade keeps the copy the upgrade kept, older than 14 days by its own date', () => {
    const { copy, upgradedBy } = upgradeKeepingOldCopies();
    startAt(upgradedBy + UPGRADE_COPY_DAYS * DAY - 60 * 60 * 1000);
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
  });

  it('row 2: a clean start on day 15 after the upgrade removes it: then no file holds the key', () => {
    const { copy, upgradedBy } = upgradeKeepingOldCopies();
    const said = startAt(upgradedBy + (UPGRADE_COPY_DAYS + 1) * DAY);
    expect(existsSync(copy)).toBe(false);
    expect(filesHolding(dir, KEY)).toEqual([]);
    expect(said.info).toHaveLength(2);
  });

  it('row 3: an older version’s copy past 14 days keeps its own date and still goes at the start that keeps this one', () => {
    const { copy, older, olderDate, upgradedBy } = upgradeKeepingOldCopies();
    expect(statSync(older).mtimeMs).toBe(olderDate);
    const said = startAt(upgradedBy + UPGRADE_COPY_DAYS * DAY - 60 * 60 * 1000);
    expect(existsSync(older)).toBe(false);
    expect(existsSync(copy)).toBe(true);
    expect(said.info).toHaveLength(1);
  });

  it('row 4: an upgrade whose migration fails dates nothing, and openDatabase says no upgrade', () => {
    const { file, copy, older } = keptOldCopies();
    const dates = [statSync(copy).mtimeMs, statSync(older).mtimeMs];
    const fails: Migration = { version: ALPHA25_SCHEMA + 1, name: 'a migration that fails', up: 'NOT A STATEMENT' };
    let upgraded = false;
    expect(() =>
      openDatabase(file, [...MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA), fails], {
        onUpgrade: () => {
          upgraded = true;
        },
      }),
    ).toThrow();
    expect([statSync(copy).mtimeMs, statSync(older).mtimeMs]).toEqual(dates);
    expect(upgraded).toBe(false);
  });
});

describe('Windows: a copy another program holds open', () => {
  for (const code of ['EBUSY', 'EPERM']) {
    it(`a removal refused (${code}) never stops the start: the copy and its keys stay, one line says so by kind, and the next start removes it`, () => {
      const { copy } = upgradedAndMoved();
      const now = Date.now();
      aged(copy, 30, now);
      const refusing: UpgradeCopiesFs = {
        readdirSync: (folder) => readdirSync(folder),
        statSync: (file) => statSync(file),
        rmSync: () => {
          throw Object.assign(new Error(`${code}: resource busy or locked, unlink`), { code });
        },
      };
      const said = logged();
      expect(() => {
        removeUpgradeCopies({
          dir,
          version: LATEST_VERSION,
          upgraded: false,
          cleanQuit: true,
          now,
          fs: refusing,
          log: said.log,
        });
      }).not.toThrow();
      expect(existsSync(copy)).toBe(true);
      expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
      expect(said.info).toEqual([]);
      expect(said.warn).toHaveLength(1);
      namesKindOnly(said.warn[0] ?? '', dir);
      // The next start, the other program gone.
      const next = logged();
      removeUpgradeCopies({
        dir,
        version: LATEST_VERSION,
        upgraded: false,
        cleanQuit: true,
        now,
        log: next.log,
      });
      expect(existsSync(copy)).toBe(false);
      expect(filesHolding(dir, KEY)).toEqual([]);
      expect(next.warn).toEqual([]);
    });
  }

  for (const code of ['EBUSY', 'EPERM']) {
    it(`dating the copy from the upgrade refused (${code}) never stops the open: the library is upgraded, one line says so by kind`, () => {
      const file = alpha25Library();
      const copy = copyIn(dir);
      const now = Date.now();
      writeFileSync(copy, readFileSync(file));
      aged(file, 30, now);
      aged(copy, 20, now);
      const warned: string[] = [];
      let upgraded = false;
      const db = openDatabase(file, undefined, {
        warn: (line) => warned.push(line),
        onUpgrade: () => {
          upgraded = true;
        },
        dateCopy: () => {
          throw Object.assign(new Error(`${code}: resource busy or locked, utime`), { code });
        },
      });
      try {
        expect(schemaVersion(db)).toBe(LATEST_VERSION);
      } finally {
        db.close();
      }
      expect(upgraded).toBe(true);
      expect(existsSync(copy)).toBe(true);
      expect(warned).toHaveLength(1);
      namesKindOnly(warned[0] ?? '', dir);
      for (const word of ['utime', 'utimes']) expect(warned[0], warned[0]).not.toContain(word);
    });
  }

  it('a data folder that cannot be read is no reason to stop the start', () => {
    const said = logged();
    expect(() => {
      removeUpgradeCopies({
        dir: join(dir, 'not-there'),
        version: LATEST_VERSION,
        upgraded: false,
        cleanQuit: true,
        now: Date.now(),
        log: said.log,
      });
    }).not.toThrow();
    expect(said.info).toEqual([]);
    expect(said.warn).toEqual([]);
  });
});
