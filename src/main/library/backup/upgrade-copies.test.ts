import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initialEngineState } from '../../../shared/engine/state';
import { keyInAddress } from '../../../shared/stream/stream-schema';
import { type Db, openDatabase } from '../../db/base/database';
import { LATEST_VERSION, type Migration, MIGRATIONS, schemaVersion } from '../../db/base/migrate';
import {
  forgetUpgradeRecord,
  readUpgradeRecord,
  UPGRADE_RECORD_KEY,
  type UpgradeRecord,
  writeUpgradeRecord,
} from '../../db/base/upgrade-record';
import {
  LiveStateWriter,
  quitOnPurpose,
  type RecoveryFiles,
  startupRecovery,
} from '../../recovery/live-state';
import {
  removeUpgradeCopies,
  UPGRADE_CLEAN_RUNS,
  UPGRADE_COPY_DAYS,
  type UpgradeCopiesFs,
  type UpgradeCopiesStart,
} from './upgrade-copies';

/*
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, openDatabase) is the library as it was that
 * day, a stream key its address ended with included: halfsave's Save key moves the key out of the library, never out
 * of the copy. The owner's item 17, OLDBAK (B), D = 14 days: Drashti removes the copy once the update is known good.
 * The second review (lead 11:3x): openDatabase notes the upgrade in the library as it goes through, and the copy from
 * before it goes only once the upgraded library has quit on purpose 3 times, as the files show it, and 14 days have
 * passed since the upgrade and since its first clean start, by a clock not behind them. Never at the upgrading start,
 * a restore's or a self-test's, and the run before those is never counted. Older copies stay while it stays, then go
 * by their own date, after a clean quit the files show. Copies a restore kept in Backups/ are the user's own and stay.
 * The hardening memo's rows 4 to 8 (reports/n-hardening-a27-oldbak.md), the reviews' rows (lead 11:3x and 12:15), and
 * refusals as Windows and other disks make them: a copy or a note that cannot be read or written stays, the start goes
 * on.
 *
 * The key is made of words at run time, never key-like text in the source.
 */

const KEY = ['placeholder', 'words', 'for', 'one', 'stream'].join('-');
const OTHER_KEY = ['other', 'placeholder', 'words', 'for', 'a', 'place'].join('-');
const PROFILE_ADDRESS = `rtmp://a.rtmp.youtube.com/live2/${KEY}`;
const PLACE_ADDRESS = `rtmps://live-api-s.facebook.com:443/rtmp/${OTHER_KEY}`;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ALPHA25_SCHEMA = 94;

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-upgrade-copies-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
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

/**
 * Opened as alpha.27 opens it, given the run before this start that quit on purpose (index.ts reads it before the
 * library opens): whether openDatabase said this open upgraded it, and what it warned of.
 */
function openAsThisDrashti(
  file: string,
  before: string | null = null,
): { db: Db; upgraded: boolean; warned: string[] } {
  let upgraded = false;
  const warned: string[] = [];
  const db = openDatabase(file, undefined, {
    cleanRun: before,
    warn: (line) => warned.push(line),
    onUpgrade: () => {
      upgraded = true;
    },
  });
  return { db, upgraded, warned };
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

/** The file dated `days` before `now`. */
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

const NOT_IN_LOGS = [
  'drashti',
  'sqlite',
  'SQLITE',
  '.bak',
  'v94',
  'run-',
  'EBUSY',
  'EPERM',
  'EACCES',
  'EIO',
  'unlink',
];

/** No path, no file name, no version, no run and no error code in a log line: the kind only. */
function namesKindOnly(line: string, folder: string): void {
  for (const word of [folder, ...NOT_IN_LOGS]) expect(line, line).not.toContain(word);
}

let runs = 0;
/** A run of Drashti that quit on purpose, as the start after it finds it (live-state's quitOnPurpose). */
function cleanRun(): string {
  runs += 1;
  return `placeholder-run-${String(runs)}`;
}

type StartAs = Partial<Omit<UpgradeCopiesStart, 'db' | 'dir' | 'version' | 'now' | 'log' | 'upgraded'>>;

interface Upgraded {
  upgraded: boolean;
  /** When the upgrading start's open had ended. */
  upgradedBy: number;
  /** What openDatabase warned of. */
  warned: string[];
}

/** The upgrading start as index.ts runs it: the open, then the copies' rule, told that this start upgraded. */
function upgradingStart(file: string, folder = dir, before = cleanRun()): Upgraded {
  const { db, upgraded, warned } = openAsThisDrashti(file, before);
  const upgradedBy = Date.now();
  try {
    expect(schemaVersion(db)).toBe(LATEST_VERSION);
    removeUpgradeCopies({
      db,
      dir: folder,
      version: LATEST_VERSION,
      upgraded,
      restored: false,
      selfTest: false,
      // The older Drashti's own clean quit, before the upgrade: never one of the upgraded library's.
      cleanRun: before,
      now: upgradedBy,
      log: logged().log,
    });
    moveKeys(db);
  } finally {
    db.close();
  }
  return { upgraded, upgradedBy, warned };
}

/** An alpha.25 library upgraded at alpha.27's first start, its keys then moved by Save key. */
function upgradedAndMoved(folder = dir): Upgraded & { file: string; copy: string } {
  const file = alpha25Library(folder);
  return { file, copy: copyIn(folder), ...upgradingStart(file, folder) };
}

/** A later start, as index.ts runs it: the library opened (already this Drashti's), then the copies' rule. */
function laterStart(now: number, as: StartAs = {}, folder = dir, wrap = (db: Db) => db): Said {
  const said = logged();
  const { db, upgraded } = openAsThisDrashti(libraryIn(folder));
  try {
    expect(upgraded).toBe(false);
    removeUpgradeCopies({
      db: wrap(db),
      dir: folder,
      version: LATEST_VERSION,
      upgraded,
      restored: false,
      selfTest: false,
      cleanRun: cleanRun(),
      now,
      log: said.log,
      ...as,
    });
  } finally {
    db.close();
  }
  return said;
}

/** The library's note of its last upgrade, as a start finds it. */
function recordIn(folder = dir): ReturnType<typeof readUpgradeRecord> {
  const db = openDatabase(libraryIn(folder));
  try {
    return readUpgradeRecord(db);
  } finally {
    db.close();
  }
}

/**
 * The library as alpha.26 upgraded it: no note of the upgrade. alpha.26 is never published, so this is an owner's or a
 * trial install only; every user comes from alpha.25, whose update alpha.27 notes (ledger §0-30 X5).
 */
function withoutRecord(folder = dir): void {
  const db = openDatabase(libraryIn(folder));
  try {
    forgetUpgradeRecord(db);
  } finally {
    db.close();
  }
}

/** The library's note, changed as a test needs it (a clock that was wrong when it was written). */
function changeNote(change: (record: UpgradeRecord) => UpgradeRecord, folder = dir): void {
  const db = openDatabase(libraryIn(folder));
  try {
    const record = readUpgradeRecord(db);
    if (record === null || record === 'unreadable') throw new Error(`no note: ${String(record)}`);
    writeUpgradeRecord(db, change(record));
  } finally {
    db.close();
  }
}

/** The library as a full disk leaves it: statements `fails` matches throw as SQLite does, the rest run. */
function failing(fails: RegExp, code: string | null = 'SQLITE_FULL'): (db: Db) => Db {
  return (db) =>
    new Proxy(db, {
      get(target, key) {
        if (key === 'prepare')
          return (sql: string) => {
            if (fails.test(sql))
              throw Object.assign(new Error('database or disk is full'), { code: code ?? undefined });
            return target.prepare(sql);
          };
        const value: unknown = Reflect.get(target, key);
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
}

/** A copy of the alpha.25 library beside it, already there before the upgrade: a failed attempt's, or Restore's. */
function copyAlreadyThere(file: string, version = ALPHA25_SCHEMA, folder = dir): string {
  const copy = copyIn(folder, version);
  writeFileSync(copy, readFileSync(file));
  return copy;
}

describe('known good: the copy from before the upgrade goes (OLDBAK (B), D = 14 days, 3 clean quits)', () => {
  it('waits 14 days and 3 clean quits of the upgraded library', () => {
    expect(UPGRADE_COPY_DAYS).toBe(14);
    expect(UPGRADE_CLEAN_RUNS).toBe(3);
  });

  it('control row: after the upgrade and the keys’ move, the copy holds the keys and no other file does', () => {
    // That the open said it upgraded is a row below's.
    const { copy } = upgradedAndMoved();
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
    expect(filesHolding(dir, OTHER_KEY)).toEqual(['drashti.sqlite.v94.bak']);
  });

  it('the upgrade is noted in the library as it goes through: the version it found, when, and no clean quit yet', () => {
    const before = Date.now();
    const { upgradedBy } = upgradedAndMoved();
    const record = recordIn();
    if (record === null || record === 'unreadable') throw new Error(`no note: ${String(record)}`);
    expect(record.from).toBe(ALPHA25_SCHEMA);
    expect(record.cleanRuns).toBe(0);
    expect(record.at).toBeGreaterThanOrEqual(before);
    expect(record.at).toBeLessThanOrEqual(upgradedBy);
  });

  it('goes at the third clean quit 14 days after the first: then no file holds either key, nothing is left beside it, and the note is gone', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + DAY);
    laterStart(upgradedBy + 2 * DAY);
    expect(existsSync(copy)).toBe(true);
    const said = laterStart(upgradedBy + (UPGRADE_COPY_DAYS + 1) * DAY + HOUR);
    expect(existsSync(copy)).toBe(false);
    expect(filesHolding(dir, KEY)).toEqual([]);
    expect(filesHolding(dir, OTHER_KEY)).toEqual([]);
    expect(leftovers(dir)).toEqual([]);
    expect(said.warn).toEqual([]);
    expect(said.info).toHaveLength(1);
    namesKindOnly(said.info[0] ?? '', dir);
    expect(recordIn()).toBeNull();
  });

  it('every older version’s copy goes by its own date, never one of this version, a folder, or a name that is not a copy’s', () => {
    const { upgradedBy } = upgradedAndMoved();
    const now = Date.now();
    const others = [
      'drashti.sqlite.v90.bak',
      `drashti.sqlite.v${String(LATEST_VERSION)}.bak`,
      'other.sqlite.v94.bak',
      'other.sqlite.v94.bak.new',
      'drashti.sqlite.v94.bak.notes',
    ];
    for (const name of others) writeFileSync(join(dir, name), 'placeholder');
    mkdirSync(join(dir, 'drashti.sqlite.v91.bak'));
    for (const name of ['drashti.sqlite.v94.bak', 'drashti.sqlite.v91.bak', ...others])
      aged(join(dir, name), 30, now);
    const said = [DAY, 2 * DAY, (UPGRADE_COPY_DAYS + 2) * DAY].map((after) => laterStart(upgradedBy + after));
    expect(
      readdirSync(dir)
        .filter((name) => name !== 'drashti.sqlite')
        .sort(),
    ).toEqual(
      [
        `drashti.sqlite.v${String(LATEST_VERSION)}.bak`,
        'drashti.sqlite.v91.bak',
        'drashti.sqlite.v94.bak.notes',
        'other.sqlite.v94.bak',
        'other.sqlite.v94.bak.new',
      ].sort(),
    );
    expect(said.flatMap((one) => one.warn)).toEqual([]);
  });

  // gatekeeper27's L5 (the lead's 14:31 ruling, A): a fresh copy's `.new` that a stopped start left is never the way
  // back (Restore does not move it, and once the library is upgraded no fresh copy clears it). It goes at the next
  // start, whatever the run before; a folder with its name stays.
  it('review row L5: a `.new` a stopped start left beside the library goes at the next start, after a crash too', () => {
    const { upgradedBy } = upgradedAndMoved();
    const left = join(dir, 'drashti.sqlite.v94.bak.new');
    const older = join(dir, 'drashti.sqlite.v90.bak.new');
    const folder = join(dir, 'drashti.sqlite.v91.bak.new');
    writeFileSync(left, 'placeholder');
    writeFileSync(older, 'placeholder');
    mkdirSync(folder);
    const said = laterStart(upgradedBy + HOUR, { cleanRun: null });
    expect(existsSync(left)).toBe(false);
    expect(existsSync(older)).toBe(false);
    expect(existsSync(folder)).toBe(true);
    expect(said).toMatchObject({ info: [], warn: [] });
  });

  // gatekeeper27's L15 (the lead's 14:31 ruling, A): a link with a copy's name is no copy. It is never looked through
  // for a date and never removed; what it points to is left as it is.
  it.skipIf(process.platform === 'win32')(
    'review row L15: a link with an older copy’s name is never looked through or removed',
    () => {
      const { upgradedBy } = upgradedAndMoved();
      mkdirSync(join(dir, 'Elsewhere'));
      const target = join(dir, 'Elsewhere', 'placeholder-target');
      writeFileSync(target, 'placeholder');
      aged(target, 30, Date.now());
      const link = join(dir, 'drashti.sqlite.v90.bak');
      symlinkSync(target, link);
      const said = [DAY, 2 * DAY, (UPGRADE_COPY_DAYS + 2) * DAY].map((after) =>
        laterStart(upgradedBy + after),
      );
      expect(lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()).toBe(true);
      expect(readFileSync(target, 'utf8')).toBe('placeholder');
      expect(said.flatMap((one) => one.warn)).toEqual([]);
    },
  );

  // L15 too: a link with the name of the copy from before the last upgrade is never looked through or removed. It
  // counts as there, as a copy that cannot be looked at now does, so the note and the older copies stay with it.
  it.skipIf(process.platform === 'win32')(
    'review row L15: a link with the name of the copy from before the last upgrade is never removed, and the older copies stay',
    () => {
      const { copy, upgradedBy } = upgradedAndMoved();
      mkdirSync(join(dir, 'Elsewhere'));
      const target = join(dir, 'Elsewhere', 'placeholder-target');
      writeFileSync(target, 'placeholder');
      aged(target, 30, Date.now());
      rmSync(copy);
      symlinkSync(target, copy);
      const older = copyAlreadyThere(libraryIn(dir), ALPHA25_SCHEMA - 1);
      aged(older, 30, Date.now());
      const said = [DAY, 2 * DAY, (UPGRADE_COPY_DAYS + 2) * DAY].map((after) =>
        laterStart(upgradedBy + after),
      );
      expect(lstatSync(copy, { throwIfNoEntry: false })?.isSymbolicLink()).toBe(true);
      expect(readFileSync(target, 'utf8')).toBe('placeholder');
      expect(existsSync(older)).toBe(true);
      expect(recordIn()).not.toBeNull();
      expect(said.flatMap((one) => one.warn)).toEqual([]);
    },
  );

  it('a folder with the name of the copy from before the last upgrade is no copy: the note goes, and older copies go by their own date', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    rmSync(copy);
    mkdirSync(copy);
    const older = copyAlreadyThere(libraryIn(dir), ALPHA25_SCHEMA - 1);
    aged(older, 30, Date.now());
    const said = laterStart(upgradedBy + HOUR);
    expect(recordIn()).toBeNull();
    expect(existsSync(older)).toBe(false);
    expect(existsSync(copy)).toBe(true);
    expect(said.warn).toEqual([]);
  });

  it('a copy a restore kept in Backups/ is the user’s own: it stays, whatever its age', () => {
    const kept = join(dir, 'Backups', 'Library before restore 2026-11-01');
    mkdirSync(kept, { recursive: true });
    const { copy } = upgradedAndMoved(kept);
    const now = Date.now();
    aged(copy, 60, now);
    // The library in use: another, already this Drashti's.
    openDatabase(libraryIn(dir)).close();
    for (const after of [30, 31, 32]) laterStart(now + after * DAY);
    expect(existsSync(copy)).toBe(true);
  });

  it('a library an alpha.26 trial install upgraded (no note of the upgrade): its copy goes by its own date, after a clean quit the files show', () => {
    const { copy } = upgradedAndMoved();
    withoutRecord();
    const now = Date.now();
    aged(copy, UPGRADE_COPY_DAYS - 1, now);
    laterStart(now);
    expect(existsSync(copy)).toBe(true);
    aged(copy, UPGRADE_COPY_DAYS, now);
    laterStart(now, { cleanRun: null });
    expect(existsSync(copy)).toBe(true);
    laterStart(now);
    expect(existsSync(copy)).toBe(false);
    expect(filesHolding(dir, KEY)).toEqual([]);
  });
});

describe('not yet known good: the copy stays', () => {
  it('openDatabase says it upgraded on the upgrading open only, whether or not that open made the copy', () => {
    expect(upgradedAndMoved().upgraded).toBe(true);
    // Already this Drashti's: no upgrade.
    const again = openAsThisDrashti(libraryIn(dir));
    again.db.close();
    expect(again.upgraded).toBe(false);
    // A new library: made, not upgraded, and no note.
    const fresh = join(dir, 'new');
    mkdirSync(fresh);
    const made = openAsThisDrashti(libraryIn(fresh));
    made.db.close();
    expect(made.upgraded).toBe(false);
    expect(recordIn(fresh)).toBeNull();
  });

  it('at the upgrading start, which made the copy: the older Drashti’s clean quit before it is not counted', () => {
    const { copy } = upgradedAndMoved();
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ from: ALPHA25_SCHEMA, cleanRuns: 0 });
  });

  // The memo's upgrade-path risk: a failed upgrade's copy (or one Restore put back with its old date) already beside
  // a 094 library. That start upgrades without making a copy, and the copy is already older than 14 days.
  it('at the start that upgrades a library whose copy was already there, older than 14 days: this start made none', () => {
    const file = alpha25Library();
    const now = Date.now();
    // The copy from a failed attempt 20 days ago, the library unchanged since 30 days ago: the copy is newer than
    // the library, so openDatabase keeps it as it is and makes none.
    const copy = copyAlreadyThere(file);
    aged(file, 30, now);
    aged(copy, 20, now);
    // Made none: the same file, its bytes as they were.
    const before = { file: statSync(copy, { bigint: true }).ino, bytes: readFileSync(copy) };
    const { upgraded } = upgradingStart(file);
    expect(statSync(copy, { bigint: true }).ino).toBe(before.file);
    expect(readFileSync(copy).equals(before.bytes)).toBe(true);
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
    // Kept because this start upgraded, not because it made a copy.
    expect(upgraded).toBe(true);
  });

  it('review row: a clean start 5 minutes after an upgrade that kept a copy 20 days old by its own date keeps it', () => {
    const file = alpha25Library();
    const now = Date.now();
    const copy = copyAlreadyThere(file);
    aged(file, 30, now);
    aged(copy, 20, now);
    const { upgradedBy } = upgradingStart(file);
    laterStart(upgradedBy + 5 * MINUTE);
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
  });

  it('review row: a fresh copy that could not be made keeps the older one, and the next clean start keeps it too', () => {
    const file = alpha25Library();
    const now = Date.now();
    // The copy is older than the library's last change, so the upgrade makes a fresh one: here it cannot, as a
    // folder is where its half-made file would go.
    const copy = copyAlreadyThere(file);
    aged(copy, 20, now);
    aged(file, 10, now);
    mkdirSync(`${copy}.new`);
    writeFileSync(join(`${copy}.new`, 'in-the-way'), 'placeholder');
    const { upgradedBy, warned } = upgradingStart(file);
    expect(warned).toHaveLength(1);
    expect(statSync(copy).mtimeMs).toBeLessThan(now - 19 * DAY);
    laterStart(upgradedBy + DAY);
    expect(existsSync(copy)).toBe(true);
    expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
  });

  it('review row: two clean quits by day 20 keep it; the third removes it', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + HOUR);
    laterStart(upgradedBy + 20 * DAY);
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ cleanRuns: 2 });
    laterStart(upgradedBy + 20 * DAY + HOUR);
    expect(existsSync(copy)).toBe(false);
  });

  it('three clean quits within 14 days of the first keep it, until a clean start 14 days after the first', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    for (const after of [DAY, 2 * DAY, (UPGRADE_COPY_DAYS + 1) * DAY - HOUR]) laterStart(upgradedBy + after);
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    expect(existsSync(copy)).toBe(true);
    laterStart(upgradedBy + (UPGRADE_COPY_DAYS + 1) * DAY);
    expect(existsSync(copy)).toBe(false);
  });

  it('review row S2: a clock behind at the upgrade, then put right: the 14 days count from the first clean start, so 3 clean starts in a day keep it', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    // The upgrade ran before the clock was set: its time is 30 days behind.
    changeNote((record) => ({ ...record, at: record.at - 30 * DAY }));
    for (const after of [MINUTE, HOUR, 2 * HOUR]) laterStart(upgradedBy + after);
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    expect(existsSync(copy)).toBe(true);
    laterStart(upgradedBy + MINUTE + UPGRADE_COPY_DAYS * DAY + HOUR);
    expect(existsSync(copy)).toBe(false);
  });

  it('a run is counted once: the run after it stopped before its first save leaves its files, and that is no clean quit', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    let last = '';
    for (const after of [DAY, 2 * DAY, 3 * DAY]) {
      last = cleanRun();
      laterStart(upgradedBy + after, { cleanRun: last });
    }
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    // Day 20: the run after the third stopped (a crash) before it saved anything, so the files still show the
    // third's clean quit.
    laterStart(upgradedBy + 20 * DAY, { cleanRun: last });
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    expect(existsSync(copy)).toBe(true);
    // A run that quits on purpose: now it goes.
    laterStart(upgradedBy + 21 * DAY);
    expect(existsSync(copy)).toBe(false);
  });

  it('after a last run whose clean quit the files do not show (a crash, a power cut, no saved show): nothing is counted', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    for (const after of [20, 21, 22, 23]) laterStart(upgradedBy + after * DAY, { cleanRun: null });
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ cleanRuns: 0 });
  });

  for (const [what, as] of [
    ['a restore’s start (the library put back may be the one that failed)', { restored: true }],
    ['a self-test’s start', { selfTest: true }],
  ] as const) {
    it(`not at ${what}, and its last run is not counted there`, () => {
      const { copy, upgradedBy } = upgradedAndMoved();
      laterStart(upgradedBy + HOUR);
      laterStart(upgradedBy + 20 * DAY);
      laterStart(upgradedBy + 20 * DAY + HOUR, as);
      expect(existsSync(copy)).toBe(true);
      expect(recordIn()).toMatchObject({ cleanRuns: 2 });
      // The next ordinary start counts the third, and the copy goes.
      laterStart(upgradedBy + 20 * DAY + 2 * HOUR);
      expect(existsSync(copy)).toBe(false);
    });
  }

  it('review row S1: the clean quit before the upgrade is never one of the 3, even when the upgrading run stops before its first save', () => {
    const file = alpha25Library();
    const before = cleanRun();
    const { upgradedBy } = upgradingStart(file, dir, before);
    // The upgrading run stopped before its first save: the next start finds the older Drashti's clean quit again.
    laterStart(upgradedBy + DAY, { cleanRun: before });
    expect(recordIn()).toMatchObject({ cleanRuns: 0 });
    laterStart(upgradedBy + 2 * DAY);
    expect(recordIn()).toMatchObject({ cleanRuns: 1 });
  });

  it('review row S1: the run that asked for a restore is never counted for the library put back', () => {
    const { upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + DAY);
    const asked = cleanRun();
    laterStart(upgradedBy + 2 * DAY, { restored: true, cleanRun: asked });
    // The restored start stopped before its first save: the next start finds the run that asked again.
    laterStart(upgradedBy + 3 * DAY, { cleanRun: asked });
    expect(recordIn()).toMatchObject({ cleanRuns: 1 });
  });

  it('review row S1r: the clean quit before the upgrade is never counted, even when the upgrading start stops before the copies’ rule (its seed step fails, a crash)', () => {
    const file = alpha25Library();
    const before = cleanRun();
    // The upgrading start's open, given the run before it as index.ts gives it; then the start stops.
    const { db, upgraded } = openAsThisDrashti(file, before);
    db.close();
    expect(upgraded).toBe(true);
    const upgradedBy = Date.now();
    // Nothing was saved since: the next start finds the older Drashti's clean quit again.
    laterStart(upgradedBy + DAY, { cleanRun: before });
    expect(recordIn()).toMatchObject({ from: ALPHA25_SCHEMA, cleanRuns: 0 });
    expect(recordIn()).not.toHaveProperty('firstCounted');
    laterStart(upgradedBy + 2 * DAY);
    expect(recordIn()).toMatchObject({ cleanRuns: 1 });
  });

  it('review row S1r: with no clean quit before the upgrade (a crash), the note can still be read, and the first clean quit after it is counted', () => {
    const file = alpha25Library();
    const { db, upgraded } = openAsThisDrashti(file, null);
    db.close();
    expect(upgraded).toBe(true);
    expect(recordIn()).toMatchObject({ from: ALPHA25_SCHEMA, cleanRuns: 0 });
    laterStart(Date.now() + DAY);
    expect(recordIn()).toMatchObject({ cleanRuns: 1 });
  });

  it('review row S1r: each guard holds on its own: at the upgrading start the copies’ rule never counts the run before it, even when the open was not told it', () => {
    const file = alpha25Library();
    const before = cleanRun();
    const { db, upgraded } = openAsThisDrashti(file);
    try {
      expect(upgraded).toBe(true);
      removeUpgradeCopies({
        db,
        dir,
        version: LATEST_VERSION,
        upgraded,
        restored: false,
        selfTest: false,
        cleanRun: before,
        now: Date.now(),
        log: logged().log,
      });
    } finally {
      db.close();
    }
    laterStart(Date.now() + DAY, { cleanRun: before });
    expect(recordIn()).toMatchObject({ cleanRuns: 0 });
  });

  it('review row S1r: index.ts reads the run before this start once, before the library opens, and gives it to each open and to the copies’ rule', () => {
    const main = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    const read = main.indexOf('const lastRun = quitOnPurpose(recoveryFiles);');
    expect(read).toBeGreaterThan(0);
    expect(main.match(/quitOnPurpose\(/gu)).toHaveLength(1);
    const opens = [...main.matchAll(/(?<!function )\bopenLibrary\(([^)]*)\)/gu)];
    expect(opens.map((open) => open[1])).toEqual(['lastRun', 'lastRun']);
    for (const open of opens) expect(open.index).toBeGreaterThan(read);
    const call = main.indexOf('openDatabase(libraryFile(), undefined, {');
    expect(call).toBeGreaterThan(0);
    expect(main.slice(call, main.indexOf('});', call))).toMatch(/\n\s+cleanRun,\n/u);
    expect(main).toMatch(/removeUpgradeCopies\(\{[^}]*\n\s+cleanRun: lastRun,\n/u);
  });

  it('review row L14: index.ts tells the copies’ rule what this start is (upgraded only when its open said so, a restore’s, a self-test’s), before the live state is first saved', () => {
    const main = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(main.match(/\blibraryUpgraded = /gu)).toHaveLength(2);
    expect(main).toContain('let libraryUpgraded = false;');
    expect(main).toMatch(/onUpgrade: \(\) => \{\n\s+libraryUpgraded = true;\n\s+\},/u);
    expect(main).toMatch(/const selfTestRun = sw\('DRASHTI_SELFTEST'\) !== undefined;/u);
    expect(main).toContain('const libraryDb: Db = db;');
    const call = main.indexOf('removeUpgradeCopies({');
    expect(call).toBeGreaterThan(0);
    expect(main.indexOf('removeUpgradeCopies(', call + 1)).toBe(-1);
    const args = main.slice(call, main.indexOf('});', call));
    for (const arg of [
      'db: libraryDb,',
      "dir: app.getPath('userData'),",
      'version: LATEST_VERSION,',
      'upgraded: libraryUpgraded,',
      'restored: restored.restored,',
      'selfTest: selfTestRun,',
      'now: Date.now(),',
    ])
      expect(args).toContain(arg);
    // Before this run saves anything: the files show the run before it, not this one.
    expect(main.indexOf('liveWriter.start(')).toBeGreaterThan(call);
  });

  it('review row: a clock behind the upgrade’s time keeps it, and says so once; once the clock is right, it goes as ever', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    const said = [3 * DAY, 2 * DAY, DAY].map((before) => laterStart(upgradedBy - before));
    expect(existsSync(copy)).toBe(true);
    const warned = said.flatMap((one) => one.warn);
    expect(warned).toHaveLength(1);
    namesKindOnly(warned[0] ?? '', dir);
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    laterStart(upgradedBy + UPGRADE_COPY_DAYS * DAY + HOUR);
    expect(existsSync(copy)).toBe(false);
  });

  it('review row S2: a clock ahead at the first clean start, then put back, keeps it and says so once, as a clock behind the upgrade does', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + 20 * DAY);
    const said = [HOUR, 2 * HOUR, 3 * HOUR].map((after) => laterStart(upgradedBy + after));
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ cleanRuns: 4 });
    const warned = said.flatMap((one) => one.warn);
    expect(warned).toHaveLength(1);
    namesKindOnly(warned[0] ?? '', dir);
    // 14 days after that first clean start, by the clock put right: it goes.
    laterStart(upgradedBy + 34 * DAY + HOUR);
    expect(existsSync(copy)).toBe(false);
  });

  // An upgrade cut off part way, then finished at a later start: the note names the version that start found, and a
  // copy from before the first attempt is the real way back. So older copies stay while the noted one stays.
  it('review row S3: while the copy from before the last upgrade is kept, older copies are kept too, and go with it', () => {
    const file = alpha25Library();
    const now = Date.now();
    const older = copyAlreadyThere(file, ALPHA25_SCHEMA - 4);
    aged(older, 30, now);
    const { upgradedBy } = upgradingStart(file);
    const first = laterStart(upgradedBy + 5 * MINUTE);
    expect(existsSync(older)).toBe(true);
    expect(first.info).toEqual([]);
    laterStart(upgradedBy + DAY);
    const last = laterStart(upgradedBy + 5 * MINUTE + UPGRADE_COPY_DAYS * DAY + HOUR);
    expect(existsSync(copyIn(dir))).toBe(false);
    expect(existsSync(older)).toBe(false);
    expect(last.info).toHaveLength(2);
  });

  it('an upgrade whose migration fails notes nothing, and openDatabase says no upgrade', () => {
    const file = alpha25Library();
    const fails: Migration = {
      version: ALPHA25_SCHEMA + 1,
      name: 'a migration that fails',
      up: 'NOT A STATEMENT',
    };
    let upgraded = false;
    expect(() =>
      openDatabase(file, [...MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA), fails], {
        onUpgrade: () => {
          upgraded = true;
        },
      }),
    ).toThrow();
    expect(upgraded).toBe(false);
    const db = openDatabase(
      file,
      MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA),
    );
    try {
      expect(schemaVersion(db)).toBe(ALPHA25_SCHEMA);
      expect(readUpgradeRecord(db)).toBeNull();
    } finally {
      db.close();
    }
  });

  it('review row S4: an upgrade whose note cannot be written does not go through, so no upgraded library is left without it', () => {
    const file = alpha25Library();
    const was = MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA);
    // An upgrade of one step: of more, each commits by itself, and the note with the last (db/base/migrate.ts).
    const next = MIGRATIONS.filter((m) => m.version <= ALPHA25_SCHEMA + 1);
    const block = openDatabase(file, was);
    try {
      block.exec(
        `CREATE TRIGGER placeholder_no_note BEFORE INSERT ON app_meta WHEN NEW.key = '${UPGRADE_RECORD_KEY}'
         BEGIN SELECT RAISE(ABORT, 'placeholder: the note cannot be written'); END`,
      );
    } finally {
      block.close();
    }
    expect(() => {
      openDatabase(file, next).close();
    }).toThrow();
    const db = openDatabase(file, was);
    try {
      expect(schemaVersion(db)).toBe(ALPHA25_SCHEMA);
      expect(readUpgradeRecord(db)).toBeNull();
      db.exec('DROP TRIGGER placeholder_no_note');
    } finally {
      db.close();
    }
    // The next start, the note writable: the upgrade goes through with it.
    expect(upgradingStart(file).upgraded).toBe(true);
    expect(recordIn()).toMatchObject({ from: ALPHA25_SCHEMA, cleanRuns: 0 });
  });

  it('review row S4: a copy that cannot be looked at now keeps its note, and stays', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + HOUR);
    laterStart(upgradedBy + 20 * DAY);
    const unseen: UpgradeCopiesFs = {
      readdirSync: (folder) => readdirSync(folder),
      lstatSync: (file) => {
        if (file.endsWith('drashti.sqlite.v94.bak'))
          throw Object.assign(new Error('EPERM: placeholder refusal, stat'), { code: 'EPERM' });
        return lstatSync(file);
      },
      rmSync: (file, options) => {
        rmSync(file, options);
      },
    };
    laterStart(upgradedBy + 20 * DAY + HOUR, { fs: unseen });
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ from: ALPHA25_SCHEMA, cleanRuns: 3 });
    // Seen again at the next start: it goes.
    laterStart(upgradedBy + 20 * DAY + 2 * HOUR);
    expect(existsSync(copy)).toBe(false);
  });

  for (const [what, fails] of [
    ['read', /^SELECT value FROM app_meta/u],
    ['written', /^INSERT INTO app_meta/u],
  ] as const) {
    it(`review row S5: a note that cannot be ${what} (a full disk) never stops the start: one line, and every copy stays`, () => {
      const { copy, upgradedBy } = upgradedAndMoved();
      const older = copyAlreadyThere(libraryIn(dir), ALPHA25_SCHEMA - 1);
      aged(older, 30, Date.now());
      laterStart(upgradedBy + HOUR);
      laterStart(upgradedBy + 20 * DAY);
      let said: Said = { info: [], warn: [] };
      expect(() => {
        said = laterStart(upgradedBy + 20 * DAY + HOUR, {}, dir, failing(fails));
      }).not.toThrow();
      expect(existsSync(copy)).toBe(true);
      expect(existsSync(older)).toBe(true);
      expect(said.info).toEqual([]);
      expect(said.warn).toHaveLength(1);
      namesKindOnly(said.warn[0] ?? '', dir);
      // The disk has room again: the next start counts the third clean quit, and both go.
      laterStart(upgradedBy + 20 * DAY + 2 * HOUR);
      expect(existsSync(copy)).toBe(false);
      expect(existsSync(older)).toBe(false);
    });
  }

  // gatekeeper27's L13: the one line says what kind of trouble it was, in words, never SQLite's code.
  for (const [code, kind] of [
    ['SQLITE_FULL', 'the disk is full'],
    ['SQLITE_BUSY', 'the library is busy'],
    ['SQLITE_LOCKED_SHAREDCACHE', 'the library is busy'],
    ['SQLITE_READONLY', 'the library cannot be written'],
    ['SQLITE_CORRUPT', 'the library is damaged'],
    ['SQLITE_NOTADB', 'the library is damaged'],
    ['SQLITE_IOERR_WRITE', 'the disk did not allow it'],
    [null, 'an error Drashti did not expect'],
  ] as const) {
    it(`review row L13: a note that cannot be read says the kind (${String(code)}): ${kind}`, () => {
      const { copy, upgradedBy } = upgradedAndMoved();
      const said = laterStart(upgradedBy + HOUR, {}, dir, failing(/^SELECT value FROM app_meta/u, code));
      expect(existsSync(copy)).toBe(true);
      expect(said.warn).toHaveLength(1);
      expect(said.warn[0]).toContain(`could not be read or changed now (${kind}),`);
      namesKindOnly(said.warn[0] ?? '', dir);
    });
  }

  it('review row S5: a note that cannot be forgotten (a full disk) never stops the start: one line, and the next start forgets it', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + HOUR);
    laterStart(upgradedBy + 20 * DAY);
    let said: Said = { info: [], warn: [] };
    expect(() => {
      said = laterStart(upgradedBy + 20 * DAY + HOUR, {}, dir, failing(/^DELETE FROM app_meta/u));
    }).not.toThrow();
    expect(existsSync(copy)).toBe(false);
    expect(said.info).toHaveLength(1);
    expect(said.warn).toHaveLength(1);
    namesKindOnly(said.warn[0] ?? '', dir);
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    const next = laterStart(upgradedBy + 20 * DAY + 2 * HOUR);
    expect(recordIn()).toBeNull();
    expect(next.info).toEqual([]);
    expect(next.warn).toEqual([]);
  });

  it('a note of the upgrade that cannot be read keeps every copy, and says so by kind', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    const older = copyAlreadyThere(libraryIn(dir), ALPHA25_SCHEMA - 1);
    aged(older, 30, Date.now());
    const db = openDatabase(libraryIn(dir));
    try {
      db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(
        'placeholder words, not a note',
        UPGRADE_RECORD_KEY,
      );
    } finally {
      db.close();
    }
    const said = [20, 21, 22].map((after) => laterStart(upgradedBy + after * DAY));
    expect(existsSync(copy)).toBe(true);
    expect(existsSync(older)).toBe(true);
    expect(said[0]?.warn).toHaveLength(1);
    namesKindOnly(said[0]?.warn[0] ?? '', dir);
  });
});

describe('a clean quit is one the files show (live-state’s quitOnPurpose)', () => {
  const recoveryIn = (folder: string): RecoveryFiles => ({
    state: join(folder, 'live-state.json'),
    cleanMark: join(folder, 'live-state.clean'),
  });

  /** A run of Drashti from its start to a quit on purpose: its show saved, then the clean-quit mark. */
  function runQuitOnPurpose(files: RecoveryFiles): void {
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    writer.start(initialEngineState());
    writer.markClean();
  }

  it('a run that quit on purpose: the start after it gets that run', () => {
    const files = recoveryIn(dir);
    runQuitOnPurpose(files);
    const run = quitOnPurpose(files);
    expect(run).toEqual(expect.any(String));
    // The next run quits on purpose too: another run.
    runQuitOnPurpose(files);
    const next = quitOnPurpose(files);
    expect(next).toEqual(expect.any(String));
    expect(next).not.toBe(run);
  });

  it('review row: no saved show, one that cannot be read, no mark, or a mark of another run: no clean quit', () => {
    const files = recoveryIn(dir);
    // A first start: startupRecovery starts it as after a clean quit (nothing to put back), but none is shown.
    expect(startupRecovery(files).cleanQuit).toBe(true);
    expect(quitOnPurpose(files)).toBeNull();
    // A mark, and a saved show that cannot be read.
    runQuitOnPurpose(files);
    writeFileSync(files.state, 'placeholder words, not a show');
    expect(startupRecovery(files).cleanQuit).toBe(true);
    expect(quitOnPurpose(files)).toBeNull();
    // A saved show and no mark: a crash.
    runQuitOnPurpose(files);
    rmSync(files.cleanMark);
    expect(quitOnPurpose(files)).toBeNull();
    // A mark of another run than the show's: the run that saved the show did not quit on purpose.
    runQuitOnPurpose(files);
    const mark = readFileSync(files.cleanMark, 'utf8');
    runQuitOnPurpose(files);
    writeFileSync(files.cleanMark, mark);
    expect(quitOnPurpose(files)).toBeNull();
  });

  it('a quit its last deadline had to end is on purpose, and no clean run to count (alpha.31)', () => {
    const files = recoveryIn(dir);
    const writer = new LiveStateWriter(files, { throttleMs: 10 });
    writer.start(initialEngineState());
    writeFileSync(writer.forcedMark.file, writer.forcedMark.text);
    expect(startupRecovery(files).cleanQuit, 'the show does not come back by itself').toBe(true);
    expect(quitOnPurpose(files), 'towards removing the copy from before an upgrade').toBeNull();
  });

  it('a run that stopped before its first save leaves the files of the run before it: the same run again', () => {
    const files = recoveryIn(dir);
    runQuitOnPurpose(files);
    const run = quitOnPurpose(files);
    // Made, never started: what a crash before the first save leaves.
    new LiveStateWriter(files, { throttleMs: 10 }).stop();
    expect(quitOnPurpose(files)).toBe(run);
  });
});

describe('a copy that cannot go: the start goes on (Windows: another program has it open)', () => {
  /** Refused as the disk refuses it, for the copies named; every other call as it is, in name order on any disk. */
  function refusing(code: string, names: string[]): UpgradeCopiesFs {
    return {
      readdirSync: (folder) => readdirSync(folder).sort(),
      lstatSync: (file) => lstatSync(file),
      rmSync: (file, options) => {
        if (names.some((name) => file.endsWith(name)))
          throw Object.assign(new Error(`${code}: placeholder refusal, unlink`), { code });
        rmSync(file, options);
      },
    };
  }

  for (const [code, why] of [
    ['EBUSY', 'another program has it open'],
    ['EPERM', 'another program may have it open, or the data folder does not allow it'],
    ['EACCES', 'the data folder does not allow it'],
    ['EIO', 'the disk did not allow it'],
  ] as const) {
    it(`review row: a removal refused (${code}) never stops the start: the copy and its keys stay, one line says why by kind, and the next start removes it`, () => {
      const { copy } = upgradedAndMoved();
      withoutRecord();
      const now = Date.now();
      aged(copy, 30, now);
      const said = laterStart(now, { fs: refusing(code, ['drashti.sqlite.v94.bak']) });
      expect(existsSync(copy)).toBe(true);
      expect(filesHolding(dir, KEY)).toEqual(['drashti.sqlite.v94.bak']);
      expect(said.info).toEqual([]);
      expect(said.warn).toHaveLength(1);
      expect(said.warn[0]).toContain(`(${why})`);
      namesKindOnly(said.warn[0] ?? '', dir);
      // The next start, the other program gone.
      const next = laterStart(now);
      expect(existsSync(copy)).toBe(false);
      expect(filesHolding(dir, KEY)).toEqual([]);
      expect(next.warn).toEqual([]);
    });
  }

  it('review row: one refused removal among several does not stop the rest', () => {
    const { upgradedBy } = upgradedAndMoved();
    withoutRecord();
    const now = Date.now();
    const older = [90, 91, 93].map((version) => copyAlreadyThere(libraryIn(dir), version));
    for (const copy of older) aged(copy, 30, now);
    const said = laterStart(upgradedBy + 5 * MINUTE, { fs: refusing('EBUSY', ['drashti.sqlite.v91.bak']) });
    expect(older.map((copy) => existsSync(copy))).toEqual([false, true, false]);
    expect(said.warn).toHaveLength(1);
    expect(said.info).toHaveLength(2);
  });

  it('a newest copy whose removal is refused keeps its note, so the next start tries again', () => {
    const { copy, upgradedBy } = upgradedAndMoved();
    laterStart(upgradedBy + HOUR);
    laterStart(upgradedBy + 20 * DAY);
    laterStart(upgradedBy + 20 * DAY + HOUR, { fs: refusing('EBUSY', ['drashti.sqlite.v94.bak']) });
    expect(existsSync(copy)).toBe(true);
    expect(recordIn()).toMatchObject({ cleanRuns: 3 });
    laterStart(upgradedBy + 20 * DAY + 2 * HOUR);
    expect(existsSync(copy)).toBe(false);
    expect(recordIn()).toBeNull();
  });

  it('a data folder that cannot be read is no reason to stop the start', () => {
    upgradedAndMoved();
    const said = logged();
    const db = openDatabase(libraryIn(dir));
    try {
      expect(() => {
        removeUpgradeCopies({
          db,
          dir: join(dir, 'not-there'),
          version: LATEST_VERSION,
          upgraded: false,
          restored: false,
          selfTest: false,
          cleanRun: cleanRun(),
          now: Date.now(),
          log: said.log,
        });
      }).not.toThrow();
    } finally {
      db.close();
    }
    expect(said.info).toEqual([]);
    expect(said.warn).toEqual([]);
  });
});
