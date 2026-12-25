import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import { type Db, openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { startupReads } from '../ipc/startup-reads';
import { registerPlaylistIpc } from './playlist-ipc';

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));
let db: Db;
let repo: PlaylistRepo;
let folder: string;
const changed = vi.fn();
let operator = true;
const invoke = (id: unknown, items: unknown) => {
  const handler = handlers.get(IPC.playlists.addToFolder);
  expect(handler).toBeTypeOf('function');
  return handler?.({}, id, items);
};

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PlaylistRepo(db);
  folder = repo.create('Placeholder folder', null, true) ?? '';
  db.exec(
    "INSERT INTO media (id, kind, name, path) VALUES ('clip', 'video', 'Placeholder clip', '/placeholder/clip.webm')",
  );
  changed.mockClear();
  operator = true;
  handlers.clear();
  registerPlaylistIpc({
    repo,
    changed,
    fromOperator: () => operator,
    opened: () => undefined,
    firstSlide: () => null,
    reads: startupReads(undefined, () => undefined),
  });
});
afterEach(() => db.close());

describe('the checked operator folder request', () => {
  it('returns its playlist and only the new row IDs; a duplicate-only call is successful', () => {
    const first = invoke(folder, [{ kind: 'media', mediaId: 'clip' }]);
    expect(first).toMatchObject({
      ok: true,
      ids: [expect.any(String) as unknown],
      playlistId: expect.any(String) as unknown,
    });
    expect(invoke(folder, [{ kind: 'media', mediaId: 'clip' }])).toMatchObject({ ok: true, ids: [] });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('rejects foreign windows and malformed arguments before creating anything', () => {
    operator = false;
    expect(invoke(folder, [{ kind: 'media', mediaId: 'clip' }])).toMatchObject({ ok: false });
    operator = true;
    for (const [id, items] of [
      [null, []],
      [folder, []],
      [folder, [{ kind: 'media', mediaId: 'clip', extra: true }]],
      [folder, 'bad'],
    ])
      expect(invoke(id, items)).toMatchObject({ ok: false });
    expect(repo.tree()).toHaveLength(1);
    expect(changed).not.toHaveBeenCalled();
  });

  it('rejects a deleted folder without changing any other playlist', () => {
    repo.remove([folder]);
    expect(invoke(folder, [{ kind: 'media', mediaId: 'clip' }])).toMatchObject({ ok: false });
    expect(changed).not.toHaveBeenCalled();
    expect(repo.tree()).toEqual([]);
  });
});
