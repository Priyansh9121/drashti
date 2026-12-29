import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mayBeUsed, moveMedia } from '../../convert/plan/relink';
import { syncFolderAudios } from '../../music/folder-audios';
import { WantedMedia } from '../../nodes/wanted-media';
import { AudioPlaylistRepo } from '../media/audio-playlists';
import { ShastraRepo } from '../library/shastra';
import { PlaylistRepo } from '../playlists/playlists';
import { countStatements } from '../testing/count-statements';
import { fillLargeLibrary, type LargeLibrary } from '../testing/large-library';
import { type Db, openDatabase } from './database';
import { SettingsRepo } from './settings';

/*
 * What is asked for many things at once is read in one question, not in one for each (alpha.33). Each count here grew
 * with the library before; what the answers are is held by each thing's own tests.
 */

let db: Db;
let library: LargeLibrary;
let playlists: PlaylistRepo;
beforeEach(() => {
  db = openDatabase(':memory:');
  library = fillLargeLibrary(db, 0.1);
  playlists = new PlaylistRepo(db);
});
afterEach(() => {
  db.close();
});

const asked = (work: () => unknown) => countStatements(db, work).asked;

describe('one question for them all', () => {
  it('the sounds of every followed folder, asked at each change of a playlist', () => {
    db.exec("UPDATE playlists SET kind = 'smart' WHERE is_folder = 0");
    const deps = { playlists, audio: new AudioPlaylistRepo(db), settings: new SettingsRepo(db) };
    expect(syncFolderAudios(deps)).toBe(true);
    expect(library.playlists).toHaveLength(20);
    const { most, statements } = asked(() => {
      expect(syncFolderAudios(deps)).toBe(false);
    });
    expect(most).toBe(1);
    expect(statements).toBeLessThan(10);
  });

  it('the files converted before, looked for at every start: none is left out that anything still uses', () => {
    const named = (n: number) => `{"placeholder":[{"mediaId":"${library.media[n] ?? ''}"}]}`;
    db.prepare('UPDATE slides SET deck = ? WHERE rowid = 3').run(`{"steps":[],"media":[${named(3)}]}`);
    const definition = "(id, name, definition) VALUES ('placeholder', 'Placeholder', ?)";
    db.prepare(`INSERT INTO themes ${definition}`).run(named(4));
    db.prepare(`INSERT INTO props ${definition}`).run(named(8));
    db.prepare(`INSERT INTO stage_layouts ${definition}`).run(named(9));
    db.exec(`INSERT INTO wallpapers (id, name, position) VALUES ('placeholder', 'Placeholder', 0);
      INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('placeholder', 0, 'media-00013')`);
    let used = new Set<string>();
    const { statements } = asked(() => (used = mayBeUsed(db, library.media)));
    expect(statements).toBe(1);
    // What moves, one at a time, each put back as it was.
    const moves = library.media.filter((id) => {
      db.exec('SAVEPOINT one');
      const moved = Object.values(moveMedia(db, id, 'media-00499')).flat();
      db.exec('ROLLBACK TO one; RELEASE one');
      return moved.length > 0;
    });
    expect(moves).toEqual(
      expect.arrayContaining(['media-00003', 'media-00004', 'media-00008', 'media-00009', 'media-00013']),
    );
    expect(moves.filter((id) => !used.has(id))).toEqual([]);
    expect(moves.length).toBeLessThan(library.media.length);
  });

  it('the passages of an open playlist: there or not as each one’s own reading says', () => {
    const passage = JSON.stringify({ text: 'placeholder', sections: ['part-1'], from: 4, to: 6 });
    db.prepare(
      "UPDATE playlist_items SET kind = 'shastra', presentation_id = NULL, arrangement_id = NULL, passage = ? WHERE playlist_id = 'list-001' AND kind = 'presentation'",
    ).run(passage);
    let rows: ReturnType<PlaylistRepo['itemsOf']> = [];
    const { statements } = asked(() => (rows = playlists.itemsOf('list-001')));
    expect(statements).toBe(2);
    expect(rows.filter((r) => r.kind === 'shastra' && !r.missing).length).toBeGreaterThan(50);
    const book = new ShastraRepo(db);
    const keys = ['placeholder', 'nowhere'].flatMap((text) =>
      [[], ['part-1'], ['nowhere'], ['part-1', 'nowhere']].flatMap((sections) =>
        [
          [0, 0],
          [1, 1],
          [50, 60],
          [51, 60],
        ].map(([from = 0, to = 0]) => ({ text, sections, from, to })),
      ),
    );
    const there = keys.filter((key) => book.passage(key) !== null);
    expect(there).toHaveLength(2);
    expect(book.passagesThere(keys)).toEqual(new Set(there.map((key) => JSON.stringify(key))));
  });

  it('the rows of every playlist that shuffles, repeats or crossfades, asked with the tree', () => {
    library.playlists.forEach((id, i) => {
      playlists.setPlayOptions(id, { shuffle: i % 2 === 0, repeatAll: i % 3 === 0, crossfadeMs: 1000 });
    });
    playlists.removeItems(['list-002-004', 'list-004-009']);
    playlists.tree();
    let tree: ReturnType<PlaylistRepo['tree']> = [];
    expect(asked(() => (tree = playlists.tree())).most).toBe(1);
    const played = tree.filter((node) => node.playback !== undefined);
    expect(played).toHaveLength(library.playlists.length);
    for (const node of played) expect(node.playback).toEqual(playlists.playOptions(node.id));
  });

  it('whose rows were taken out, and put back', () => {
    const ids = ['list-001', 'list-002'].flatMap((id) => playlists.itemsOf(id).map((i) => i.id));
    // Each row is one write; what else is asked does not grow with them.
    const whole = asked(() => {
      expect(playlists.removeItems(ids)).toEqual(ids);
      expect(playlists.restoreItems(ids)).toEqual(ids);
    });
    expect(whole.statements - 2 * ids.length).toBeLessThan(20);
  });

  it('the files a paired computer copies', () => {
    const wanted = new WantedMedia(db);
    let list: ReturnType<WantedMedia['list']> = [];
    const { by } = asked(() => (list = wanted.list(null, true)));
    expect(list.length).toBeGreaterThan(300);
    expect(by.filter(([sql]) => sql.includes('sha256, bytes FROM media')).map(([, times]) => times)).toEqual([
      1,
    ]);
  });
});
