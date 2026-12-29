import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MediaRemoval } from '../../library/media/media-removal';
import { PresentationRepo } from '../library/presentations';
import { planOf } from '../testing/count-statements';
import { fillLargeLibrary, type LargeLibrary } from '../testing/large-library';
import { type Db, LIBRARY_BUSY_TIMEOUT_MS, openDatabase } from './database';
import { indexesWhileQuiet } from './look-up-indexes';

/*
 * The indexes for rows looked up by the row they point at (alpha.33): each one's plan is used, every table comes out
 * the same with them as without, and none is made while something is up.
 */

const made = (db: Db) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name")
    .pluck()
    .all() as string[];

let db: Db;
let library: LargeLibrary;
let before: string[];
beforeEach(() => {
  db = openDatabase(':memory:');
  before = made(db);
  library = fillLargeLibrary(db, 0.02);
});
afterEach(() => {
  db.close();
});

const always = () => true;

describe('the indexes made in a quiet moment', () => {
  it('are used by what looks rows up', async () => {
    const plans: [sql: string, uses: string][] = [
      ['DELETE FROM presentations WHERE id = ?', 'playlist_items_by_presentation'],
      ['DELETE FROM arrangements WHERE presentation_id = ?', 'playlist_items_by_arrangement'],
      ['DELETE FROM arrangements WHERE presentation_id = ?', 'presentations_by_arrangement'],
      ['DELETE FROM slide_groups WHERE presentation_id = ?', 'arrangement_groups_by_group'],
      [
        'UPDATE playlist_items SET deleted_at = ? WHERE media_id = ? AND deleted_at IS NULL',
        'playlist_items_by_media',
      ],
      [
        "SELECT id FROM elements WHERE kind IN ('image', 'video') AND json_extract(props, '$.mediaId') = ?",
        'elements_by_media',
      ],
      ['SELECT group_id FROM slides WHERE editor_design IS NOT NULL', 'slides_designed'],
    ];
    for (const [sql, uses] of plans) expect(planOf(db, sql).join('\n')).not.toContain(uses);
    await indexesWhileQuiet(db, always);
    for (const [sql, uses] of plans) expect(planOf(db, sql).join('\n')).toContain(uses);
    expect(made(db).filter((name) => !before.includes(name))).toHaveLength(7);
  });

  it('are left for later as soon as something is up, and made then', async () => {
    let turns = 0;
    await indexesWhileQuiet(db, () => turns++ < 2);
    expect(made(db)).toHaveLength(before.length + 2);
    await indexesWhileQuiet(db, always);
    expect(made(db)).toHaveLength(before.length + 7);
  });

  it('never wait for an import’s write: the next start makes them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-indexes-'));
    const file = join(dir, 'drashti.sqlite');
    const [main, importing] = [openDatabase(file), openDatabase(file)];
    try {
      importing.exec('BEGIN IMMEDIATE');
      const from = performance.now();
      await expect(indexesWhileQuiet(main, always)).rejects.toThrow(/locked/u);
      expect(performance.now() - from).toBeLessThan(LIBRARY_BUSY_TIMEOUT_MS / 2);
      importing.exec('COMMIT');
      await indexesWhileQuiet(main, always);
      expect(made(main)).toHaveLength(before.length + 7);
    } finally {
      main.close();
      importing.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leave the question before a file goes, and the deleting, as they were', async () => {
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    const presentations = new PresentationRepo(db);
    const asked = () => library.media.map((id) => removal.usage([id]));
    const was = asked();
    expect(was.some((u) => u.presentations.count > 0 && u.playlists.count > 0)).toBe(true);
    await indexesWhileQuiet(db, always);
    expect(asked()).toEqual(was);
    presentations.remove(library.presentations.slice(0, 10));
    expect(presentations.purgeRemoved('9999-01-01T00:00:00Z')).toBe(10);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  });
});
