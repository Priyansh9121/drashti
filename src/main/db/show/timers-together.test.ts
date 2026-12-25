import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../shared/messages-and-timers/timer-look';
import type { TimerFields } from '../../../shared/messages-and-timers/timers';
import { type Db, openDatabase } from '../base/database';
import { TimerRepo } from './timers';

/*
 * A timer and its look (Session 55) are two writes of the library's: the timer's row, then the one setting that keeps
 * every timer's look ('timer-looks', app_meta). pairsafe27 SHOULD-2: each create, update and remove is one
 * transaction, so a look's write refused (a full drive, a busy library) leaves the timers as they were, never a new
 * or changed timer without its look, or a removed timer whose look is left behind. The refusal is the library's own:
 * a trigger that refuses that setting's write, as a full drive would.
 */

const LOOKS_KEY = 'setting.timer-looks';

const refuseLooks = (db: Db): void => {
  db.exec(`
    CREATE TRIGGER refuse_looks_insert BEFORE INSERT ON app_meta WHEN NEW.key = '${LOOKS_KEY}'
      BEGIN SELECT RAISE(ABORT, 'looks refused'); END;
    CREATE TRIGGER refuse_looks_update BEFORE UPDATE ON app_meta WHEN NEW.key = '${LOOKS_KEY}'
      BEGIN SELECT RAISE(ABORT, 'looks refused'); END;
  `);
};

const fields: TimerFields = {
  name: 'Placeholder activity',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
};
const look = { ...DEFAULT_TIMER_LOOK, place: 'top-right' as const, label: 'Placeholder ends in' };

const rows = (db: Db): { id: string; name: string; duration_ms: number | null }[] =>
  db.prepare('SELECT id, name, duration_ms FROM timers ORDER BY rowid').all() as {
    id: string;
    name: string;
    duration_ms: number | null;
  }[];

describe('a timer and its look, kept together or not at all (pairsafe27 SHOULD-2)', () => {
  it('a new timer whose look cannot be kept is not made', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    refuseLooks(db);
    expect(() => repo.create({ ...fields, look })).toThrow(/looks refused/);
    expect(rows(db)).toEqual([]);
    expect(repo.list()).toEqual([]);
  });

  it('an edit whose new look cannot be kept leaves the timer as it was, its look too', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const id = repo.create({ ...fields, look });
    refuseLooks(db);
    expect(() =>
      repo.update(id, {
        ...fields,
        name: 'Renamed placeholder',
        durationMs: 60_000,
        look: { ...look, place: 'full' },
      }),
    ).toThrow(/looks refused/);
    expect(rows(db)).toEqual([{ id, name: 'Placeholder activity', duration_ms: 300_000 }]);
    expect(repo.list()).toEqual([{ id, ...fields, durationMs: 300_000, look }]);
  });

  it('a removed timer whose look cannot be let go stays, with its look', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const id = repo.create({ ...fields, look });
    refuseLooks(db);
    expect(() => repo.remove(id)).toThrow(/looks refused/);
    expect(rows(db).map((r) => r.id)).toEqual([id]);
    expect(repo.list()).toEqual([{ id, ...fields, look }]);
  });

  it('with nothing refused, each still keeps or lets go of its look (control)', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const id = repo.create({ ...fields, look });
    expect(
      repo.update(id, { ...fields, name: 'Renamed placeholder', look: { ...look, place: 'full' } }),
    ).toBe(true);
    expect(repo.list()).toEqual([
      { id, ...fields, name: 'Renamed placeholder', look: { ...look, place: 'full' } },
    ]);
    expect(repo.remove(id)).toBe(true);
    expect(repo.list()).toEqual([]);
    expect(db.prepare('SELECT value FROM app_meta WHERE key = ?').get(LOOKS_KEY)).toEqual({ value: '{}' });
  });
});
