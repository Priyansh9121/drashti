import type { Statement } from 'better-sqlite3';
import type { Db } from './database';
import { isBusy, RETRY_MS } from './later-writes';

/*
 * A stale full-text index built again beside the live one as Drashti starts (R02: the library's search, 314 ms at
 * 5,000 presentations; then the books': 220 ms for a big mandir's), a few milliseconds at a time on the main thread's
 * idle turns, then swapped in whole. Search reads the old index, kept current by every write, until then: never a
 * half-built one.
 *
 * Each index gives its plan: the tables it builds beside the live ones, with triggers that note what is written
 * meanwhile by any connection (the import worker writes from its own) in the same transaction as the write; the order
 * it reads its rows in; how one row is indexed; and the swap. Here: the steps. Each is its own transaction, so no write
 * comes between a step's reads and its writes, and it never waits for the import's write lock (it tries again
 * RETRY_MS later). First every row is read in order (scanning); then each row noted since is indexed again from what
 * is stored then (catching up); the step that finds none noted swaps the new index in, in the same transaction, which
 * holds the write lock, so none can be written between the last and the swap.
 */

/** How a stale index is built again as Drashti starts; tests run its steps by hand. */
export interface RebuildOptions {
  /** Runs the next step on a later turn (default: setImmediate). */
  soon?: (run: () => void) => void;
  /** Runs a step again `ms` later, when the library was busy with another's write (default: setTimeout). */
  later?: (run: () => void, ms: number) => void;
  /** How long one step indexes before it gives the main thread back, ms (at least one row a step). */
  budgetMs?: number;
  /** The new index is in place. */
  done?: (report: RebuildReport) => void;
  /** The build stopped on an error: the old index stays, and the next start builds again. */
  failed?: (error: unknown) => void;
}

/** What a rebuild did, for the log. */
export interface RebuildReport {
  /** Rows the build read: presentations, or the books' items. */
  read: number;
  /** Rows written while it ran, indexed again before the new index went in. */
  caughtUp: number;
  steps: number;
  /** The steps' own time in all, the longest step's, and the swap's (in the last step), ms. */
  workMs: number;
  longestStepMs: number;
  swapMs: number;
  /** From the start to the new index, the turns between steps included, ms. */
  elapsedMs: number;
}

/** A rebuild under way: stopped as Drashti quits. */
export interface Rebuild {
  /** Reading every row, catching up with what was written meanwhile, or over. */
  readonly state: 'scanning' | 'catching up' | 'done' | 'stopped';
  stop(): void;
}

/** Everything a build makes, the triggers first: none may outlive the table it writes to. */
export type BuildNames = readonly (readonly ['TRIGGER' | 'TABLE', string])[];

/** What one index needs of the steps. */
export interface RebuildPlan {
  /** Which index: one rebuild of each at a time per library. */
  name: string;
  /** Makes the new tables beside the live ones, the note of what is written meanwhile, and its triggers. */
  build: string;
  made: BuildNames;
  /** The key the scan starts after, and the keys after one (`?`) in order, without a LIMIT. */
  first: string | number;
  page: string;
  /** The noted keys, without a LIMIT, and how one is forgotten once indexed again (`?`). */
  noted: string;
  forget: string;
  /** Called at each step's start, in its transaction (a cache kept for one step only, say). */
  beginStep?: () => void;
  /** Index one row into the new tables from what is stored now (taking it out when it is gone). */
  into: (key: string | number) => void;
  /** Swap the new tables in and mark the index current, in the last step's transaction. */
  swap: () => void;
}

/** How long a step indexes before it gives the main thread back (half a frame), ms. */
const STEP_BUDGET_MS = 8;
/** Rows read at a time by a step. */
const PAGE = 64;

/** The library's search index and the books' are both built again at the next start (alpha.31). */
export function searchAnewAtStart(db: Db): void {
  db.prepare("DELETE FROM app_meta WHERE key IN ('search.version', 'shastra.search.version')").run();
}

const ANEW = 'indexes.anew';

/** A check found an index damaged, or the free pages miscounted (alpha.31): all are mended at the next start. */
export function indexesAnewAtStart(db: Db): void {
  searchAnewAtStart(db);
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, 1) ON CONFLICT (key) DO NOTHING').run(ANEW);
}

/** At a start, before anything reads the library: what a check asked for, by `mend` (library/pages.ts's mendLibrary). */
export function indexesAnew(db: Db, mend: (db: Db) => void): boolean {
  if (db.prepare('SELECT 1 FROM app_meta WHERE key = ?').get(ANEW) === undefined) return false;
  const done = () => db.prepare('DELETE FROM app_meta WHERE key = ?').run(ANEW);
  try {
    mend(db);
  } catch (error) {
    // With room again, the next start does it. Any other failure is not met anew at every start.
    if (!(error instanceof Error && 'code' in error && error.code === 'SQLITE_FULL')) done();
    throw error;
  }
  done();
  return true;
}

/** The rebuilds under way, by library and index: a second start, and an index's rebuild at once, stop it first. */
const building = new WeakMap<Db, Map<string, Rebuild>>();

/** Stop the library's rebuild of that index, if one is under way. */
export function stopRebuild(db: Db, name: string): void {
  building.get(db)?.get(name)?.stop();
}

/** Drop a build's tables and triggers, when there are any (a quit's that could not, a crash's, a backup's). */
export function dropBuild(db: Db, made: BuildNames): void {
  const names = made.map(([, name]) => name);
  const left = db
    .prepare(`SELECT COUNT(*) FROM sqlite_master WHERE name IN (${names.map(() => '?').join(', ')})`)
    .pluck()
    .get(...names) as number;
  if (left === 0) return;
  db.transaction(() => {
    for (const [kind, name] of made) db.exec(`DROP ${kind} IF EXISTS ${name}`);
  })();
}

/** Run `work` taking the library's write lock without waiting for it: undefined when another connection has it. */
function withoutWaiting<T>(db: Db, work: () => T): { value: T } | undefined {
  const previous = db.pragma('busy_timeout', { simple: true }) as number;
  db.pragma('busy_timeout = 0');
  try {
    return { value: db.transaction(work)() };
  } catch (error) {
    if (isBusy(error)) return undefined;
    throw error;
  } finally {
    db.pragma(`busy_timeout = ${String(previous)}`);
  }
}

/**
 * Make the plan's tables and schedule the first step. Returns the rebuild, or null (and `failed` told) when the
 * tables could not be made.
 */
export function startRebuild(db: Db, plan: RebuildPlan, options: RebuildOptions): Rebuild | null {
  const rebuild = new BackgroundRebuild(db, plan, options);
  return rebuild.begin() ? rebuild : null;
}

/** What one step did; it is kept only once the step's transaction has committed. */
interface Progress {
  cursor?: string | number;
  read?: number;
  readAll?: boolean;
  caughtUp?: number;
  swapMs?: number;
}

class BackgroundRebuild implements Rebuild {
  state: Rebuild['state'] = 'scanning';
  private cursor: string | number;
  private readonly began = performance.now();
  private readonly report: RebuildReport = {
    read: 0,
    caughtUp: 0,
    steps: 0,
    workMs: 0,
    longestStepMs: 0,
    swapMs: 0,
    elapsedMs: 0,
  };
  private readonly budgetMs: number;
  private readonly statements = new Map<string, Statement>();

  constructor(
    private readonly db: Db,
    private readonly plan: RebuildPlan,
    private readonly options: RebuildOptions,
  ) {
    this.cursor = plan.first;
    this.budgetMs = options.budgetMs ?? STEP_BUDGET_MS;
  }

  begin(): boolean {
    try {
      this.db.transaction(() => {
        this.db.exec(this.plan.build);
      })();
    } catch (error) {
      this.fail(error);
      return false;
    }
    let mine = building.get(this.db);
    if (!mine) {
      mine = new Map();
      building.set(this.db, mine);
    }
    mine.set(this.plan.name, this);
    this.soon();
    return true;
  }

  stop(): void {
    if (this.state === 'done' || this.state === 'stopped') return;
    this.end('stopped');
    // What was built goes (the old index and its version stay, so the next start builds again); with the library
    // busy or closed it is left, and the next start drops it.
    if (!this.db.open || this.db.inTransaction) return;
    withoutWaiting(this.db, () => {
      dropBuild(this.db, this.plan.made);
    });
  }

  /** Prepared once for the build (they are prepared again by SQLite after the swap's changes). */
  private stmt(sql: string): Statement {
    let s = this.statements.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(sql, s);
    }
    return s;
  }

  private soon(): void {
    if (this.options.soon) this.options.soon(this.step);
    else setImmediate(this.step);
  }

  private later(): void {
    if (this.options.later) this.options.later(this.step, RETRY_MS);
    else setTimeout(this.step, RETRY_MS);
  }

  private end(state: 'done' | 'stopped'): void {
    this.state = state;
    const mine = building.get(this.db);
    if (mine?.get(this.plan.name) === this) mine.delete(this.plan.name);
  }

  private fail(error: unknown): void {
    this.end('stopped');
    try {
      if (this.db.open && !this.db.inTransaction)
        withoutWaiting(this.db, () => {
          dropBuild(this.db, this.plan.made);
        });
    } catch {
      // Left for the next start, which drops it.
    }
    this.options.failed?.(error);
  }

  private readonly step = (): void => {
    if (this.state === 'done' || this.state === 'stopped') return;
    if (!this.db.open) {
      this.end('stopped');
      return;
    }
    // Never inside another's transaction: its rollback would take this step's work with it.
    if (this.db.inTransaction) {
      this.later();
      return;
    }
    const start = performance.now();
    const work = () => {
      this.plan.beginStep?.();
      return this.state === 'scanning' ? this.scan(start) : this.catchUp(start);
    };
    let done: { value: Progress } | undefined;
    try {
      done = withoutWaiting(this.db, work);
    } catch (error) {
      this.fail(error);
      return;
    }
    if (!done) {
      this.later();
      return;
    }
    const ms = performance.now() - start;
    const r = this.report;
    r.steps += 1;
    r.workMs += ms;
    r.longestStepMs = Math.max(r.longestStepMs, ms);
    const p = done.value;
    if (p.cursor !== undefined) this.cursor = p.cursor;
    r.read += p.read ?? 0;
    r.caughtUp += p.caughtUp ?? 0;
    if (p.readAll) this.state = 'catching up';
    if (p.swapMs !== undefined) {
      r.swapMs = p.swapMs;
      r.elapsedMs = performance.now() - this.began;
      this.end('done');
      this.options.done?.({ ...r });
      return;
    }
    this.soon();
  };

  private spent(start: number): boolean {
    return performance.now() - start >= this.budgetMs;
  }

  /** Index rows into the new tables in order from the cursor, at least one, while within the budget. */
  private scan(start: number): Progress {
    let cursor = this.cursor;
    let read = 0;
    const page = this.stmt(`${this.plan.page} LIMIT ${String(PAGE)}`).pluck();
    for (;;) {
      const keys = page.all(cursor) as (string | number)[];
      for (const key of keys) {
        this.plan.into(key);
        cursor = key;
        read += 1;
        if (this.spent(start)) return { cursor, read };
      }
      if (keys.length < PAGE) return { cursor, read, readAll: true };
    }
  }

  /**
   * Index again, from what is stored now, each row written since the build began, while within the budget; with none
   * left, swap the new index in, in this same transaction.
   */
  private catchUp(start: number): Progress {
    let caughtUp = 0;
    const noted = this.stmt(`${this.plan.noted} LIMIT ${String(PAGE)}`).pluck();
    const forget = this.stmt(this.plan.forget);
    for (;;) {
      const keys = noted.all() as (string | number)[];
      if (keys.length === 0) {
        const swapStart = performance.now();
        this.plan.swap();
        return { caughtUp, swapMs: performance.now() - swapStart };
      }
      for (const key of keys) {
        this.plan.into(key);
        forget.run(key);
        caughtUp += 1;
        if (this.spent(start)) return { caughtUp };
      }
    }
  }
}
