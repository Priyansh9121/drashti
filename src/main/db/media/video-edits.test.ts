import { describe, expect, it } from 'vitest';
import { openDatabase } from '../base/database';
import { EditPoints } from '../../convert/edit/edit-points';
import { MediaRepo } from './media';
import { VideoEditsRepo } from './video-edits';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';

function fixture() {
  const db = openDatabase(':memory:');
  db.prepare(
    "INSERT INTO media (id,kind,name,path,markers,playback) VALUES ('video','video','Placeholder.mp4','aa/source.mp4',?,?)",
  ).run(
    JSON.stringify({ startMs: 100, endMs: 5000, markers: [] }),
    JSON.stringify({ bassDb: 3, trebleDb: 0, voice: false, soundDelayMs: 0, captionDelayMs: 0 }),
  );
  return { db, repo: new VideoEditsRepo(db) };
}

describe('versioned video edits in the library', () => {
  it('an existing ready video starts plain and the original identity is never rewritten by Save', () => {
    const { db, repo } = fixture();
    expect(repo.read('video')).toMatchObject({
      revision: 0,
      state: 'ready',
      readyMediaId: 'video',
      recipe: PLAIN_VIDEO_EDIT,
    });
    const before = db.prepare("SELECT path,markers,playback FROM media WHERE id='video'").get();
    const recipe = { ...PLAIN_VIDEO_EDIT, picture: { ...PLAIN_VIDEO_EDIT.picture, zoom: 2 } };
    expect(repo.save({ mediaId: 'video', revision: 0, recipe })).toMatchObject({
      ok: true,
      edit: { revision: 1, state: 'preparing', readyMediaId: null, recipe },
    });
    expect(db.prepare("SELECT path,markers,playback FROM media WHERE id='video'").get()).toEqual(before);
    expect(repo.read('video')).toMatchObject({ revision: 1, recipe });
    db.close();
  });

  it('a stale editor and a stale preparation cannot replace newer work', () => {
    const { db, repo } = fixture();
    const recipe = { ...PLAIN_VIDEO_EDIT, speed: 0.5 };
    expect(repo.save({ mediaId: 'video', revision: 0, recipe }).ok).toBe(true);
    expect(repo.save({ mediaId: 'video', revision: 0, recipe: PLAIN_VIDEO_EDIT })).toMatchObject({
      ok: false,
    });
    expect(repo.save({ mediaId: 'video', revision: 1, recipe: { ...recipe, speed: 2 } }).ok).toBe(true);
    db.prepare(
      "INSERT INTO media (id,kind,name,path,listed) VALUES ('copy','video','Placeholder copy.mp4','bb/copy.mp4',0)",
    ).run();
    expect(repo.complete('video', 1, 'copy')).toBe(false);
    expect(repo.read('video')).toMatchObject({ revision: 2, state: 'preparing', readyMediaId: null });
    expect(repo.complete('video', 2, 'copy')).toBe(true);
    expect(repo.read('video')).toMatchObject({ revision: 2, state: 'ready', readyMediaId: 'copy' });
    expect(db.prepare("SELECT path FROM media WHERE id='video'").get()).toEqual({ path: 'aa/source.mp4' });
    db.close();
  });

  it('a thumbnail-only choice is ready, and missing/deleted/non-video targets cannot be edited', () => {
    const { db, repo } = fixture();
    expect(
      repo.save({
        mediaId: 'video',
        revision: 0,
        recipe: { ...PLAIN_VIDEO_EDIT, thumbnailMs: 2000 },
        thumbnailJpeg: new Uint8Array([255, 216, 255, 217]),
      }),
    ).toMatchObject({ ok: true, edit: { state: 'ready', readyMediaId: 'video' } });
    db.prepare("UPDATE media SET missing=1 WHERE id='video'").run();
    expect(repo.save({ mediaId: 'video', revision: 1, recipe: PLAIN_VIDEO_EDIT }).ok).toBe(false);
    db.close();
  });
});

it('keeps the exact recipe of an older prepared showing after a newer Save', () => {
  const { db, repo } = fixture();
  const first = { ...PLAIN_VIDEO_EDIT, speed: 2 };
  expect(repo.save({ mediaId: 'video', revision: 0, recipe: first }).ok).toBe(true);
  db.prepare(
    "INSERT INTO media (id,kind,name,path,listed) VALUES ('pinned','video','Placeholder pinned.mp4','bb/pinned.mp4',0)",
  ).run();
  expect(repo.complete('video', 1, 'pinned')).toBe(true);
  expect(repo.save({ mediaId: 'video', revision: 1, recipe: { ...first, speed: 0.5 } }).ok).toBe(true);
  expect(repo.renditionOf('pinned')).toMatchObject({ sourceId: 'video', revision: 1, recipe: first });
  db.close();
});

it('reads the immutable edit recipe through the same proxy identity callback', () => {
  const { db, repo } = fixture();
  const recipe = { ...PLAIN_VIDEO_EDIT, speed: 2 };
  expect(repo.save({ mediaId: 'video', revision: 0, recipe }).ok).toBe(true);
  db.prepare(
    "INSERT INTO media (id,kind,name,path,listed) VALUES ('pinned','video','Placeholder pinned.mp4','bb/pinned.mp4',0)",
  ).run();
  expect(repo.complete('video', 1, 'pinned')).toBe(true);
  const throughProxy = new VideoEditsRepo(db, (id) => (id === 'proxy' ? 'pinned' : id));
  expect(throughProxy.renditionOf('proxy')).toEqual({ sourceId: 'video', revision: 1, recipe });
  db.close();
});

it('Media tells a video’s length as it plays, an edited one’s as its ready copy has it, for Combine videos…', () => {
  const { db, repo } = fixture();
  const length = () => new MediaRepo(db).list().map((m) => m.durationMs);
  db.prepare("UPDATE media SET duration_ms=60000 WHERE id='video'").run();
  db.prepare(
    "INSERT INTO media (id,kind,name,path,listed,duration_ms) VALUES ('copy','video','Placeholder copy.mp4','bb/copy.mp4',0,30000)",
  ).run();
  // Between its points, 0:00.1 to 0:05.
  expect(length()).toEqual([4900]);
  expect(repo.save({ mediaId: 'video', revision: 0, recipe: { ...PLAIN_VIDEO_EDIT, speed: 2 } }).ok).toBe(
    true,
  );
  expect(length()).toEqual([4900]);
  expect(repo.complete('video', 1, 'copy')).toBe(true);
  expect(length()).toEqual([2450]);
  db.close();
});

it('makes a file with fades again for a trim changed by the markers, and no other file (alpha.33)', () => {
  const { db, repo } = fixture();
  db.prepare(
    "INSERT INTO media (id,kind,name,path,listed,duration_ms) VALUES ('copy','video','Placeholder copy.mp4','bb/copy.mp4',0,30000)",
  ).run();
  const trim = { startMs: 1000, endMs: 3000 };
  const next = { startMs: 1000, endMs: 4000 };
  expect(repo.save({ mediaId: 'video', revision: 0, recipe: { ...PLAIN_VIDEO_EDIT, speed: 2 } }).ok).toBe(
    true,
  );
  repo.complete('video', 1, 'copy');
  expect(repo.refit('video', next)).toBeNull();
  const fades = { ...PLAIN_VIDEO_EDIT.fades, soundOutMs: 500 };
  expect(repo.save({ mediaId: 'video', revision: 1, recipe: { ...PLAIN_VIDEO_EDIT, trim, fades } }).ok).toBe(
    true,
  );
  expect(repo.refit('video', { ...trim })).toBeNull();
  expect(repo.refit('video', next)).toMatchObject({
    revision: 3,
    state: 'preparing',
    recipe: { trim: next, fades },
  });
  db.close();
});

it('an earlier Drashti’s ready edit with a trim: its part becomes the video’s own points, its file stays, until more is asked of it (alpha.33)', () => {
  const { db, repo } = fixture();
  db.prepare(
    "INSERT INTO media (id,kind,name,path,listed,duration_ms) VALUES ('copy','video','Placeholder copy.mp4','bb/copy.mp4',0,30000)",
  ).run();
  const media = new MediaRepo(db);
  const points = new EditPoints(db, media);
  media.setMarkers('video', { startMs: 500, endMs: 59_000, markers: [] });
  const trim = { startMs: 20_000, endMs: 30_000 };
  const recipe = { ...PLAIN_VIDEO_EDIT, trim, speed: 2 };
  expect(repo.save({ mediaId: 'video', revision: 0, recipe }).ok).toBe(true);
  expect(repo.complete('video', 1, 'copy')).toBe(true);
  const start = () => repo.trimsWaiting((id, made) => points.put(id, points.shown(id, made)));
  for (let starts = 0; starts < 2; starts++) {
    expect(start()).toBe(0);
    expect(media.markersOf('video')).toMatchObject(trim);
    expect(repo.read('video')).toMatchObject({ state: 'ready', readyMediaId: 'copy', recipe });
    expect(repo.refit('video', trim)).toBeNull();
  }
  // Set wider later: its file is made anew, whole this once, so that no edit is lost and no start narrows it again.
  const wide = { startMs: 10_000, endMs: 40_000 };
  points.put('video', wide);
  expect(repo.refit('video', wide)).toMatchObject({
    state: 'preparing',
    recipe: { speed: 2, trim: { startMs: null, endMs: null } },
  });
  start();
  expect(media.markersOf('video')).toMatchObject(wide);
  db.close();
});
