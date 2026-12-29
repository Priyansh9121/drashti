import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PLAIN_VIDEO_EDIT, type VideoEditRecipe } from '../../../shared/video-and-sound/video-edit';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { VideoEditsRepo } from '../../db/media/video-edits';
import { EditPoints } from './edit-points';

let db: Db;
let media: MediaRepo;
let repo: VideoEditsRepo;
let points: EditPoints;
beforeEach(() => {
  db = openDatabase(':memory:');
  const add = db.prepare(
    "INSERT INTO media (id, kind, name, path, duration_ms, playable) VALUES (?, 'video', ?, ?, 10000, 1)",
  );
  for (const id of ['video', 'copy']) add.run(id, `Placeholder ${id}`, `${id}.mp4`);
  media = new MediaRepo(db);
  repo = new VideoEditsRepo(db);
  points = new EditPoints(db, media);
});
afterEach(() => db.close());

const trim = { startMs: 2000, endMs: 5000 };
const save = (revision: number, recipe: VideoEditRecipe, again?: true) =>
  repo.save({ mediaId: 'video', revision, recipe, ...(again ? { again } : {}) });

describe('a video’s trim is its start and end points (alpha.33)', () => {
  it('keeps the trim with the other edits, or neither', () => {
    const mark = { id: 'm', name: 'Placeholder cue', atMs: 3000 };
    media.setMarkers('video', { startMs: null, endMs: null, markers: [mark] });
    expect(points.keep('video', trim, undefined, () => save(5, PLAIN_VIDEO_EDIT))).toMatchObject({
      ok: false,
    });
    expect(media.markersOf('video')).toMatchObject({ startMs: null, markers: [mark] });
    expect(points.keep('video', trim, undefined, () => save(0, PLAIN_VIDEO_EDIT))).toMatchObject({
      ok: true,
      edit: { state: 'ready', readyMediaId: 'video' },
    });
    expect(media.markersOf('video')).toEqual({ ...trim, markers: [mark] });
    expect(points.shown('video', PLAIN_VIDEO_EDIT.trim)).toEqual(trim);
    points.put('video', { startMs: 0, endMs: null }, []);
    expect(media.markersOf('video')).toBeNull();
  });

  it('makes no new file of an edited video when only its trim or thumbnail changed, and one when asked again', () => {
    const fast = { ...PLAIN_VIDEO_EDIT, speed: 2 };
    expect(save(0, fast)).toMatchObject({ ok: true, edit: { state: 'preparing' } });
    expect(repo.complete('video', 1, 'copy')).toBe(true);
    expect(save(1, fast)).toMatchObject({
      ok: true,
      edit: { revision: 2, state: 'ready', readyMediaId: 'copy' },
    });
    expect(repo.read('video')).toMatchObject({ state: 'ready', readyMediaId: 'copy' });
    expect(repo.waiting()).toEqual([]);
    expect(save(2, fast, true)).toMatchObject({ ok: true, edit: { state: 'preparing' } });
  });

  it('takes in the trims left waiting for a file: played at once, the file made only for what is left', () => {
    const wait = (recipe: VideoEditRecipe) =>
      db
        .prepare(
          "UPDATE media SET video_edit = ?, video_edit_revision = 1, video_edit_ready_revision = -1, video_edit_error = 'Words' WHERE id = 'video'",
        )
        .run(JSON.stringify(recipe));
    const take = () => repo.trimsWaiting((id, made) => points.put(id, points.shown(id, made)));
    wait({ ...PLAIN_VIDEO_EDIT, trim });
    expect(take()).toBe(1);
    expect(media.markersOf('video')).toMatchObject(trim);
    expect(repo.read('video')).toMatchObject({ state: 'ready', readyMediaId: 'video' });
    expect(take()).toBe(0);
    // With a speed the file is made still, of the whole; a fade ends where the trim ends, so its file holds the trim.
    wait({ ...PLAIN_VIDEO_EDIT, trim, speed: 2 });
    expect(take()).toBe(1);
    expect(repo.read('video')).toMatchObject({
      state: 'failed',
      recipe: { speed: 2, trim: PLAIN_VIDEO_EDIT.trim },
    });
    const fades = { ...PLAIN_VIDEO_EDIT.fades, pictureInMs: 500 };
    wait({ ...PLAIN_VIDEO_EDIT, trim, fades });
    take();
    expect(repo.read('video')?.recipe).toMatchObject({ trim, fades });
  });
});
