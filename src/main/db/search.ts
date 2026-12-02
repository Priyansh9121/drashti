import { occasionsFrom } from '../../shared/kirtans';
import type { KirtanField, SearchHit, SearchResult } from '../../shared/search';
import { ftsQuery, matchesAll, SEARCH_LIMIT, searchWords } from '../../shared/search';
import type { TextRun } from '../../shared/model';
import type { Statement } from 'better-sqlite3';
import type { Db } from './database';
import { isBusy, RETRY_MS } from './later-writes';

/**
 * Bump to rebuild every library's index at the next start (when what is
 * indexed changes). 2: kirtan lines are only in the slides' words
 * (migration 11). 3: a kirtan's details (migration 13). 4: v and w, and
 * doubled vowels, fold together (Session 13, shared/search.ts). 5: x and
 * ksh, f and ph, ru and ri after a consonant (Session 14).
 */
export const SEARCH_VERSION = 5;
const VERSION_KEY = 'search.version';

/** How a stale index is built again as Drashti starts (R02); tests run its steps by hand. */
export interface RebuildOptions {
  /** Runs the next step on a later turn (default: setImmediate). */
  soon?: (run: () => void) => void;
  /** Runs a step again `ms` later, when the library was busy with another's write (default: setTimeout). */
  later?: (run: () => void, ms: number) => void;
  /** How long one step indexes before it gives the main thread back, ms (at least one presentation a step). */
  budgetMs?: number;
  /** The new index is in place. */
  done?: (report: RebuildReport) => void;
  /** The build stopped on an error: the old index stays, and the next start builds again. */
  failed?: (error: unknown) => void;
}

/** What a rebuild did, for the log. */
export interface RebuildReport {
  /** Presentations the build read. */
  presentations: number;
  /** Presentations written while it ran, indexed again before the new index went in. */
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
  /** Reading every presentation, catching up with what was written meanwhile, or over. */
  readonly state: 'scanning' | 'catching up' | 'done' | 'stopped';
  stop(): void;
}

/** The tables an index is in: the live pair search reads, or the pair a rebuild fills beside them (R02). */
interface Tables {
  docs: string;
  fts: string;
}
const LIVE: Tables = { docs: 'search_docs', fts: 'search_fts' };
const NEXT: Tables = { docs: 'search_docs_next', fts: 'search_fts_next' };

/**
 * A rebuild's own tables (R02), made beside the live index as it starts. The new index: search_docs and search_fts
 * as migrations 9 and 13 made them, under other names (search-rebuild.test.ts holds them to the migrated schema). And
 * a note of every presentation the live index is written for meanwhile, by any connection (the import worker writes
 * from its own): triggers make the note in the same transaction as the write. drop() only deletes from search_fts,
 * a virtual table, which can have no trigger, so a removal is noted from presentations.deleted_at.
 */
const BUILD = `
CREATE TABLE search_docs_next (
  id INTEGER PRIMARY KEY,
  presentation_id TEXT NOT NULL UNIQUE REFERENCES presentations(id) ON DELETE CASCADE,
  lines TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(lines)),
  legacy_runs INTEGER NOT NULL DEFAULT 0
);
CREATE VIRTUAL TABLE search_fts_next USING fts5(title, body, details, tokenize = 'ascii', prefix = '2 3');
CREATE TRIGGER search_docs_next_gone AFTER DELETE ON search_docs_next BEGIN
  DELETE FROM search_fts_next WHERE rowid = old.id;
END;
CREATE TABLE search_next_dirty (presentation_id TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TRIGGER search_docs_follow_insert AFTER INSERT ON search_docs BEGIN
  INSERT OR IGNORE INTO search_next_dirty (presentation_id) VALUES (new.presentation_id);
END;
CREATE TRIGGER search_docs_follow_update AFTER UPDATE ON search_docs BEGIN
  INSERT OR IGNORE INTO search_next_dirty (presentation_id) VALUES (new.presentation_id);
END;
CREATE TRIGGER search_presentations_follow AFTER UPDATE OF deleted_at ON presentations BEGIN
  INSERT OR IGNORE INTO search_next_dirty (presentation_id) VALUES (new.id);
END;
`;

/** Everything BUILD makes, the triggers first: none may outlive the table it writes to. */
const BUILD_NAMES: readonly (readonly ['TRIGGER' | 'TABLE', string])[] = [
  ['TRIGGER', 'search_docs_follow_insert'],
  ['TRIGGER', 'search_docs_follow_update'],
  ['TRIGGER', 'search_presentations_follow'],
  ['TABLE', 'search_next_dirty'],
  // Its trigger (search_docs_next_gone) goes with it.
  ['TABLE', 'search_docs_next'],
  ['TABLE', 'search_fts_next'],
];

/**
 * The new index goes in, in one transaction: the old tables go (search_docs with its index and trigger), the new
 * ones take their names (SQLite moves the trigger's body, and fts5 its own tables, with them), and the index and the
 * trigger are made again under migration 9's names, with its words.
 */
const SWAP = `
DROP TRIGGER search_docs_follow_insert;
DROP TRIGGER search_docs_follow_update;
DROP TRIGGER search_presentations_follow;
DROP TABLE search_next_dirty;
DROP TABLE search_docs;
DROP TABLE search_fts;
ALTER TABLE search_fts_next RENAME TO search_fts;
ALTER TABLE search_docs_next RENAME TO search_docs;
DROP TRIGGER search_docs_next_gone;
CREATE INDEX search_docs_legacy ON search_docs(presentation_id) WHERE legacy_runs > 0;
CREATE TRIGGER search_docs_gone AFTER DELETE ON search_docs BEGIN
  DELETE FROM search_fts WHERE rowid = old.id;
END;
`;

/** How long a rebuild's step indexes before it gives the main thread back (half a frame), ms. */
const STEP_BUDGET_MS = 8;
/** Presentations read from the library at a time by a step. */
const PAGE = 64;
const NEXT_PAGE = `SELECT id FROM presentations WHERE id > ? ORDER BY id LIMIT ${String(PAGE)}`;
const NOTED_PAGE = `SELECT presentation_id FROM search_next_dirty LIMIT ${String(PAGE)}`;

/** The rebuild under way for each library, if one is: a second start, and rebuild(), stop it first. */
const building = new WeakMap<Db, Rebuild>();

/** Drop a rebuild's tables and triggers, when there are any (a quit's that could not, a crash's, a backup's). */
function dropBuild(db: Db): void {
  const names = BUILD_NAMES.map(([, name]) => name);
  const left = db
    .prepare(`SELECT COUNT(*) FROM sqlite_master WHERE name IN (${names.map(() => '?').join(', ')})`)
    .pluck()
    .get(...names) as number;
  if (left === 0) return;
  db.transaction(() => {
    for (const [kind, name] of BUILD_NAMES) db.exec(`DROP ${kind} IF EXISTS ${name}`);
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

/** What one step did; it is kept only once the step's transaction has committed. */
interface Progress {
  cursor?: string;
  read?: number;
  readAll?: boolean;
  caughtUp?: number;
  swapMs?: number;
}

/**
 * A stale index built again beside the live one (R02), a few milliseconds at a time on the main thread's idle turns,
 * then swapped in whole: search reads the old index, kept current, until then. Each step is its own transaction,
 * which never waits for the import's write lock (it tries again RETRY_MS later), so no write can come between a
 * step's reads and its writes.
 */
class BackgroundRebuild implements Rebuild {
  state: Rebuild['state'] = 'scanning';
  private cursor = '';
  private readonly began = performance.now();
  private readonly report: RebuildReport = {
    presentations: 0,
    caughtUp: 0,
    steps: 0,
    workMs: 0,
    longestStepMs: 0,
    swapMs: 0,
    elapsedMs: 0,
  };
  private readonly budgetMs: number;

  constructor(
    private readonly db: Db,
    /** Index one presentation into the new tables. */
    private readonly into: (presentationId: string) => void,
    private readonly stmt: (sql: string) => Statement,
    private readonly options: RebuildOptions,
  ) {
    this.budgetMs = options.budgetMs ?? STEP_BUDGET_MS;
  }

  /** Make the new tables and schedule the first step; false (and `failed` told) when they could not be made. */
  begin(): boolean {
    try {
      this.db.transaction(() => {
        this.db.exec(BUILD);
      })();
    } catch (error) {
      this.fail(error);
      return false;
    }
    building.set(this.db, this);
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
      dropBuild(this.db);
    });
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
    if (building.get(this.db) === this) building.delete(this.db);
  }

  private fail(error: unknown): void {
    this.end('stopped');
    try {
      if (this.db.open && !this.db.inTransaction)
        withoutWaiting(this.db, () => {
          dropBuild(this.db);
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
    const work = () => (this.state === 'scanning' ? this.scan(start) : this.catchUp(start));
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
    r.presentations += p.read ?? 0;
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

  /** Index presentations into the new tables in id order from the cursor, at least one, while within the budget. */
  private scan(start: number): Progress {
    let cursor = this.cursor;
    let read = 0;
    const page = this.stmt(NEXT_PAGE).pluck();
    for (;;) {
      const ids = page.all(cursor) as string[];
      for (const id of ids) {
        this.into(id);
        cursor = id;
        read += 1;
        if (this.spent(start)) return { cursor, read };
      }
      if (ids.length < PAGE) return { cursor, read, readAll: true };
    }
  }

  /**
   * Index again, from what is stored now, each presentation written since the build began, while within the budget;
   * with none left, swap the new index in, in this same transaction (which holds the write lock, so none can be
   * written between the last and the swap).
   */
  private catchUp(start: number): Progress {
    let caughtUp = 0;
    const noted = this.stmt(NOTED_PAGE).pluck();
    const seen = this.stmt('DELETE FROM search_next_dirty WHERE presentation_id = ?');
    for (;;) {
      const ids = noted.all() as string[];
      if (ids.length === 0) {
        const swapStart = performance.now();
        this.db.exec(SWAP);
        setVersion(this.db);
        return { caughtUp, swapMs: performance.now() - swapStart };
      }
      for (const id of ids) {
        this.into(id);
        seen.run(id);
        caughtUp += 1;
        if (this.spent(start)) return { caughtUp };
      }
    }
  }
}

function setVersion(db: Db): void {
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(VERSION_KEY, String(SEARCH_VERSION));
}

interface TextProps {
  hidden?: boolean;
  text?: string;
  runs?: TextRun[];
}

/** A presentation's searchable text: lines as written with their slide, and runs search cannot read. */
function textOf(elements: { slide_id: string; props: string }[]): {
  lines: [string, string][];
  legacyRuns: number;
} {
  const lines: [string, string][] = [];
  let legacyRuns = 0;
  for (const { slide_id: slideId, props } of elements) {
    let parsed: TextProps | null;
    try {
      parsed = JSON.parse(props) as TextProps | null;
    } catch {
      continue;
    }
    if (!parsed || parsed.hidden === true) continue;
    let text = parsed.text ?? '';
    if (parsed.runs) {
      // Legacy-font runs are Latin codes that only look like Gujarati or Hindi: leave them out, and count them.
      legacyRuns += parsed.runs.filter((r) => r.legacy).length;
      text = parsed.runs
        .filter((r) => !r.legacy)
        .map((r) => r.text)
        .join('');
    }
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed !== '') lines.push([slideId, trimmed]);
    }
  }
  return { lines, legacyRuns };
}

/**
 * The library's search index (migration 9). The presentation repository
 * keeps it up to date as presentations are written; removed presentations
 * stay indexed (so Undo needs nothing) but are never found.
 */
export class SearchIndex {
  constructor(private readonly db: Db) {}

  private readonly statements = new Map<string, Statement>();

  /** Prepared once: search runs on every keystroke. */
  private stmt(sql: string): Statement {
    let s = this.statements.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(sql, s);
    }
    return s;
  }

  /** Index one presentation again from what is stored. */
  update(presentationId: string): void {
    this.indexInto(LIVE, presentationId);
  }

  /** Index one presentation from what is stored, into the live index or a rebuild's. */
  private indexInto(t: Tables, presentationId: string): void {
    const p = this.stmt('SELECT name, deleted_at FROM presentations WHERE id = ?').get(presentationId) as
      { name: string; deleted_at: string | null } | undefined;
    if (!p) return;
    const elements = this.stmt(
      `SELECT s.id AS slide_id, e.props AS props
           FROM slide_groups g JOIN slides s ON s.group_id = g.id JOIN elements e ON e.slide_id = s.id
          WHERE g.presentation_id = ? AND e.kind = 'text' AND s.enabled = 1
          ORDER BY g.position, s.position, e.position`,
    ).all(presentationId) as { slide_id: string; props: string }[];
    const { lines, legacyRuns } = textOf(elements);
    const body = lines.map(([, line]) => searchWords(line).join(' ')).join('\n');
    const title = searchWords(p.name).join(' ');
    const details = this.detailsOf(presentationId)
      .map(([, value]) => searchWords(value).join(' '))
      .join('\n');
    const existing = this.stmt(`SELECT id FROM ${t.docs} WHERE presentation_id = ?`).get(presentationId) as
      { id: number } | undefined;
    let row: number;
    if (existing) {
      row = existing.id;
      this.stmt(`DELETE FROM ${t.fts} WHERE rowid = ?`).run(row);
      this.stmt(`UPDATE ${t.docs} SET lines = ?, legacy_runs = ? WHERE id = ?`).run(
        JSON.stringify(lines),
        legacyRuns,
        row,
      );
    } else {
      row = Number(
        this.stmt(`INSERT INTO ${t.docs} (presentation_id, lines, legacy_runs) VALUES (?, ?, ?)`).run(
          presentationId,
          JSON.stringify(lines),
          legacyRuns,
        ).lastInsertRowid,
      );
    }
    // A removed presentation keeps its lines (Undo brings it back) but is not searched.
    if (p.deleted_at === null)
      this.stmt(`INSERT INTO ${t.fts} (rowid, title, body, details) VALUES (?, ?, ?, ?)`).run(
        row,
        title,
        body,
        details,
      );
  }

  /** A kirtan's details search reads (none for other presentations). */
  private detailsOf(presentationId: string): [KirtanField, string][] {
    const k = this.stmt('SELECT category, kavi, raag, occasions FROM kirtans WHERE presentation_id = ?').get(
      presentationId,
    ) as { category: string | null; kavi: string | null; raag: string | null; occasions: string } | undefined;
    if (!k) return [];
    const out: [KirtanField, string][] = [];
    if (k.kavi) out.push(['kavi', k.kavi]);
    if (k.raag) out.push(['raag', k.raag]);
    if (k.category) out.push(['category', k.category]);
    for (const o of occasionsFrom(k.occasions)) out.push(['occasion', o]);
    return out;
  }

  /** A presentation was removed: it is no longer found (restoring it indexes it again). */
  drop(presentationId: string): void {
    this.stmt(
      'DELETE FROM search_fts WHERE rowid = (SELECT id FROM search_docs WHERE presentation_id = ?)',
    ).run(presentationId);
  }

  /** Whether the index was built by this version. */
  private current(): boolean {
    const row = this.db.prepare('SELECT value FROM app_meta WHERE key = ?').get(VERSION_KEY) as
      { value: string } | undefined;
    return row?.value === String(SEARCH_VERSION);
  }

  /** Rebuild the whole index, at once, when it was built by another version (or never). Returns whether it did. */
  rebuildIfStale(): boolean {
    if (this.current()) return false;
    this.rebuild();
    return true;
  }

  /**
   * As Drashti starts (R02): when the index was built by another version (or never), build it again without holding
   * up the start, in steps on the main thread's idle turns; search keeps the old index until the new one is whole.
   * Returns the rebuild (to stop as Drashti quits), or null when there is none to make: the index is current, or the
   * library has no presentations yet (a new one: its version is set at once, as before). A rebuild's tables left by
   * a crash are dropped first, whatever the version.
   */
  rebuildSoonIfStale(options: RebuildOptions = {}): Rebuild | null {
    building.get(this.db)?.stop();
    dropBuild(this.db);
    if (this.current()) return null;
    if (!this.db.prepare('SELECT EXISTS (SELECT 1 FROM presentations)').pluck().get()) {
      this.rebuild();
      return null;
    }
    const rebuild = new BackgroundRebuild(
      this.db,
      (id) => {
        this.indexInto(NEXT, id);
      },
      (sql) => this.stmt(sql),
      options,
    );
    return rebuild.begin() ? rebuild : null;
  }

  /** Build the whole index again, at once (a rebuild under way stops first). */
  rebuild(): void {
    building.get(this.db)?.stop();
    dropBuild(this.db);
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM search_docs').run();
      this.db.prepare('DELETE FROM search_fts').run();
      const ids = this.db.prepare('SELECT id FROM presentations').pluck().all() as string[];
      for (const id of ids) this.update(id);
      setVersion(this.db);
    })();
  }

  /** Presentations whose title or text has every word typed, best first. */
  search(input: string, limit = SEARCH_LIMIT): SearchResult {
    const legacyCount = (
      this.stmt(
        `SELECT COUNT(*) AS n FROM search_docs d INDEXED BY search_docs_legacy
           JOIN presentations p ON p.id = d.presentation_id
          WHERE d.legacy_runs > 0 AND p.deleted_at IS NULL`,
      ).get() as { n: number }
    ).n;
    const query = ftsQuery(input);
    if (!query) return { query: input, hits: [], more: false, legacyCount };
    // Every match is ranked, so the index alone does it (removed presentations are not in it)...
    const ranked = this.stmt(
      `SELECT rowid FROM search_fts WHERE search_fts MATCH ?
        ORDER BY bm25(search_fts, 10.0, 1.0, 4.0), rowid LIMIT ?`,
    )
      .pluck()
      .all(query, limit + 1) as number[];
    // ...then the names and lines of those shown, to say where each matched.
    const docOf = this.stmt(
      `SELECT p.id, p.name, l.name AS library_name, d.lines
         FROM search_docs d
         JOIN presentations p ON p.id = d.presentation_id AND p.deleted_at IS NULL
         JOIN libraries l ON l.id = p.library_id
        WHERE d.id = ?`,
    );
    const rows = ranked
      .slice(0, limit)
      .map(
        (doc) =>
          docOf.get(doc) as { id: string; name: string; library_name: string; lines: string } | undefined,
      )
      .filter((r) => r !== undefined);
    const words = searchWords(input);
    const hits = rows.map((r): SearchHit => {
      const base = { presentationId: r.id, name: r.name, libraryName: r.library_name };
      if (matchesAll(words, searchWords(r.name))) return { ...base, match: { kind: 'title' } };
      // A kirtan's kavi or raag (or category, or an occasion) with every word typed.
      const detail = this.detailsOf(r.id).find(([, value]) => matchesAll(words, searchWords(value)));
      if (detail) return { ...base, match: { kind: 'detail', field: detail[0], value: detail[1] } };
      const lines = JSON.parse(r.lines) as [string, string][];
      const found =
        lines.find(([, line]) => matchesAll(words, searchWords(line))) ??
        lines.find(([, line]) => matchesAll(words.slice(0, 1), searchWords(line)));
      return found
        ? { ...base, match: { kind: 'text', line: found[1], slideId: found[0] } }
        : { ...base, match: { kind: 'title' } };
    });
    return { query: input, hits, more: ranked.length > limit, legacyCount };
  }

  /** Presentations with text search cannot read yet, by name. */
  legacyPresentations(): { id: string; name: string }[] {
    return this.db
      .prepare(
        `SELECT p.id, p.name FROM search_docs d INDEXED BY search_docs_legacy
           JOIN presentations p ON p.id = d.presentation_id
          WHERE d.legacy_runs > 0 AND p.deleted_at IS NULL ORDER BY p.name COLLATE NOCASE`,
      )
      .all() as { id: string; name: string }[];
  }
}
