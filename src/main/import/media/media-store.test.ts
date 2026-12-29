import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseFfmpegInfo } from '../../convert/plan/plan';
import { readInfo } from '../../convert/plan/read-info';
import { openDatabase } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { MediaRemoval } from '../../library/media/media-removal';
import type { DisplayResult } from '../../media/pictures/display-copies';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { MediaStore, type MediaStoreOptions } from './media-store';

const GiB = 1024 ** 3;

function setup(freeBytes = 100 * GiB) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-media-'));
  const mediaDir = join(dir, 'Media');
  const sourceDir = join(dir, 'source');
  mkdirSync(mediaDir);
  mkdirSync(sourceDir);
  const db = openDatabase(':memory:');
  const store = new MediaStore(db, { dir: mediaDir, freeBytes: () => freeBytes });
  const file = (name: string, content: string) => {
    const path = join(sourceDir, name);
    writeFileSync(path, content);
    return path;
  };
  return { db, store, mediaDir, file };
}

const sha = (content: string) => createHash('sha256').update(content).digest('hex');
const storedFiles = (mediaDir: string) =>
  readdirSync(mediaDir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);

describe('MediaStore', () => {
  it('waits for Main to prepare a new picture before it is staged as ready', async () => {
    const t = setup();
    let finish!: (result: { ok: false; message: string }) => void;
    const prepareDisplay = vi.fn(
      () =>
        new Promise<{ ok: false; message: string }>((done) => {
          finish = done;
        }),
    );
    const store = new MediaStore(t.db, { dir: t.mediaDir, prepareDisplay });
    // A picture that plays as it is (a PNG's own first bytes).
    const path = t.file('Placeholder new.png', '');
    writeFileSync(
      path,
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]),
    );
    let settled = false;
    const staged = store.stage(path).then((result) => {
      settled = true;
      return result;
    });
    await vi.waitFor(() => expect(prepareDisplay).toHaveBeenCalledOnce());
    expect(settled).toBe(false);
    finish({ ok: false, message: 'Could not prepare the display copy.' });
    expect(await staged).toMatchObject({ ok: false, issue: { code: 'picture-display' } });
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 0 });
    // Nor does its copy stay on the drive, where no row would ever name it.
    expect(storedFiles(t.mediaDir)).toEqual([]);

    // One that is in the library keeps its file, whatever its screen copy says.
    await new MediaStore(t.db, { dir: t.mediaDir }).importFile(path, { kind: 'media', path });
    const kept = storedFiles(t.mediaDir);
    expect(kept).toHaveLength(1);
    const again = store.stage(path);
    await vi.waitFor(() => expect(prepareDisplay).toHaveBeenCalledTimes(2));
    finish({ ok: false, message: 'Could not prepare the display copy.' });
    expect(await again).toMatchObject({ ok: false });
    expect(storedFiles(t.mediaDir)).toEqual(kept);
  });

  it('takes no picture whose file another let go of meanwhile, with their one screen copy done (security reading 98-1)', async () => {
    const t = setup();
    const ends: ((result: DisplayResult) => void)[] = [];
    const prepareDisplay = vi.fn(
      () =>
        new Promise<DisplayResult>((done) => {
          ends.push(done);
        }),
    );
    const path = t.file('Placeholder shared.png', '');
    writeFileSync(
      path,
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]),
    );
    // An import and the slide editor, each with the same photo.
    const [one, other] = [1, 2].map(() => new MediaStore(t.db, { dir: t.mediaDir, prepareDisplay }));
    const first = one?.stage(path);
    await vi.waitFor(() => expect(prepareDisplay).toHaveBeenCalledTimes(1));
    const second = other?.stage(path);
    await vi.waitFor(() => expect(prepareDisplay).toHaveBeenCalledTimes(2));
    ends[0]?.({ ok: false, message: 'Placeholder: let go.' });
    expect(await first).toMatchObject({ ok: false });
    ends[1]?.({ ok: true, copy: null });
    expect(await second).toMatchObject({
      ok: false,
      issue: {
        code: 'picture-display',
        message: expect.stringMatching(/Try importing it again\.$/u) as string,
      },
    });
    expect(storedFiles(t.mediaDir)).toEqual([]);
  });

  it('asks for a screen copy only of a picture that plays as it is: a HEIC FFmpeg did not read is imported as before, to be converted (wave-1 full run, convert.spec.ts:36)', async () => {
    const t = setup();
    const prepareDisplay = vi.fn(() =>
      Promise.resolve({ ok: false as const, message: 'The picture header could not be read.' }),
    );
    // No FFmpeg read here (none, or it failed or took too long): the stored copy's own header says.
    const store = new MediaStore(t.db, { dir: t.mediaDir, prepareDisplay });
    const path = t.file('Placeholder photo.heic', '');
    writeFileSync(
      path,
      Buffer.concat([
        Buffer.from([0, 0, 0, 0x18]),
        Buffer.from('ftypheic'),
        Buffer.alloc(4),
        Buffer.from('mif1heic'),
        Buffer.alloc(32),
      ]),
    );
    expect(await store.stage(path)).toMatchObject({
      ok: true,
      staged: { kind: 'image', probe: { playable: false, kind: 'image' } },
    });
    expect(prepareDisplay).not.toHaveBeenCalled();
  });

  it('lists only what was imported as media: a page Drashti drew is not, until the same picture is dropped in on its own (Session 26a)', async () => {
    const { db, store, file } = setup();
    const page = file('page-0001.png', 'placeholder page bytes');
    const stage = await store.stage(page);
    if (!stage.ok) throw new Error('not staged');
    const drawn = store.addStaged(stage.staged, { kind: 'drashti', path: '/decks/Katha.pdf#page=1' });
    const listed = () => new MediaRepo(db).list().map((m) => m.id);
    expect(listed()).toEqual([]);
    // The same bytes dropped in as a picture: the shared row is listed from then on.
    const same = file('Placeholder same picture.png', 'placeholder page bytes');
    const again = await store.importFile(same, { kind: 'media', path: same });
    expect(again).toMatchObject({ outcome: 'skipped', mediaId: drawn.mediaId });
    expect(listed()).toEqual([drawn.mediaId]);
    // And a deck drawing a page already listed leaves it listed.
    const other = file('Placeholder photo.png', 'placeholder photo bytes');
    const photo = await store.importFile(other, { kind: 'media', path: other });
    const stage2 = await store.stage(other);
    if (!stage2.ok || !('mediaId' in photo)) throw new Error('not staged');
    store.addStaged(stage2.staged, { kind: 'drashti', path: '/decks/Other.pdf#page=4' });
    expect(listed().sort()).toEqual([drawn.mediaId, photo.mediaId].sort());
  });

  it('brings deleted media back to life when the same file is imported again, even once its file has gone (Session 26a)', async () => {
    const { db, store, mediaDir, file } = setup();
    const path = file('Placeholder darshan.png', 'placeholder picture bytes');
    const first = await store.importFile(path, { kind: 'media', path });
    if (!('mediaId' in first)) throw new Error('not imported');
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    removal.remove([first.mediaId]);
    // Imported again before the next start: the same item, no longer deleted.
    const again = await store.importFile(path, { kind: 'media', path });
    expect(again).toMatchObject({ outcome: 'imported', mediaId: first.mediaId });
    expect(db.prepare('SELECT deleted_at FROM media').get()).toEqual({ deleted_at: null });
    // Deleted, gone for good at a start (its file removed), then imported again: back with a file.
    removal.remove([first.mediaId]);
    expect(await removal.purge(mediaDir, new Set())).toBe(1);
    expect(storedFiles(mediaDir)).toEqual([]);
    const third = await store.importFile(path, { kind: 'media', path });
    expect(third).toMatchObject({ outcome: 'imported', mediaId: first.mediaId });
    expect(db.prepare("SELECT path <> '' AS has, missing, deleted_at FROM media").get()).toEqual({
      has: 1,
      missing: 0,
      deleted_at: null,
    });
    expect(storedFiles(mediaDir)).toHaveLength(1);
    // Imported once more, nothing deleted: as before, skipped.
    expect(await store.importFile(path, { kind: 'media', path })).toMatchObject({ outcome: 'skipped' });
  });

  /** A video in the library as a person leaves it: trimmed, edited, played, captioned, used on a slide's cue and in a playlist. */
  const usedVideo = async (t: ReturnType<typeof setup>) => {
    const path = t.file('Placeholder old name.mp4', 'placeholder katha bytes');
    const first = await t.store.importFile(path, { kind: 'media', path });
    if (first.outcome === 'failed') throw new Error(first.issue.message);
    const id = first.mediaId;
    t.db
      .prepare(
        `UPDATE media SET markers = '{"startMs":2000,"endMs":9000,"markers":[{"id":"m","name":"Placeholder","atMs":3000}]}',
           playback = '{"bass":3}', even_loudness = 0, play_count = 7, last_played_at = '2026-12-01', resume_ms = 5000,
           resume_at = '2026-12-01', video_edit = '{"placeholder":true}', video_edit_revision = 3,
           video_edit_ready_revision = 3, video_edit_thumbnail = x'ff', dropped_at = '2026-12-01',
           from_device = 'Placeholder phone', caption_choice = 'c', duration_ms = 10000 WHERE id = ?`,
      )
      .run(id);
    t.db
      .prepare(
        "INSERT INTO video_caption_tracks (media_id, id, language, automatic, name, cues) VALUES (?, 'c', 'en', 0, 'Placeholder', '[]')",
      )
      .run(id);
    t.db.exec(`
      INSERT INTO libraries (id, name) VALUES ('lib', 'Placeholder');
      INSERT INTO presentations (id, library_id, name) VALUES ('p', 'lib', 'Placeholder');
      INSERT INTO slide_groups (id, presentation_id, name, position) VALUES ('g', 'p', 'Placeholder', 0);
      INSERT INTO slides (id, group_id, position) VALUES ('s', 'g', 0);
      INSERT INTO playlists (id, name) VALUES ('pl', 'Placeholder');
    `);
    t.db
      .prepare(
        "INSERT INTO slide_cues (id, slide_id, position, kind, media_id) VALUES ('cue', 's', 0, 'background', ?)",
      )
      .run(id);
    t.db
      .prepare(
        "INSERT INTO playlist_items (id, playlist_id, position, kind, media_id, label) VALUES ('row', 'pl', 0, 'media', ?, 'Placeholder old name.mp4')",
      )
      .run(id);
    t.db
      .prepare("INSERT INTO playlist_trim_resets (item_id, original_id, start_ms) VALUES ('row', ?, 2000)")
      .run(id);
    return { id, removal: new MediaRemoval(t.db, { onScreens: () => new Set() }) };
  };
  /** Everything of the row but when it was changed and its edit's revision, which only ever goes up. */
  const all = (t: ReturnType<typeof setup>, id: string) => {
    const {
      updated_at: _,
      video_edit_revision: revision,
      video_edit_ready_revision: ready,
      ...rest
    } = t.db.prepare('SELECT * FROM media WHERE id = ?').get(id) as Record<string, unknown>;
    return {
      ...rest,
      editReady: revision === ready,
      captions: t.db.prepare('SELECT id, name FROM video_caption_tracks').all(),
      resets: t.db.prepare('SELECT * FROM playlist_trim_resets').all(),
      row: t.db.prepare("SELECT label, deleted_at FROM playlist_items WHERE id = 'row'").get(),
    };
  };

  it.each([false, true])(
    'a video deleted and added again is a new item: its new name, no trim, edit or markers; what points at it finds it (purged: %s)',
    async (purged) => {
      const t = setup();
      const { id, removal } = await usedVideo(t);
      removal.remove([id]);
      if (purged) await removal.purge(t.mediaDir, new Set());
      const again = t.file('Placeholder new name.mp4', 'placeholder katha bytes');
      const added = await t.store.importFile(again, { kind: 'media', path: again });
      expect(added).toMatchObject({ outcome: 'imported', mediaId: id, name: 'Placeholder new name.mp4' });
      expect(added).not.toHaveProperty('addedAs');
      expect(all(t, id)).toMatchObject({
        name: 'Placeholder new name.mp4',
        source_path: again,
        deleted_at: null,
        missing: 0,
        markers: null,
        playback: null,
        even_loudness: 1,
        play_count: 0,
        last_played_at: null,
        resume_ms: null,
        resume_at: null,
        video_edit: null,
        video_edit_copy_id: null,
        video_edit_thumbnail: null,
        dropped_at: null,
        from_device: null,
        caption_choice: null,
        // Its bytes' own.
        duration_ms: 10000,
        editReady: true,
        captions: [],
        // The deleted row stays out of its playlist.
        row: { deleted_at: expect.any(String) as string },
      });
      // A copy still being made for the edit that went is taken by nobody.
      expect(t.db.prepare('SELECT video_edit_revision AS r FROM media WHERE id = ?').get(id)).toEqual({
        r: 4,
      });
      // The slide's background is there again.
      expect(t.db.prepare('SELECT media_id FROM slide_cues').get()).toEqual({ media_id: id });
      expect(new MediaRepo(t.db).asCue(id)).toMatchObject({ missing: false });
      expect(storedFiles(t.mediaDir)).toHaveLength(1);
    },
  );

  it('Undo of the deletion brings everything back as it was, also once the file was added again', async () => {
    const t = setup();
    const { id, removal } = await usedVideo(t);
    const was = all(t, id);
    removal.remove([id]);
    expect(removal.restore([id])).toEqual([id]);
    expect(all(t, id)).toEqual(was);
    // Added again between, twice, each time trimmed anew and deleted: each Undo gives what that deletion took.
    removal.remove([id]);
    const again = t.file('Placeholder new name.mp4', 'placeholder katha bytes');
    await t.store.importFile(again, { kind: 'media', path: again });
    t.db.prepare(`UPDATE media SET markers = '{"startMs":1,"endMs":2,"markers":[]}' WHERE id = ?`).run(id);
    const second = all(t, id);
    removal.remove([id]);
    await t.store.importFile(again, { kind: 'media', path: again });
    // One Drashti takes back by itself is no step of Undo.
    removal.remove([id], false);
    expect(removal.restore([id])).toEqual([id]);
    expect(all(t, id)).toEqual(second);
    expect(removal.restore([id])).toEqual([id]);
    expect(all(t, id)).toEqual(was);
    // Nothing left to undo.
    expect(removal.restore([id])).toEqual([]);
  });

  it('a deck that holds a deleted picture brings it back without its old look, under the name it was known by', async () => {
    const { db, store, file } = setup();
    const path = file('Placeholder known.png', 'placeholder deck picture');
    const first = await store.importFile(path, { kind: 'media', path });
    if (first.outcome === 'failed') throw new Error(first.issue.message);
    db.prepare(`UPDATE media SET look = '{"brightness":0.5}' WHERE id = ?`).run(first.mediaId);
    new MediaRemoval(db, { onScreens: () => new Set() }).remove([first.mediaId]);
    const inside = file('image1.png', 'placeholder deck picture');
    expect(await store.importFile(inside, { kind: 'drashti', path: '/decks/Other.pptx' })).toMatchObject({
      outcome: 'imported',
      mediaId: first.mediaId,
      name: 'Placeholder known.png',
    });
    expect(db.prepare('SELECT name, look, source_path, deleted_at FROM media').get()).toEqual({
      name: 'Placeholder known.png',
      look: null,
      source_path: path,
      deleted_at: null,
    });
  });

  it('the same file under another name: one file, the library’s name kept, and the name it was added by told', async () => {
    const { db, store, mediaDir, file } = setup();
    const path = file('Placeholder known.mp4', 'placeholder same bytes');
    const first = await store.importFile(path, { kind: 'media', path });
    if (first.outcome === 'failed') throw new Error(first.issue.message);
    db.prepare(`UPDATE media SET markers = '{"startMs":1,"endMs":2,"markers":[]}'`).run();
    const other = file('Placeholder other.mp4', 'placeholder same bytes');
    expect(await store.importFile(other, { kind: 'media', path: other })).toMatchObject({
      outcome: 'skipped',
      mediaId: first.mediaId,
      name: 'Placeholder known.mp4',
      addedAs: 'Placeholder other.mp4',
    });
    // By its own name, or by a hash: nothing else to say.
    const hashed = file(`${'ab12'.repeat(16)}.mp4`, 'placeholder same bytes');
    for (const same of [path, hashed])
      expect(await store.importFile(same, { kind: 'media', path: same })).not.toHaveProperty('addedAs');
    expect(db.prepare("SELECT name, markers <> '' AS trimmed FROM media").all()).toEqual([
      { name: 'Placeholder known.mp4', trimmed: 1 },
    ]);
    expect(storedFiles(mediaDir)).toHaveLength(1);
  });

  it('a file called by a hash gets a readable name, and its real one, with its playlist rows, once it is added by that', async () => {
    const { db, store, file } = setup();
    const hash = 'ab12'.repeat(16);
    const path = file(`${hash}.mp4`, 'placeholder carried bytes');
    const first = await store.importFile(path, { kind: 'media', path });
    if (first.outcome === 'failed') throw new Error(first.issue.message);
    expect(first.name).toMatch(/^Video, \d{1,2} \p{L}{3,4} \d{4}\.mp4$/u);
    // One an earlier Drashti kept by its hash.
    db.prepare('UPDATE media SET name = ? WHERE id = ?').run(`${hash}.mp4`, first.mediaId);
    db.exec("INSERT INTO playlists (id, name) VALUES ('pl', 'Placeholder')");
    const row = db.prepare(
      "INSERT INTO playlist_items (id, playlist_id, position, kind, media_id, label) VALUES (?, 'pl', 0, 'media', ?, ?)",
    );
    row.run('its', first.mediaId, `${hash}.mp4`);
    row.run('own', first.mediaId, 'Placeholder own label');
    const real = file('Placeholder real.mp4', 'placeholder carried bytes');
    expect(await store.importFile(real, { kind: 'media', path: real })).toMatchObject({
      outcome: 'skipped',
      name: 'Placeholder real.mp4',
    });
    expect(db.prepare('SELECT label FROM playlist_items ORDER BY id').all()).toEqual([
      { label: 'Placeholder real.mp4' },
      { label: 'Placeholder own label' },
    ]);
  });

  it('finds deleted media gone at a start again with Find missing media…: the same item, back everywhere (QA24-WALLBLACK-1)', async () => {
    const { db, store, mediaDir, file } = setup();
    const path = file('Placeholder wallpaper.png', 'placeholder wallpaper bytes');
    const first = await store.importFile(path, { kind: 'media', path });
    if (!('mediaId' in first)) throw new Error('not imported');
    // A wallpaper's picture (it points at the item by its id, as slides and playlists do).
    db.exec("INSERT INTO wallpapers (id, name, position) VALUES ('placeholder-wallpaper', 'Placeholder', 0)");
    db.prepare(
      "INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('placeholder-wallpaper', 0, ?)",
    ).run(first.mediaId);
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    removal.remove([first.mediaId]);
    expect(await removal.purge(mediaDir, new Set())).toBe(1);
    expect(store.missing().map((m) => m.id)).toEqual([first.mediaId]);
    // Found where it was (the folder the operator picks): the same item, its file back, deleted no more.
    const found = await store.fillMissing(first.mediaId, path);
    expect(found).toMatchObject({ outcome: 'imported', mediaId: first.mediaId });
    expect(
      db.prepare("SELECT path <> '' AS has, missing, deleted_at FROM media WHERE id = ?").get(first.mediaId),
    ).toEqual({
      has: 1,
      missing: 0,
      deleted_at: null,
    });
    expect(
      db
        .prepare("SELECT media_id FROM wallpaper_pictures WHERE wallpaper_id = 'placeholder-wallpaper'")
        .all(),
    ).toEqual([{ media_id: first.mediaId }]);
    expect(store.missing()).toEqual([]);
    expect(storedFiles(mediaDir)).toHaveLength(1);
  });

  it.each([false, true])(
    'the first Find restores a duplicate deleted row (purged: %s), records its file and retains wallpaper references',
    async (purged) => {
      const { db, store, mediaDir, file } = setup();
      const path = file('Placeholder duplicate.png', 'placeholder duplicate bytes');
      const first = await store.importFile(path, { kind: 'media', path });
      if (first.outcome === 'failed') throw new Error(first.issue.message);
      const removal = new MediaRemoval(db, { onScreens: () => new Set() });
      removal.remove([first.mediaId]);
      if (purged) await removal.purge(mediaDir, new Set());
      const missing = store.addMissing('/old/Placeholder duplicate.png', 'image', {
        kind: 'pp6',
        path: '/placeholder',
      });
      db.exec("INSERT INTO wallpapers (id, name, position) VALUES ('w', 'Placeholder', 0)");
      db.prepare("INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('w', 0, ?)").run(
        missing,
      );
      const found = await store.fillMissing(missing, path, (from, to) => {
        db.prepare('UPDATE wallpaper_pictures SET media_id = ? WHERE media_id = ?').run(to, from);
      });
      expect(found).toMatchObject({ outcome: 'skipped', mediaId: first.mediaId });
      const row = db
        .prepare('SELECT path, missing, deleted_at FROM media WHERE id = ?')
        .get(first.mediaId) as { path: string; missing: number; deleted_at: string | null };
      expect(row).toMatchObject({ missing: 0, deleted_at: null });
      expect(readFileSync(join(mediaDir, row.path), 'utf8')).toBe('placeholder duplicate bytes');
      expect(db.prepare('SELECT media_id FROM wallpaper_pictures').all()).toEqual([
        { media_id: first.mediaId },
      ]);
      expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 1 });
      expect(store.missing()).toEqual([]);
    },
  );

  it.each([false, true])(
    'Find restores a deleted converted original in place (purged: %s), preserving its conversion and wallpaper',
    async (purged) => {
      const { db, store, mediaDir, file } = setup();
      const path = file('Placeholder original.heic', '');
      copyFileSync(join(process.cwd(), 'tests/fixtures/media/placeholder.heic'), path);
      const first = await store.importFile(path, { kind: 'media', path });
      if (first.outcome === 'failed') throw new Error(first.issue.message);
      db.prepare(
        "INSERT INTO media (id, kind, name, path, playable, converted_from) VALUES ('copy', 'image', 'Placeholder copy.png', 'aa/copy.png', 1, ?)",
      ).run(first.mediaId);
      db.prepare(
        "INSERT INTO media_conversions (id, original_id, converted_id) VALUES ('conversion', ?, 'copy')",
      ).run(first.mediaId);
      db.exec("INSERT INTO wallpapers (id, name, position) VALUES ('w', 'Placeholder', 0)");
      db.prepare("INSERT INTO wallpaper_pictures (wallpaper_id, position, media_id) VALUES ('w', 0, ?)").run(
        first.mediaId,
      );
      const removal = new MediaRemoval(db, { onScreens: () => new Set() });
      removal.remove([first.mediaId]);
      if (purged) await removal.purge(mediaDir, new Set());
      const repointed: string[][] = [];
      expect(
        await store.fillMissing(first.mediaId, path, (from, to) => {
          repointed.push([from, to]);
        }),
      ).toMatchObject({ outcome: 'imported', mediaId: first.mediaId });
      expect(repointed).toEqual([]);
      expect(db.prepare('SELECT original_id, converted_id FROM media_conversions').all()).toEqual([
        { original_id: first.mediaId, converted_id: 'copy' },
      ]);
      expect(db.prepare('SELECT media_id FROM wallpaper_pictures').all()).toEqual([
        { media_id: first.mediaId },
      ]);
      expect(db.prepare('SELECT missing, deleted_at FROM media WHERE id = ?').get(first.mediaId)).toEqual({
        missing: 0,
        deleted_at: null,
      });
      expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 2 });
    },
  );

  it('copies a media file in under its sha256 and records where it came from', async () => {
    const { db, store, mediaDir, file } = setup();
    const path = file('Background Loop.MP4', 'placeholder video bytes');
    const result = await store.importFile(path, { kind: 'media', path });
    const hash = sha('placeholder video bytes');
    expect(result).toMatchObject({
      outcome: 'imported',
      sha256: hash,
      bytes: 23,
      name: 'Background Loop.MP4',
    });
    const stored = join(mediaDir, hash.slice(0, 2), `${hash}.mp4`);
    expect(readFileSync(stored, 'utf8')).toBe('placeholder video bytes');
    expect(readFileSync(path, 'utf8')).toBe('placeholder video bytes');
    expect(
      db.prepare('SELECT kind, name, path, bytes, missing, source_kind, source_path FROM media').get(),
    ).toEqual({
      kind: 'video',
      name: 'Background Loop.MP4',
      path: `${hash.slice(0, 2)}/${hash}.mp4`,
      bytes: 23,
      missing: 0,
      source_kind: 'media',
      source_path: path,
    });
  });

  it('stores the same bytes once, whatever the file is called', async () => {
    const { db, store, mediaDir, file } = setup();
    const a = file('a.png', 'same image');
    const b = file('b copy.png', 'same image');
    const first = await store.importFile(a, { kind: 'media', path: a });
    const second = await store.importFile(b, { kind: 'media', path: b });
    expect(second).toMatchObject({ outcome: 'skipped', name: 'a.png' });
    expect(
      second.outcome !== 'failed' && first.outcome !== 'failed' && second.mediaId === first.mediaId,
    ).toBe(true);
    expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 1 });
    expect(storedFiles(mediaDir)).toHaveLength(1);
  });

  it('refuses to copy when the disk would drop below the reserve, and copies nothing', async () => {
    const { db, store, mediaDir, file } = setup(2 * GiB + 10);
    const path = file('big.mov', 'x'.repeat(100));
    const result = await store.importFile(path, { kind: 'media', path });
    expect(result).toMatchObject({
      outcome: 'failed',
      issue: { code: 'no-space', fix: { kind: 'free-space' } },
    });
    expect(result.outcome === 'failed' && result.issue.fix).toEqual({ kind: 'free-space', neededBytes: 90 });
    expect(storedFiles(mediaDir)).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM media').get()).toEqual({ n: 0 });
  });

  it('turns down files that are not media, and files it cannot read', async () => {
    const { store, file } = setup();
    const txt = file('notes.txt', 'x');
    expect(await store.importFile(txt, { kind: 'media', path: txt })).toMatchObject({
      outcome: 'failed',
      issue: { code: 'not-media' },
    });
    const gone = join(tmpdir(), 'drashti-no-such-file.png');
    expect(await store.importFile(gone, { kind: 'media', path: gone })).toMatchObject({
      outcome: 'failed',
      issue: { code: 'unreadable', fix: { kind: 'import-again', sourcePath: gone } },
    });
  });

  it('keeps a missing file as one missing item per original path, then fills it in keeping its id', async () => {
    const { db, store, file } = setup();
    const original = 'C:\\Users\\Media\\Old Loop.mov';
    const id = store.addMissing(original, 'video', { kind: 'pp7', path: original });
    expect(store.addMissing(original, 'video', { kind: 'pp7', path: original })).toBe(id);
    expect(store.missing()).toEqual([{ id, name: 'Old Loop.mov', kind: 'video', originalPath: original }]);

    const found = file('Old Loop.mov', 'found loop');
    const filled = await store.fillMissing(id, found);
    expect(filled).toMatchObject({ outcome: 'imported', mediaId: id, sha256: sha('found loop') });
    expect(store.missing()).toEqual([]);
    expect(db.prepare('SELECT missing, bytes FROM media WHERE id = ?').get(id)).toEqual({
      missing: 0,
      bytes: 10,
    });
  });

  it('merges a missing item into one that already has the same bytes', async () => {
    const { db, store, file } = setup();
    const path = file('loop.mov', 'shared bytes');
    const existing = await store.importFile(path, { kind: 'media', path });
    const missingId = store.addMissing('/Volumes/Old/loop.mov', 'video', {
      kind: 'pp6',
      path: '/Volumes/Old/loop.mov',
    });
    const repoint = vi.fn();
    const result = await store.fillMissing(missingId, path, repoint);
    const existingId = existing.outcome === 'failed' ? '' : existing.mediaId;
    expect(result).toMatchObject({ outcome: 'skipped', mediaId: existingId });
    expect(repoint).toHaveBeenCalledWith(missingId, existingId);
    expect(db.prepare('SELECT id FROM media').all()).toEqual([{ id: existingId }]);
    expect(await store.fillMissing(missingId, path)).toMatchObject({
      outcome: 'failed',
      issue: { code: 'not-missing' },
    });
  });

  it('leaves no partial file behind when a copy fails', async () => {
    const { store, mediaDir, file } = setup();
    const path = file('clip.mp4', 'clip');
    // A file where the two-letter folder should be makes the copy fail.
    writeFileSync(join(mediaDir, sha('clip').slice(0, 2)), 'in the way');
    const result = await store.importFile(path, { kind: 'media', path });
    expect(result.outcome).toBe('failed');
    expect(existsSync(join(mediaDir, sha('clip').slice(0, 2)))).toBe(true);
    expect(storedFiles(mediaDir)).toEqual([sha('clip').slice(0, 2)]);
  });
});

/**
 * What the bundled FFmpeg reads in each kind of file (Session 50), stood in for by the file's extension: the
 * stored copy keeps it. FFmpeg's own words, as it printed them for tiny generated files.
 */
const READS: Record<string, string> = {
  mkv: [
    "Input #0, matroska,webm, from '/x.mkv':",
    '  Duration: 00:00:01.01, start: 0.000000, bitrate: 137 kb/s',
    '  Stream #0:0: Video: h264 (Constrained Baseline), yuv420p(tv, progressive), 64x48, 10 fps, 10 tbr, 1k tbn',
    '  Stream #0:1: Audio: ac3, 48000 Hz, mono, fltp, 96 kb/s',
  ].join('\n'),
  flac: [
    "Input #0, flac, from '/x.flac':",
    '  Duration: 00:00:01.00, start: 0.000000, bitrate: 202 kb/s',
    '  Stream #0:0: Audio: flac, 48000 Hz, mono, s16',
  ].join('\n'),
  mp4: [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.mp4':",
    '  Duration: 00:00:01.00, start: 0.000000, bitrate: 117 kb/s',
    '  Stream #0:0[0x1](und): Video: h264 (Constrained Baseline) (avc1 / 0x31637661), yuv420p(progressive), 64x48, 31 kb/s, 10 fps, 10 tbr, 10240 tbn (default)',
    '  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, mono, fltp, 70 kb/s (default)',
  ].join('\n'),
  mov: [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.mov':",
    '  Duration: 00:00:03.00, start: 0.000000, bitrate: 51 kb/s',
    '  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv, progressive), 320x180, 51 kb/s, 25 fps, 25 tbr, 12800 tbn (default)',
  ].join('\n'),
  wma: [
    "Input #0, asf, from '/x.wma':",
    '  Duration: 00:00:01.03, start: 0.000000, bitrate: 154 kb/s',
    '  Stream #0:0: Audio: wmav2 (a[1][0][0] / 0x0161), 48000 Hz, mono, fltp, 128 kb/s',
  ].join('\n'),
  ts: [
    "Input #0, mpegts, from '/x.ts':",
    '  Duration: 00:00:01.02, start: 1.400000, bitrate: 153 kb/s',
    '  Stream #0:0[0x100]: Video: h264 (Constrained Baseline) ([27][0][0][0] / 0x001B), yuv420p(progressive), 64x48, 10 fps, 10 tbr, 90k tbn',
  ].join('\n'),
};

/** A store whose FFmpeg reads files as READS says, noting each file it was asked to read. */
function checking(
  options: Partial<Pick<MediaStoreOptions, 'readInfo' | 'playsHevc' | 'hevcKinds'>> & {
    reads?: Record<string, string>;
  } = {},
) {
  const t = setup();
  const asked: string[] = [];
  const reads = options.reads ?? READS;
  const store = new MediaStore(t.db, {
    dir: t.mediaDir,
    freeBytes: () => 100 * GiB,
    ...(options.playsHevc === undefined ? {} : { playsHevc: options.playsHevc }),
    ...(options.hevcKinds === undefined ? {} : { hevcKinds: options.hevcKinds }),
    readInfo:
      options.readInfo ??
      ((file) => {
        asked.push(extname(file).slice(1));
        return Promise.resolve(parseFfmpegInfo(reads[extname(file).slice(1)] ?? ''));
      }),
  });
  const take = async (name: string, content: string | Buffer) => {
    const path = join(t.mediaDir, '..', 'source', name);
    writeFileSync(path, content);
    return store.importFile(path, { kind: 'media', path });
  };
  return { ...t, store, asked, take };
}

const rows = (db: ReturnType<typeof setup>['db']) =>
  db.prepare('SELECT name, playable, format FROM media ORDER BY name').all();

describe('every video and sound read with FFmpeg at import (Session 50)', () => {
  it('marks what Drashti’s player cannot play, to be converted by itself, and never what plays', async () => {
    const t = checking();
    expect(await t.take('Placeholder katha.mkv', 'placeholder mkv')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'H.264 video with AC-3 sound (Matroska)', kind: 'video' },
    });
    expect(await t.take('Placeholder bhajan.wma', 'placeholder wma')).toMatchObject({
      convert: true,
      probe: { playable: false, format: 'Windows Media Audio sound file', kind: 'audio' },
    });
    const flac = await t.take('Placeholder dhun.flac', 'placeholder flac');
    expect(flac).toMatchObject({ probe: { playable: true, format: 'FLAC sound file', kind: 'audio' } });
    const mp4 = await t.take('Placeholder clip.mp4', 'placeholder mp4');
    expect(mp4).toMatchObject({ probe: { playable: true, format: 'H.264 video with AAC sound (MP4)' } });
    for (const plays of [flac, mp4]) expect(plays.outcome !== 'failed' && plays.convert).toBeFalsy();
    // HEVC: the window knows whether this computer plays it; the import does not convert it.
    const hevc = await t.take('Placeholder phone.mov', 'placeholder mov');
    expect(hevc).toMatchObject({ probe: { playable: null, format: 'HEVC (H.265) video (QuickTime)' } });
    expect(hevc.outcome !== 'failed' && hevc.convert).toBeFalsy();
    // A picture a screen shows as it is is not read with FFmpeg (Session 55: one nothing can read is turned down).
    await t.take(
      'Placeholder darshan.png',
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]),
    );
    expect(t.asked.sort()).toEqual(['flac', 'mkv', 'mov', 'mp4', 'wma']);
    expect(rows(t.db)).toEqual([
      { name: 'Placeholder bhajan.wma', playable: 0, format: 'Windows Media Audio sound file' },
      { name: 'Placeholder clip.mp4', playable: 1, format: 'H.264 video with AAC sound (MP4)' },
      { name: 'Placeholder darshan.png', playable: 1, format: 'PNG picture' },
      { name: 'Placeholder dhun.flac', playable: 1, format: 'FLAC sound file' },
      { name: 'Placeholder katha.mkv', playable: 0, format: 'H.264 video with AC-3 sound (Matroska)' },
      { name: 'Placeholder phone.mov', playable: null, format: 'HEVC (H.265) video (QuickTime)' },
    ]);
  });

  it('HEVC (Session 51): converted by itself where this computer cannot play it; where it can, it plays as it is', async () => {
    const cannot = checking({ playsHevc: false });
    expect(await cannot.take('Placeholder phone.mov', 'placeholder mov')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'HEVC (H.265) video (QuickTime)', kind: 'video' },
    });
    expect(rows(cannot.db)).toEqual([
      { name: 'Placeholder phone.mov', playable: 0, format: 'HEVC (H.265) video (QuickTime)' },
    ]);
    for (const playsHevc of [true, null]) {
      const can = checking({ playsHevc });
      const plays = await can.take('Placeholder phone.mov', 'placeholder mov');
      expect(plays).toMatchObject({ probe: { playable: null, format: 'HEVC (H.265) video (QuickTime)' } });
      expect(plays.outcome !== 'failed' && plays.convert).toBeFalsy();
    }
  });

  it('HEVC beyond Main (Session 60, x36): converted by itself where this computer plays HEVC but not its kind (a camera’s 4:2:2 here); as it is where it plays that kind, or the kinds are not known', async () => {
    const reads = {
      mov: [
        "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.mov':",
        '  Duration: 00:00:03.00, start: 0.000000, bitrate: 134 kb/s',
        '  Stream #0:0[0x1]: Video: hevc (Rext) (hvc1 / 0x31637668), yuv422p10le(tv, progressive), 640x360 [SAR 1:1 DAR 16:9], 9 kb/s, 30 fps, 30 tbr, 15360 tbn (default)',
        '  Stream #0:1[0x2]: Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, mono, fltp, 125 kb/s (default)',
      ].join('\n'),
    };
    const noRext = checking({ playsHevc: true, hevcKinds: { main10: true, rext: false }, reads });
    expect(await noRext.take('Placeholder camera.mov', 'placeholder mov')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'HEVC (H.265) video with AAC sound (QuickTime)', kind: 'video' },
    });
    expect(rows(noRext.db)).toEqual([
      {
        name: 'Placeholder camera.mov',
        playable: 0,
        format: 'HEVC (H.265) video with AAC sound (QuickTime)',
      },
    ]);
    for (const hevcKinds of [{ main10: true, rext: true }, null]) {
      const plays = checking({ playsHevc: true, hevcKinds, reads });
      const taken = await plays.take('Placeholder camera.mov', 'placeholder mov');
      expect(taken).toMatchObject({
        probe: { playable: null, format: 'HEVC (H.265) video with AAC sound (QuickTime)' },
      });
      expect(taken.outcome !== 'failed' && taken.convert).toBeFalsy();
    }
  });

  it('keeps what the file’s own header says when FFmpeg reads nothing in it, fails, or takes too long', async () => {
    const avi = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('AVI '), Buffer.alloc(32)]);
    const nothing = checking({ reads: {} });
    expect(await nothing.take('Placeholder old.avi', avi)).toMatchObject({
      probe: { playable: false, format: 'AVI video', kind: 'video' },
    });
    expect(nothing.asked).toEqual(['avi']);
    for (const readInfo of [
      () => Promise.reject(new Error('FFmpeg is gone')),
      () => Promise.resolve({ ...parseFfmpegInfo(READS['mkv'] ?? ''), timedOut: true as const }),
    ]) {
      const t = checking({ readInfo });
      const result = await t.take('Placeholder old.avi', avi);
      expect(result).toMatchObject({ probe: { playable: false, format: 'AVI video' } });
      expect(result.outcome !== 'failed' && result.convert).toBeFalsy();
    }
  });

  it('keeps whether FFmpeg read each video and sound (alpha.20, migration 86): read, nothing read, or never asked', async () => {
    const t = checking({ reads: { ...READS, avi: '' } });
    await t.take('Placeholder clip.mp4', 'placeholder mp4');
    await t.take('Placeholder old.avi', 'placeholder avi');
    await t.take(
      'Placeholder darshan.png',
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]),
    );
    const slow = checking({
      readInfo: () => Promise.resolve({ ...parseFfmpegInfo(READS['mkv'] ?? ''), timedOut: true as const }),
    });
    await slow.take('Placeholder slow.mkv', 'placeholder slow mkv');
    const readBy = (db: ReturnType<typeof setup>['db']) =>
      db.prepare('SELECT name, read_by FROM media ORDER BY name').all();
    expect(readBy(t.db)).toEqual([
      { name: 'Placeholder clip.mp4', read_by: 'ffmpeg' },
      { name: 'Placeholder darshan.png', read_by: null },
      { name: 'Placeholder old.avi', read_by: 'nothing' },
    ]);
    expect(readBy(slow.db)).toEqual([{ name: 'Placeholder slow.mkv', read_by: 'nothing' }]);
    // No FFmpeg to ask (a computer without it): never asked, so the idle sweep reads it later.
    const none = setup();
    const path = join(none.mediaDir, '..', 'source', 'Placeholder none.mp4');
    writeFileSync(path, 'placeholder none mp4');
    await none.store.importFile(path, { kind: 'media', path });
    expect(readBy(none.db)).toEqual([{ name: 'Placeholder none.mp4', read_by: null }]);
    // The same bytes again with FFmpeg there: read now.
    const again = checking();
    const before = new MediaStore(again.db, { dir: again.mediaDir, freeBytes: () => 100 * GiB });
    const first = join(again.mediaDir, '..', 'source', 'Placeholder clip.mp4');
    writeFileSync(first, 'placeholder Placeholder clip.mp4');
    await before.importFile(first, { kind: 'media', path: first });
    await again.take('Placeholder clip.mp4', 'placeholder Placeholder clip.mp4');
    expect(readBy(again.db)).toEqual([{ name: 'Placeholder clip.mp4', read_by: 'ffmpeg' }]);
  });

  it('an 8K H.264 and an interlaced picture are converted by itself, said by their size and interlacing (alpha.20)', async () => {
    const reads = {
      mp4: [
        "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.mp4':",
        '  Duration: 00:00:02.00, start: 0.000000, bitrate: 96824 kb/s',
        '  Stream #0:0[0x1](und): Video: h264 (Constrained Baseline) (avc1 / 0x31637661), yuv420p(progressive), 7680x4320 [SAR 1:1 DAR 16:9], 96745 kb/s, 10 fps, 10 tbr, 10240 tbn (default)',
        '  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, mono, fltp, 69 kb/s (default)',
      ].join('\n'),
      mov: [
        "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.mov':",
        '  Duration: 00:00:02.00, start: 0.000000, bitrate: 1219 kb/s',
        '  Stream #0:0[0x1](und): Video: h264 (Main) (avc1 / 0x31637661), yuv420p(top first), 640x360 [SAR 1:1 DAR 16:9], 1147 kb/s, 10 fps, 10 tbr, 10240 tbn (default)',
      ].join('\n'),
    };
    const t = checking({ reads });
    expect(await t.take('Placeholder 8K.mp4', 'placeholder 8k')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'H.264 (7680 × 4320) video with AAC sound (MP4)', kind: 'video' },
    });
    expect(await t.take('Placeholder 1080i.mov', 'placeholder 1080i')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'H.264 (interlaced) video (QuickTime)', kind: 'video' },
    });
  });

  it('marks a file imported before by what FFmpeg reads now, when the same bytes come again', async () => {
    const t = checking();
    // Imported before Session 50 (no FFmpeg): an MKV its header could not judge, a FLAC it could.
    const before = new MediaStore(t.db, { dir: t.mediaDir, freeBytes: () => 100 * GiB });
    for (const name of ['Placeholder katha.mkv', 'Placeholder phone.mov']) {
      const path = join(t.mediaDir, '..', 'source', name);
      writeFileSync(path, `placeholder ${name}`);
      await before.importFile(path, { kind: 'media', path });
    }
    t.db
      .prepare("UPDATE media SET playable = 1, format = 'MOV video' WHERE name = 'Placeholder phone.mov'")
      .run();
    expect(await t.take('Placeholder katha.mkv', 'placeholder Placeholder katha.mkv')).toMatchObject({
      outcome: 'skipped',
      convert: true,
      probe: { playable: false },
    });
    // HEVC says nothing new about a file known to play: left as it was.
    await t.take('Placeholder phone.mov', 'placeholder Placeholder phone.mov');
    expect(rows(t.db)).toEqual([
      { name: 'Placeholder katha.mkv', playable: 0, format: 'H.264 video with AC-3 sound (Matroska)' },
      { name: 'Placeholder phone.mov', playable: 1, format: 'MOV video' },
    ]);
  });

  it('keeps each video’s and sound’s length FFmpeg read, before it has played (Session 55, Part 7, P3)', async () => {
    const t = checking();
    await t.take('Placeholder clip.mp4', 'placeholder mp4');
    await t.take('Placeholder dhun.flac', 'placeholder flac');
    // A real PNG's first bytes (Part 5 turns down a "picture" nothing can read).
    await t.take(
      'Placeholder darshan.png',
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]),
    );
    const lengths = () => t.db.prepare('SELECT name, duration_ms FROM media ORDER BY name').all();
    expect(lengths()).toEqual([
      { name: 'Placeholder clip.mp4', duration_ms: 1000 },
      { name: 'Placeholder darshan.png', duration_ms: null },
      { name: 'Placeholder dhun.flac', duration_ms: 1000 },
    ]);
    // Imported before (no length then): the same bytes again keep the length read now, never a length known already.
    t.db.prepare("UPDATE media SET duration_ms = NULL WHERE name = 'Placeholder clip.mp4'").run();
    t.db.prepare("UPDATE media SET duration_ms = 999 WHERE name = 'Placeholder dhun.flac'").run();
    await t.take('Placeholder clip.mp4', 'placeholder mp4');
    await t.take('Placeholder dhun.flac', 'placeholder flac');
    expect(lengths()).toEqual([
      { name: 'Placeholder clip.mp4', duration_ms: 1000 },
      { name: 'Placeholder darshan.png', duration_ms: null },
      { name: 'Placeholder dhun.flac', duration_ms: 999 },
    ]);
  });

  it('turns down a .ts file that is no video (TypeScript, say), copying nothing; takes a transport stream', async () => {
    const t = checking({ reads: {} });
    expect(await t.take('Placeholder notes.ts', 'export const placeholder = 1;\n')).toEqual({
      outcome: 'failed',
      issue: {
        severity: 'error',
        code: 'not-media',
        message:
          'Placeholder notes.ts is not a video Drashti can read. Copy it again, or save it as an MP4, then import that.',
        fix: null,
      },
    });
    expect(storedFiles(t.mediaDir)).toEqual([]);
    // An MPEG transport stream: a sync byte every 188 bytes.
    const stream = Buffer.alloc(188 * 3);
    for (let at = 0; at < stream.length; at += 188) stream[at] = 0x47;
    expect(await t.take('Placeholder sabha.ts', stream)).toMatchObject({
      outcome: 'imported',
      probe: { format: 'MPEG transport stream video' },
    });
    // One FFmpeg reads, whatever its first bytes say.
    const read = checking();
    expect(await read.take('Placeholder recording.ts', 'placeholder stream')).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'H.264 video (MPEG transport stream)' },
    });
  });
});

/** What the bundled FFmpeg reads in pictures (Session 55, Part 5), as it printed them for tiny generated files. */
const PICTURE_READS: Record<string, string> = {
  heic: [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x.heic':",
    '  Duration: N/A, start: 0.000000, bitrate: N/A',
    '  Stream #0:0[0x1]: Video: hevc (Main Still Picture) (hvc1 / 0x31637668), yuvj420p(pc, smpte170m/unknown/unknown), 64x48, 1 fps, 1 tbr, 1 tbn (default)',
  ].join('\n'),
  tga: [
    "Input #0, image2, from '/x.tga':",
    '  Duration: 00:00:00.04, start: 0.000000, bitrate: 56 kb/s',
    '  Stream #0:0: Video: targa, bgra, 64x48, 25 fps, 25 tbr, 25 tbn',
  ].join('\n'),
  tif: [
    "Input #0, tiff_pipe, from '/x.tif':",
    '  Duration: N/A, bitrate: N/A',
    '  Stream #0:0: Video: tiff, rgb24, 64x48 [SAR 1:1 DAR 4:3], 25 fps, 25 tbr, 25 tbn',
  ].join('\n'),
  // FFmpeg could not open it: no picture, no sound.
  png: [
    '[in#0 @ 0x14fe15410] Error opening input: Invalid data found when processing input',
    'Error opening input file /x.png.',
  ].join('\n'),
  // A sound called a picture.
  jpg: [
    "Input #0, mp3, from '/x.jpg':",
    '  Duration: 00:00:01.00, start: 0.000000, bitrate: 128 kb/s',
    '  Stream #0:0: Audio: mp3 (mp3float), 44100 Hz, mono, fltp, 128 kb/s',
  ].join('\n'),
};

describe('every picture type, every way in (Session 55, Part 5)', () => {
  const HEIC = Buffer.concat([
    Buffer.from([0, 0, 0, 0x18]),
    Buffer.from('ftypheic'),
    Buffer.alloc(4),
    Buffer.from('mif1heic'),
    Buffer.alloc(32),
  ]);
  const TIFF = Buffer.concat([Buffer.from('II*\0'), Buffer.alloc(64)]);
  const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64),
  ]);

  it('converts by itself a picture a screen cannot show as it is, once FFmpeg reads it: HEIC, TIFF, a Targa', async () => {
    const t = checking({ reads: PICTURE_READS });
    expect(await t.take('Placeholder photo.heic', HEIC)).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'HEIC photo', kind: 'image' },
    });
    expect(await t.take('Placeholder scan.tif', TIFF)).toMatchObject({
      convert: true,
      probe: { playable: false, format: 'TIFF picture', kind: 'image' },
    });
    // A Targa has no first bytes of its own: FFmpeg says what it is.
    expect(await t.take('Placeholder logo.tga', Buffer.alloc(80, 7))).toMatchObject({
      outcome: 'imported',
      convert: true,
      probe: { playable: false, format: 'Targa picture', kind: 'image' },
    });
    // One a screen shows as it is is never read with FFmpeg, nor converted.
    const png = await t.take('Placeholder darshan.png', PNG);
    expect(png).toMatchObject({ outcome: 'imported', probe: { playable: true, format: 'PNG picture' } });
    expect(png.outcome !== 'failed' && png.convert).toBeFalsy();
    expect(t.asked.sort()).toEqual(['heic', 'tga', 'tif']);
  });

  it('turns down, with the reason, a “picture” nothing can read, copying nothing', async () => {
    const t = checking({ reads: PICTURE_READS });
    expect(await t.take('Placeholder broken.png', 'placeholder text, not a picture')).toEqual({
      outcome: 'failed',
      issue: {
        severity: 'error',
        code: 'not-a-picture',
        message:
          'Placeholder broken.png is not a picture Drashti can read: what is inside it is not a picture (it may be damaged, or another kind of file with a picture’s name). Copy it again, or save it as a JPEG or PNG, then import that.',
        fix: null,
      },
    });
    // A sound called a picture is no picture either.
    expect(await t.take('Placeholder song.jpg', 'placeholder mp3 bytes')).toMatchObject({
      outcome: 'failed',
      issue: { code: 'not-a-picture' },
    });
    // A HEIC FFmpeg cannot open (damaged) is turned down too.
    expect(await checking({ reads: {} }).take('Placeholder photo.heic', HEIC)).toMatchObject({
      outcome: 'failed',
      issue: { code: 'not-a-picture' },
    });
    expect(storedFiles(t.mediaDir)).toEqual([]);
  });

  const ffmpeg = testFfmpeg({ linux: true });
  it.skipIf(!ffmpegHere(ffmpeg))(
    'reads the picture chosen, even when its name is a numbered sequence’s beside a file that name numbers (N09)',
    async () => {
      // A real TIFF, which FFmpeg reads at import; beside it, a file its name numbers (Scan000.tif) is no picture.
      const made = spawnSync(ffmpeg, [
        ...['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=32x32'],
        ...['-frames:v', '1', '-c:v', 'tiff', '-f', 'image2pipe', '-'],
      ]);
      const t = checking({ readInfo: (file) => readInfo(ffmpeg, file) });
      writeFileSync(join(t.mediaDir, '..', 'source', 'Scan000.tif'), 'placeholder text, not a picture');
      expect(await t.take('Scan%03d.tif', made.stdout)).toMatchObject({
        outcome: 'imported',
        convert: true,
        probe: { playable: false, format: 'TIFF picture', kind: 'image' },
      });
    },
    60_000,
  );

  it('keeps the file’s own header’s judgement where there is no FFmpeg to read it', async () => {
    const { store, file } = setup();
    expect(
      await store.importFile(file('Placeholder photo.heic', 'placeholder heic'), {
        kind: 'media',
        path: 'x',
      }),
    ).toMatchObject({ outcome: 'imported' });
  });
});

describe('an import’s new points for a file the library has (Session 55: the owner’s answer to question 20)', () => {
  it('takes them in place of its own; says new, replaced or the same (their ids aside); never on a picture', async () => {
    const { db, store, file } = setup();
    const clip = await store.importFile(file('Placeholder clip.mp4', 'placeholder clip'), {
      kind: 'media',
      path: 'x',
    });
    const picture = await store.importFile(file('Placeholder photo.png', 'placeholder photo'), {
      kind: 'media',
      path: 'y',
    });
    if (clip.outcome === 'failed' || picture.outcome === 'failed') throw new Error('not imported');
    const points = (startMs: number, name: string) => ({
      startMs,
      endMs: null,
      markers: [{ id: `m-${name}-${String(startMs)}`, name, atMs: startMs + 1000 }],
    });
    expect(store.takeMarkers(clip.mediaId, points(2000, 'Katha'))).toBe('new');
    expect(
      store.takeMarkers(clip.mediaId, {
        ...points(2000, 'Katha'),
        markers: [{ id: 'other', name: 'Katha', atMs: 3000 }],
      }),
    ).toBe('same');
    expect(store.takeMarkers(clip.mediaId, points(4000, 'Arti'))).toBe('replaced');
    expect(new MediaRepo(db).markersOf(clip.mediaId)).toMatchObject({
      startMs: 4000,
      markers: [{ name: 'Arti', atMs: 5000 }],
    });
    expect(store.takeMarkers(picture.mediaId, points(1000, 'x'))).toBeNull();
    expect(store.takeMarkers('no-such-item', points(1000, 'x'))).toBeNull();
  });
});

describe('review: Find revives a Delete and its same-stamp uses atomically', () => {
  async function deletedSound() {
    const t = setup();
    const path = t.file('Placeholder shared.mp3', 'placeholder shared sound bytes');
    const imported = await t.store.importFile(path, { kind: 'media', path });
    if (imported.outcome === 'failed') throw new Error(imported.issue.message);
    const id = imported.mediaId;
    t.db.exec(
      "INSERT INTO playlists (id, name) VALUES ('pl', 'Placeholder'); INSERT INTO audio_playlists (id, name) VALUES ('music', 'Placeholder')",
    );
    t.db
      .prepare(
        "INSERT INTO playlist_items (id, playlist_id, position, kind, media_id, deleted_at) VALUES ('item', 'pl', 0, 'media', ?, NULL), ('earlier', 'pl', 1, 'media', ?, '2020-01-01')",
      )
      .run(id, id);
    t.db
      .prepare(
        "INSERT INTO audio_playlist_tracks (id, playlist_id, position, media_id, deleted_at) VALUES ('track', 'music', 0, ?, NULL), ('earlier-track', 'music', 1, ?, '2020-01-01')",
      )
      .run(id, id);
    new MediaRemoval(t.db, { onScreens: () => new Set() }).remove([id]);
    return { ...t, path, id };
  }

  it.each([false, true])(
    'restores exactly the rows and tracks removed with the revived file (duplicate merge: %s)',
    async (merge) => {
      const { db, store, path, id } = await deletedSound();
      const target = merge
        ? store.addMissing('/old/Placeholder shared.mp3', 'audio', { kind: 'pp6', path: '/placeholder' })
        : id;
      expect(await store.fillMissing(target, path)).toMatchObject({ mediaId: id });
      expect(db.prepare('SELECT id, deleted_at FROM playlist_items ORDER BY position').all()).toEqual([
        { id: 'item', deleted_at: null },
        { id: 'earlier', deleted_at: '2020-01-01' },
      ]);
      expect(db.prepare('SELECT id, deleted_at FROM audio_playlist_tracks ORDER BY position').all()).toEqual([
        { id: 'track', deleted_at: null },
        { id: 'earlier-track', deleted_at: '2020-01-01' },
      ]);
    },
  );

  it.each([false, true])(
    'rolls back media and playlist restoration if a music track restore fails (duplicate merge: %s)',
    async (merge) => {
      const { db, store, path, id } = await deletedSound();
      const target = merge
        ? store.addMissing('/old/Placeholder shared.mp3', 'audio', { kind: 'pp6', path: '/placeholder' })
        : id;
      const before = db.prepare('SELECT deleted_at FROM media WHERE id = ?').get(id);
      db.exec(
        "CREATE TRIGGER reject_track_restore BEFORE UPDATE OF deleted_at ON audio_playlist_tracks WHEN NEW.deleted_at IS NULL BEGIN SELECT RAISE(ABORT, 'placeholder restore rejected'); END",
      );
      await expect(store.fillMissing(target, path)).rejects.toThrow('placeholder restore rejected');
      expect(db.prepare('SELECT deleted_at FROM media WHERE id = ?').get(id)).toEqual(before);
      expect(db.prepare("SELECT deleted_at FROM playlist_items WHERE id = 'item'").get()).toEqual(before);
      expect(db.prepare('SELECT id FROM media WHERE id = ?').get(target)).toEqual({ id: target });
    },
  );

  it('re-copies the selected file when the deleted row says its kept file exists but it is gone', async () => {
    const { db, store, mediaDir, path, id } = await deletedSound();
    const row = db.prepare('SELECT path FROM media WHERE id = ?').get(id) as { path: string };
    rmSync(join(mediaDir, row.path));
    expect(await store.fillMissing(id, path)).toMatchObject({ outcome: 'imported', mediaId: id });
    expect(readFileSync(join(mediaDir, row.path), 'utf8')).toBe('placeholder shared sound bytes');
    expect(db.prepare("SELECT deleted_at FROM audio_playlist_tracks WHERE id = 'track'").get()).toEqual({
      deleted_at: null,
    });
  });

  it('falls through to stage-and-fill when the kept-row revival changes no row', async () => {
    const { db, store, path, id } = await deletedSound();
    db.exec(
      "CREATE TRIGGER forget_before_revive BEFORE UPDATE OF deleted_at ON media WHEN OLD.path <> '' AND NEW.path = OLD.path AND NEW.deleted_at IS NULL BEGIN UPDATE media SET path = '', missing = 1 WHERE id = OLD.id; SELECT RAISE(IGNORE); END",
    );
    expect(await store.fillMissing(id, path)).toMatchObject({ outcome: 'imported', mediaId: id });
    expect(db.prepare('SELECT missing, deleted_at FROM media WHERE id = ?').get(id)).toEqual({
      missing: 0,
      deleted_at: null,
    });
    expect(db.prepare("SELECT deleted_at FROM playlist_items WHERE id = 'item'").get()).toEqual({
      deleted_at: null,
    });
  });
});

describe('what an import changed of media a presentation shows (F1, alpha.27)', () => {
  /** A PNG's own first bytes: a picture that plays, read as a PNG. */
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64),
  ]);

  it('says so once when a deleted file comes back or what it is becomes known, never for a new file or the same one again', async () => {
    const { db, store, file } = setup();
    const path = file('Placeholder darshan.png', '');
    writeFileSync(path, png);
    const first = await store.importFile(path, { kind: 'media', path });
    if (!('mediaId' in first)) throw new Error('not imported');
    expect(store.takeShownChanged(), 'a new item: no presentation shows it yet').toBe(false);
    await store.importFile(path, { kind: 'media', path });
    expect(store.takeShownChanged(), 'the same file again: nothing new of it').toBe(false);
    new MediaRemoval(db, { onScreens: () => new Set() }).remove([first.mediaId]);
    await store.importFile(path, { kind: 'media', path });
    expect(store.takeShownChanged(), 'deleted, then imported again: back wherever it is used').toBe(true);
    expect(store.takeShownChanged(), 'said once').toBe(false);
    // Imported before its kind was read (as an older library's items are): read now, and shown otherwise.
    db.prepare('UPDATE media SET playable = NULL, format = NULL WHERE id = ?').run(first.mediaId);
    await store.importFile(path, { kind: 'media', path });
    expect(db.prepare('SELECT playable, format FROM media WHERE id = ?').get(first.mediaId)).toEqual({
      playable: 1,
      format: 'PNG picture',
    });
    expect(store.takeShownChanged(), 'whether it plays, and its format, now known').toBe(true);
  });

  it('says nothing for a file whose playing is still not known, imported again as it was', async () => {
    const { store, file } = setup();
    // A WAV file without its format chunk: whether it plays is not known.
    const path = file('Placeholder bell.wav', '');
    writeFileSync(
      path,
      Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(32)]),
    );
    const first = await store.importFile(path, { kind: 'media', path });
    expect(first).toMatchObject({ outcome: 'imported', probe: { playable: null } });
    expect(store.takeShownChanged()).toBe(false);
    await store.importFile(path, { kind: 'media', path });
    expect(store.takeShownChanged(), 'its row written again with what it had').toBe(false);
  });

  it('says so when Find missing media… fills an item in', async () => {
    const { db, store, mediaDir, file } = setup();
    const path = file('Placeholder lamp.png', '');
    writeFileSync(path, png);
    const first = await store.importFile(path, { kind: 'media', path });
    if (!('mediaId' in first)) throw new Error('not imported');
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    removal.remove([first.mediaId]);
    expect(await removal.purge(mediaDir, new Set())).toBe(1);
    store.takeShownChanged();
    expect(await store.fillMissing(first.mediaId, path)).toMatchObject({ outcome: 'imported' });
    expect(store.takeShownChanged()).toBe(true);
  });
});
