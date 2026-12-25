import { expect, it } from 'vitest';
import { AudioPlaylistRepo } from '../db/media/audio-playlists';
import { openDatabase } from '../db/base/database';
import { PlaylistRepo } from '../db/playlists/playlists';
import { workNow } from '../testing/processes/work-time';
import { syncFolderAudios } from './folder-audios';

/** What bringing folders' sounds into Audio takes, nothing new in any, of `folders` folder playlists of 20 sounds. */
function msWith(folders: number): number {
  const db = openDatabase(':memory:');
  const playlists = new PlaylistRepo(db);
  const kept = new Map<string, unknown>();
  const deps = {
    playlists,
    audio: new AudioPlaylistRepo(db),
    settings: { get: (k: string) => kept.get(k), set: (k: string, v: unknown) => kept.set(k, v) },
  };
  const sound = db.prepare("INSERT INTO media (id, kind, name, path) VALUES (?, 'audio', ?, ?)");
  for (let f = 0; f < folders; f++) {
    const ids = Array.from({ length: 20 }, (_, i) => `s${String(f)}-${String(i)}`);
    for (const id of ids) sound.run(id, id, `x/${id}.mp3`);
    const list = playlists.createSmart(`Placeholder ${String(f)}`, `/placeholder/${String(f)}`);
    playlists.addItems(
      list,
      null,
      ids.map((mediaId) => ({ kind: 'media' as const, mediaId })),
    );
  }
  expect(syncFolderAudios(deps)).toBe(true);
  const times = Array.from({ length: 5 }, () => {
    const start = workNow();
    expect(syncFolderAudios(deps)).toBe(false);
    return workNow() - start;
  });
  db.close();
  return Math.min(...times);
}

/*
 * It runs on the main process at every change of a playlist, so it may never grow with the square of the folders: each
 * folder's audio playlist was found by reading every audio playlist whole (a31-hard: 100 folders, 0.9 s a change).
 */
it('brings folders’ sounds into Audio in a time that grows with their number, never its square', () => {
  msWith(10);
  const [few, many] = [msWith(25), msWith(100)];
  expect(many / few, `25 folders took ${few.toFixed(1)} ms, 100 took ${many.toFixed(1)} ms`).toBeLessThan(8);
});
