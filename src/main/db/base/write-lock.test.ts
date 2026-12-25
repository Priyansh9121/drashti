import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Db, LIBRARY_BUSY_TIMEOUT_MS, openDatabase } from './database';
import { LibraryTurns, writeLockFree } from './write-lock';

let main: Db;
/** The import's worker, or another program (a backup, a virus check). */
let other: Db;
beforeEach(() => {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-lock-')), 'drashti.sqlite');
  main = openDatabase(file);
  other = openDatabase(file);
});
afterEach(() => {
  main.close();
  other.close();
});

describe('the write lock, looked at without waiting (Session 16)', () => {
  it('is free unless another connection holds it, and looking never waits or takes it', () => {
    expect(writeLockFree(main)).toBe(true);
    other.exec('BEGIN IMMEDIATE');
    const t = performance.now();
    expect(writeLockFree(main)).toBe(false);
    expect(performance.now() - t).toBeLessThan(100);
    other.exec('COMMIT');
    expect(writeLockFree(main)).toBe(true);
    // Its own wait for the lock is as it was.
    expect(main.pragma('busy_timeout', { simple: true })).toBe(5000);
    // Looking did not leave it holding the lock: the other connection can write.
    other.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('looked', '1')").run();
  });
});

describe('the operator’s edits while another program holds the library (alpha.31)', () => {
  const written = () =>
    main.prepare("SELECT value FROM app_meta WHERE key LIKE 'edit-%' ORDER BY rowid").pluck().all();
  const write = (n: number) =>
    main.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(`edit-${String(n)}`, String(n));
  /** An edit as ipc/handle.ts makes it: at once, or at its turn. */
  const edit = async (turns: LibraryTurns, n: number) => {
    const turn = turns.turn();
    if (turn) await turn;
    write(n);
  };

  /** Looked once more after the last that waited: nobody waits now. */
  const settled = () => new Promise((r) => setTimeout(r, 30));

  it('go at once while it is free', () => {
    expect(new LibraryTurns(main).turn()).toBeNull();
  });

  it('wait outside SQLite and are each made once, in the order they were asked', async () => {
    const turns = new LibraryTurns(main);
    other.exec('BEGIN IMMEDIATE');
    const t = performance.now();
    const asked = [1, 2, 3].map((n) => edit(turns, n));
    expect(performance.now() - t, 'Main stood still').toBeLessThan(1000);
    let quit = false;
    const drained = turns.drained()?.then(() => {
      quit = true;
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(written()).toEqual([]);
    expect(quit, 'a quit waits for them').toBe(false);
    other.exec('COMMIT');
    // Free again: one asked now still goes behind those that waited.
    asked.push(edit(turns, 4));
    await Promise.all([...asked, drained]);
    expect(written()).toEqual(['1', '2', '3', '4']);
    await settled();
    expect(turns.drained(), 'nothing holds a quit now').toBeNull();
    expect(turns.turn()).toBeNull();
  });

  it('one that never gets it is refused by its own write, which does not wait again', async () => {
    const turns = new LibraryTurns(main, undefined, 40);
    other.exec('BEGIN IMMEDIATE');
    const ran: number[] = [];
    const refused = (n: number) =>
      turns.turn()?.then(() => {
        ran.push(n);
        const t = performance.now();
        expect(() => write(n)).toThrow(/locked/u);
        expect(performance.now() - t, 'Main stood still').toBeLessThan(1000);
      });
    await Promise.all([refused(1), refused(2)]);
    expect(ran).toEqual([1, 2]);
    await settled();
    expect(main.pragma('busy_timeout', { simple: true })).toBe(LIBRARY_BUSY_TIMEOUT_MS);
    other.exec('ROLLBACK');
    expect(written()).toEqual([]);
  });

  it('one that waits long is said to be on its way, once, and once that none is', async () => {
    const said: boolean[] = [];
    const turns = new LibraryTurns(main, (on) => said.push(on));
    other.exec('BEGIN IMMEDIATE');
    const asked = [edit(turns, 1), edit(turns, 2)];
    await vi.waitFor(() => {
      expect(said).toEqual([true]);
    }, 3000);
    other.exec('COMMIT');
    await Promise.all(asked);
    await settled();
    expect(said).toEqual([true, false]);
    // One that goes within a moment says nothing.
    other.exec('BEGIN IMMEDIATE');
    const soon = edit(turns, 3);
    other.exec('COMMIT');
    await soon;
    await settled();
    expect(said).toEqual([true, false]);
  });

  it('its “Saving…” that cannot be said stops neither the edits nor a quit', async () => {
    const turns = new LibraryTurns(main, () => {
      throw new Error('placeholder: the window is gone');
    });
    other.exec('BEGIN IMMEDIATE');
    const asked = [edit(turns, 1), edit(turns, 2)];
    await new Promise((r) => setTimeout(r, 600));
    other.exec('COMMIT');
    await Promise.all([...asked, turns.drained()]);
    expect(written()).toEqual(['1', '2']);
    await settled();
    expect(turns.turn()).toBeNull();
  });

  it('a quit waits for the edits asked before it, never for those a phone goes on asking', async () => {
    const turns = new LibraryTurns(main, undefined, 200);
    other.exec('BEGIN IMMEDIATE');
    const ran: string[] = [];
    void turns.turn()?.then(() => ran.push('before'));
    const quit = turns.drained()?.then(() => ran.push('quit'));
    const phone = setInterval(() => void turns.turn()?.then(() => ran.push('after')), 20);
    await quit;
    clearInterval(phone);
    expect(ran).toEqual(['before', 'quit']);
    other.exec('ROLLBACK');
    await turns.drained();
  });

  it('many that waited go quickly once it is free again', async () => {
    const turns = new LibraryTurns(main);
    other.exec('BEGIN IMMEDIATE');
    const asked = Array.from({ length: 200 }, () => turns.turn());
    other.exec('COMMIT');
    const t = performance.now();
    for (const turn of asked) await turn;
    // At 5 ms and more for each: over a second.
    expect(performance.now() - t).toBeLessThan(700);
  });

  it('a library closed meanwhile holds nobody', async () => {
    const turns = new LibraryTurns(main);
    other.exec('BEGIN IMMEDIATE');
    const turn = turns.turn();
    main.close();
    await turn;
    await turns.drained();
  });
});
