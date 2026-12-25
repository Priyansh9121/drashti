import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Db, openDatabase } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { SettingsRepo } from '../../db/base/settings';
import { UPLOADS_DIR } from '../../import/media/media-store';
import { ADD_FILES_SETTING, PhoneFiles } from './phone-files';

/*
 * What an earlier Drashti left of the files its phones sent (Session 54, D4), put away as this one starts, and the
 * playlists it shared with them (D3). Placeholder names and bytes only.
 */

let root = '';
let dir = '';
let db: Db;
let settings: SettingsRepo;
let playlists: PlaylistRepo;
let files: PhoneFiles;
let warned: string[] = [];

const started = () =>
  new PhoneFiles({
    settings,
    playlists,
    dir,
    log: (message) => {
      warned.push(message);
    },
  });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-phone-files-'));
  dir = join(root, 'Media', UPLOADS_DIR);
  db = openDatabase(':memory:');
  settings = new SettingsRepo(db);
  playlists = new PlaylistRepo(db);
  warned = [];
  files = started();
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A playlist shared with phones, or not, as an earlier Drashti left it (its menu for it went in alpha.31). */
const setShared = (id: string, on: boolean) =>
  db
    .prepare('UPDATE playlists SET shared_at = ? WHERE id = ?')
    .run(on ? '2026-10-20T10:00:00.000Z' : null, id);

describe('what an earlier Drashti left', () => {
  it('a new start clears what an earlier one left in the uploads folder, and turns its old switch off', () => {
    settings.set(ADD_FILES_SETTING, true);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'left-behind.part'), 'half');
    writeFileSync(join(root, 'Media', 'kept.jpg'), 'a picture of the library');
    files = started();
    expect(existsSync(dir)).toBe(false);
    expect(existsSync(join(root, 'Media', 'kept.jpg'))).toBe(true);
    expect(settings.get(ADD_FILES_SETTING)).toBe(false);
    expect(warned).toEqual([]);
  });

  it('writes nothing where nothing was left', () => {
    expect(settings.get(ADD_FILES_SETTING)).toBeUndefined();
    expect(existsSync(join(root, 'Media'))).toBe(false);
  });

  it('keeps what a phone added before: in Media with the device’s name, in Added from Phones as in any playlist', () => {
    const added = playlists.create('Added from Phones', null, false) ?? '';
    db.prepare(
      "INSERT INTO media (id, kind, name, path, from_device) VALUES ('photo', 'image', 'Placeholder photo.jpg', 'ab/photo.jpg', 'Placeholder phone')",
    ).run();
    playlists.addItems(added, null, [{ kind: 'media', mediaId: 'photo' }]);
    settings.set('network.addedFromPhones', added);
    files = started();
    expect(playlists.tree().map((n) => [n.name, n.itemCount])).toEqual([['Added from Phones', 1]]);
    expect(playlists.itemsOf(added)).toMatchObject([
      { label: 'Placeholder photo.jpg', fromDevice: 'Placeholder phone' },
    ]);
    expect(new MediaRepo(db).list()).toMatchObject([
      { name: 'Placeholder photo.jpg', fromDevice: 'Placeholder phone' },
    ]);
  });
});

describe('playlists shared with phones', () => {
  it('are those an earlier Drashti shared; a folder of playlists or a template never is', () => {
    const sunday = playlists.create('Placeholder Sunday', null, false) ?? '';
    const folder = playlists.create('Placeholder folder', null, true) ?? '';
    db.prepare(
      "INSERT INTO media (id, kind, name, path) VALUES ('clip', 'video', 'Placeholder clip.mp4', 'ab/clip.mp4')",
    ).run();
    playlists.addItems(sunday, null, [{ kind: 'media', mediaId: 'clip' }]);
    expect(files.shared()).toEqual([]);
    expect(files.sharedItems(sunday)).toBeNull();
    const template = playlists.create('Placeholder template', null, false, true) ?? '';
    for (const id of [sunday, folder, template]) setShared(id, true);
    expect(files.shared()).toEqual([
      { id: sunday, name: 'Placeholder Sunday', itemCount: 1, fromFolder: false },
    ]);
    expect(files.sharedItems(sunday)?.map((i) => i.label)).toEqual(['Placeholder clip.mp4']);
    // Deleted, it is no longer shared; brought back (Undo), it is again.
    playlists.remove([sunday]);
    expect(files.shared()).toEqual([]);
    expect(files.sharedItems(sunday)).toBeNull();
    playlists.restore([sunday]);
    expect(files.shared().map((p) => p.id)).toEqual([sunday]);
    setShared(sunday, false);
    expect(files.shared()).toEqual([]);
  });

  it('let a phone play a sound of theirs, and only while a shared playlist has it (D3)', () => {
    const sunday = playlists.create('Placeholder Sunday', null, false) ?? '';
    const other = playlists.create('Placeholder other', null, false) ?? '';
    for (const id of ['tone', 'chime'])
      db.prepare(
        `INSERT INTO media (id, kind, name, path) VALUES ('${id}', 'audio', 'Placeholder ${id}.wav', 'ab/${id}.wav')`,
      ).run();
    playlists.addItems(sunday, null, [{ kind: 'media', mediaId: 'tone' }]);
    playlists.addItems(other, null, [{ kind: 'media', mediaId: 'chime' }]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    setShared(sunday, true);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    // In a playlist that is not shared, or in none.
    expect(playlists.isSharedMedia('chime')).toBe(false);
    expect(playlists.isSharedMedia('nothing')).toBe(false);
    // Its item removed (and brought back), the playlist deleted (and brought back), then no longer shared.
    const item = playlists.itemsOf(sunday)[0]?.id ?? '';
    playlists.removeItems([item]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    playlists.restoreItems([item]);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    playlists.remove([sunday]);
    expect(playlists.isSharedMedia('tone')).toBe(false);
    playlists.restore([sunday]);
    expect(playlists.isSharedMedia('tone')).toBe(true);
    setShared(sunday, false);
    expect(playlists.isSharedMedia('tone')).toBe(false);
  });
});
