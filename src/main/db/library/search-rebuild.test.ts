import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TextElement } from '../../../shared/slides/model';
import { searchWords } from '../../../shared/library/search';
import { placeholderUses } from '../../library/placeholders';
import { beginImmediately, type Db, LIBRARY_BUSY_TIMEOUT_MS, openDatabase } from '../base/database';
import { RETRY_MS } from '../base/later-writes';
import { PresentationRepo } from './presentations';
import { type RebuildReport, SEARCH_VERSION, SearchIndex } from './search';
import { fillLibrary } from '../testing/big-library';

/*
 * A stale index is built again as Drashti starts (R02): at 5,000 presentations that was 314 ms on the main thread
 * before anything else in the start ran (reports/n-perf-main.md). Now it is built beside the live index in steps,
 * and swapped in whole; search reads the old index, kept current, until then. Placeholder text only, written here.
 */

let db: Db;
let repo: PresentationRepo;
let index: SearchIndex;
let lib: string;
let dir: string | null = null;
const others: Db[] = [];

const text = (value: string): TextElement => ({
  id: 'x',
  kind: 'text',
  frame: { x: 0, y: 0, width: 100, height: 100 },
  text: value,
  lang: null,
  style: {
    fontFamily: null,
    fontSize: 60,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: false,
  },
});

const presentation = (name: string, line: string) => ({
  libraryId: lib,
  name,
  groups: [{ name: 'Verse', slides: [{ elements: [text(line)] }] }],
});

function add(name: string, line: string): string {
  return repo.insert(presentation(name, line));
}

/** Change a presentation's words, as the editor does (through `r`'s connection). */
function edit(r: PresentationRepo, id: string, words: string): void {
  const rows = r.content(id);
  if (!rows) throw new Error(`no presentation ${id}`);
  r.setContent({
    ...rows,
    elements: rows.elements.map((e) => ({
      ...e,
      props: JSON.stringify({ ...(JSON.parse(e.props) as object), text: words }),
    })),
  });
}

const names = (q: string) =>
  index
    .search(q)
    .hits.map((h) => h.name)
    .sort();
const version = () => db.prepare("SELECT value FROM app_meta WHERE key = 'search.version'").pluck().get();

/** Say the index was built by version `v` (a new library has none until its first build). */
function setVersion(v: string): void {
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('search.version', ?) ON CONFLICT (key) DO UPDATE SET value = ?",
  ).run(v, v);
}

/**
 * An index left by another version: every presentation is found by the word "oldword" only (as if folded another
 * way), none by its own words, and the version says 4.
 */
function makeStale(): void {
  db.prepare('DELETE FROM search_fts').run();
  db.prepare(
    "INSERT INTO search_fts (rowid, title, body, details) SELECT id, ?, '', '' FROM search_docs",
  ).run(searchWords('oldword').join(' '));
  setVersion('4');
}

/** Steps given to `soon` (and retries given to `later`), run by hand. */
function stepper() {
  const queue: (() => void)[] = [];
  const retries: { run: () => void; ms: number }[] = [];
  const next = (): boolean => {
    const run = queue.shift();
    if (!run) return false;
    run();
    return true;
  };
  return {
    queue,
    retries,
    soon: (run: () => void) => {
      queue.push(run);
    },
    later: (run: () => void, ms: number) => {
      retries.push({ run, ms });
    },
    next,
    /** Every step to the end; how many ran. */
    all: (): number => {
      let n = 0;
      while (next()) n += 1;
      return n;
    },
  };
}

/** The index as search reads it, without its row ids (a rebuild numbers them afresh). */
const dump = () => ({
  docs: db
    .prepare('SELECT presentation_id, lines, legacy_runs FROM search_docs ORDER BY presentation_id')
    .all(),
  fts: db
    .prepare(
      `SELECT d.presentation_id, f.title, f.body, f.details
         FROM search_fts f JOIN search_docs d ON d.id = f.rowid ORDER BY d.presentation_id`,
    )
    .all(),
  ftsRows: db.prepare('SELECT COUNT(*) FROM search_fts').pluck().get(),
});

/** The whole schema, with names unquoted (SQLite quotes a renamed table's name, and fts5 its own tables'). */
const schemaOf = (d: Db) =>
  (
    d.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all() as {
      type: string;
      name: string;
      tbl_name: string;
      sql: string | null;
    }[]
  ).map((o) => ({ ...o, sql: o.sql?.replace(/["'](search_[a-z_]+)["']/g, '$1') ?? null }));

/** What a rebuild makes beside the live index (none when it is not building). */
const buildObjects = () =>
  db
    .prepare(
      `SELECT name FROM sqlite_master
        WHERE name GLOB 'search_*next*' OR name GLOB '*search_docs_next*' OR name GLOB 'search_*follow*'
        ORDER BY name`,
    )
    .pluck()
    .all();

/** A library in a file, as Drashti's is (the import worker opens a second connection to it). */
function useFile(): void {
  db.close();
  dir = mkdtempSync(join(tmpdir(), 'drashti-search-rebuild-'));
  reopen();
  lib = repo.ensureLibrary('Kirtans');
}

function reopen(): void {
  if (!dir) throw new Error('not in a file');
  db = openDatabase(join(dir, 'drashti.sqlite'));
  repo = new PresentationRepo(db);
  index = new SearchIndex(db);
}

/** A second connection, opened as the import worker opens its own (import/work/worker.ts), never waiting for a lock. */
function connect(): Db {
  if (!dir) throw new Error('not in a file');
  const other = new Database(join(dir, 'drashti.sqlite'));
  other.pragma('busy_timeout = 0');
  other.pragma('foreign_keys = ON');
  beginImmediately(other);
  others.push(other);
  return other;
}

const ALL = ['Placeholder Evening Song', 'Placeholder Morning Song', 'Placeholder Noon Song'];

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PresentationRepo(db);
  index = new SearchIndex(db);
  lib = repo.ensureLibrary('Kirtans');
  add('Placeholder Morning Song', 'Placeholder sample line one');
  add('Placeholder Noon Song', 'Placeholder sample line two');
  add('Placeholder Evening Song', 'Placeholder sample line three');
});

afterEach(() => {
  for (const other of others.splice(0)) other.close();
  if (db.open) db.close();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = null;
});

describe('a stale search index as Drashti starts', () => {
  it('does not hold up the start: the old index is searched until the new one is whole', () => {
    makeStale();
    const steps = stepper();
    const rebuild = index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    expect(rebuild).not.toBeNull();
    // Returned at once: the version is still the old one, the old index answers, and the work waits in a step.
    expect(version()).toBe('4');
    expect(names('oldword')).toEqual(ALL);
    expect(names('morning')).toEqual([]);
    expect(steps.queue).toHaveLength(1);
    steps.all();
    expect(version()).toBe(String(SEARCH_VERSION));
    expect(names('oldword')).toEqual([]);
    expect(names('morning')).toEqual(['Placeholder Morning Song']);
    expect(names('placeholder')).toEqual(ALL);
  });

  it('never shows a half-built index: after each step search answers as the old index or the new, once', () => {
    for (let i = 0; i < 7; i++)
      add(`Placeholder Extra Song ${String(i)}`, `Placeholder extra line ${String(i)}`);
    const all = names('placeholder');
    expect(all).toHaveLength(10);
    makeStale();
    const steps = stepper();
    index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    const seen: string[] = [];
    while (steps.next()) {
      const old = names('oldword');
      const now = names('placeholder');
      if (old.length === 10 && now.length === 0 && version() === '4') seen.push('old');
      else if (old.length === 0 && now.length === 10 && version() === String(SEARCH_VERSION))
        seen.push('new');
      else throw new Error(`step ${String(seen.length + 1)}: ${JSON.stringify({ old, now, v: version() })}`);
    }
    // One presentation a step (a budget of 0), then the end of the scan, then the swap: old until the last.
    expect(seen.length).toBeGreaterThanOrEqual(11);
    expect(seen.slice(0, -1).every((s) => s === 'old')).toBe(true);
    expect(seen.at(-1)).toBe('new');
    expect(names('placeholder')).toEqual(all);
  });

  it("catches every write made while it builds, Drashti's own and the import worker's", () => {
    useFile();
    add('Placeholder Morning Song', 'Placeholder sample line one');
    for (let i = 0; i < 9; i++)
      add(`Placeholder Extra Song ${String(i)}`, `Placeholder extra line ${String(i)}`);
    const ids = db.prepare('SELECT id FROM presentations ORDER BY id').pluck().all() as string[];
    const at = (i: number) => ids[i] ?? '';
    makeStale();
    const theirs = new PresentationRepo(connect());
    const steps = stepper();
    const rebuild = index.rebuildSoonIfStale({ soon: steps.soon, later: steps.later, budgetMs: 0 });
    for (let i = 0; i < 5; i++) steps.next();
    expect(rebuild?.state).toBe('scanning');
    // As it reads (some of these it has read, some not yet):
    add('Placeholder Added Early', 'Placeholder fresh words');
    theirs.insert(presentation('Placeholder Imported Early', 'Placeholder fresh words'));
    edit(repo, at(0), 'Placeholder edited words first');
    edit(theirs, at(9), 'Placeholder edited words last');
    repo.remove([at(1), at(2), at(8)]);
    expect(repo.purgeRemoved('9999-12-31')).toBe(3);
    theirs.remove([at(3)]);
    repo.remove([at(4)]);
    while (rebuild?.state === 'scanning') steps.next();
    expect(rebuild?.state).toBe('catching up');
    // As it catches up:
    add('Placeholder Added Late', 'Placeholder fresh words');
    theirs.insert(presentation('Placeholder Imported Late', 'Placeholder fresh words'));
    theirs.restore([at(4)]);
    repo.restore([at(3)]);
    edit(theirs, at(5), 'Placeholder edited words third');
    repo.remove([at(6)]);
    steps.all();
    expect(rebuild?.state).toBe('done');
    expect(steps.retries).toEqual([]);

    expect(names('early')).toEqual(['Placeholder Added Early', 'Placeholder Imported Early']);
    expect(names('late')).toEqual(['Placeholder Added Late', 'Placeholder Imported Late']);
    expect(index.search('edited').hits.map((h) => h.presentationId)).toEqual(
      expect.arrayContaining([at(0), at(9), at(5)]),
    );
    expect(index.search('edited').hits).toHaveLength(3);
    const found = new Set(index.search('placeholder', 100).hits.map((h) => h.presentationId));
    for (const gone of [at(1), at(2), at(8), at(6)]) expect(found.has(gone)).toBe(false);
    for (const back of [at(3), at(4)]) expect(found.has(back)).toBe(true);
    // Exactly what building it at once from the library as it is now makes.
    const built = dump();
    index.rebuild();
    expect(dump()).toEqual(built);
    // And the import worker's connection writes the new index from here on.
    theirs.insert(presentation('Placeholder Imported After', 'Placeholder fresh words'));
    expect(names('after')).toEqual(['Placeholder Imported After']);
  });

  it('puts in an index with the migrated schema, its trigger working, and no presentation counted as used', () => {
    const fresh = openDatabase(':memory:');
    others.push(fresh);
    expect(schemaOf(db)).toEqual(schemaOf(fresh));
    const uses = placeholderUses(db);
    makeStale();
    const steps = stepper();
    index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    steps.next();
    expect(buildObjects()).not.toEqual([]);
    expect(placeholderUses(db)).toEqual(uses);
    steps.all();
    expect(buildObjects()).toEqual([]);
    expect(schemaOf(db)).toEqual(schemaOf(fresh));
    expect(placeholderUses(db)).toEqual(uses);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    db.prepare("INSERT INTO search_fts (search_fts) VALUES ('integrity-check')").run();
    // search_docs_gone works on the new tables: a presentation deleted for good leaves nothing in the index.
    expect(db.prepare('SELECT COUNT(*) FROM search_fts').pluck().get()).toBe(3);
    const [first] = index.search('morning').hits;
    db.prepare('DELETE FROM presentations WHERE id = ?').run(first?.presentationId);
    expect(db.prepare('SELECT COUNT(*) FROM search_fts').pluck().get()).toBe(2);
    expect(db.prepare('SELECT COUNT(*) FROM search_docs').pluck().get()).toBe(2);
  });

  it('stops as Drashti quits: what it built goes, the old index and its version stay, the next start builds again', () => {
    makeStale();
    const steps = stepper();
    const rebuild = index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    steps.next();
    steps.next();
    rebuild?.stop();
    expect(rebuild?.state).toBe('stopped');
    expect(steps.all()).toBe(1);
    expect(buildObjects()).toEqual([]);
    expect(version()).toBe('4');
    expect(names('oldword')).toEqual(ALL);
    add('Placeholder Added Song', 'Placeholder fresh words');
    expect(names('fresh')).toEqual(['Placeholder Added Song']);
    const again = stepper();
    expect(index.rebuildSoonIfStale({ soon: again.soon, budgetMs: 0 })).not.toBeNull();
    again.all();
    expect(version()).toBe(String(SEARCH_VERSION));
    expect(names('placeholder')).toEqual([...ALL, 'Placeholder Added Song'].sort());
  });

  it("drops a crash's leftovers at the next start, whatever the version, and writes go on meanwhile", () => {
    useFile();
    for (const name of ALL) add(name, 'Placeholder sample line');
    makeStale();
    const crash = () => {
      const steps = stepper();
      index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 });
      steps.next();
      // Drashti ends here, nothing stopped.
      db.close();
      reopen();
      expect(buildObjects()).not.toEqual([]);
    };
    crash();
    add('Placeholder Added Song', 'Placeholder fresh words');
    expect(names('fresh')).toEqual(['Placeholder Added Song']);
    const steps = stepper();
    expect(index.rebuildSoonIfStale({ soon: steps.soon, budgetMs: 0 })).not.toBeNull();
    steps.all();
    expect(buildObjects()).toEqual([]);
    expect(names('placeholder')).toEqual([...ALL, 'Placeholder Added Song'].sort());
    // Left by a build, with the version already current (a backup copied mid-build, say): dropped all the same.
    makeStale();
    crash();
    setVersion(String(SEARCH_VERSION));
    expect(index.rebuildSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(buildObjects()).toEqual([]);
    expect(steps.queue).toEqual([]);
  });

  it('schedules nothing for a current index', () => {
    setVersion(String(SEARCH_VERSION));
    const before = schemaOf(db);
    const steps = stepper();
    expect(index.rebuildSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(steps.queue).toEqual([]);
    expect(schemaOf(db)).toEqual(before);
  });

  it('sets a new library current at once: with no presentations there is nothing to build', () => {
    db.prepare('DELETE FROM presentations').run();
    db.prepare("DELETE FROM app_meta WHERE key = 'search.version'").run();
    const before = schemaOf(db);
    const steps = stepper();
    expect(index.rebuildSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(steps.queue).toEqual([]);
    expect(version()).toBe(String(SEARCH_VERSION));
    expect(schemaOf(db)).toEqual(before);
    add('Placeholder Added Song', 'Placeholder fresh words');
    expect(names('fresh')).toEqual(['Placeholder Added Song']);
  });

  it("never waits for the import's write lock: a step finds it taken, returns, and runs again later", () => {
    useFile();
    for (const name of ALL) add(name, 'Placeholder sample line');
    makeStale();
    const importer = connect();
    const steps = stepper();
    const rebuild = index.rebuildSoonIfStale({ soon: steps.soon, later: steps.later, budgetMs: 0 });
    steps.next();
    importer.exec('BEGIN IMMEDIATE');
    const start = performance.now();
    steps.next();
    // At once, not after the library's busy timeout (5 s); tried again RETRY_MS later.
    expect(performance.now() - start).toBeLessThan(LIBRARY_BUSY_TIMEOUT_MS / 5);
    expect(steps.queue).toEqual([]);
    expect(steps.retries.map((r) => r.ms)).toEqual([RETRY_MS]);
    expect(db.pragma('busy_timeout', { simple: true })).toBe(LIBRARY_BUSY_TIMEOUT_MS);
    importer.exec('COMMIT');
    steps.retries.shift()?.run();
    steps.all();
    expect(rebuild?.state).toBe('done');
    expect(names('placeholder')).toEqual(ALL);
  });

  it('a step that fails leaves the old index searched, nothing of its own, and the version stale', () => {
    makeStale();
    const failed: unknown[] = [];
    const steps = stepper();
    const rebuild = index.rebuildSoonIfStale({
      soon: steps.soon,
      budgetMs: 0,
      failed: (error) => {
        failed.push(error);
      },
    });
    steps.next();
    // Something breaks the build under it.
    db.exec('DROP TABLE search_fts_next');
    steps.all();
    expect(failed).toHaveLength(1);
    expect(rebuild?.state).toBe('stopped');
    expect(buildObjects()).toEqual([]);
    expect(version()).toBe('4');
    expect(names('oldword')).toEqual(ALL);
    add('Placeholder Added Song', 'Placeholder fresh words');
    expect(names('fresh')).toEqual(['Placeholder Added Song']);
  });

  it('at 5,000 presentations, returns at once and builds in short steps', async () => {
    useFile();
    fillLibrary(db, 5000);
    setVersion('4');
    let returnedMs = 0;
    const report = await new Promise<RebuildReport>((resolve, reject) => {
      const start = performance.now();
      index.rebuildSoonIfStale({ done: resolve, failed: reject });
      returnedMs = performance.now() - start;
    });
    const built = dump();
    const start = performance.now();
    index.rebuild();
    const atOnceMs = performance.now() - start;
    console.log(
      `search rebuild at 5,000: the start returned in ${returnedMs.toFixed(1)} ms; ${String(report.steps)} steps, ` +
        `${report.workMs.toFixed(0)} ms of work, longest step ${report.longestStepMs.toFixed(1)} ms, ` +
        `swap ${report.swapMs.toFixed(1)} ms, over ${report.elapsedMs.toFixed(0)} ms ` +
        `(all at once: ${atOnceMs.toFixed(0)} ms)`,
    );
    expect(report.read).toBe(5000);
    expect(report.steps).toBeGreaterThan(1);
    expect(dump()).toEqual(built);
  }, 180_000);
});
