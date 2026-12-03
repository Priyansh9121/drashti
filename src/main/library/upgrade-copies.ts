import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db/database';
import {
  forgetUpgradeRecord,
  readUpgradeRecord,
  type UpgradeRecord,
  writeUpgradeRecord,
} from '../db/upgrade-record';
import { UPGRADE_COPY } from './backup';

/*
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, db/database.ts openDatabase) is the library as
 * it was that day, a stream key its address ended with included: halfsave's Save key moves a key out of the library,
 * never out of the copy (the hardening memo, reports/n-hardening-a27-oldbak.md). The owner's item 17, OLDBAK (B),
 * D = 14 days: the copy goes once the upgraded library has opened cleanly for 14 days. As the second review set it
 * (lead 3 Dec 11:3x), at a start that is all of:
 * - not the upgrading start, a restore's (the library put back may be the one that failed) or a self-test's;
 * - after a run that quit on purpose, as its files show it (live-state's quitOnPurpose). A first start, or a saved
 *   show that is missing or cannot be read, is no clean quit here, though the start begins as after one;
 * - for the copy from before the library's last upgrade (the version openDatabase noted, db/upgrade-record.ts): 3 such
 *   runs of the upgraded library, each counted once at the start after it, and 14 days since the upgrade by a clock
 *   not behind it, whatever the copy's own date (one already there, or kept when a fresh one could not be made, has
 *   an older one). A clock behind the note keeps it, and says so once;
 * - for a copy of an older version, or any copy beside a library upgraded before the note was kept: its own date, 14
 *   days or more before now.
 * Only copies of an older version than the library's, beside it in the data folder, and only files. A copy a restore
 * kept in Backups/ is the user's own choice to keep and stays. After it has gone, an older Drashti is reached from a
 * backup that Drashti made.
 *
 * It runs once at the start, before anything can go live, with the library open. It never stops the start: a copy
 * that cannot go (Windows: another program has it open) stays, one line says why by kind, never a path, and the next
 * start tries again. It does not touch the library file itself, which this run holds open.
 */

/** How long after the upgrade, at least, before its copy goes (the owner's D). */
export const UPGRADE_COPY_DAYS = 14;

/** How often the upgraded library has quit on purpose, at least, before its copy goes (the second review's floor). */
export const UPGRADE_CLEAN_RUNS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The file calls the rule makes (tests: refusals as the disk makes them). */
export interface UpgradeCopiesFs {
  readdirSync(dir: string): string[];
  statSync(file: string): { mtimeMs: number; isFile(): boolean };
  rmSync(file: string, options: { force: true }): void;
}

const NODE_FS: UpgradeCopiesFs = {
  readdirSync: (dir) => readdirSync(dir),
  statSync: (file) => statSync(file),
  rmSync: (file, options) => {
    rmSync(file, options);
  },
};

export interface UpgradeCopiesStart {
  /** The library, open (so after openLibrary): this start's open has upgraded it if it was older. */
  db: Db;
  /** The data folder: the library and its copies beside it (never Backups/). */
  dir: string;
  /** The library's version now: only copies of an older one go. */
  version: number;
  /** This start's open upgraded the library (openDatabase's onUpgrade). */
  upgraded: boolean;
  /** This start put a backup back. */
  restored: boolean;
  /** A self-test's start. */
  selfTest: boolean;
  /**
   * The run before this start, when its files show it quit on purpose (live-state's quitOnPurpose), read before
   * this run saves anything; null when they do not.
   */
  cleanRun: string | null;
  now: number;
  fs?: UpgradeCopiesFs;
  log: { info(line: string): void; warn(line: string): void };
}

/** The version a copy's name says, or null for a name that is not a copy's. */
function copyVersion(name: string): number | null {
  if (!UPGRADE_COPY.test(name)) return null;
  return Number(/\.v(\d+)\.bak$/u.exec(name)?.[1]);
}

/** Why a removal was refused, by its kind: never a path or a code. */
function refusedBecause(error: unknown): string {
  switch ((error as NodeJS.ErrnoException | null)?.code) {
    case 'EBUSY':
      return 'another program has it open';
    case 'EPERM':
      return 'another program may have it open, or the data folder does not allow it';
    case 'EACCES':
      return 'the data folder does not allow it';
    default:
      return 'the disk did not allow it';
  }
}

/**
 * The note of the last upgrade, with this start's clean quit counted once (a run that stopped before its first save
 * leaves the files of the run before it, so the same run can be found again), and whether the copy from before that
 * upgrade may go now. A clock behind the note keeps it, logged once.
 */
function wayBack(
  db: Db,
  record: UpgradeRecord,
  cleanRun: string,
  now: number,
  log: UpgradeCopiesStart['log'],
): { record: UpgradeRecord; goes: boolean } {
  const fresh = record.counted !== cleanRun;
  let noted = record;
  if (fresh) {
    noted = { ...noted, cleanRuns: noted.cleanRuns + 1, counted: cleanRun };
    writeUpgradeRecord(db, noted);
  }
  if (now < noted.at) {
    if (!noted.skewLogged) {
      log.warn(
        'Upgrade copy: this computer’s clock is behind the time of the library’s last upgrade, so the copy from before it is kept until the clock is right',
      );
      noted = { ...noted, skewLogged: true };
      writeUpgradeRecord(db, noted);
    }
    return { record: noted, goes: false };
  }
  const goes = fresh && noted.cleanRuns >= UPGRADE_CLEAN_RUNS && now - noted.at >= UPGRADE_COPY_DAYS * DAY_MS;
  return { record: noted, goes };
}

/** Remove the copies from before an upgrade once the upgrade is known good; see above. */
export function removeUpgradeCopies(start: UpgradeCopiesStart): void {
  const { db, dir, version, upgraded, restored, selfTest, cleanRun, now, log } = start;
  if (upgraded || restored || selfTest || cleanRun === null) return;
  const found = readUpgradeRecord(db);
  if (found === 'unreadable') {
    log.warn(
      'Upgrade copy: the library’s note of its last upgrade cannot be read, so every copy from before an upgrade is kept',
    );
    return;
  }
  const last = found ? wayBack(db, found, cleanRun, now, log) : null;
  const fs = start.fs ?? NODE_FS;
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  let wayBackThere = false;
  for (const name of names) {
    const of = copyVersion(name);
    if (of === null || of >= version) continue;
    const file = join(dir, name);
    let copy: { mtimeMs: number; isFile(): boolean };
    try {
      copy = fs.statSync(file);
    } catch {
      continue;
    }
    // A folder with a copy's name is no copy.
    if (!copy.isFile()) continue;
    const newest = last !== null && of === last.record.from;
    if (newest) wayBackThere = true;
    if (newest ? !last.goes : now - copy.mtimeMs < UPGRADE_COPY_DAYS * DAY_MS) continue;
    try {
      fs.rmSync(file, { force: true });
    } catch (error) {
      log.warn(
        `Upgrade copy: the library’s copy from before an upgrade could not be removed now (${refusedBecause(error)}); the next start tries again`,
      );
      continue;
    }
    if (newest) wayBackThere = false;
    log.info(
      newest
        ? `Upgrade copy: the library’s copy from before its last upgrade was removed (${String(UPGRADE_COPY_DAYS)} days and ${String(UPGRADE_CLEAN_RUNS)} clean quits on)`
        : `Upgrade copy: the library’s copy from before an earlier upgrade was removed (${String(UPGRADE_COPY_DAYS)} days old, after a clean quit)`,
    );
  }
  // The copy the note keeps has gone (removed now, or not there): nothing is left to keep.
  if (last && !wayBackThere) forgetUpgradeRecord(db);
}
