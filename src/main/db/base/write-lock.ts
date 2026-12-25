import { type Db, LIBRARY_BUSY_TIMEOUT_MS, withoutWaiting } from './database';
import { isBusy } from './later-writes';

/*
 * The library's write lock, looked at without waiting (Session 16). While an import runs its worker holds the lock for
 * each group it writes, and another program (a backup, a virus check) may hold it for as long as it likes (alpha.31); a
 * write in the main process that waited for it there would hold up everything else (every slide change) with it. So
 * before an operator's edit writes, the main process looks: free, and the edit goes at once (as it usually does);
 * taken, and it waits its turn here and looks again every few milliseconds, never standing still.
 */

/** Whether the write lock is free this moment: taken and let go at once, never waited for. */
export function writeLockFree(db: Db): boolean {
  if (db.inTransaction) return true;
  try {
    withoutWaiting(db, () => db.exec('BEGIN IMMEDIATE; ROLLBACK'));
    return true;
  } catch (error) {
    // Anything but another's hold (a damaged file, a full drive): the write itself meets it, and says it in words.
    return !isBusy(error);
  }
}

/** An edit that waits this long is said to be on its way (ms): an import gives way sooner. */
const SAY_MS = 400;

/**
 * The operator's edits that came while the lock was taken: each at its turn, in the order they were asked, and none is
 * dropped. (LaterWrites keeps only the newest for each thing, so it is for bookkeeping, never for these.)
 */
export class LibraryTurns {
  private readonly waiting: { go: () => void; until: number }[] = [];
  private looking = false;
  /** Told that one waits. */
  private said = false;

  constructor(
    private readonly db: Db,
    /** One has waited SAY_MS (the page still shows what was): true; none waits now: false. */
    private readonly saving: (on: boolean) => void = () => undefined,
    /** How long one waits: then it goes all the same, and its own write says that it was not saved. */
    private readonly maxMs = LIBRARY_BUSY_TIMEOUT_MS,
  ) {}

  /** Null: the library is free and nobody waits, so the edit goes at once. */
  turn(): Promise<void> | null {
    if (!this.looking && writeLockFree(this.db)) return null;
    return new Promise((go) => {
      this.waiting.push({ go, until: performance.now() + this.maxMs });
      if (!this.looking) this.lookSoon(false);
    });
  }

  /** Before a quit: a turn of its own, after the edits asked before it, each of which has its end by then; null: none. */
  drained(): Promise<void> | null {
    return this.looking ? this.turn() : null;
  }

  private lookSoon(free: boolean): void {
    this.looking = true;
    const look = () => {
      this.look();
    };
    // Free again: the next at once, with the windows' own requests heard between any two.
    if (free) setImmediate(look);
    else setTimeout(look, 5);
  }

  private look(): void {
    const [first] = this.waiting;
    if (!first) {
      // Not before this look: the last one that went has written by now.
      this.looking = false;
      this.say(false);
      return;
    }
    const left = first.until - performance.now();
    if (left < this.maxMs - SAY_MS) this.say(true);
    const free = !this.db.open || writeLockFree(this.db);
    this.lookSoon(free);
    if (!free && left > 0) return;
    this.waiting.shift();
    if (!free) this.hardlyWait();
    first.go();
  }

  private say(on: boolean): void {
    if (on === this.said) return;
    this.said = on;
    try {
      this.saving(on);
    } catch {
      // A word only: the edits go on without it.
    }
  }

  /** Held to the end: the request that goes now (in this same turn of the event loop) does not wait in SQLite too. */
  private hardlyWait(): void {
    this.db.pragma('busy_timeout = 1');
    setImmediate(() => {
      if (this.db.open) this.db.pragma(`busy_timeout = ${String(LIBRARY_BUSY_TIMEOUT_MS)}`);
    });
  }
}
