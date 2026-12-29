import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { BatchWriter, STARVED_MS } from './batch';

function setup() {
  const db = openDatabase(':memory:');
  db.prepare("INSERT INTO libraries (id, name) VALUES ('lib', 'Default')").run();
  let clock = 0;
  const batch = new BatchWriter(db, { budgetMs: 250, now: () => clock });
  const insert =
    (name: string, library = 'lib') =>
    () =>
      db
        .prepare('INSERT INTO presentations (id, library_id, name) VALUES (?, ?, ?)')
        .run(name, library, name);
  const names = () =>
    (db.prepare('SELECT name FROM presentations ORDER BY name').all() as { name: string }[]).map(
      (r) => r.name,
    );
  return {
    db,
    batch,
    insert,
    names,
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

describe('BatchWriter', () => {
  it('writes items into one transaction and commits when the group has been open for its budget', () => {
    const { db, batch, insert, names, tick } = setup();
    const committed = vi.fn();
    batch.write(insert('a'), { committed });
    tick(100);
    batch.maybeCommit();
    batch.write(insert('b'), { committed });
    expect(db.inTransaction).toBe(true);
    expect(committed).not.toHaveBeenCalled();
    tick(200);
    batch.maybeCommit();
    expect(db.inTransaction).toBe(false);
    expect(committed).toHaveBeenCalledTimes(2);
    expect(names()).toEqual(['a', 'b']);
  });

  it('lets the library go by itself while the next file is read, and never twice (alpha.31)', () => {
    vi.useFakeTimers();
    try {
      const { db, batch, insert, names } = setup();
      const committed = vi.fn();
      batch.write(insert('a'), { committed });
      vi.advanceTimersByTime(200);
      batch.write(insert('b'), { committed });
      expect(db.inTransaction).toBe(true);
      vi.advanceTimersByTime(100);
      expect(db.inTransaction).toBe(false);
      expect(names()).toEqual(['a', 'b']);
      expect(committed).toHaveBeenCalledTimes(2);
      // A group committed in time leaves no timer behind that would cut the next one short.
      batch.write(insert('c'));
      vi.advanceTimersByTime(200);
      batch.commit();
      batch.write(insert('d'));
      vi.advanceTimersByTime(200);
      expect(db.inTransaction).toBe(true);
      vi.advanceTimersByTime(100);
      expect(db.inTransaction).toBe(false);
      expect(batch.commits).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says at the next write or commit what went wrong while it let go by itself', () => {
    vi.useFakeTimers();
    try {
      const { batch, insert, names } = setup();
      batch.write(insert('a'), {
        committed: () => {
          throw new Error('placeholder failure');
        },
      });
      vi.advanceTimersByTime(300);
      expect(() => {
        batch.commit();
      }).toThrow('placeholder failure');
      batch.write(insert('b'));
      batch.commit();
      expect(names()).toEqual(['a', 'b']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rolls back an item that fails on its own, keeping the rest of the group', () => {
    const { batch, insert, names } = setup();
    const failed = vi.fn();
    batch.write(insert('a'));
    const result = batch.write(
      (): string => {
        insert('half')();
        throw new Error('bad file');
      },
      { failed },
    );
    batch.write(insert('c'));
    batch.commit();
    expect(result).toBeUndefined();
    expect(failed).toHaveBeenCalledWith(new Error('bad file'));
    expect(names()).toEqual(['a', 'c']);
  });

  it('when the commit fails, writes each item again on its own, so one bad item loses only itself', () => {
    const { db, batch, insert, names } = setup();
    // A foreign key checked only at commit makes the commit itself fail.
    db.pragma('defer_foreign_keys = ON');
    const committed = vi.fn();
    const failed = vi.fn();
    batch.write(insert('a'), { committed, failed });
    batch.write(insert('orphan', 'no-such-library'), { committed, failed });
    batch.write(insert('c'), { committed, failed });
    batch.commit();
    expect(names()).toEqual(['a', 'c']);
    expect(committed).toHaveBeenCalledTimes(2);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(db.inTransaction).toBe(false);
  });

  it('when an item fills the drive, SQLite rolls the whole group back: the others are written again, once each (alpha.33)', () => {
    const { db, batch, insert, names } = setup();
    const said: string[] = [];
    const tell = (name: string) => ({
      committed: () => said.push(`${name} is in`),
      failed: (error: unknown) => said.push(`${name}: ${String((error as { code?: unknown }).code)}`),
    });
    batch.write(insert('one'), tell('one'));
    batch.write(insert('two'), tell('two'));
    // SQLite's own limit answers as a full drive does.
    db.pragma(`max_page_count = ${String(Number(db.pragma('page_count', { simple: true })) + 3)}`);
    batch.write(() => {
      insert('too big')();
      db.prepare("UPDATE presentations SET notes = ? WHERE id = 'too big'").run('x'.repeat(200_000));
    }, tell('too big'));
    batch.write(insert('three'), tell('three'));
    batch.commit();
    expect(said).toEqual(['one is in', 'two is in', 'too big: SQLITE_FULL', 'three is in']);
    expect(names()).toEqual(['one', 'three', 'two']);
    expect(db.inTransaction).toBe(false);
  });

  it('commits failure records written during the retries too', () => {
    const { db, batch, insert, names } = setup();
    db.pragma('defer_foreign_keys = ON');
    batch.write(insert('orphan', 'no-such-library'), {
      failed: () => batch.write(insert('failure noted')),
    });
    batch.commit();
    expect(names()).toEqual(['failure noted']);
    expect(db.inTransaction).toBe(false);
  });

  it('holds the write lock from the start of a group, so another connection writing then cannot fail an item', () => {
    // The import worker and the main process share the library file. An item reads first (is this file
    // here already?) and then writes; had another connection committed in between, a group begun as
    // a reader could not become a writer (SQLITE_BUSY_SNAPSHOT, which no busy timeout waits out).
    const dir = mkdtempSync(join(tmpdir(), 'drashti-batch-'));
    const file = join(dir, 'library.sqlite');
    const db = openDatabase(file);
    db.prepare("INSERT INTO libraries (id, name) VALUES ('lib', 'Default')").run();
    const other = new Database(file);
    other.pragma('busy_timeout = 0');
    const batch = new BatchWriter(db, { budgetMs: 250, now: () => 0 });
    const failed = vi.fn();
    let otherWrote = 'not tried';
    batch.write(
      () => {
        db.prepare('SELECT COUNT(*) FROM presentations').get();
        // The main process writes now (as the stream's settings did at start).
        try {
          other.prepare("INSERT INTO app_meta (key, value) VALUES ('elsewhere', '1')").run();
          otherWrote = 'wrote';
        } catch (error) {
          otherWrote = (error as { code?: string }).code ?? 'failed';
        }
        db.prepare(
          "INSERT INTO presentations (id, library_id, name) VALUES ('p', 'lib', 'Placeholder')",
        ).run();
      },
      { failed },
    );
    batch.commit();
    expect(failed).not.toHaveBeenCalled();
    // The other connection had to wait for the group (here it does not wait, so it is told it is busy).
    expect(otherWrote).toBe('SQLITE_BUSY');
    expect(db.prepare('SELECT name FROM presentations').pluck().all()).toEqual(['Placeholder']);
    other.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('does nothing when there is nothing to commit', () => {
    const { db, batch } = setup();
    batch.commit();
    batch.maybeCommit();
    expect(db.inTransaction).toBe(false);
    expect(batch.isOpen).toBe(false);
  });
});

/*
 * While the import holds the library's write lock (each group, from BEGIN IMMEDIATE until its COMMIT has returned) it
 * says so (Session 58, h-stall2): on Windows the worker then runs at normal priority, as it is at the lowest
 * otherwise, and on two busy cores it held the lock 1-9 s while given no processor, while a write of the main process
 * waited for it. Every group says it holds the lock and lets it go, once each, however it ends.
 */
describe('BatchWriter: while it holds the write lock (Session 58)', () => {
  function holdingSetup(budgetMs = 250) {
    const db = openDatabase(':memory:');
    db.prepare("INSERT INTO libraries (id, name) VALUES ('lib', 'Default')").run();
    const said: boolean[] = [];
    const inTransaction: boolean[] = [];
    const batch = new BatchWriter(db, {
      budgetMs,
      now: () => 0,
      holding: (on) => {
        said.push(on);
        // Said before the lock is taken, and after it is let go.
        inTransaction.push(db.inTransaction);
      },
    });
    const insert =
      (name: string, library = 'lib') =>
      () =>
        db
          .prepare('INSERT INTO presentations (id, library_id, name) VALUES (?, ?, ?)')
          .run(name, library, name);
    return { db, batch, said, inTransaction, insert };
  }

  it('says it holds the lock as a group begins and lets it go once its COMMIT has returned, once each', () => {
    const { db, batch, said, inTransaction, insert } = holdingSetup();
    batch.write(insert('a'));
    batch.write(insert('b'));
    expect(said).toEqual([true]);
    batch.commit();
    expect(said).toEqual([true, false]);
    expect(inTransaction).toEqual([false, false]);
    batch.write(insert('c'));
    batch.commit();
    expect(said).toEqual([true, false, true, false]);
    expect(db.inTransaction).toBe(false);
  });

  it('lets go once, after the retries, when the commit fails and each item is written again on its own', () => {
    const { db, batch, said, insert } = holdingSetup();
    db.pragma('defer_foreign_keys = ON');
    batch.write(insert('a'));
    batch.write(insert('orphan', 'no-such-library'), {
      failed: () => batch.write(insert('failure noted')),
    });
    batch.commit();
    // Held from the group's start to the last retry's end, never let go while a write is still to come.
    expect(said.at(-1)).toBe(false);
    expect(said.filter((on) => on).length).toBe(said.filter((on) => !on).length);
    expect(db.inTransaction).toBe(false);
    expect(db.prepare('SELECT name FROM presentations ORDER BY name').pluck().all()).toEqual([
      'a',
      'failure noted',
    ]);
  });

  it('lets go when the lock cannot be taken (another connection keeps it past the busy timeout)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-batch-'));
    const file = join(dir, 'library.sqlite');
    const db = openDatabase(file);
    db.prepare("INSERT INTO libraries (id, name) VALUES ('lib', 'Default')").run();
    db.pragma('busy_timeout = 0');
    const other = new Database(file);
    other.exec('BEGIN IMMEDIATE');
    const said: boolean[] = [];
    const batch = new BatchWriter(db, { budgetMs: 250, holding: (on) => said.push(on) });
    expect(() =>
      batch.write(() =>
        db.prepare("INSERT INTO presentations (id, library_id, name) VALUES ('p', 'lib', 'P')").run(),
      ),
    ).toThrow();
    expect(said).toEqual([true, false]);
    other.exec('ROLLBACK');
    other.close();
    db.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
});

describe('BatchWriter: a worker given little of the processor keeps the lock for one file only (Session 58)', () => {
  function clocks() {
    const db = openDatabase(':memory:');
    db.prepare("INSERT INTO libraries (id, name) VALUES ('lib', 'Default')").run();
    const c = { now: 0, cpu: 0 };
    const make = (holding?: (on: boolean) => void) =>
      new BatchWriter(db, {
        budgetMs: 250,
        now: () => c.now,
        cpu: () => c.cpu,
        ...(holding ? { holding } : {}),
      });
    const insert = (name: string) => () =>
      db.prepare("INSERT INTO presentations (id, library_id, name) VALUES (?, 'lib', ?)").run(name, name);
    return { db, c, make, insert };
  }

  it('given a third of the processor or less since the last group, the next group is committed at the next file', () => {
    const { db, c, make, insert } = clocks();
    const batch = make(() => undefined);
    // The next file read and parsed: 2 s by the clock, 40 ms of its own processor (a busy computer).
    c.now += 2000;
    c.cpu += 40;
    batch.write(insert('a'));
    c.now += 20;
    batch.maybeCommit();
    expect(db.inTransaction, 'committed at the next file, long before its budget').toBe(false);
  });

  it('given the processor (or a quiet spell too short to judge), files are grouped as before, until the budget', () => {
    const { db, c, make, insert } = clocks();
    const batch = make(() => undefined);
    c.now += 30;
    c.cpu += 25;
    batch.write(insert('a'));
    c.now += 100;
    batch.maybeCommit();
    expect(db.inTransaction, 'kept open within its budget').toBe(true);
    c.now += STARVED_MS * 5;
    c.cpu += STARVED_MS * 5;
    batch.write(insert('b'));
    batch.maybeCommit();
    expect(db.inTransaction, 'committed once its budget is spent').toBe(false);
  });

  it('where nothing says it holds the lock (macOS), files are grouped as before however little processor it had', () => {
    const { db, c, make, insert } = clocks();
    const batch = make();
    c.now += 2000;
    c.cpu += 40;
    batch.write(insert('a'));
    c.now += 20;
    batch.maybeCommit();
    expect(db.inTransaction).toBe(true);
    batch.commit();
  });
});
