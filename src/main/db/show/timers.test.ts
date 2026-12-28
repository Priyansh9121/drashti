import { describe, expect, it } from 'vitest';
import { openDatabase } from '../base/database';
import { TimerRepo } from './timers';
import { z } from 'zod';
import { startCountdownFields } from '../../../shared/messages-and-timers/audience-timer';
import {
  DEFAULT_TIMER_LOOK,
  digitsOf,
  START_COUNTDOWN_LOOK,
  TIMER_DIGITS,
  withDigits,
} from '../../../shared/messages-and-timers/timer-look';
import { keptTimerSchema, timerFieldsSchema } from '../../../shared/messages-and-timers/timers';

describe('timers in the library', () => {
  it('keeps the timers the operator makes, in order, and edits and removes them', () => {
    const repo = new TimerRepo(openDatabase(':memory:'));
    const a = repo.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    });
    const b = repo.create({
      name: 'Placeholder start time',
      kind: 'countdown_to_time',
      durationMs: 0,
      targetTime: '19:30',
      allowsOverrun: true,
    });
    expect(repo.list().map((t) => [t.id, t.kind, t.durationMs, t.targetTime, t.allowsOverrun])).toEqual([
      [a, 'countdown', 300_000, null, false],
      [b, 'countdown_to_time', 0, '19:30', true],
    ]);
    expect(
      repo.update(a, {
        name: 'Renamed',
        kind: 'countup',
        durationMs: 0,
        targetTime: null,
        allowsOverrun: false,
      }),
    ).toBe(true);
    expect(repo.list()[0]).toMatchObject({ name: 'Renamed', kind: 'countup' });
    expect(repo.remove(b)).toBe(true);
    expect(repo.remove(b)).toBe(false);
    expect(repo.list()).toHaveLength(1);
  });

  it('puts a removed timer back under its own id with its look, for rows and messages name it by that id', () => {
    const repo = new TimerRepo(openDatabase(':memory:'));
    const look = withDigits({ ...DEFAULT_TIMER_LOOK, label: 'Placeholder ends in' }, 'dots');
    const id = repo.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: true,
      look,
    });
    const [before] = repo.list();
    expect(repo.remove(id)).toBe(true);
    const kept = keptTimerSchema.parse(JSON.parse(JSON.stringify(before)));
    repo.put(kept);
    expect(repo.list()).toEqual([before]);
    // Pressed again, it is still that one timer.
    repo.put(kept);
    expect(repo.list()).toEqual([before]);
  });

  it('reads no length that never ends, whatever a restored library holds', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const id = repo.create({
      name: 'Placeholder countdown',
      kind: 'countdown',
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    });
    const day = 24 * 3_600_000;
    for (const [kept, read] of [
      ['9e999', 0],
      ["'long'", 0],
      ['1e15', day],
      ['300000', 300_000],
    ] as const) {
      db.prepare(`UPDATE timers SET duration_ms = ${kept} WHERE id = ?`).run(id);
      expect(repo.list()[0]?.durationMs, kept).toBe(read);
    }
  });

  it('keeps each timer’s look for the audience (Session 55), through an edit that leaves it out, and not after', () => {
    const repo = new TimerRepo(openDatabase(':memory:'));
    const look = { ...DEFAULT_TIMER_LOOK, place: 'top-right' as const, label: 'Placeholder ends in' };
    const fields = {
      name: 'Placeholder activity',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };
    const a = repo.create({ ...fields, look });
    const b = repo.create(fields);
    expect(repo.list().map((t) => t.look)).toEqual([look, undefined]);
    repo.update(a, { ...fields, name: 'Renamed' });
    expect(repo.list()[0]).toMatchObject({ name: 'Renamed', look });
    repo.update(a, { ...fields, look: { ...look, place: 'full' } });
    expect(repo.list()[0]?.look?.place).toBe('full');
    repo.remove(a);
    expect(repo.list().map((t) => t.id)).toEqual([b]);
    // A timer made again later with nothing of the removed one's look.
    const c = repo.create(fields);
    expect(repo.list().find((t) => t.id === c)?.look).toBeUndefined();
  });

  it('keeps a timer drawn in dots (alpha.31) beside its look, which alpha.30 still reads whole; gone with its timer', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const fields = {
      name: 'Placeholder activity',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };
    const plain = { ...DEFAULT_TIMER_LOOK, place: 'top-right' as const, label: 'Placeholder ends in' };
    const look = { ...plain, digits: 'dots' as const };
    const setting = (name: string): unknown => {
      const value = db
        .prepare<[string], string>('SELECT value FROM app_meta WHERE key = ?')
        .pluck()
        .get(`setting.${name}`);
      return value === undefined ? undefined : JSON.parse(value);
    };
    const a = repo.create({ ...fields, look });
    const b = repo.create({ ...fields, look: plain });
    expect(repo.list().map((t) => t.look)).toEqual([look, plain]);
    expect(setting('timer-digits')).toEqual({ [a]: 'dots' });
    // alpha.30's own check of a look (its timer-look.ts at 02871a79e): these fields and no other, or none of it.
    const hex = z.string().regex(/^#[0-9a-f]{6}$/iu);
    const alpha30 = z
      .object({
        place: z.enum(['full', 'top-left', 'top-right', 'bottom-left', 'bottom-right']),
        over: z.enum(['wallpaper', 'content']),
        size: z.number().int().min(-3).max(4),
        font: z.string(),
        color: hex,
        labelColor: hex,
        label: z.string().max(80),
        format: z.enum(['auto', 'mss', 'hmmss']),
        timeLeft: z.enum(['ring', 'bar', 'none']),
        timeLeftColor: hex,
        warn: z
          .object({ fromMs: z.number().int().min(1000).max(3_600_000), color: hex })
          .strict()
          .nullable(),
        flash: z.boolean(),
        atZero: z.enum(['stay', 'message', 'wallpaper', 'gone']),
        zeroText: z.string().max(120),
        stage: z.boolean(),
      })
      .strict();
    expect(alpha30.safeParse(look).success).toBe(false);
    const kept = setting('timer-looks') as Record<string, unknown>;
    expect(alpha30.parse(kept[a])).toEqual(plain);
    expect(alpha30.parse(kept[b])).toEqual(plain);
    // An edit that leaves the look out keeps it; alpha.30 changing the look itself leaves the dots for alpha.31.
    repo.update(a, { ...fields, name: 'Renamed' });
    expect(repo.list()[0]).toMatchObject({ name: 'Renamed', look });
    db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(
      JSON.stringify({ ...kept, [a]: { ...plain, place: 'full' } }),
      'setting.timer-looks',
    );
    expect(repo.list()[0]?.look).toEqual({ ...look, place: 'full' });
    // Letters again, then dots, then deleted: its entry goes with it.
    repo.update(a, { ...fields, look: plain });
    expect(repo.list()[0]?.look).toEqual(plain);
    expect(setting('timer-digits')).toEqual({});
    repo.update(a, { ...fields, look });
    repo.update(b, { ...fields, look });
    repo.remove(a);
    expect(setting('timer-digits')).toEqual({ [b]: 'dots' });
    expect(Object.keys(setting('timer-looks') as object)).toEqual([b]);
    // Anything else found there is no timer's.
    db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(
      JSON.stringify({ [b]: 'placeholder' }),
      'setting.timer-digits',
    );
    expect(repo.list()[0]?.look).toEqual(plain);
  });

  it('keeps where a timer was put by hand apart from its look, which an older Drashti reads whole: in the corner nearest (alpha.32)', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const fields = {
      name: 'Placeholder activity',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };
    const get = (key: string) =>
      JSON.parse(
        db
          .prepare<[string], string>('SELECT value FROM app_meta WHERE key = ?')
          .pluck()
          .get(`setting.${key}`) ?? '{}',
      ) as Record<string, object>;
    const look = {
      ...DEFAULT_TIMER_LOOK,
      place: 'free' as const,
      at: { x: 0.7, y: 0.2, scale: 1.45 },
      // About as large in a corner.
      size: 2,
      label: 'Placeholder ends in',
      color: '#ff0000',
    };
    const id = repo.create({ ...fields, look });
    expect(repo.list()[0]?.look).toEqual(look);
    const { at: _at, ...older } = look;
    expect(get('timer-looks')[id]).toEqual({ ...older, place: 'top-right' });
    expect(get('timer-spots')).toEqual({ [id]: look.at });
    // Moved there by an older Drashti: that is where it stands now.
    db.prepare("UPDATE app_meta SET value = ? WHERE key = 'setting.timer-looks'").run(
      JSON.stringify({ [id]: { ...older, place: 'bottom-left', size: 0 } }),
    );
    expect(repo.list()[0]?.look).toMatchObject({ place: 'bottom-left', size: 0 });
    // What is no place is left alone, and a timer that is deleted, or goes back to a corner, takes its place with it.
    repo.update(id, { ...fields, look });
    db.prepare("UPDATE app_meta SET value = ? WHERE key = 'setting.timer-spots'").run(
      JSON.stringify({ [id]: { x: 9, y: 'Placeholder' } }),
    );
    expect(repo.list()[0]?.look).toMatchObject({ place: 'top-right', color: '#ff0000' });
    repo.update(id, { ...fields, look });
    repo.update(id, { ...fields, look: { ...older, place: 'full' } });
    expect(get('timer-spots')).toEqual({});
    repo.update(id, { ...fields, look });
    repo.remove(id);
    expect([get('timer-spots'), get('timer-looks')]).toEqual([{}, {}]);
  });

  it('keeps every way a timer is drawn by its own name (alpha.31), and one it does not know is letters', () => {
    const db = openDatabase(':memory:');
    const repo = new TimerRepo(db);
    const fields = {
      name: 'Placeholder activity',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };
    const id = repo.create(fields);
    const kept = () =>
      JSON.parse(
        db
          .prepare<[], string>("SELECT value FROM app_meta WHERE key = 'setting.timer-digits'")
          .pluck()
          .get() ?? '{}',
      ) as Record<string, unknown>;
    for (const digits of TIMER_DIGITS) {
      // As the look's dialog saves it: read over IPC, a copy.
      const look = withDigits(DEFAULT_TIMER_LOOK, digits);
      repo.update(id, timerFieldsSchema.parse(JSON.parse(JSON.stringify({ ...fields, look }))));
      const [again] = new TimerRepo(db).list();
      expect(again?.look).toEqual(look);
      expect(digitsOf(again?.look ?? DEFAULT_TIMER_LOOK)).toBe(digits);
      expect(kept()).toEqual(digits === 'letters' ? {} : { [id]: digits });
    }
    // A later version's own, or anything else: letters, and the rest of its look stays.
    for (const strange of ['comet', '', 7, null, ['ring'], { ring: true }]) {
      db.prepare("UPDATE app_meta SET value = ? WHERE key = 'setting.timer-digits'").run(
        JSON.stringify({ [id]: strange }),
      );
      expect(repo.list()[0]?.look).toEqual(DEFAULT_TIMER_LOOK);
    }
    for (const strange of ['"ring"', '["ring"]', 'null', '3']) {
      db.prepare("UPDATE app_meta SET value = ? WHERE key = 'setting.timer-digits'").run(strange);
      expect(repo.list()[0]?.look).toEqual(DEFAULT_TIMER_LOOK);
    }
  });

  it('keeps the dots chosen for Countdown to the start through a new time, and nothing else of its look', () => {
    const repo = new TimerRepo(openDatabase(':memory:'));
    const id = repo.create(startCountdownFields('19:30'));
    const now = () => repo.list()[0];
    repo.update(id, startCountdownFields('19:35'));
    expect(now()).toMatchObject({ targetTime: '19:35', look: START_COUNTDOWN_LOOK });
    expect(now()?.look).not.toHaveProperty('digits');
    // As the look's dialog saves it: read over IPC, a copy.
    const saved = (look: object) =>
      timerFieldsSchema.parse({
        ...startCountdownFields('19:35'),
        look: { ...START_COUNTDOWN_LOOK, ...look },
      });
    repo.update(id, saved({ digits: 'dots', color: '#ffd27a' }));
    expect(now()?.look).toEqual({ ...START_COUNTDOWN_LOOK, digits: 'dots', color: '#ffd27a' });
    repo.update(id, startCountdownFields('19:40'));
    expect(now()).toMatchObject({ targetTime: '19:40' });
    expect(now()?.look).toEqual({ ...START_COUNTDOWN_LOOK, digits: 'dots' });
    // Letters chosen again, all else as it comes: letters, and they stay through the next time.
    repo.update(id, saved({}));
    expect(now()?.look).toEqual(START_COUNTDOWN_LOOK);
    repo.update(id, startCountdownFields('19:45'));
    expect(now()?.look).toEqual(START_COUNTDOWN_LOOK);
  });

  it('a removed timer comes back where it stood in the list; its place taken since, at the end (alpha.31)', () => {
    const repo = new TimerRepo(openDatabase(':memory:'));
    const names = () => repo.list().map((t) => t.name);
    const make = (name: string) => repo.create({ ...startCountdownFields('19:30'), name });
    const back = (id: string, meanwhile: () => void = () => undefined) => {
      const was = repo.list().find((t) => t.id === id);
      repo.remove(id);
      meanwhile();
      if (was) repo.put(was);
    };
    const [, b = '', c = ''] = ['A', 'B', 'C'].map(make);
    back(b);
    expect(names()).toEqual(['A', 'B', 'C']);
    back(c);
    expect(names()).toEqual(['A', 'B', 'C']);
    // The last one's place goes to the next one made: neither is lost.
    back(c, () => make('D'));
    expect(names()).toEqual(['A', 'B', 'D', 'C']);
  });
});
