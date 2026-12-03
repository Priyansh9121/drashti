import Database from 'better-sqlite3';
import { chmodSync, closeSync, existsSync, openSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs';
import { LATEST_VERSION, migrate, type Migration, MIGRATIONS, schemaVersion } from './migrate';

export type Db = Database.Database;

/** How long a write in this process waits for another's write lock (the import's) before failing. */
export const LIBRARY_BUSY_TIMEOUT_MS = 5000;

/** SQLite's own default (wal_autocheckpoint): a commit that finds the WAL this many pages long copies it in. */
export const CHECKPOINT_PAGES = 1000;

/**
 * Who copies the WAL into the library file while an import runs (Session 58, h-stall2). SQLite does it in whichever
 * connection's commit finds the WAL past CHECKPOINT_PAGES pages: during an import that was the main process's next
 * write (a later write's bookkeeping, a setting), which then copied the import's pages into the library file and
 * waited for the disk on the main thread, the one that carries every slide change (on two-core Windows streaming, a
 * 0.5-1.9 s stall in the middle of an import, the main thread off the processor). So while an import's worker runs,
 * Main's connection leaves the copying to the import's own (its commits do it in its process, and it copies what is
 * left as it ends: import/worker.ts), and does it again by itself once the import has ended. Nothing is lost either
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
 * Once the upgrade has gone through, the copy is dated now: it is kept at least 14 days from the upgrade.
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
   * The start uses it so the upgrading start never removes the copy (library/upgrade-copies.ts).
   */
  onUpgrade?: (from: number) => void;
  /** How the copy is dated from the upgrade (tests: a refusal as Windows makes it); utimes otherwise. */
  dateCopy?: (file: string, at: Date) => void;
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
      if (!existsSync(backup)) {
        db.prepare('VACUUM INTO ?').run(backup);
        ownersOnly(backup, options);
      } else if (madeBefore(backup, changed)) {
        freshCopy(db, backup, options);
      }
    }
    migrate(db, migrations);
    if (upgrading) {
      if (file !== ':memory:') fromThisUpgrade(`${file}.v${current}.bak`, options);
      options.onUpgrade?.(current);
    }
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
 * A copy of the library as this upgrade finds it, in place of one made before the library last changed, so going
 * back loses nothing used since. Made beside, this user's only, then put in the older one's place in one step. When
 * that cannot be done the older copy stays, as it did before alpha.27, the upgrade goes on, and the log says so by
 * its kind only. A half-made copy a start left when it stopped part way goes first: VACUUM INTO writes only into an
 * empty file. That file is made empty and this user's only before a byte of the library is in it, so a start that
 * stops at any point leaves nothing others can read (integrate27's NIT-1): `.new` is matched by neither the start's
 * narrowing nor Restore.
 */
function freshCopy(db: Db, copy: string, options: OpenOptions): void {
  const fresh = `${copy}.new`;
  try {
    rmSync(fresh, { force: true });
    closeSync(openSync(fresh, 'wx', 0o600));
    db.prepare('VACUUM INTO ?').run(fresh);
    ownersOnly(fresh, options);
    renameSync(fresh, copy);
  } catch {
    try {
      rmSync(fresh, { force: true });
    } catch {
      // Left for the next upgrading start, which clears it first.
    }
    options.warn?.(
      'Upgrade copy: the library’s copy from before an upgrade is older than the library, and a new one could not be made: the older one is kept',
    );
  }
}

const dateFile = (file: string, at: Date): void => {
  utimesSync(file, at, at);
};

/**
 * The copy is the way back from this upgrade, so once the upgrade has gone through it is dated now, whatever date it
 * had: the start removes it 14 days after that at the earliest (library/upgrade-copies.ts), never sooner because it was
 * already there with an older date (a failed upgrade's copy, or one Restore put back). Only this copy: older versions'
 * copies keep their own dates, so an upgrade never keeps them longer. A failed upgrade never gets here, and dates
 * nothing. A refusal (Windows: another program has it open) is one line, by kind, and the open goes on; the copy then
 * keeps its own date.
 */
function fromThisUpgrade(copy: string, { warn, dateCopy = dateFile }: OpenOptions): void {
  try {
    dateCopy(copy, new Date());
  } catch {
    // A copy that is not there has no way back to keep.
    if (existsSync(copy))
      warn?.(
        'Upgrade copy: the library’s copy from before this upgrade could not be given today’s date (another program may have it open), so it may be removed early',
      );
  }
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
