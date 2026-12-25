import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewItem } from '../../../shared/playlists/playlists';
import { type Db, openDatabase } from '../base/database';
import { PlaylistRepo } from './playlists';
import { PresentationRepo } from '../library/presentations';

let db: Db;
let repo: PlaylistRepo;
let folder: string;
let deck: string;
let mixed: NewItem[];

beforeEach(() => {
  db = openDatabase(':memory:');
  repo = new PlaylistRepo(db);
  const presentations = new PresentationRepo(db);
  deck = presentations.insert({
    libraryId: presentations.ensureLibrary('Placeholder library'),
    name: 'Placeholder words',
    groups: [{ name: 'Pages', slides: [{ elements: [] }] }],
  });
  for (const [id, kind] of [
    ['clip', 'video'],
    ['tone', 'audio'],
    ['picture', 'image'],
  ])
    db.prepare('INSERT INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)').run(
      id,
      kind,
      `Placeholder ${id}`,
      `/placeholder/${id}`,
    );
  folder = repo.create('Placeholder folder', null, true) ?? '';
  mixed = [
    { kind: 'presentation', presentationId: deck },
    { kind: 'media', mediaId: 'tone' },
    { kind: 'media', mediaId: 'clip' },
  ];
});
afterEach(() => db.close());

const children = () => repo.tree().filter((p) => p.parentId === folder);

describe('QA25-FOLDERLIST: one playlist for a library folder', () => {
  it('makes one same-name playlist under the folder holding all kinds, in their order', () => {
    const made = repo.addToFolder(folder, mixed);
    expect(made?.ids).toHaveLength(3);
    expect(children()).toMatchObject([{ id: made?.playlistId, name: 'Placeholder folder', isFolder: false }]);
    expect(repo.itemsOf(made?.playlistId ?? '').map((i) => i.kind)).toEqual([
      'presentation',
      'media',
      'media',
    ]);
  });

  it('later drops reuse it, skip existing items and duplicates within a drop', () => {
    const first = repo.addToFolder(folder, mixed);
    const again = repo.addToFolder(folder, [...mixed, { kind: 'media', mediaId: 'picture' }, ...mixed]);
    expect(again).toMatchObject({ playlistId: first?.playlistId });
    expect(again?.ids).toHaveLength(1);
    expect(repo.addToFolder(folder, mixed)).toEqual({ playlistId: first?.playlistId, ids: [] });
    expect(children()).toHaveLength(1);
    expect(repo.itemsOf(first?.playlistId ?? '')).toHaveLength(4);
  });

  it('keeps the association after reload and folder rename, with the new folder name', () => {
    const first = repo.addToFolder(folder, mixed);
    repo.rename(folder, 'Placeholder renamed folder');
    repo = new PlaylistRepo(db);
    const later = repo.addToFolder(folder, [{ kind: 'media', mediaId: 'picture' }]);
    expect(later?.playlistId).toBe(first?.playlistId);
    expect(children()).toMatchObject([{ name: 'Placeholder renamed folder' }]);
    expect(children()).toHaveLength(1);
  });

  it('adopts a same-name plain child and remembers it even if that playlist is renamed', () => {
    const child = repo.create('Placeholder folder', folder, false) ?? '';
    repo.addItems(child, null, [{ kind: 'presentation', presentationId: deck }]);
    expect(repo.addToFolder(folder, mixed)?.playlistId).toBe(child);
    repo.rename(child, 'Placeholder own playlist name');
    repo = new PlaylistRepo(db);
    expect(repo.addToFolder(folder, [{ kind: 'media', mediaId: 'picture' }])?.playlistId).toBe(child);
    expect(children()).toHaveLength(1);
    expect(repo.itemsOf(child)).toHaveLength(4);
  });

  it('keeps identically named folders separate, including a nested folder', () => {
    const other = repo.create('Placeholder folder', folder, true) ?? '';
    const a = repo.addToFolder(folder, mixed);
    const b = repo.addToFolder(other, mixed);
    expect(a?.playlistId).not.toBe(b?.playlistId);
    expect(repo.tree().find((p) => p.id === b?.playlistId)?.parentId).toBe(other);
  });

  it('undo takes only the new rows, which a later drop can add again', () => {
    const first = repo.addToFolder(folder, mixed);
    const later = repo.addToFolder(folder, [
      { kind: 'presentation', presentationId: deck },
      { kind: 'media', mediaId: 'picture' },
    ]);
    repo.removeItems(later?.ids ?? []);
    expect(repo.itemsOf(first?.playlistId ?? '')).toHaveLength(3);
    expect(repo.addToFolder(folder, [{ kind: 'media', mediaId: 'picture' }])?.ids).toHaveLength(1);
    expect(children()).toHaveLength(1);
  });

  it('folder deletion and restore retain the same playlist and items', () => {
    const first = repo.addToFolder(folder, mixed);
    const removed = repo.remove([folder]);
    expect(removed).toEqual([folder, first?.playlistId]);
    expect(repo.addToFolder(folder, mixed)).toBeNull();
    repo.restore(removed);
    expect(repo.addToFolder(folder, mixed)).toEqual({ playlistId: first?.playlistId, ids: [] });
    expect(repo.itemsOf(first?.playlistId ?? '')).toHaveLength(3);
  });

  it('does not create a playlist for an empty or invalid batch, or write a partial batch', () => {
    expect(repo.addToFolder(folder, [])).toBeNull();
    expect(repo.addToFolder(folder, [...mixed, { kind: 'media', mediaId: 'missing' }])).toBeNull();
    expect(children()).toEqual([]);
    const first = repo.addToFolder(folder, mixed);
    expect(
      repo.addToFolder(folder, [
        { kind: 'media', mediaId: 'picture' },
        { kind: 'media', mediaId: 'missing' },
      ]),
    ).toBeNull();
    expect(repo.itemsOf(first?.playlistId ?? '')).toHaveLength(3);
  });

  it('deduplicates an original against its playable converted copy', () => {
    db.exec(
      "INSERT INTO media_conversions (id, original_id, converted_id) VALUES ('conversion', 'clip', 'picture')",
    );
    const first = repo.addToFolder(folder, [{ kind: 'media', mediaId: 'clip' }]);
    expect(
      repo.addToFolder(folder, [
        { kind: 'media', mediaId: 'picture' },
        { kind: 'media', mediaId: 'clip' },
      ]),
    ).toEqual({ playlistId: first?.playlistId, ids: [] });
    expect(repo.itemsOf(first?.playlistId ?? '')).toHaveLength(1);
  });

  it('rejects a playlist, a template or a missing ID as the destination folder', () => {
    const list = repo.create('Placeholder playlist', null, false) ?? '';
    const template = repo.create('Placeholder template', null, false, true) ?? '';
    for (const id of [list, template, 'missing']) expect(repo.addToFolder(id, mixed)).toBeNull();
    expect(repo.itemsOf(list)).toEqual([]);
  });
});
