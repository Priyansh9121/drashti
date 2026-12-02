import { beforeEach, describe, expect, it } from 'vitest';
import type { TextElement } from '../../shared/model';
import { type Db, openDatabase } from './database';
import { PresentationRepo } from './presentations';
import { SEARCH_VERSION, SearchIndex } from './search';

/*
 * A stale index is built again as Drashti starts (R02): at 5,000 presentations that was 314 ms on the main thread
 * before anything else in the start ran (reports/n-perf-main.md). Placeholder text only, written here.
 */

let db: Db;
let repo: PresentationRepo;
let index: SearchIndex;
let lib: string;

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

function add(name: string, line: string): string {
  return repo.insert({
    libraryId: lib,
    name,
    groups: [{ name: 'Verse', slides: [{ elements: [text(line)] }] }],
  });
}

const names = (q: string) =>
  index
    .search(q)
    .hits.map((h) => h.name)
    .sort();
const version = () => db.prepare("SELECT value FROM app_meta WHERE key = 'search.version'").pluck().get();

/**
 * An index left by another version: every presentation is found by the word "oldword" only (as if folded another
 * way), none by its own words, and the version says 4.
 */
function makeStale(): void {
  db.prepare('DELETE FROM search_fts').run();
  db.prepare(
    "INSERT INTO search_fts (rowid, title, body, details) SELECT id, 'oldword', '', '' FROM search_docs",
  ).run();
  db.prepare("UPDATE app_meta SET value = '4' WHERE key = 'search.version'").run();
}

/** Steps given to `soon`, run by hand. */
function stepper() {
  const queue: (() => void)[] = [];
  return {
    queue,
    soon: (run: () => void) => {
      queue.push(run);
    },
    /** Run the next step; false when none is waiting. */
    next(): boolean {
      const run = queue.shift();
      if (!run) return false;
      run();
      return true;
    },
  };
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
    while (steps.next());
    expect(version()).toBe(String(SEARCH_VERSION));
    expect(names('oldword')).toEqual([]);
    expect(names('morning')).toEqual(['Placeholder Morning Song']);
    expect(names('placeholder')).toEqual(ALL);
  });
});
