import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { indexesAnew, indexesAnewAtStart } from '../../db/library/background-rebuild';
import { openDatabase } from '../../db/base/database';
import { mendLibrary, readPages } from './pages';

/* The one judge of a library file, for a backup and a restore alike (alpha.31). Each fault as a failing disk leaves it. */

function library(): { file: string; db: Database.Database } {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-pages-')), 'drashti.sqlite');
  openDatabase(file).close();
  const db = new Database(file);
  db.pragma('journal_mode = DELETE');
  db.exec(
    'CREATE TABLE things (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT); CREATE INDEX by_a ON things(a); CREATE INDEX listed ON things(a COLLATE NOCASE) WHERE b IS NOT NULL',
  );
  const insert = db.prepare('INSERT INTO things VALUES (?, ?, ?)');
  db.transaction(() => {
    for (let n = 0; n < 2000; n++) insert.run(`id${String(n)}`, `placeholder ${String(n)}`, 'x'.repeat(100));
  })();
  return { file, db };
}
const rewrite = (file: string, change: (bytes: Buffer) => Buffer) => {
  writeFileSync(file, change(readFileSync(file)));
};
const spoilRoot = (name: string) => (file: string, db: Database.Database) => {
  const page = db.prepare('SELECT rootpage FROM sqlite_master WHERE name = ?').pluck().get(name) as number;
  db.close();
  rewrite(file, (bytes) => bytes.fill(7, (page - 1) * 4096, page * 4096));
};
const inSchema = (sql: string) => (_: string, db: Database.Database) => {
  db.unsafeMode(true);
  db.pragma('writable_schema = 1');
  db.exec(sql);
  db.close();
};

/** So many free pages said to be there more than there are; one too many, and later writes can fail (alpha.31). */
const freeCount = (more: number) => (file: string, db: Database.Database) => {
  db.exec('CREATE TABLE gone AS SELECT * FROM things; DROP TABLE gone');
  db.close();
  rewrite(file, (bytes) => {
    bytes.writeUInt32BE(bytes.readUInt32BE(36) + more, 36);
    return bytes;
  });
};

/** Something written while SQLite did not know of that index: a row, unless said. */
const behind =
  (index: 'by_a' | 'listed', write = "INSERT INTO things VALUES ('new', 'n', 'b')") =>
  (file: string, db: Database.Database) => {
    const was = db
      .prepare('SELECT type, name, tbl_name, rootpage, sql FROM sqlite_master WHERE name = ?')
      .get(index);
    inSchema(`DELETE FROM sqlite_master WHERE name = '${index}'`)(file, db);
    const again = new Database(file);
    again.exec(write);
    again.unsafeMode(true);
    again.pragma('writable_schema = 1');
    again.prepare('INSERT INTO sqlite_master VALUES (@type, @name, @tbl_name, @rootpage, @sql)').run(was);
    again.close();
  };

const FAULTS: [
  what: string,
  pages: 'whole' | 'indexes' | 'damaged',
  (file: string, db: Database.Database) => void,
][] = [
  ['nothing', 'whole', (_, db) => db.close()],
  ['a page of a table spoiled', 'damaged', spoilRoot('things')],
  ['a page of an index spoiled', 'damaged', spoilRoot('by_a')],
  [
    'no library at all',
    'damaged',
    (file, db) => {
      db.close();
      rewrite(file, (bytes) => bytes.fill(7));
    },
  ],
  [
    'a page nothing uses',
    'whole',
    (file, db) => {
      db.close();
      rewrite(file, (bytes) => {
        const more = Buffer.concat([bytes, Buffer.alloc(4096)]);
        more.writeUInt32BE(more.readUInt32BE(28) + 1, 28);
        return more;
      });
    },
  ],
  ['a free page not counted', 'indexes', freeCount(-1)],
  ['a free page counted that is none', 'indexes', freeCount(1)],
  [
    'an old row against a newer rule',
    'whole',
    inSchema(
      "INSERT INTO things VALUES ('new', 'a', NULL); UPDATE sqlite_master SET sql = replace(sql, 'b TEXT', 'b TEXT NOT NULL') WHERE name = 'things'",
    ),
  ],
  [
    'a search index out of step',
    'indexes',
    inSchema("INSERT INTO search_fts_docsize (id, sz) VALUES (999, x'01')"),
  ],
  ['an index of some rows only, short of one (the song list’s)', 'indexes', behind('listed')],
  [
    'the same, with a name written otherwise since',
    'indexes',
    behind('listed', "UPDATE things SET a = 'PLACEHOLDER 5' WHERE id = 'id5'"),
  ],
  ['an index short of a row', 'indexes', behind('by_a')],
];

describe('a library file judged', () => {
  it.each(FAULTS)('%s: %s', (_, pages, spoil) => {
    const { file, db } = library();
    spoil(file, db);
    expect(readPages(file)).toBe(pages);
    expect(readPages(file, { readonly: true }), 'the same for a restore').toBe(pages);
  });

  it.each(['by_a', 'listed'] as const)(
    'indexes marked are made again at the next start, once (%s)',
    (index) => {
      const { file, db } = library();
      behind(index)(file, db);
      const opened = openDatabase(file);
      expect(indexesAnew(opened, mendLibrary), 'not asked for').toBe(false);
      indexesAnewAtStart(opened);
      expect(indexesAnew(opened, mendLibrary)).toBe(true);
      expect(indexesAnew(opened, mendLibrary)).toBe(false);
      opened.close();
      expect(readPages(file)).toBe('whole');
    },
  );

  it('free pages miscounted are counted anew: the library takes new work again (alpha.31)', () => {
    const { file, db } = library();
    freeCount(1)(file, db);
    const write = (opened: Database.Database) =>
      opened.transaction(() => {
        const insert = opened.prepare('INSERT INTO things VALUES (?, ?, ?)');
        for (let n = 0; n < 6000; n++) insert.run(`new${String(n)}`, 'placeholder', 'y'.repeat(200));
      })();
    const opened = openDatabase(file);
    expect(() => write(opened), 'the fault, as it is met in a show').toThrow(/malformed/u);
    indexesAnewAtStart(opened);
    indexesAnew(opened, mendLibrary);
    write(opened);
    opened.close();
    expect(readPages(file)).toBe('whole');
  });

  it('with no room to mend it, the library stays as it is and usable, and the next start tries again (alpha.31)', () => {
    const { file, db } = library();
    behind('by_a')(file, db);
    const opened = openDatabase(file);
    indexesAnewAtStart(opened);
    const full = expect.objectContaining({ code: 'SQLITE_FULL' }) as Error;
    expect(() =>
      indexesAnew(opened, (it) => {
        mendLibrary(it, () => 1000);
      }),
    ).toThrow(full);
    expect(opened.prepare('SELECT count(b) FROM things').pluck().get()).toBe(2001);
    expect(indexesAnew(opened, mendLibrary)).toBe(true);
    opened.close();
    expect(readPages(file)).toBe('whole');
  });
});
