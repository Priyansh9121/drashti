import type Database from 'better-sqlite3';

/*
 * A library as alpha.30 leaves it: with no list yet of the slides whose import was cut short (the index
 * slides_preparing, which the first start of alpha.31 makes by reading every deck), and one such slide in it.
 */
export const CUT_SHORT = 'talk 0 slide 50';

/** Makes `db` one, with `decks` decks of 30 KB in talks of 100 slides; that one slide is in its journal alone. */
export function asAlpha30Left(db: Database.Database, decks: number): void {
  db.exec('DROP INDEX IF EXISTS slides_preparing');
  const deck = JSON.stringify({
    steps: [{ clipId: 'placeholder', clipMs: 1900, lastId: 'placeholder-last' }],
    media: [],
    words: 'placeholder '.repeat(2500),
  });
  const libraryId = db.prepare('SELECT id FROM libraries LIMIT 1').pluck().get();
  db.transaction(() => {
    const p = db.prepare('INSERT INTO presentations (id, library_id, name) VALUES (?, ?, ?)');
    const g = db.prepare(
      `INSERT INTO slide_groups (id, presentation_id, name, position) VALUES (?, ?, '', 0)`,
    );
    const s = db.prepare('INSERT INTO slides (id, group_id, position, deck) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < decks; i++) {
      const talk = `talk ${String(Math.floor(i / 100))}`;
      if (i % 100 === 0) {
        p.run(talk, libraryId, `Placeholder ${talk}`);
        g.run(`${talk} group`, talk);
      }
      s.run(`${talk} slide ${String(i % 100)}`, `${talk} group`, i % 100, deck);
    }
  })();
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.prepare(`UPDATE slides SET deck = json_set(deck, '$.preparing', json('true')) WHERE id = ?`).run(
    CUT_SHORT,
  );
}

/** What of it is in `db`: the list, the slide cut short still waiting, and everything else counted. */
export function whatIsLeft(db: Database.Database) {
  const one = (sql: string) => db.prepare(sql).pluck().get() as number;
  return {
    made: one(`SELECT count(*) FROM sqlite_master WHERE name = 'slides_preparing'`) === 1,
    cutShort: one(`SELECT count(*) FROM slides WHERE id = '${CUT_SHORT}' AND deck IS NOT NULL`) === 1,
    all: {
      presentations: one('SELECT count(*) FROM presentations WHERE deleted_at IS NULL'),
      slides: one('SELECT count(*) FROM slides'),
      // All but the one cut short, which is a picture alone once a start has seen it.
      decks: one(
        `SELECT count(*) FROM slides WHERE deck = (SELECT deck FROM slides WHERE id = 'talk 0 slide 1')`,
      ),
    },
  };
}
