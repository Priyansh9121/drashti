import Database from 'better-sqlite3';
import { chmodSync, closeSync, fstatSync, lstatSync, openSync, readSync, rmSync, statSync } from 'node:fs';
import { renameThroughLock } from '../../files/state-file';
import { LATEST_VERSION, migrate, type Migration, MIGRATIONS, schemaVersion } from './migrate';
import { writeUpgradeRecord } from './upgrade-record';

export type Db = Database.Database;

/** How long a write in this process waits for another's write lock (the import's) before failing. */
export const LIBRARY_BUSY_TIMEOUT_MS = 5000;

/**
 * `run` (synchronous: never an await inside) with the connection's wait for the library's write lock set to 0: held by
 * another, it fails at once (SQLITE_BUSY) and Main never stands still. The wait is put back in the same turn, on every
 * way out; one read as 0 (left so by anything else) as the library's own (a22-review-combine2 MUST-C1).
 */
export function withoutWaiting<T>(db: Db, run: () => T): T {
  const previous = db.pragma('busy_timeout', { simple: true }) as number;
  db.pragma('busy_timeout = 0');
  try {
    return run();
  } finally {
    db.pragma(`busy_timeout = ${String(previous > 0 ? previous : LIBRARY_BUSY_TIMEOUT_MS)}`);
  }
}

/** SQLite's own default (wal_autocheckpoint): a commit that finds the WAL this many pages long copies it in. */
export const CHECKPOINT_PAGES = 1000;

/**
 * Who copies the WAL into the library file while an import runs (Session 58, h-stall2). SQLite does it in whichever
 * connection's commit finds the WAL past CHECKPOINT_PAGES pages: during an import that was the main process's next
 * write (a later write's bookkeeping, a setting), which then copied the import's pages into the library file and
 * waited for the disk on the main thread, the one that carries every slide change (on two-core Windows streaming, a
 * 0.5-1.9 s stall in the middle of an import, the main thread off the processor). So while an import's worker runs,
 * Main's connection leaves the copying to the import's own (its commits do it in its process, and it copies what is
 * left as it ends: import/work/worker.ts), and does it again by itself once the import has ended. Nothing is lost either
 * way: a commit is in the WAL, read from there and kept there until it is copied, after a crash too.
 * Returns what the import service calls as a worker starts (true) and ends (false).
 */
export function leaveCopyingToImports(db: Db): (importing: boolean) => void {
  return (importing) => {
    // Closed as Drashti quits: nothing to copy, it was copied as it closed.
    if (!db.open) return;
    db.pragma(`wal_autocheckpoint = ${importing ? '0' : String(CHECKPOINT_PAGES)}`);
  };
}

/**
 * Make every transaction on this connection take the write lock at its
 * start (BEGIN IMMEDIATE). Two connections write the library: the main
 * process and the import worker (which calls this on its own). A transaction begun as a reader cannot
 * become a writer once the other connection has written since it began
 * (SQLITE_BUSY_SNAPSHOT, which no busy timeout waits out), so a read-then-
 * write change made during an import could fail. Taking the lock first, it
 * waits for the other's group to commit instead. Nested transactions are
 * savepoints whatever their kind, as before.
 */
export function beginImmediately(db: Db): void {
  const make = db.transaction.bind(db);
  db.transaction = ((fn: Parameters<Db['transaction']>[0]) => {
    const t = make(fn);
    const run = (...args: unknown[]): unknown => t.immediate(...args);
    return Object.assign(run, {
      default: run,
      deferred: (...args: unknown[]): unknown => t.deferred(...args),
      immediate: run,
      exclusive: (...args: unknown[]): unknown => t.exclusive(...args),
    });
  }) as Db['transaction'];
}

/**
 * Open (or create) the Drashti database, apply pragmas and migrations.
 * Before upgrading an existing database it writes a consistent copy next
 * to it (`<file>.v<old>.bak`), so a failed upgrade can never lose the library.
 * A copy already there from before the library last changed (an upgrade that
 * failed, then the older Drashti used again) is replaced by the library as
 * this upgrade finds it (alpha.27, the oldbak memo's pre-existing gap).
 * The upgrade is noted in the library as its last step commits (db/base/upgrade-record.ts), and the start keeps the copy
 * until the upgraded library is known good (library/backup/upgrade-copies.ts).
 */
export interface OpenOptions {
  /**
   * One line when the copy before an upgrade could not be made this user's only, or an older one could not be
   * replaced: its kind, never a path.
   */
  warn?: (line: string) => void;
  /** Where Drashti runs (the tests' Windows row); Windows leaves the copy's mode alone. */
  platform?: NodeJS.Platform;
  /**
   * Told once this open has upgraded the library (one an older Drashti wrote, now at this one's version), with the
   * version it found: whether or not this open made the copy, as one already there is kept (the oldbak memo's risk
   * row: a failed upgrade's copy, or one Restore put back). Never for a new library or one already at this version.
   * The start uses it so the upgrading start never removes the copy (library/backup/upgrade-copies.ts).
   */
  onUpgrade?: (from: number) => void;
  /**
   * The run before this start that quit on purpose (live-state's quitOnPurpose), or null. An upgrade notes it as
   * counted, so that clean quit, the older Drashti's, is never one of the upgraded library's, even when this start
   * stops before the copies' rule runs (review3 S1r).
   */
  cleanRun?: string | null;
}

export function openDatabase(
  file: string,
  migrations: readonly Migration[] = MIGRATIONS,
  options: OpenOptions = {},
): Db {
  // Read before this open touches the library: opening it makes a WAL of its own.
  const changed = file === ':memory:' ? 0 : lastChanged(file);
  const db = new Database(file);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('foreign_keys = ON');
    db.pragma(`busy_timeout = ${String(LIBRARY_BUSY_TIMEOUT_MS)}`);
    beginImmediately(db);
    const current = schemaVersion(db);
    const latest = Math.max(0, ...migrations.map((m) => m.version));
    const upgrading = current > 0 && current < latest;
    if (file !== ':memory:' && upgrading) {
      const backup = `${file}.v${current}.bak`;
      // A link with the copy's name is never written through, nor taken for the way back (gatekeeper27's L2).
      const there = lstatSync(backup, { throwIfNoEntry: false });
      if (there === undefined) firstCopy(db, backup, options);
      else {
        // A copy not whole, or a link, is no way back: one must be made, as when none is there (SHOULD-2 (a)).
        const usable = there.isFile() && wholeCopy(backup, current);
        if (!usable || madeBefore(backup, changed)) freshCopy(db, backup, options, !usable);
      }
    }
    const last = upgrading && file !== ':memory:' ? noteUpgrade(current, options.cleanRun) : undefined;
    migrate(db, migrations, last);
    if (upgrading) options.onUpgrade?.(current);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/**
 * When the library last changed, before this open: its file, or the WAL a crash left beside it with commits not yet
 * copied into the file. 0 for a library not made yet.
 */
function lastChanged(file: string): number {
  let newest = 0;
  for (const name of [file, `${file}-wal`]) {
    try {
      newest = Math.max(newest, statSync(name).mtimeMs);
    } catch {
      // Not there.
    }
  }
  return newest;
}

/** A copy made before the library last changed, by their times on the disk. */
function madeBefore(copy: string, changed: number): boolean {
  try {
    return statSync(copy).mtimeMs < changed;
  } catch {
    return false;
  }
}

/**
 * The copy of the library as this upgrade finds it, the way back from it, made empty and this user's only before a
 * byte of the library is in it, as a fresh copy's `.new` is: a power cut before the chmod leaves nothing others can
 * read (gatekeeper27's L1, UP-SHOULD-1). Made only where nothing is, a link included (L2). A copy that cannot be made
 * fails the open, as it always has; what it left goes first, so the next start does not take a half-made copy for
 * the way back (and wholeCopy would not).
 */
function firstCopy(db: Db, copy: string, options: OpenOptions): void {
  closeSync(openSync(copy, 'wx', 0o600));
  try {
    db.prepare('VACUUM INTO ?').run(copy);
  } catch (error) {
    try {
      rmSync(copy, { force: true });
    } catch {
      // Left for the next upgrading start: wholeCopy does not take it for the way back.
    }
    throw error;
  }
  ownersOnly(copy, options);
}

/**
 * A copy SQLite can open as the library at `version`: its header SQLite's, of that version, and the file as long as
 * the header says (gatekeeper27's L3, UP-SHOULD-2). A start that stopped while VACUUM INTO wrote it, or before a byte
 * was in it (firstCopy makes it empty first), leaves one that is not, and it is made again in its place. Only the
 * first 100 bytes are read: the check costs nothing however big the library is.
 */
function wholeCopy(copy: string, version: number): boolean {
  try {
    const fd = openSync(copy, 'r');
    try {
      const header = Buffer.alloc(100);
      if (readSync(fd, header, 0, 100, 0) < 100) return false;
      if (header.toString('latin1', 0, 16) !== 'SQLite format 3\u0000') return false;
      if (header.readUInt32BE(60) !== version) return false;
      const stored = header.readUInt16BE(16);
      const pageSize = stored === 1 ? 65536 : stored;
      if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) return false;
      // The page count is SQLite's own only when it was written with the change counter it goes with.
      const pages = header.readUInt32BE(28);
      const counted = pages > 0 && header.readUInt32BE(24) === header.readUInt32BE(92);
      const size = fstatSync(fd).size;
      return counted ? size >= pages * pageSize : size >= pageSize && size % pageSize === 0;
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * A copy of the library as this upgrade finds it, in place of one made before the library last changed, one not
 * whole, or a link with the copy's name, so going back loses nothing used since. Made beside, this user's only, then
 * put in the older one's place in one step (a link is replaced, never followed). When that cannot be done, a whole
 * copy that is only older stays, as it did before alpha.27, the upgrade goes on, and the log says so by its kind only.
 * A copy not whole, or a link, is no way back (`required`): the open fails, as firstCopy's does with no copy at all
 * (reviewer27's SHOULD-2, the lead's ruling (a)). A half-made copy a start left when it stopped part way goes first: VACUUM INTO refuses a file that holds a database, or a page of other
 * bytes. That file is made empty and this user's only before a byte of the library is in it, so a start that stops at
 * any point leaves nothing others can read (integrate27's NIT-1). The start's narrowing takes `.new` too
 * (private-files.ts UPGRADE_COPY, since 2a40170c6). Restore does not move it (backup.ts UPGRADE_COPY); the next start
 * removes it (library/backup/upgrade-copies.ts, gatekeeper27's L5), and a fresh copy clears it first (L4).
 */
function freshCopy(db: Db, copy: string, options: OpenOptions, required: boolean): void {
  const fresh = `${copy}.new`;
  try {
    rmSync(fresh, { force: true });
    closeSync(openSync(fresh, 'wx', 0o600));
    db.prepare('VACUUM INTO ?').run(fresh);
    ownersOnly(fresh, options);
    renameThroughLock(fresh, copy);
  } catch (error) {
    try {
      rmSync(fresh, { force: true });
    } catch {
      // Left for the next upgrading start, which clears it first.
    }
    if (required) throw error;
    options.warn?.(
      'Upgrade copy: a new copy of the library from before this upgrade could not be made, so the one already there is kept',
    );
  }
}

/**
 * The upgrade, noted in the library in its last migration's transaction: the version it found and when. The start
 * keeps the copy from before it, the way back, until the upgraded library is known good, whatever the copy's own date
 * (one already there, or kept when a fresh one could not be made, has an older one: the second review's MUST-1). The
 * note commits with that migration or not at all: a note that cannot be written (a full disk) fails the upgrade as a
 * failed migration does. The library stays at the version before its last migration (in an upgrade of several steps
 * the earlier ones stay, and the copy from the first try is kept until the next try's copy goes), and the next start
 * upgrades it again. So no upgraded library is ever without its note, and a crash between the two cannot leave one
 * (review2 S4, review3 N1). It notes the run before this start that quit on purpose as counted, so the start after a
 * start that stopped early never counts it (review3 S1r). A failed upgrade notes nothing. A library with nowhere to
 * note it (a test's own schema) is left as it is.
 */
function noteUpgrade(from: number, cleanRun: string | null = null): (db: Db) => void {
  return (db) => {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_meta'").get()) return;
    const counted = cleanRun === null ? {} : { counted: cleanRun };
    writeUpgradeRecord(db, { from, at: Date.now(), cleanRuns: 0, ...counted });
  };
}

/**
 * The copy holds the library as it was, a stream key its address ended with included (the oldbak memo): this user's
 * only at once, not only at the next start's narrowing (private-files.ts), which runs before the library opens.
 * Never in the way of the upgrade: a refusal is one line in the log, by kind, and the open goes on. Not on Windows:
 * Node's mode is only the read-only flag there, and the data folder's own permissions decide.
 */
function ownersOnly(file: string, { warn, platform = process.platform }: OpenOptions): void {
  if (platform === 'win32') return;
  try {
    chmodSync(file, 0o600);
  } catch {
    // Left as SQLite made it: the next start's narrowing tries again.
    warn?.(
      'Private files: the library’s copy from before an upgrade can be read by others on this computer, and could not be made this user’s only',
    );
  }
}

export { LATEST_VERSION };
