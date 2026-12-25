import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quote } from '../../shared/wallpapers/idle';
import { IPC } from '../../shared/bridge/ipc';
import type { WallpapersView } from '../../shared/wallpapers/wallpapers';
import { type Db, openDatabase } from '../db/base/database';
import { MediaRepo } from '../db/media/media';
import { SettingsRepo } from '../db/base/settings';
import { registerWallpapers } from './wallpaper-ipc';

/*
 * The wallpapers at a start (gatekeeper27 P6, after pairsafe27 PS6): the idle rotation is made into a wallpaper once,
 * all of it or none. A library refusing that write (a full drive) must not stop the start: the wallpapers' requests are
 * answered, the log says it was not made and why (the error's code alone: its text can hold a path), and the next start
 * makes it whole. Placeholder names and quotes only; the refusal is the library's own (a trigger).
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));
vi.mock('electron', () => ({ dialog: {} }));

const quotes: Quote[] = [{ id: 'q1', words: { en: 'Placeholder quote one' }, attribution: 'Placeholder' }];
const was = {
  pictures: [{ mediaId: 'blue', name: 'Placeholder blue.png' }],
  secondsEach: 7,
  quoteOfTheDay: true,
  quotes,
};

const opened: Db[] = [];
afterEach(() => {
  handlers.clear();
  for (const db of opened.splice(0)) db.close();
});

function library() {
  const db = openDatabase(':memory:');
  opened.push(db);
  db.prepare('INSERT INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)').run(
    'blue',
    'image',
    'Placeholder blue.png',
    'ab/blue',
  );
  return db;
}

/** A start of Drashti's on this library: the wallpapers' requests registered, and what the log was told. */
function start(db: Db) {
  handlers.clear();
  const logged: string[] = [];
  const media = new MediaRepo(db);
  registerWallpapers({
    db,
    settings: new SettingsRepo(db),
    media: (id) => media.kindAndName(id),
    engine: { setChosenWallpaper: () => undefined },
    fromOperator: () => true,
    operatorWindow: () => null,
    pictureExtensions: () => ['png'],
    keepPicture: () => Promise.resolve({ ok: false, message: 'Placeholder: not here.' }),
    changed: () => undefined,
    idleRotationWas: () => was,
    log: (line) => {
      logged.push(line);
    },
  });
  const view = () => handlers.get(IPC.wallpapers.view)?.({}) as WallpapersView | undefined;
  return { logged, view };
}

const names = (view: WallpapersView | undefined) =>
  view?.wallpapers.map((w) => `${w.name} (${String(w.pictures.length)})`);

describe('a library that refuses the idle rotation’s wallpaper at a start (P6)', () => {
  it.each([
    ['the wallpaper', 'wallpapers', ''],
    ['its quotes still to draw', 'app_meta', "WHEN NEW.key = 'setting.wallpapers.quotesToDraw'"],
    ['the mark that it is done', 'app_meta', "WHEN NEW.key = 'setting.wallpapers.fromIdle'"],
  ])(
    '%s refused: the start goes on, the log says why, and the next start makes it whole',
    (_what, table, when) => {
      const db = library();
      db.exec(
        `CREATE TRIGGER p6_refused BEFORE INSERT ON ${table} ${when} BEGIN SELECT RAISE(ABORT, 'placeholder: the drive is full'); END`,
      );
      let first: ReturnType<typeof start> | undefined;
      expect(() => {
        first = start(db);
      }, 'the start goes on').not.toThrow();
      expect(names(first?.view()), 'the wallpapers are answered, nothing half made').toEqual([]);
      const said = first?.logged.join('\n') ?? '';
      expect(said).toMatch(
        /^Wallpapers: the idle rotation was not made into a wallpaper at this start \(SQLITE_[A-Z_]+\); the next start tries again$/m,
      );
      expect(said, 'the error’s own text is not logged').not.toContain('placeholder: the drive is full');
      db.exec('DROP TRIGGER p6_refused');
      // The next start, on the same library: made whole, once.
      const again = start(db);
      expect(names(again.view())).toEqual(['Idle rotation (1)']);
      expect(again.view()?.quotesToDraw?.quotes).toEqual(quotes);
      expect(again.logged.join('\n')).not.toMatch(/not made/);
      expect(names(start(db).view())).toEqual(['Idle rotation (1)']);
    },
  );

  it('control: a library that takes the write makes it at the first start and says nothing of a refusal', () => {
    const db = library();
    const first = start(db);
    expect(names(first.view())).toEqual(['Idle rotation (1)']);
    expect(first.logged).toEqual(['Wallpapers: 1, 1 quote(s) of the idle rotation still to draw']);
  });
});
