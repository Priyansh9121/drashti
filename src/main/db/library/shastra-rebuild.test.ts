import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { foldText } from '../../../shared/library/search';
import type { ShastraFile } from '../../../shared/library/shastra';
import { readShastraFile } from '../../../shared/library/shastra';
import type { RebuildReport } from './background-rebuild';
import { beginImmediately, type Db, LIBRARY_BUSY_TIMEOUT_MS, openDatabase } from '../base/database';
import { RETRY_MS } from '../base/later-writes';
import { SHASTRA_SEARCH_VERSION, ShastraRepo } from './shastra';

/*
 * The books' search index folded again as Drashti starts (R02's follow-up): about 100 ms for a Vachanamrut-sized
 * book, 220 ms for a big mandir's books, on the main thread before the start went on (reports/n-a27-shastra.md). Now
 * it is built beside the live index in steps (background-rebuild.ts) and swapped in whole; books' search reads the
 * old index, kept current, until then. Placeholder words only, written here.
 */

let db: Db;
let repo: ShastraRepo;
let dir: string | null = null;
const others: Db[] = [];

const book = (
  abbreviation: string,
  name: string,
  verses: number[],
  words = 'Placeholder meaning',
): ShastraFile => ({
  format: 'drashti-shastra',
  version: 1,
  name,
  abbreviation,
  items: verses.map((n) => ({ number: n, text: { en: `${words} ${String(n)}.` } })),
});

const parts = (labels: string[], words = 'Placeholder talk'): ShastraFile => ({
  format: 'drashti-shastra',
  version: 1,
  name: 'Placeholder Vachan',
  abbreviation: 'PV',
  sections: labels.map((label, s) => ({
    label,
    items: [1, 2].map((n) => ({
      number: n,
      text: { gu: `નમૂના ${String(s)}`, en: `${words} ${String(n)}.` },
    })),
  })),
});

function load(file: ShastraFile, into = repo): string {
  const read = readShastraFile(file);
  if (!read.ok) throw new Error(read.message);
  return into.load(read.text, { path: null, hash: null }, 'plain').textId;
}

const found = (q: string) =>
  repo
    .search(q, 100)
    .map((h) => h.reference)
    .sort();
const version = () =>
  db.prepare("SELECT value FROM app_meta WHERE key = 'shastra.search.version'").pluck().get();

function setVersion(v: string): void {
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('shastra.search.version', ?) ON CONFLICT (key) DO UPDATE SET value = ?",
  ).run(v, v);
}

/** An index folded another way: every item found by the word "oldword" only, none by its own words; version 1. */
function makeStale(): void {
  db.prepare('DELETE FROM shastra_fts').run();
  db.prepare("INSERT INTO shastra_fts (rowid, reference, body) SELECT rowid, '', ? FROM shastra_items").run(
    foldText('oldword'),
  );
  setVersion('1');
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
    all: (): number => {
      let n = 0;
      while (next()) n += 1;
      return n;
    },
  };
}

/** The index as search reads it: each entry by its item's row, and any entry whose item is gone. */
const dump = () => ({
  rows: db.prepare('SELECT rowid, reference, body FROM shastra_fts ORDER BY rowid').all(),
  orphans: db
    .prepare('SELECT COUNT(*) FROM shastra_fts WHERE rowid NOT IN (SELECT rowid FROM shastra_items)')
    .pluck()
    .get(),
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
  ).map((o) => ({ ...o, sql: o.sql?.replace(/["'](shastra_[a-z_]+)["']/g, '$1') ?? null }));

/** What a rebuild makes beside the live index (none when it is not building). */
const buildObjects = () =>
  db
    .prepare(
      "SELECT name FROM sqlite_master WHERE name GLOB 'shastra_*next*' OR name GLOB 'shastra_*follow*' ORDER BY name",
    )
    .pluck()
    .all();

function useFile(): void {
  db.close();
  dir = mkdtempSync(join(tmpdir(), 'drashti-shastra-rebuild-'));
  reopen();
}

function reopen(): void {
  if (!dir) throw new Error('not in a file');
  db = openDatabase(join(dir, 'drashti.sqlite'));
  repo = new ShastraRepo(db);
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

const ALL = ['Placeholder Granth 1', 'Placeholder Granth 2', 'Placeholder Granth 3'];

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new ShastraRepo(db);
  load(book('PG', 'Placeholder Granth', [1, 2, 3]));
});

afterEach(() => {
  for (const other of others.splice(0)) other.close();
  if (db.open) db.close();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = null;
});

describe("the books' search index as Drashti starts", () => {
  it('does not hold up the start: the old index is searched until the new one is whole', () => {
    makeStale();
    const steps = stepper();
    const rebuild = repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    expect(rebuild).not.toBeNull();
    // Returned at once: the version is still the old one, the old index answers, and the work waits in a step.
    expect(version()).toBe('1');
    expect(found('oldword')).toEqual(ALL);
    expect(found('meaning')).toEqual([]);
    expect(steps.queue).toHaveLength(1);
    steps.all();
    expect(version()).toBe(String(SHASTRA_SEARCH_VERSION));
    expect(found('oldword')).toEqual([]);
    expect(found('meaning')).toEqual(ALL);
  });

  it('never shows a half-built index: after each step search answers as the old index or the new, once', () => {
    load(book('PG', 'Placeholder Granth', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    makeStale();
    const steps = stepper();
    repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    const seen: string[] = [];
    while (steps.next()) {
      const old = found('oldword');
      const now = found('meaning');
      if (old.length === 10 && now.length === 0 && version() === '1') seen.push('old');
      else if (old.length === 0 && now.length === 10 && version() === String(SHASTRA_SEARCH_VERSION))
        seen.push('new');
      else throw new Error(`step ${String(seen.length + 1)}: ${JSON.stringify({ old, now, v: version() })}`);
    }
    expect(seen.length).toBeGreaterThanOrEqual(11);
    expect(seen.slice(0, -1).every((s) => s === 'old')).toBe(true);
    expect(seen.at(-1)).toBe('new');
  });

  it("catches every load and removal made while it builds, Drashti's own and the import worker's", () => {
    useFile();
    load(book('PG', 'Placeholder Granth', [1, 2, 3, 4, 5, 6]));
    load(parts(['Placeholder Pratham', 'Placeholder Madhya']));
    const gone = load(book('PX', 'Placeholder Extra', [1, 2]));
    makeStale();
    const theirs = new ShastraRepo(connect());
    const steps = stepper();
    const rebuild = repo.reindexSoonIfStale({ soon: steps.soon, later: steps.later, budgetMs: 0 });
    for (let i = 0; i < 4; i++) steps.next();
    expect(rebuild?.state).toBe('scanning');
    // As it reads: a book loaded again with fewer items and new words, a new one, one removed (the worker's).
    load(book('PG', 'Placeholder Granth', [1, 2, 3, 4], 'Placeholder fresh'));
    load(book('PN', 'Placeholder New', [1, 2]), theirs);
    theirs.remove(gone);
    while (rebuild?.state === 'scanning') steps.next();
    expect(rebuild?.state).toBe('catching up');
    // As it catches up: a section renamed (every reference under it changes), and another book from the worker.
    load(parts(['Placeholder Pratham', 'Placeholder Antya']));
    load(book('PL', 'Placeholder Late', [1]), theirs);
    steps.all();
    expect(rebuild?.state).toBe('done');
    expect(steps.retries).toEqual([]);

    expect(found('fresh')).toEqual([
      'Placeholder Granth 1',
      'Placeholder Granth 2',
      'Placeholder Granth 3',
      'Placeholder Granth 4',
    ]);
    expect(found('Placeholder Granth 5')).toEqual([]);
    expect(found('Placeholder New')).toEqual(['Placeholder New 1', 'Placeholder New 2']);
    expect(found('Placeholder Late')).toEqual(['Placeholder Late 1']);
    expect(found('Placeholder Extra')).toEqual([]);
    expect(found('Antya')).toEqual([
      'Placeholder Vachan Placeholder Antya 1',
      'Placeholder Vachan Placeholder Antya 2',
    ]);
    expect(found('Madhya')).toEqual([]);
    // Exactly what folding it at once from the books as they are now makes, with no entry for an item that went.
    const built = dump();
    expect(built.orphans).toBe(0);
    setVersion('1');
    expect(repo.reindexIfStale()).toBe(true);
    expect(dump()).toEqual(built);
    // And the worker's connection writes the new index from here on.
    load(book('PA', 'Placeholder After', [1]), theirs);
    expect(found('Placeholder After')).toEqual(['Placeholder After 1']);
  });

  it('puts in an index with the migrated schema', () => {
    const fresh = openDatabase(':memory:');
    others.push(fresh);
    expect(schemaOf(db)).toEqual(schemaOf(fresh));
    makeStale();
    const steps = stepper();
    repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    steps.next();
    expect(buildObjects()).not.toEqual([]);
    steps.all();
    expect(buildObjects()).toEqual([]);
    expect(schemaOf(db)).toEqual(schemaOf(fresh));
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    db.prepare("INSERT INTO shastra_fts (shastra_fts) VALUES ('integrity-check')").run();
  });

  it('stops as Drashti quits: what it built goes, the old index and its version stay, the next start folds again', () => {
    makeStale();
    const steps = stepper();
    const rebuild = repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 });
    steps.next();
    rebuild?.stop();
    expect(rebuild?.state).toBe('stopped');
    expect(steps.all()).toBe(1);
    expect(buildObjects()).toEqual([]);
    expect(version()).toBe('1');
    expect(found('oldword')).toEqual(ALL);
    const again = stepper();
    expect(repo.reindexSoonIfStale({ soon: again.soon, budgetMs: 0 })).not.toBeNull();
    again.all();
    expect(found('meaning')).toEqual(ALL);
  });

  it("drops a crash's leftovers at the next start, whatever the version, and loads go on meanwhile", () => {
    useFile();
    load(book('PG', 'Placeholder Granth', [1, 2, 3]));
    makeStale();
    const crash = () => {
      const steps = stepper();
      repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 });
      steps.next();
      // Drashti ends here, nothing stopped.
      db.close();
      reopen();
      expect(buildObjects()).not.toEqual([]);
    };
    crash();
    load(book('PN', 'Placeholder New', [1]));
    expect(found('Placeholder New')).toEqual(['Placeholder New 1']);
    const steps = stepper();
    expect(repo.reindexSoonIfStale({ soon: steps.soon, budgetMs: 0 })).not.toBeNull();
    steps.all();
    expect(buildObjects()).toEqual([]);
    expect(found('meaning')).toEqual([...ALL, 'Placeholder New 1'].sort());
    makeStale();
    crash();
    setVersion(String(SHASTRA_SEARCH_VERSION));
    expect(repo.reindexSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(buildObjects()).toEqual([]);
    expect(steps.queue).toEqual([]);
  });

  it('schedules nothing for a current index', () => {
    setVersion(String(SHASTRA_SEARCH_VERSION));
    const before = schemaOf(db);
    const steps = stepper();
    expect(repo.reindexSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(steps.queue).toEqual([]);
    expect(schemaOf(db)).toEqual(before);
  });

  it('sets a library with no books current at once', () => {
    db.prepare('DELETE FROM shastra_texts').run();
    db.prepare("DELETE FROM app_meta WHERE key = 'shastra.search.version'").run();
    const before = schemaOf(db);
    const steps = stepper();
    expect(repo.reindexSoonIfStale({ soon: steps.soon })).toBeNull();
    expect(steps.queue).toEqual([]);
    expect(version()).toBe(String(SHASTRA_SEARCH_VERSION));
    expect(schemaOf(db)).toEqual(before);
  });

  it("never waits for the import's write lock: a step finds it taken, returns, and runs again later", () => {
    useFile();
    load(book('PG', 'Placeholder Granth', [1, 2, 3]));
    makeStale();
    const importer = connect();
    const steps = stepper();
    const rebuild = repo.reindexSoonIfStale({ soon: steps.soon, later: steps.later, budgetMs: 0 });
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
    expect(found('meaning')).toEqual(ALL);
  });

  it('a step that fails leaves the old index searched, nothing of its own, and the version stale', () => {
    makeStale();
    const failed: unknown[] = [];
    const steps = stepper();
    const rebuild = repo.reindexSoonIfStale({
      soon: steps.soon,
      budgetMs: 0,
      failed: (error) => {
        failed.push(error);
      },
    });
    steps.next();
    // Something breaks the build under it.
    db.exec('DROP TABLE shastra_fts_next');
    steps.all();
    expect(failed).toHaveLength(1);
    expect(rebuild?.state).toBe('stopped');
    expect(buildObjects()).toEqual([]);
    expect(version()).toBe('1');
    expect(found('oldword')).toEqual(ALL);
    load(book('PN', 'Placeholder New', [1]));
    expect(found('Placeholder New')).toEqual(['Placeholder New 1']);
  });

  it('for a big mandir’s books, returns at once and folds in short steps', async () => {
    useFile();
    for (const file of bigMandir()) load(file);
    setVersion('1');
    let returnedMs = 0;
    const report = await new Promise<RebuildReport>((resolve, reject) => {
      const start = performance.now();
      repo.reindexSoonIfStale({ done: resolve, failed: reject });
      returnedMs = performance.now() - start;
    });
    const built = dump();
    setVersion('1');
    const start = performance.now();
    repo.reindexIfStale();
    const atOnceMs = performance.now() - start;
    console.log(
      `books' reindex at 3,300 items: the start returned in ${returnedMs.toFixed(1)} ms; ${String(report.steps)} steps, ` +
        `${report.workMs.toFixed(0)} ms of work, longest step ${report.longestStepMs.toFixed(1)} ms, ` +
        `swap ${report.swapMs.toFixed(1)} ms, over ${report.elapsedMs.toFixed(0)} ms ` +
        `(all at once: ${atOnceMs.toFixed(0)} ms)`,
    );
    expect(report.read).toBe(3300);
    expect(report.steps).toBeGreaterThan(1);
    expect(dump()).toEqual(built);
  }, 180_000);
});

/*
 * A big mandir's books at the real books' sizes, in placeholder words: a Vachanamrut-sized book (273 long talks in 10
 * sections, Gujarati about 6,000 characters and English 7,000 each), three shlok books (212, 315 and 700 shloks:
 * Sanskrit 130, Gujarati 200, English 250 each), and a book of 1,800 short talks (Gujarati 400, English 500).
 */
function bigMandir(): ShastraFile[] {
  const gu = ['નમૂના', 'પંક્તિ', 'વાત', 'સમજણ', 'ભક્તિ', 'મહિમા', 'સત્સંગ', 'શબ્દ', 'વચન', 'જ્ઞાન'];
  const sa = ['नमूना', 'श्लोकः', 'वचनम्', 'भक्तिः', 'ज्ञानम्', 'धर्मः', 'सत्सङ्गः', 'पदम्'];
  const en = ['placeholder', 'sample', 'words', 'talk', 'understanding', 'devotion', 'greatness', 'line'];
  const words = (list: readonly string[], chars: number, seed: number): string => {
    const lines: string[] = [];
    let line: string[] = [];
    let length = 0;
    for (let n = seed, total = 0; total < chars; n++) {
      const word = `${list[n % list.length] ?? ''}${n % 7 === 0 ? String(n % 97) : ''}`;
      line.push(word);
      length += word.length + 1;
      total += word.length + 1;
      if (length > 80) {
        lines.push(line.join(' '));
        line = [];
        length = 0;
      }
    }
    if (line.length > 0) lines.push(line.join(' '));
    return lines.join('\n');
  };
  const items = (count: number, from: number, text: (n: number) => Record<string, string>) =>
    Array.from({ length: count }, (_, i) => ({ number: from + i, text: text(from + i) }));
  const sectioned = (
    name: string,
    abbreviation: string,
    sizes: number[],
    text: (n: number) => Record<string, string>,
  ): ShastraFile => {
    let from = 1;
    return {
      format: 'drashti-shastra',
      version: 1,
      name,
      abbreviation,
      sections: sizes.map((size, s) => {
        const section = { label: `Placeholder Part ${String(s + 1)}`, items: items(size, from, text) };
        from += size;
        return section;
      }),
    };
  };
  const shlok = (n: number) => ({ sa: words(sa, 130, n), gu: words(gu, 200, n), en: words(en, 250, n) });
  const plain = (name: string, abbreviation: string, count: number): ShastraFile => ({
    format: 'drashti-shastra',
    version: 1,
    name,
    abbreviation,
    items: items(count, 1, shlok),
  });
  return [
    sectioned('Placeholder Vachan Book', 'PVB', [78, 18, 20, 7, 28, 4, 2, 4, 67, 45], (n) => ({
      gu: words(gu, 6000, n),
      en: words(en, 7000, n),
    })),
    plain('Placeholder Shlok One', 'PS1', 212),
    plain('Placeholder Shlok Two', 'PS2', 315),
    sectioned(
      'Placeholder Shlok Three',
      'PS3',
      [47, 72, 43, 42, 29, 47, 30, 28, 34, 42, 55, 20, 35, 27, 20, 24, 28, 77],
      shlok,
    ),
    sectioned('Placeholder Vat Book', 'PVT', [260, 250, 260, 270, 250, 250, 260], (n) => ({
      gu: words(gu, 400, n),
      en: words(en, 500, n),
    })),
  ];
}
