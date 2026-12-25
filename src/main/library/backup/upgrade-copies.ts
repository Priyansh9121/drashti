import { lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../../db/base/database';
import {
  forgetUpgradeRecord,
  readUpgradeRecord,
  type UpgradeRecord,
  writeUpgradeRecord,
} from '../../db/base/upgrade-record';
import { UPGRADE_COPY } from './backup';

/*
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, db/base/database.ts openDatabase) is the library as
 * it was that day, a stream key its address ended with included: halfsave's Save key moves a key out of the library,
 * never out of the copy (the hardening memo, reports/n-hardening-a27-oldbak.md). The owner's item 17, OLDBAK (B),
 * D = 14 days: the copy goes once the upgraded library has opened cleanly for 14 days. As the reviews set it (lead
 * 3 Dec 11:3x and 12:15), at a start that is all of:
 * - not the upgrading start, a restore's (the library put back may be the one that failed) or a self-test's. The run
 *   before an upgrading or restored start used the library as it was before: it is never counted, even when the next
 *   start finds its files again (a run that stopped before its first save);
 * - after a run that quit on purpose, as its files show it (live-state's quitOnPurpose). A first start, or a saved
 *   show that is missing or cannot be read, is no clean quit here, though the start begins as after one;
 * - for the copy from before the library's last upgrade (the version openDatabase noted, db/base/upgrade-record.ts): 3 such
 *   runs of the upgraded library, each counted once at the start after it, and 14 days since the upgrade and since
 *   the first of them, by a clock not behind the note, whatever the copy's own date (one already there, or kept when
 *   a fresh one could not be made, has an older one). Counting from the first clean quit too keeps a clock that was
 *   behind at the upgrade, and put right since, from removing it early. A clock behind the note keeps it, and says so
 *   once;
 * - for a copy of an older version: only once the copy from before the last upgrade has gone (an upgrade cut off part
 *   way and finished at a later start notes the version that start found, and the way back is a copy from before the
 *   first attempt), then by its own date, 14 days or more before now. So too any copy beside a library upgraded
 *   before the note was kept.
 * Only copies of an older version than the library's, beside it in the data folder, and only files: a link with a
 * copy's name is never looked through, and stays (gatekeeper27's L15). A copy whose name is there but which cannot be
 * looked at now is still there. A fresh copy's `.new` that a stopped start left is never the way back (Restore does
 * not move it, and once the library is upgraded no fresh copy clears it): it goes at any start (L5). A copy a restore
 * kept in Backups/ is the user's own choice to keep and stays. After it has gone, an older Drashti is reached from a
 * backup that Drashti made.
 *
 * It runs once at the start, before anything can go live, with the library open. It never stops the start: a copy
 * that cannot go (Windows: another program has it open) stays, one line says why by kind, never a path, and the next
 * start tries again. A note that cannot be read or written now (a full disk) is one line too, and what is left stays.
 * It does not touch the library file itself, which this run holds open.
 */

/** How long after the upgrade, at least, before its copy goes (the owner's D). */
export const UPGRADE_COPY_DAYS = 14;

/** How often the upgraded library has quit on purpose, at least, before its copy goes (the second review's floor). */
export const UPGRADE_CLEAN_RUNS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The file calls the rule makes (tests: refusals as the disk makes them). */
export interface UpgradeCopiesFs {
  readdirSync(dir: string): string[];
  /** As lstat: a link is never looked through. */
  lstatSync(file: string): { mtimeMs: number; isFile(): boolean; isSymbolicLink(): boolean };
  rmSync(file: string, options: { force: true }): void;
}

const NODE_FS: UpgradeCopiesFs = {
  readdirSync: (dir) => readdirSync(dir),
  lstatSync: (file) => lstatSync(file),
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
 * Why the library's note could not be read or changed, by its kind (gatekeeper27's L13): never SQLite's code, which
 * better-sqlite3 gives as `SQLITE_<kind>` with an extended part after it.
 */
function noteTroubleKind(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const kind = typeof code === 'string' ? /^SQLITE_([A-Z]+)/u.exec(code)?.[1] : undefined;
  switch (kind) {
    case 'FULL':
      return 'the disk is full';
    case 'BUSY':
    case 'LOCKED':
      return 'the library is busy';
    case 'READONLY':
      return 'the library cannot be written';
    case 'CORRUPT':
    case 'NOTADB':
      return 'the library is damaged';
    case 'IOERR':
      return 'the disk did not allow it';
    default:
      return 'an error Drashti did not expect';
  }
}

/**
 * The note of the last upgrade, with this start's clean quit counted once (a run that stopped before its first save
 * leaves the files of the run before it, so the same run can be found again), and whether the copy from before that
 * upgrade may go now. A clock behind the note's times keeps it, logged once.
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
    noted = {
      ...noted,
      cleanRuns: noted.cleanRuns + 1,
      counted: cleanRun,
      firstCounted: noted.firstCounted ?? now,
    };
    writeUpgradeRecord(db, noted);
  }
  // The 14 days count from the upgrade and from the first clean quit counted since: a clock that was behind at the
  // upgrade, and put right later, makes the upgrade's time early.
  const since = Math.max(noted.at, noted.firstCounted ?? now);
  if (now < since) {
    if (!noted.skewLogged) {
      log.warn(
        'Upgrade copy: this computer’s clock is behind the time of the library’s last upgrade, or of its first clean quit since, so the copy from before the upgrade is kept until the clock is right',
      );
      noted = { ...noted, skewLogged: true };
      writeUpgradeRecord(db, noted);
    }
    return { record: noted, goes: false };
  }
  const goes = fresh && noted.cleanRuns >= UPGRADE_CLEAN_RUNS && now - since >= UPGRADE_COPY_DAYS * DAY_MS;
  return { record: noted, goes };
}

/**
 * At an upgrading or restored start: the run before it is noted as counted, so the start after this one does not
 * count it when it finds that run's files again. An upgrade's open has noted it already, as it went through
 * (openDatabase's cleanRun, review3 S1r); a restore's open has not.
 */
function passOver(db: Db, cleanRun: string): void {
  const found = readUpgradeRecord(db);
  if (found === null || found === 'unreadable') return;
  writeUpgradeRecord(db, { ...found, counted: cleanRun });
}

/**
 * A copy as the disk shows it now: its date; a link with a copy's name (there, but never looked through or removed); a
 * folder with a copy's name (no copy); or not to be looked at now.
 */
function look(fs: UpgradeCopiesFs, file: string): { mtimeMs: number } | 'link' | 'folder' | 'unseen' {
  try {
    const copy = fs.lstatSync(file);
    if (copy.isSymbolicLink()) return 'link';
    return copy.isFile() ? copy : 'folder';
  } catch {
    return 'unseen';
  }
}

/** Remove a copy. A refusal is one line, by kind, and the copy stays for the next start. */
function removed(fs: UpgradeCopiesFs, file: string, log: UpgradeCopiesStart['log']): boolean {
  try {
    fs.rmSync(file, { force: true });
    return true;
  } catch (error) {
    log.warn(
      `Upgrade copy: the library’s copy from before an upgrade could not be removed now (${refusedBecause(error)}); the next start tries again`,
    );
    return false;
  }
}

/** A fresh copy's `.new` that a stopped start left beside the library (db/base/database.ts freshCopy): files only. */
function removeLeftovers(fs: UpgradeCopiesFs, dir: string): void {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const copyName = name.replace(/\.new$/u, '');
    if (copyName === name || !UPGRADE_COPY.test(copyName)) continue;
    try {
      if (fs.lstatSync(join(dir, name)).isFile()) fs.rmSync(join(dir, name), { force: true });
    } catch {
      // Private to this user, and never the way back: the next start tries again.
    }
  }
}

/** Remove the copies from before an upgrade once the upgrade is known good; see above. */
export function removeUpgradeCopies(start: UpgradeCopiesStart): void {
  removeLeftovers(start.fs ?? NODE_FS, start.dir);
  try {
    removeKnownGood(start);
  } catch (error) {
    // The library's note could not be read or written now (a full disk): never a reason to stop the start.
    start.log.warn(
      `Upgrade copy: the library’s note of its last upgrade could not be read or changed now (${noteTroubleKind(error)}), so the copies from before an upgrade that are left are kept; the next start tries again`,
    );
  }
}

function removeKnownGood(start: UpgradeCopiesStart): void {
  const { db, dir, version, upgraded, restored, selfTest, cleanRun, now, log } = start;
  if (cleanRun === null) return;
  if (upgraded || restored) {
    passOver(db, cleanRun);
    return;
  }
  if (selfTest) return;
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
  const copies = names.filter((name) => (copyVersion(name) ?? version) < version);
  const newest = last === null ? undefined : copies.find((name) => copyVersion(name) === last.record.from);
  let wayBackThere = false;
  if (last !== null && newest !== undefined) {
    const copy = look(fs, join(dir, newest));
    // There once its name is, even when it cannot be looked at now; a folder with its name is no copy.
    wayBackThere = copy !== 'folder';
    if (typeof copy === 'object' && last.goes && removed(fs, join(dir, newest), log)) {
      wayBackThere = false;
      log.info(
        `Upgrade copy: the library’s copy from before its last upgrade was removed (${String(UPGRADE_COPY_DAYS)} days and ${String(UPGRADE_CLEAN_RUNS)} clean quits on)`,
      );
    }
  }
  // Older copies stay while it stays: after an upgrade cut off part way, one of them is the way back.
  if (!wayBackThere) {
    for (const name of copies) {
      if (name === newest) continue;
      const copy = look(fs, join(dir, name));
      if (typeof copy !== 'object' || now - copy.mtimeMs < UPGRADE_COPY_DAYS * DAY_MS) continue;
      if (!removed(fs, join(dir, name), log)) continue;
      log.info(
        `Upgrade copy: the library’s copy from before an earlier upgrade was removed (${String(UPGRADE_COPY_DAYS)} days old, after a clean quit)`,
      );
    }
  }
  // The copy the note keeps has gone (removed now, or not there): nothing is left to keep.
  if (last && !wayBackThere) forgetUpgradeRecord(db);
}
