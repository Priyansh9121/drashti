import { occasionsFrom } from '../../../shared/library/kirtans';
import type { KirtanField, SearchHit, SearchResult } from '../../../shared/library/search';
import { ftsQuery, matchesAll, SEARCH_LIMIT, searchWords } from '../../../shared/library/search';
import type { TextRun } from '../../../shared/slides/model';
import type { Statement } from 'better-sqlite3';
import {
  type BuildNames,
  dropBuild,
  type Rebuild,
  type RebuildOptions,
  startRebuild,
  stopRebuild,
} from './background-rebuild';
import type { Db } from '../base/database';

/**
 * Bump to rebuild every library's index at the next start (when what is
 * indexed changes). 2: kirtan lines are only in the slides' words
 * (migration 11). 3: a kirtan's details (migration 13). 4: v and w, and
 * doubled vowels, fold together (Session 13, shared/library/search.ts). 5: x and
 * ksh, f and ph, ru and ri after a consonant (Session 14).
 */
export const SEARCH_VERSION = 5;
const VERSION_KEY = 'search.version';

export type { Rebuild, RebuildOptions, RebuildReport } from './background-rebuild';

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
const BUILD_NAMES: BuildNames = [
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

/** The library's search in a rebuild's plan: presentations by id; the noted ones. */
const REBUILD = 'search';
const NEXT_PAGE = 'SELECT id FROM presentations WHERE id > ? ORDER BY id';
const NOTED_PAGE = 'SELECT presentation_id FROM search_next_dirty';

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
    stopRebuild(this.db, REBUILD);
    dropBuild(this.db, BUILD_NAMES);
    if (this.current()) return null;
    if (!this.db.prepare('SELECT EXISTS (SELECT 1 FROM presentations)').pluck().get()) {
      this.rebuild();
      return null;
    }
    return startRebuild(
      this.db,
      {
        name: REBUILD,
        build: BUILD,
        made: BUILD_NAMES,
        first: '',
        page: NEXT_PAGE,
        noted: NOTED_PAGE,
        forget: 'DELETE FROM search_next_dirty WHERE presentation_id = ?',
        into: (id) => {
          this.indexInto(NEXT, String(id));
        },
        swap: () => {
          this.db.exec(SWAP);
          setVersion(this.db);
        },
      },
      options,
    );
  }

  /** Build the whole index again, at once (a rebuild under way stops first). */
  rebuild(): void {
    stopRebuild(this.db, REBUILD);
    dropBuild(this.db, BUILD_NAMES);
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
      `SELECT p.id, p.name, l.name AS library_name, d.lines, f.body
         FROM search_docs d
         JOIN search_fts f ON f.rowid = d.id
         JOIN presentations p ON p.id = d.presentation_id AND p.deleted_at IS NULL
         JOIN libraries l ON l.id = p.library_id
        WHERE d.id = ?`,
    );
    const rows = ranked
      .slice(0, limit)
      .map(
        (doc) =>
          docOf.get(doc) as
            { id: string; name: string; library_name: string; lines: string; body: string } | undefined,
      )
      .filter((r) => r !== undefined);
    const words = searchWords(input);
    const hits = rows.map((r): SearchHit => {
      const base = { presentationId: r.id, name: r.name, libraryName: r.library_name };
      if (matchesAll(words, searchWords(r.name))) return { ...base, match: { kind: 'title' } };
      // A kirtan's kavi or raag (or category, or an occasion) with every word typed.
      const detail = this.detailsOf(r.id).find(([, value]) => matchesAll(words, searchWords(value)));
      if (detail) return { ...base, match: { kind: 'detail', field: detail[0], value: detail[1] } };
      // The index's words are these lines', folded already, line by line (indexInto): folding a long presentation's
      // lines again for each hit held the main process up at every key (alpha.33).
      const folded = r.body.split('\n').map((line) => ` ${line}`);
      let at = folded.findIndex((line) => words.every((word) => line.includes(` ${word}`)));
      if (at < 0) at = folded.findIndex((line) => line.includes(` ${words[0] ?? ''}`));
      const found = (JSON.parse(r.lines) as [string, string][])[at];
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
