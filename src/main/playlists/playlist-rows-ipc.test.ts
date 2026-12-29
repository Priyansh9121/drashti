import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ROW_IDS_MAX } from '../../shared/playlists/playlists';
import { type Db, openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { startupReads } from '../ipc/startup-reads';
import { type PlaylistChanges, registerPlaylistIpc } from './playlist-ipc';

vi.mock('../ipc/handle', () => ({ handle: () => undefined }));

/* A playlist of 2,000 rows, all of them chosen (alpha.33): more than 1,000 were refused. Placeholder headers only. */

let db: Db;
let repo: PlaylistRepo;
let changes: PlaylistChanges;
let list: string;
let rows: string[];
const changed = vi.fn();
const order = () => repo.itemsOf(list).map((i) => i.id);

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PlaylistRepo(db);
  list = repo.create('Placeholder Sabha', null, false) ?? '';
  rows = repo.addItems(
    list,
    null,
    Array.from({ length: 2000 }, (_, n) => ({ kind: 'header', label: `Placeholder ${String(n)}` })),
  );
  changed.mockClear();
  changes = registerPlaylistIpc({
    repo,
    changed,
    fromOperator: () => true,
    opened: () => undefined,
    firstSlide: () => null,
    reads: startupReads(undefined, () => undefined),
  });
});
afterEach(() => db.close());

it('all of a long playlist is taken out, and put back, at once', () => {
  expect(changes.removeItems(rows)).toMatchObject({ ok: true, ids: rows });
  expect(order()).toEqual([]);
  expect(changes.restoreItems(rows)).toMatchObject({ ok: true, ids: rows });
  expect(order()).toEqual(rows);
});

it('1,500 rows are moved, and put back each to its own place, with the hall told once each time', () => {
  const moved = rows.filter((_, n) => n % 4 !== 0);
  expect(changes.moveItems(list, moved, 0)).toMatchObject({ ok: true });
  expect(order().slice(0, 1500)).toEqual(moved);
  const places = moved.map((id) => rows.indexOf(id));
  expect(changes.moveItems(list, moved, places)).toMatchObject({ ok: true });
  expect(order()).toEqual(rows);
  expect(changed).toHaveBeenCalledTimes(2);
});

it('refuses places that are not one for each row, and more rows than any playlist has', () => {
  const [first = '', second = ''] = rows;
  for (const to of [[1], [1, 2, 3], [], [0, -1], [0, 1.5], 'bad'])
    expect(changes.moveItems(list, [first, second], to)).toMatchObject({ ok: false });
  const many = Array.from({ length: ROW_IDS_MAX + 1 }, (_, n) => `nowhere-${String(n)}`);
  expect(changes.removeItems(many)).toMatchObject({ ok: false });
  expect(order()).toEqual(rows);
  expect(changed).not.toHaveBeenCalled();
});
