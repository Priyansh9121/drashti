import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { MediaRepo } from '../../db/media/media';
import { PresentationRepo } from '../../db/library/presentations';
import { MediaRemoval } from '../../library/media/media-removal';
import { parseFfmpegInfo } from '../../convert/plan/plan';
import { MediaStore, type MediaStoreOptions } from './media-store';
import { runRelink } from './relink';

function setup(options: Pick<MediaStoreOptions, 'readInfo'> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-relink-'));
  const mediaDir = join(dir, 'Media');
  const found = join(dir, 'Found media');
  mkdirSync(mediaDir);
  mkdirSync(join(found, 'deep'), { recursive: true });
  const db = openDatabase(join(dir, 'drashti.sqlite'));
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4, ...options });
  return { db, media, found, dir };
}

describe('runRelink', () => {
  it('fills in missing media found by name in the chosen folder, and reports the rest', async () => {
    const { db, media, found } = setup();
    const loop = media.addMissing('C:\\Media\\Loop.mov', 'video', {
      kind: 'pp7',
      path: 'C:\\Media\\Loop.mov',
    });
    const bg = media.addMissing('/Volumes/Old/Backgrounds/bg.jpg', 'image', { kind: 'pp6', path: '/x' });
    const gone = media.addMissing('/Volumes/Old/gone.mp3', 'audio', { kind: 'pp6', path: '/y' });
    writeFileSync(join(found, 'deep', 'Loop.mov'), 'loop bytes');
    writeFileSync(join(found, 'bg.jpg'), 'bg bytes');

    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    expect(run.totals).toMatchObject({ imported: 2, failed: 1, media: 2 });
    const report = new ImportRepo(db).report(run.id);
    expect(report?.items.map((i) => [i.name, i.outcome, i.target?.id])).toEqual([
      ['bg.jpg', 'imported', bg],
      ['gone.mp3', 'failed', gone],
      ['Loop.mov', 'imported', loop],
    ]);
    expect(report?.items[1]?.issues[0]?.fix).toEqual({ kind: 'relink-media', mediaId: gone });
    expect(media.missing().map((m) => m.id)).toEqual([gone]);
  });

  it('says a found file Drashti cannot play is converted by itself (Session 50)', async () => {
    const mkv = [
      "Input #0, matroska,webm, from '/x.mkv':",
      '  Stream #0:0: Video: h264 (High), yuv420p(tv, progressive), 64x48, 10 fps, 10 tbr, 1k tbn',
      '  Stream #0:1: Audio: dts (dca) (DTS), 48000 Hz, stereo, fltp, 1411 kb/s',
    ].join('\n');
    const { db, media, found } = setup({ readInfo: () => Promise.resolve(parseFfmpegInfo(mkv)) });
    const id = media.addMissing('/Volumes/Old/Placeholder loop.mkv', 'video', { kind: 'pp6', path: '/p' });
    writeFileSync(join(found, 'Placeholder loop.mkv'), 'placeholder loop');
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    const [issue] = new ImportRepo(db).report(run.id)?.items[0]?.issues ?? [];
    expect(issue).toMatchObject({
      severity: 'info',
      code: 'converting-media',
      message: expect.stringContaining(
        'H.264 video with DTS sound (Matroska). It converts it by itself',
      ) as unknown,
      fix: { kind: 'convert-media', mediaId: id },
    });
  });

  it('uses the filesystem’s equivalent filename spelling inside the chosen folder', async () => {
    const { db, media, found } = setup();
    const name = 'Placeholder caf\u00e9.png';
    writeFileSync(join(found, name.normalize('NFD')), 'placeholder picture bytes');
    // macOS accepts both Unicode spellings of this filename; filesystems that distinguish them must leave it missing.
    const nativeAlias = existsSync(join(found, name));
    const id = media.addMissing('/old/' + name, 'image', { kind: 'pp6', path: '/placeholder' });
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found, mediaIds: [id] });
    expect(run.totals).toMatchObject({ imported: nativeAlias ? 1 : 0, failed: nativeAlias ? 0 : 1 });
    expect(media.missing().map((m) => m.id)).toEqual(nativeAlias ? [] : [id]);
  });

  it('only looks for the items asked for', async () => {
    const { db, media, found } = setup();
    const a = media.addMissing('/old/a.png', 'image', { kind: 'pp6', path: '/p' });
    media.addMissing('/old/b.png', 'image', { kind: 'pp6', path: '/p' });
    writeFileSync(join(found, 'a.png'), 'a');
    writeFileSync(join(found, 'b.png'), 'b');
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found, mediaIds: [a] });
    expect(run.totals).toMatchObject({ imported: 1 });
    expect(media.missing().map((m) => m.name)).toEqual(['b.png']);
  });

  it('moves slides over when the found file is already in the media library', async () => {
    const { db, media, found } = setup();
    writeFileSync(join(found, 'same.png'), 'same bytes');
    const stored = await media.importFile(join(found, 'same.png'), {
      kind: 'media',
      path: join(found, 'same.png'),
    });
    const storedId = stored.outcome === 'failed' ? '' : stored.mediaId;
    const missingId = media.addMissing('/old/same.png', 'image', { kind: 'pp6', path: '/p' });
    const repo = new PresentationRepo(db);
    const presentationId = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Uses media',
      groups: [],
    });
    db.prepare("INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g', ?, 'G', 0)").run(
      presentationId,
    );
    db.prepare("INSERT INTO slides (id, group_id, position) VALUES ('s', 'g', 0)").run();
    db.prepare(
      "INSERT INTO elements (id, slide_id, position, kind, x, y, width, height, props) VALUES ('e', 's', 0, 'image', 0, 0, 1, 1, ?)",
    ).run(JSON.stringify({ mediaId: missingId }));

    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    expect(run.totals).toMatchObject({ imported: 1 });
    expect(db.prepare("SELECT json_extract(props, '$.mediaId') AS id FROM elements").get()).toEqual({
      id: storedId,
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 1 });
  });

  it('a missing file merged into one with the same bytes brings the points its import gave it, told so what is up moves (Session 55, Q20)', async () => {
    const { db, media, found } = setup();
    writeFileSync(join(found, 'Same loop.mov'), 'same loop bytes');
    const stored = await media.importFile(join(found, 'Same loop.mov'), {
      kind: 'media',
      path: join(found, 'Same loop.mov'),
    });
    const storedId = stored.outcome === 'failed' ? '' : stored.mediaId;
    media.takeMarkers(storedId, { startMs: 500, endMs: null, markers: [] });
    // Imported later with points, its file not found then: the points wait on the missing item.
    const missingId = media.addMissing('/old/Same loop.mov', 'video', { kind: 'pp6', path: '/p' });
    media.takeMarkers(missingId, { startMs: 2000, endMs: 6500, markers: [] });
    const told: string[][] = [];
    const run = await runRelink({
      db,
      media,
      runId: randomUUID(),
      folder: found,
      onMarked: (ids) => told.push(ids),
    });
    expect(run.totals).toMatchObject({ imported: 1 });
    expect(new MediaRepo(db).markersOf(storedId)).toMatchObject({ startMs: 2000, endMs: 6500 });
    expect(told).toEqual([[storedId]]);
    expect(new ImportRepo(db).report(run.id)?.items[0]?.message).toBe(
      `Relinked to ${join(found, 'Same loop.mov')}. Already in the library: the start and end points or markers this file was imported with are its own now.`,
    );
  });

  it('keeps a playlist’s item, an audio track and a kirtan’s recording on the missing file when it is merged, on the kept file (Session 51 review)', async () => {
    const { db, media, found } = setup();
    writeFileSync(join(found, 'Placeholder bell.mp3'), 'placeholder bell bytes');
    const stored = await media.importFile(join(found, 'Placeholder bell.mp3'), {
      kind: 'media',
      path: join(found, 'Placeholder bell.mp3'),
    });
    const storedId = stored.outcome === 'failed' ? '' : stored.mediaId;
    const missingId = media.addMissing('/old/Placeholder bell.mp3', 'audio', { kind: 'pp6', path: '/p' });
    const repo = new PresentationRepo(db);
    const presentationId = repo.insert({
      libraryId: repo.ensureLibrary('Default'),
      name: 'Placeholder kirtan',
      groups: [],
      kirtan: {},
    });
    db.prepare('UPDATE kirtans SET audio_media_id = ? WHERE presentation_id = ?').run(
      missingId,
      presentationId,
    );
    db.exec(`
      INSERT INTO playlists (id, name) VALUES ('pl', 'Placeholder list');
      INSERT INTO audio_playlists (id, name) VALUES ('ap', 'Placeholder music');
    `);
    db.prepare(
      "INSERT INTO playlist_items (id, playlist_id, position, kind, media_id, label) VALUES ('i', 'pl', 0, 'media', ?, 'Placeholder bell.mp3')",
    ).run(missingId);
    db.prepare(
      "INSERT INTO audio_playlist_tracks (id, playlist_id, media_id, position) VALUES ('t', 'ap', ?, 0)",
    ).run(missingId);

    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    expect(run.totals).toMatchObject({ imported: 1 });
    // Never deleted with the missing row: on the file that was already in the library.
    expect(db.prepare("SELECT media_id FROM playlist_items WHERE id = 'i'").get()).toEqual({
      media_id: storedId,
    });
    expect(db.prepare("SELECT media_id FROM audio_playlist_tracks WHERE id = 't'").get()).toEqual({
      media_id: storedId,
    });
    expect(
      db.prepare('SELECT audio_media_id FROM kirtans WHERE presentation_id = ?').get(presentationId),
    ).toEqual({
      audio_media_id: storedId,
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 1 });
  });

  it('still finds an ordinary missing file at its old source when that path is back', async () => {
    const { db, media, found, dir } = setup();
    const old = join(dir, 'Returned drive');
    mkdirSync(old);
    const path = join(old, 'Placeholder returned.png');
    const id = media.addMissing(path, 'image', { kind: 'pp6', path: '/placeholder' });
    writeFileSync(path, 'placeholder returned bytes');
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found, mediaIds: [id] });
    expect(run.totals).toMatchObject({ imported: 1, failed: 0 });
    expect(media.missing()).toEqual([]);
  });

  it('says when nothing is missing', async () => {
    const { db, media, found } = setup();
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    expect(run.message).toBe('No media is missing.');
  });
});

describe('Find… right after Delete… (QA24-WALLBLACK-3): a picture deleted from Media a moment ago, its file still kept for Undo', () => {
  /** A picture imported from the chosen folder, a wallpaper's, then deleted from Media (its file kept until the next start). */
  async function deleted() {
    const t = setup();
    const path = join(t.found, 'Placeholder wallpaper.png');
    writeFileSync(path, 'placeholder wallpaper bytes');
    const first = await t.media.importFile(path, { kind: 'media', path });
    if (!('mediaId' in first)) throw new Error('not imported');
    t.db.exec("INSERT INTO wallpapers (id, name, position) VALUES ('w', 'Placeholder', 0)");
    t.db
      .prepare("INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('w', 0, ?)")
      .run(first.mediaId);
    const was = t.db.prepare('SELECT path FROM media WHERE id = ?').get(first.mediaId) as { path: string };
    expect(new MediaRemoval(t.db, { onScreens: () => new Set() }).remove([first.mediaId])).toEqual([
      first.mediaId,
    ]);
    const row = () =>
      t.db
        .prepare('SELECT path, missing, deleted_at IS NOT NULL AS deleted FROM media WHERE id = ?')
        .get(first.mediaId);
    const pictures = () =>
      t.db.prepare("SELECT media_id FROM wallpaper_pictures WHERE wallpaper_id = 'w'").all();
    return { ...t, path, id: first.mediaId, was: was.path, row, pictures };
  }

  it('asked for by its id (its wallpaper’s Find…), it is looked for at once: found, back in the library as itself, its file the same', async () => {
    const { db, media, found, id, was, row, pictures } = await deleted();
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found, mediaIds: [id] });
    expect(run.message).toBeNull();
    expect(run.totals).toMatchObject({ imported: 1, failed: 0 });
    expect(new ImportRepo(db).report(run.id)?.items.map((i) => [i.name, i.outcome, i.target?.id])).toEqual([
      ['Placeholder wallpaper.png', 'imported', id],
    ]);
    expect(row()).toEqual({ path: was, missing: 0, deleted: 0 });
    expect(pictures()).toEqual([{ media_id: id }]);
  });

  it('not in the folder chosen: said so, and it stays deleted with its file (Undo still brings it back)', async () => {
    const { db, media, dir, id, was, row } = await deleted();
    const elsewhere = join(dir, 'Elsewhere');
    mkdirSync(elsewhere);
    const run = await runRelink({ db, media, runId: randomUUID(), folder: elsewhere, mediaIds: [id] });
    expect(run.totals).toMatchObject({ imported: 0, failed: 1 });
    expect(new ImportRepo(db).report(run.id)?.items[0]?.issues[0]?.message).toBe(
      'Placeholder wallpaper.png is still missing.',
    );
    expect(row()).toEqual({ path: was, missing: 0, deleted: 1 });
  });

  it('another file of its name in the folder: not taken for it (its own is still kept), and it stays deleted', async () => {
    const { db, media, dir, id, was, row } = await deleted();
    const other = join(dir, 'Other');
    mkdirSync(other);
    writeFileSync(join(other, 'Placeholder wallpaper.png'), 'other placeholder bytes');
    const run = await runRelink({ db, media, runId: randomUUID(), folder: other, mediaIds: [id] });
    expect(run.totals).toMatchObject({ imported: 0, failed: 1 });
    expect(new ImportRepo(db).report(run.id)?.items[0]?.message).toBe(
      'Placeholder wallpaper.png in that folder is a different file from the one deleted from Media.',
    );
    expect(row()).toEqual({ path: was, missing: 0, deleted: 1 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 1 });
  });

  it('a Find… of the whole library (no ids) leaves what was deleted alone, as before', async () => {
    const { db, media, found, was, row } = await deleted();
    const run = await runRelink({ db, media, runId: randomUUID(), folder: found });
    expect(run.message).toBe('No media is missing.');
    expect(row()).toEqual({ path: was, missing: 0, deleted: 1 });
  });
  it('Find restores the playlist row removed by the same Delete as the wallpaper picture', async () => {
    const t = setup();
    const path = join(t.found, 'Placeholder shared.png');
    writeFileSync(path, 'placeholder shared bytes');
    const imported = await t.media.importFile(path, { kind: 'media', path });
    if (imported.outcome === 'failed') throw new Error(imported.issue.message);
    t.db.exec(
      "INSERT INTO playlists (id, name) VALUES ('pl', 'Placeholder'); INSERT INTO wallpapers (id, name, position) VALUES ('w', 'Placeholder', 0)",
    );
    t.db
      .prepare(
        "INSERT INTO playlist_items (id, playlist_id, position, kind, media_id) VALUES ('item', 'pl', 0, 'media', ?)",
      )
      .run(imported.mediaId);
    t.db
      .prepare("INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('w', 0, ?)")
      .run(imported.mediaId);
    new MediaRemoval(t.db, { onScreens: () => new Set() }).remove([imported.mediaId]);
    expect(
      (await runRelink({ ...t, runId: randomUUID(), folder: t.found, mediaIds: [imported.mediaId] })).totals,
    ).toMatchObject({ imported: 1, failed: 0 });
    expect(t.db.prepare("SELECT deleted_at FROM playlist_items WHERE id = 'item'").get()).toEqual({
      deleted_at: null,
    });
    expect(t.db.prepare('SELECT media_id FROM wallpaper_pictures').all()).toEqual([
      { media_id: imported.mediaId },
    ]);
  });
});
