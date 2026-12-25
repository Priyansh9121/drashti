import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_MARKERS } from '../../../shared/markers';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { TrimmedVideos } from '../../db/media/trimmed';
import { sha256File } from '../../import/media/media-store';
import type { FitResult } from '../plan/convert-service';
import { PlaylistTrims } from './playlist-trims';
import type { MediaInfo } from '../plan/plan';
import type { TrimCopyInput } from './trim-copy';

let directory: string;
let db: Db;
const services: PlaylistTrims[] = [];

beforeEach(async () => {
  directory = await realpath(await mkdtemp(join(tmpdir(), 'drashti-audio-row-trim-')));
  db = openDatabase(':memory:');
});

afterEach(async () => {
  for (const service of services.splice(0)) service.close();
  db.close();
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function audioRow() {
  const media = new MediaRepo(db);
  const playlists = new PlaylistRepo(db);
  const repo = new TrimmedVideos(db, media, playlists);
  db.prepare(
    `INSERT INTO media (id, kind, name, path, duration_ms, playable)
     VALUES ('audio-original', 'audio', 'Placeholder tone.wav', 'original.wav', 5000, 1)`,
  ).run();
  await writeFile(join(directory, 'original.wav'), 'owned audio fixture');
  const playlistId = playlists.createAtTop('Placeholder audio playlist');
  const [itemId = ''] = playlists.addItems(playlistId, null, [{ kind: 'media', mediaId: 'audio-original' }]);
  const otherPlaylistId = playlists.createAtTop('Placeholder other playlist');
  playlists.addItems(otherPlaylistId, null, [{ kind: 'media', mediaId: 'audio-original' }]);
  return { media, playlists, repo, itemId, playlistId, otherPlaylistId };
}

describe('a real audio playlist Trim', () => {
  it('returns the actual audio kind and original bounds for an audio row', async () => {
    const x = await audioRow();
    expect(x.repo.view(x.itemId)).toMatchObject({
      itemId: x.itemId,
      mediaId: 'audio-original',
      sourceId: 'audio-original',
      sourceName: 'Placeholder tone.wav',
      kind: 'audio',
      canReset: false,
      markers: NO_MARKERS,
    });
  });

  it('queues exactly the selected audio interval without requesting a video frame', async () => {
    const x = await audioRow();
    const info: MediaInfo = {
      durationMs: 5000,
      container: 'wav',
      video: null,
      audio: { codec: 'pcm_s16le' },
    };
    const frameAt = vi.fn(() => Promise.resolve(0));
    const queue = vi.fn((_input: TrimCopyInput) => ({
      id: 'audio-copy',
      done: new Promise<FitResult>(() => undefined),
    }));
    const service = new PlaylistTrims({
      repo: x.repo,
      mediaDir: directory,
      readInfo: () => Promise.resolve(info),
      frameAt,
      queue,
      spaceProblem: () => null,
      cancel: () => true,
      isLive: () => false,
      quiet: () => true,
      hash: (file) => sha256File(file),
      kept: { load: () => [], save: () => undefined },
      copies: { load: () => [], save: () => undefined },
      saveNow: () => undefined,
      trash: () => Promise.resolve(),
      pendingChanged: () => undefined,
      rowChanged: () => undefined,
      markersChanged: () => undefined,
      notice: () => undefined,
    });
    services.push(service);
    const points = { startMs: 311, endMs: 1447, markers: [] };
    const originalMarkers = x.media.markersOf('audio-original');
    const accepted = await service.apply(x.itemId, { mediaId: 'audio-original', points });
    expect(accepted.ok).toBe(true);
    expect(accepted.ok ? accepted.undoId : undefined).toBeTypeOf('string');
    expect(frameAt).not.toHaveBeenCalled();
    expect(queue).toHaveBeenCalledOnce();
    expect(queue.mock.calls[0]?.[0]).toMatchObject({
      kind: 'audio',
      info,
      startMs: 311,
      endMs: 1447,
    });
    expect(x.media.markersOf('audio-original')).toEqual(originalMarkers);
  });
});
