import { beforeEach, describe, expect, it } from 'vitest';
import { RECENT_MAX } from '../../../shared/calendar/today';
import { type Db, openDatabase } from '../base/database';
import { PlaylistRepo } from './playlists';
import { PresentationRepo } from '../library/presentations';

/*
 * Today's Recent (alpha.28 UI pass, P8; the owner's yes to the pass's one read-only call): the playlists the operator
 * last made, changed or opened, newest first, read from what the library already keeps (created_at, updated_at, which
 * the items' triggers move on, and opened_at). Never a folder, a template or a deleted playlist; nothing is written.
 */

let db: Db;
let playlists: PlaylistRepo;
let deck: string;

const stamp = (id: string, column: 'created_at' | 'updated_at' | 'opened_at', at: string) => {
  db.prepare(`UPDATE playlists SET ${column} = ? WHERE id = ?`).run(at, id);
};

const make = (name: string, at: string, parent: string | null = null, folder = false): string => {
  const id = playlists.create(name, parent, folder) ?? '';
  stamp(id, 'created_at', at);
  stamp(id, 'updated_at', at);
  return id;
};

beforeEach(() => {
  db = openDatabase(':memory:');
  playlists = new PlaylistRepo(db);
  const presentations = new PresentationRepo(db);
  deck = presentations.insert({
    libraryId: presentations.ensureLibrary('Kirtans'),
    name: 'Placeholder Hymn',
    groups: [{ name: 'Verse', slides: [{ elements: [] }] }],
  });
});

describe('Today’s Recent playlists', () => {
  it('lists playlists newest first by when they were last made, changed or opened', () => {
    const old = make('Placeholder old', '2026-11-01T10:00:00.000Z');
    const edited = make('Placeholder edited', '2026-11-02T10:00:00.000Z');
    const opened = make('Placeholder opened', '2026-11-03T10:00:00.000Z');
    stamp(edited, 'updated_at', '2026-12-10T10:00:00.000Z');
    stamp(opened, 'opened_at', '2026-12-11T10:00:00.000Z');
    expect(playlists.recent()).toEqual([
      { id: opened, at: '2026-12-11T10:00:00.000Z' },
      { id: edited, at: '2026-12-10T10:00:00.000Z' },
      { id: old, at: '2026-11-01T10:00:00.000Z' },
    ]);
  });

  it('counts a change to a playlist’s rows (the library’s own triggers move its updated_at on)', () => {
    const a = make('Placeholder A', '2026-11-01T10:00:00.000Z');
    const b = make('Placeholder B', '2026-11-02T10:00:00.000Z');
    playlists.addItems(a, null, [{ kind: 'presentation', presentationId: deck }]);
    expect(playlists.recent()[0]?.id).toBe(a);
    expect(playlists.recent()[1]?.id).toBe(b);
  });

  it('never lists a folder, a template or a deleted playlist', () => {
    const folder = make('Placeholder folder', '2026-12-01T10:00:00.000Z', null, true);
    const inside = make('Placeholder inside', '2026-11-01T10:00:00.000Z', folder);
    const gone = make('Placeholder gone', '2026-12-05T10:00:00.000Z');
    playlists.remove([gone]);
    const template = make('Placeholder template', '2026-12-06T10:00:00.000Z');
    db.prepare('UPDATE playlists SET is_template = 1 WHERE id = ?').run(template);
    expect(playlists.recent().map((r) => r.id)).toEqual([inside]);
  });

  it('gives a few at most', () => {
    for (let n = 0; n < RECENT_MAX + 3; n += 1)
      make(`Placeholder ${String(n)}`, `2026-11-${String(10 + n)}T10:00:00.000Z`);
    expect(playlists.recent()).toHaveLength(RECENT_MAX);
  });

  it('changes nothing it reads', () => {
    const a = make('Placeholder A', '2026-11-01T10:00:00.000Z');
    const before = db.prepare('SELECT * FROM playlists WHERE id = ?').get(a);
    playlists.recent();
    expect(db.prepare('SELECT * FROM playlists WHERE id = ?').get(a)).toEqual(before);
  });
});
