import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { UPGRADE_COPY } from './backup';

/*
 * The library's copy from before an upgrade (`drashti.sqlite.v<N>.bak`, db/database.ts openDatabase) is the library as
 * it was that day, a stream key its address ended with included: halfsave's Save key moves a key out of the library,
 * never out of the copy (the hardening memo, reports/n-hardening-a27-oldbak.md). The owner's item 17, OLDBAK (B),
 * D = 14 days: the copy goes once the update is known good. Known good is all of:
 * - not the upgrading start. That is the start whose open upgraded the library (openDatabase's onUpgrade), whether or
 *   not it made the copy: a failed upgrade's copy, or one Restore put back, is already there with its own older date;
 * - the last run quit cleanly, and this is an ordinary start (not a restore's or a self-test's). After a crash or a
 *   power cut the user may be about to go back;
 * - the copy is at least 14 days old by its own date. The copy from before an upgrade is dated at that upgrade, once
 *   it has gone through (openDatabase), whether the upgrade made it or found it already there with an older date (a
 *   failed upgrade's copy, or one Restore put back): the way back from an upgrade stays at least 14 days from it.
 *   Older versions' copies keep their own dates, so a later upgrade never keeps them longer.
 * Only copies of an older version than the library's, beside it in the data folder. A copy a restore kept in Backups/
 * is the user's own choice to keep and stays. Going back one release never needs the copy (alpha.26 and alpha.27 are
 * both schema 095); after it has gone, an older Drashti is reached from a backup that Drashti made.
 *
 * It runs once at the start, before anything can go live. It never stops the start: a copy another program holds open
 * (Windows refuses with EBUSY or EPERM) stays, one line says so by kind, never a path, and the next start tries again.
 * It does not touch the library itself, which this run holds open.
 */

/** How old the copy is, at least, before it goes (the owner's D). */
export const UPGRADE_COPY_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The file calls the rule makes (tests: refusals as Windows makes them). */
export interface UpgradeCopiesFs {
  readdirSync(dir: string): string[];
  statSync(file: string): { mtimeMs: number };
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
  /** The data folder: the library and its copies beside it (never Backups/). */
  dir: string;
  /** The library's version now: only copies of an older one go. */
  version: number;
  /** This start's open upgraded the library (openDatabase's onUpgrade). */
  upgraded: boolean;
  /** The last run quit cleanly, and this is an ordinary start. */
  cleanQuit: boolean;
  now: number;
  fs?: UpgradeCopiesFs;
  log: { info(line: string): void; warn(line: string): void };
}

/** The version a copy's name says, or null for a name that is not a copy's. */
function copyVersion(name: string): number | null {
  if (!UPGRADE_COPY.test(name)) return null;
  return Number(/\.v(\d+)\.bak$/u.exec(name)?.[1]);
}

/** Remove the copies from before an upgrade once the update is known good; see above. */
export function removeUpgradeCopies(start: UpgradeCopiesStart): void {
  const { dir, version, upgraded, cleanQuit, now, log } = start;
  if (upgraded || !cleanQuit) return;
  const fs = start.fs ?? NODE_FS;
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const of = copyVersion(name);
    if (of === null || of >= version) continue;
    const file = join(dir, name);
    let made: number;
    try {
      made = fs.statSync(file).mtimeMs;
    } catch {
      continue;
    }
    if (now - made < UPGRADE_COPY_DAYS * DAY_MS) continue;
    try {
      fs.rmSync(file, { force: true });
      log.info(
        `Upgrade copy: the library’s copy from before an upgrade was removed (${String(UPGRADE_COPY_DAYS)} days on, after a clean quit)`,
      );
    } catch {
      log.warn(
        'Upgrade copy: the library’s copy from before an upgrade could not be removed now (another program may have it open); the next start tries again',
      );
    }
  }
}
