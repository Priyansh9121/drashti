import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ExportFileResult } from '../../../shared/library/export-file';
import { openDatabase } from '../../db/base/database';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { copyInto, placeCombined, type CombineIntoDeps } from './combine-into';

/*
 * Combine videos… from the open playlist (combine27, the owner's O30 "A, after them"; the lead's 21:55 ruling): the
 * new video, once listed in Media, goes into that playlist right after the last of the chosen rows still there, as the
 * playlist stands at the finish. Main reads the playlist and its rows itself and trusts neither id it was given. A
 * playlist library in memory, three placeholder videos in it, and stand-ins for the followed folder and the copy.
 */
function setUp() {
  const db = openDatabase(':memory:');
  const playlists = new PlaylistRepo(db);
  for (const id of ['a', 'b', 'c', 'made'])
    db.prepare("INSERT INTO media (id, kind, name, path) VALUES (?, 'video', ?, ?)").run(
      id,
      `Placeholder ${id}.mp4`,
      `${id}.mp4`,
    );
  const id = playlists.create('Placeholder playlist', null, false) ?? '';
  const [a = '', b = '', c = ''] = playlists.addItems(id, null, [
    { kind: 'media', mediaId: 'a' },
    { kind: 'media', mediaId: 'b' },
    { kind: 'media', mediaId: 'c' },
  ]);
  const lines: string[] = [];
  const changed = vi.fn<(playlistId: string) => void>();
  const smart = {
    folder: vi.fn<(playlistId: string, nearItemId: string | null) => Promise<string | null>>(() =>
      Promise.resolve(null),
    ),
    kept: vi.fn<(playlistId: string, file: string, itemId: string) => Promise<boolean>>(() =>
      Promise.resolve(true),
    ),
  };
  const copy = vi.fn<(mediaId: string, dir: string) => Promise<ExportFileResult>>((_mediaId, dir) =>
    Promise.resolve({ ok: true, path: `${dir}/Placeholder a + Placeholder b.mp4` }),
  );
  const deps: CombineIntoDeps = { playlists, smart, copy, changed, log: (line) => lines.push(line) };
  /** The playlist's rows, by the video each shows. */
  const order = () => playlists.itemsOf(id).map((i) => (i.kind === 'media' ? i.mediaId : i.kind));
  const made = () => playlists.itemsOf(id).find((i) => i.kind === 'media' && i.mediaId === 'made')?.id;
  return { db, playlists, id, rows: { a, b, c }, deps, lines, changed, smart, copy, order, made };
}

describe('a combined video goes into the playlist it was combined from (combine27)', () => {
  it('appends Media combines to a selected playlist, including an empty playlist', async () => {
    const t = setUp();
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [] }, 'made');
    expect(t.order()).toEqual(['a', 'b', 'c', 'made']);
    expect(t.changed).toHaveBeenCalledExactlyOnceWith(t.id);
    const empty = t.playlists.create('Empty destination', null, false) ?? '';
    await placeCombined(t.deps, { playlistId: empty, itemIds: [] }, 'made');
    expect(t.playlists.itemsOf(empty)).toMatchObject([{ kind: 'media', mediaId: 'made' }]);
    expect(t.changed).toHaveBeenLastCalledWith(empty);
    t.db.close();
  });

  it('right after the last chosen row, as the playlist stands at the finish; the window hears of it', async () => {
    const t = setUp();
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a, t.rows.b] }, 'made');
    expect(t.order()).toEqual(['a', 'b', 'made', 'c']);
    expect(t.changed).toHaveBeenCalledExactlyOnceWith(t.id);
    expect(t.lines).toEqual([]);
  });

  it('eleven or more videos chosen: the window names the ten taken, and the new row goes after the tenth, before the eleventh (the lead 09:02)', async () => {
    const t = setUp();
    const more = Array.from({ length: 9 }, (_, i) => `v${String(i)}`);
    for (const id of more)
      t.db
        .prepare("INSERT INTO media (id, kind, name, path) VALUES (?, 'video', ?, ?)")
        .run(id, `Placeholder ${id}.mp4`, `${id}.mp4`);
    const added = t.playlists.addItems(
      t.id,
      null,
      more.map((mediaId) => ({ kind: 'media' as const, mediaId })),
    );
    // Twelve rows: a, b, c, v0 … v8. The ten taken are a … v6; v7 and v8 were left out, and stay after it.
    const taken = [t.rows.a, t.rows.b, t.rows.c, ...added].slice(0, 10);
    await placeCombined(t.deps, { playlistId: t.id, itemIds: taken }, 'made');
    expect(t.order()).toEqual(['a', 'b', 'c', 'v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'made', 'v7', 'v8']);
  });

  it('a chosen row moved meanwhile counts where it is now; the order the window sent never matters', async () => {
    const t = setUp();
    expect(t.playlists.moveItems(t.id, [t.rows.a], 2)).toBe(true);
    expect(t.order()).toEqual(['b', 'c', 'a']);
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a, t.rows.b] }, 'made');
    expect(t.order()).toEqual(['b', 'c', 'a', 'made']);
    const u = setUp();
    await placeCombined(u.deps, { playlistId: u.id, itemIds: [u.rows.b, u.rows.a] }, 'made');
    expect(u.order()).toEqual(['a', 'b', 'made', 'c']);
  });

  it('some chosen rows removed meanwhile: after the last one left; every one removed: at the end', async () => {
    const t = setUp();
    t.playlists.removeItems([t.rows.b]);
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a, t.rows.b] }, 'made');
    expect(t.order()).toEqual(['a', 'made', 'c']);
    const u = setUp();
    u.playlists.removeItems([u.rows.a, u.rows.b]);
    await placeCombined(u.deps, { playlistId: u.id, itemIds: [u.rows.a, u.rows.b] }, 'made');
    expect(u.order()).toEqual(['c', 'made']);
    expect(u.changed).toHaveBeenCalledOnce();
  });

  it('never trusts the window: rows not in the playlist count as removed, and a playlist it does not have is Media only', async () => {
    const t = setUp();
    const other = t.playlists.create('Placeholder other playlist', null, false) ?? '';
    const [elsewhere = ''] = t.playlists.addItems(other, null, [{ kind: 'media', mediaId: 'c' }]);
    await placeCombined(
      t.deps,
      { playlistId: t.id, itemIds: [t.rows.a, elsewhere, 'placeholder-unknown'] },
      'made',
    );
    expect(t.order()).toEqual(['a', 'made', 'b', 'c']);
    const u = setUp();
    await placeCombined(u.deps, { playlistId: 'placeholder-unknown', itemIds: [u.rows.a] }, 'made');
    const folder = u.playlists.create('Placeholder folder', null, true) ?? '';
    await placeCombined(u.deps, { playlistId: folder, itemIds: [u.rows.a] }, 'made');
    expect(u.order()).toEqual(['a', 'b', 'c']);
    expect(u.changed).not.toHaveBeenCalled();
    expect(u.smart.folder).not.toHaveBeenCalled();
    expect(u.copy).not.toHaveBeenCalled();
  });

  it('the playlist deleted meanwhile: Media only, no file copied, nothing said or logged as a failure', async () => {
    const t = setUp();
    expect(t.playlists.remove([t.id])).toEqual([t.id]);
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a] }, 'made');
    expect(t.made()).toBeUndefined();
    expect(t.changed).not.toHaveBeenCalled();
    expect(t.smart.folder).not.toHaveBeenCalled();
    expect(t.copy).not.toHaveBeenCalled();
    expect(t.lines).toEqual([]);
  });

  it('a playlist that follows a folder: the file is copied where the folder side says, and remembered with the new row', async () => {
    const t = setUp();
    t.smart.folder.mockResolvedValue('/placeholder-followed/Week 1');
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a, t.rows.b] }, 'made');
    expect(t.smart.folder).toHaveBeenCalledExactlyOnceWith(t.id, t.rows.b);
    expect(t.copy).toHaveBeenCalledExactlyOnceWith('made', '/placeholder-followed/Week 1');
    expect(t.smart.kept).toHaveBeenCalledExactlyOnceWith(
      t.id,
      '/placeholder-followed/Week 1/Placeholder a + Placeholder b.mp4',
      t.made(),
    );
    expect(t.lines).toEqual([]);
  });

  it('every chosen row removed in a followed playlist: the folder side is asked with no row', async () => {
    const t = setUp();
    t.playlists.removeItems([t.rows.a]);
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a] }, 'made');
    expect(t.smart.folder).toHaveBeenCalledExactlyOnceWith(t.id, null);
  });

  it('no folder (not followed, gone, full or outside it): no copy; a copy that fails: the row stays, one log line', async () => {
    const t = setUp();
    await placeCombined(t.deps, { playlistId: t.id, itemIds: [t.rows.a] }, 'made');
    expect(t.copy).not.toHaveBeenCalled();
    expect(t.smart.kept).not.toHaveBeenCalled();
    const u = setUp();
    u.smart.folder.mockResolvedValue('/placeholder-followed');
    u.copy.mockResolvedValue({ ok: false, message: 'Placeholder: no space.' });
    await placeCombined(u.deps, { playlistId: u.id, itemIds: [u.rows.a] }, 'made');
    expect(u.order()).toEqual(['a', 'made', 'b', 'c']);
    expect(u.smart.kept).not.toHaveBeenCalled();
    expect(u.lines).toHaveLength(1);
    expect(u.lines[0]).not.toMatch(/placeholder-followed|Placeholder a/u);
  });

  it('the library busy (a write that throws): never throws, one log line, Media keeps the video', async () => {
    const t = setUp();
    const busy: CombineIntoDeps = {
      ...t.deps,
      playlists: {
        activePlaylist: (id) => t.playlists.activePlaylist(id),
        itemsOf: (id) => t.playlists.itemsOf(id),
        addItems: () => {
          throw new Error('Placeholder: database is locked');
        },
      },
    };
    await expect(
      placeCombined(busy, { playlistId: t.id, itemIds: [t.rows.a] }, 'made'),
    ).resolves.toBeUndefined();
    expect(t.lines).toHaveLength(1);
    expect(t.lines[0]).not.toMatch(/locked/u);
  });
});

describe('the copy into a followed folder (combine27)', () => {
  it('is Export…’s copy: a free name beside a file already there, never over it, Media’s file unchanged', async () => {
    const root = await mkdtemp(join(tmpdir(), 'drashti-combine-into-'));
    try {
      const library = join(root, 'library.mp4');
      const folder = join(root, 'Followed');
      await writeFile(library, 'placeholder combined video');
      await mkdir(folder);
      await writeFile(join(folder, 'Placeholder a + Placeholder b.mp4'), 'already there');
      const video = (id: string) =>
        id === 'made' ? { path: library, name: 'Placeholder a + Placeholder b.mp4' } : null;
      const made = await copyInto(video, 'made', folder);
      expect(made).toEqual({ ok: true, path: join(folder, 'Placeholder a + Placeholder b (2).mp4') });
      expect(await readFile(join(folder, 'Placeholder a + Placeholder b.mp4'), 'utf8')).toBe('already there');
      expect(await readFile(join(folder, 'Placeholder a + Placeholder b (2).mp4'), 'utf8')).toBe(
        'placeholder combined video',
      );
      expect(await readFile(library, 'utf8')).toBe('placeholder combined video');
      // Gone from Media meanwhile: nothing copied.
      expect((await copyInto(video, 'placeholder-gone', folder)).ok).toBe(false);
      expect((await readdir(folder)).sort()).toEqual([
        'Placeholder a + Placeholder b (2).mp4',
        'Placeholder a + Placeholder b.mp4',
      ]);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  /** The new video renamed in Media to each name before its copy: a real copy through placeCombined each time. */
  async function copiedRenamed(names: string[]) {
    const root = await mkdtemp(join(tmpdir(), 'drashti-combine-into-'));
    try {
      const library = join(root, 'library.mp4');
      const folder = join(root, 'Followed', 'Week 1');
      await writeFile(library, 'placeholder combined video');
      await mkdir(join(folder, 'Placeholder sub'), { recursive: true });
      for (const name of names) {
        const t = setUp();
        t.db.prepare('UPDATE media SET name = ?, path = ? WHERE id = ?').run(name, library, 'made');
        const video = (id: string) =>
          (t.db.prepare('SELECT path, name FROM media WHERE id = ?').get(id) as
            { path: string; name: string } | undefined) ?? null;
        t.smart.folder.mockResolvedValue(folder);
        const copy = (mediaId: string, dir: string) => copyInto(video, mediaId, dir);
        await placeCombined({ ...t.deps, copy }, { playlistId: t.id, itemIds: [t.rows.a] }, 'made');
        expect(t.order(), `${name}: the row is added`).toEqual(['a', 'made', 'b', 'c']);
        expect(t.lines, `${name}: one log line`).toHaveLength(1);
        expect(t.smart.kept, `${name}: nothing remembered`).not.toHaveBeenCalled();
      }
      expect((await readdir(root)).sort(), 'nothing beside the followed folder').toEqual([
        'Followed',
        'library.mp4',
      ]);
      expect(await readdir(join(root, 'Followed')), 'nothing beside it, one up').toEqual(['Week 1']);
      expect(await readdir(folder), 'no copy in the folder itself').toEqual(['Placeholder sub']);
      expect(await readdir(join(folder, 'Placeholder sub')), 'nor in a folder inside it').toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  it('a name that would reach another folder, renamed so in Media meanwhile: no copy, none outside the folder, one log line, and the row is still added (reviewer27 SHOULD-1)', async () => {
    await copiedRenamed(['../../Placeholder outside', 'Placeholder sub/Placeholder inner']);
  });

  it('a Windows-style name, a backslash folder in it: no copy on either system, one log line, and the row is still added (the lead 09:5x)', async () => {
    await copiedRenamed(['..\\Placeholder outside', 'Placeholder sub\\Placeholder inner']);
  });

  /** The new video, so named in Media, copied into a followed folder: the copy's name there, and what the folder holds. */
  async function copiedAs(name: string, library = 'library.mp4') {
    const root = await mkdtemp(join(tmpdir(), 'drashti-combine-into-'));
    try {
      const file = join(root, library);
      const folder = join(root, 'Followed');
      await writeFile(file, 'placeholder combined video');
      await mkdir(folder);
      const made = await copyInto((id) => (id === 'made' ? { path: file, name } : null), 'made', folder);
      return {
        named: made.ok && made.path !== null ? relative(folder, made.path) : null,
        files: (await readdir(folder)).sort(),
      };
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  it('a name with ":", on Windows a hidden stream of another file: the copy is named by Import from a Link’s rule (the lead 10:3x, SHOULD-2)', async () => {
    expect(await copiedAs('Sabha: Day 1.mp4')).toEqual({
      named: 'Sabha_ Day 1.mp4',
      files: ['Sabha_ Day 1.mp4'],
    });
  });

  it('a Windows device’s name gets "_" first, never the device (SHOULD-2)', async () => {
    expect(await copiedAs('NUL.mp4')).toEqual({ named: '_NUL.mp4', files: ['_NUL.mp4'] });
    expect(await copiedAs('com1')).toEqual({ named: '_com1.mp4', files: ['_com1.mp4'] });
  });

  it('trailing dots and spaces go from a library file with no extension: "clip"; a name left with nothing gets no copy (SHOULD-2)', async () => {
    expect(await copiedAs('clip. ', 'library')).toEqual({ named: 'clip', files: ['clip'] });
    expect(await copiedAs('. .', 'library')).toEqual({ named: null, files: [] });
  });

  it('a name already safe on both systems is kept as it is, "clip. " ending in its own ".mp4" too (SHOULD-2)', async () => {
    expect(await copiedAs('Placeholder a + Placeholder b.mp4')).toEqual({
      named: 'Placeholder a + Placeholder b.mp4',
      files: ['Placeholder a + Placeholder b.mp4'],
    });
    expect(await copiedAs('clip. ')).toEqual({ named: 'clip. .mp4', files: ['clip. .mp4'] });
  });
});
