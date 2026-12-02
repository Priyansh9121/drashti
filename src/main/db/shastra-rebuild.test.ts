import { beforeEach, describe, expect, it } from 'vitest';
import { foldText } from '../../shared/search';
import type { ShastraFile } from '../../shared/shastra';
import { readShastraFile } from '../../shared/shastra';
import { type Db, openDatabase } from './database';
import { SHASTRA_SEARCH_VERSION, ShastraRepo } from './shastra';

/*
 * The books' search index folded again as Drashti starts (R02's follow-up): about 100 ms for a Vachanamrut-sized
 * book, 220 ms for a big mandir's books, on the main thread before the start went on (reports/n-a27-shastra.md).
 * Placeholder words only, written here.
 */

let db: Db;
let repo: ShastraRepo;

const book = (abbreviation: string, name: string, verses: number[]): ShastraFile => ({
  format: 'drashti-shastra',
  version: 1,
  name,
  abbreviation,
  items: verses.map((n) => ({ number: n, text: { en: `Placeholder meaning ${String(n)}.` } })),
});

function load(file: ShastraFile): string {
  const read = readShastraFile(file);
  if (!read.ok) throw new Error(read.message);
  return repo.load(read.text, { path: null, hash: null }, 'plain').textId;
}

const found = (q: string) =>
  repo
    .search(q)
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

/** Steps given to `soon`, run by hand. */
function stepper() {
  const queue: (() => void)[] = [];
  const next = (): boolean => {
    const run = queue.shift();
    if (!run) return false;
    run();
    return true;
  };
  return {
    queue,
    soon: (run: () => void) => {
      queue.push(run);
    },
    next,
    all: (): number => {
      let n = 0;
      while (next()) n += 1;
      return n;
    },
  };
}

const ALL = ['Placeholder Granth 1', 'Placeholder Granth 2', 'Placeholder Granth 3'];

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new ShastraRepo(db);
  load(book('PG', 'Placeholder Granth', [1, 2, 3]));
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
});
