import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RowTrimResult } from '../../shared/trim';
import { openDatabase, type Db } from '../db/database';
import { MediaRepo } from '../db/media';
import { PlaylistRepo } from '../db/playlists';
import { TrimmedVideos } from '../db/trimmed';
import { sha256File } from '../import/media-store';
import type { FitResult } from './convert-service';
import { PlaylistTrims } from './playlist-trims';
import type { MediaInfo } from './plan';
import type { TrimCopyInput } from './trim-copy';

let directory: string, db: Db;
const services: PlaylistTrims[] = [];
beforeEach(async () => {
  directory = await realpath(await mkdtemp(join(tmpdir(), 'drashti-audio-trim-undo-')));
  db = openDatabase(':memory:');
});
afterEach(async () => {
  for (const service of services.splice(0)) service.close();
  db.close();
  await rm(directory, { recursive: true, force: true });
});

async function fixture() {
  const media = new MediaRepo(db), playlists = new PlaylistRepo(db);
  const repo = new TrimmedVideos(db, media, playlists);
  db.prepare("INSERT INTO media (id, kind, name, path, duration_ms, playable) VALUES ('source', 'audio', 'Placeholder audio.wav', 'source.wav', 5000, 1)").run();
  const source = join(directory, 'source.wav');
  await writeFile(source, 'owned original audio');
  const originalMarkers = { startMs: 20, endMs: 4800, markers: [{ id: 'before', name: 'Placeholder before', atMs: 100 }, { id: 'inside', name: 'Placeholder inside', atMs: 1000 }] };
  expect(media.setMarkers('source', originalMarkers)).toBe(true);
  const playlist = playlists.createAtTop('Placeholder audio playlist');
  const ids = playlists.addItems(playlist, null, [{ kind: 'media', mediaId: 'source' }, { kind: 'media', mediaId: 'source' }]);
  const itemId = ids[0], otherId = ids[1];
  if (!itemId || !otherId) throw new Error('Missing fixture rows');
  const jobs: { input: TrimCopyInput; publish: (part: string, destination: string) => void; resolve: (result: FitResult) => void; destination: string }[] = [];
  const queue = vi.fn((input: TrimCopyInput, publish: (part: string, destination: string) => void) => {
    const index = jobs.length;
    let finish: (result: FitResult) => void = () => undefined;
    const done = new Promise<FitResult>((resolve) => { finish = resolve; });
    jobs.push({ input, publish, resolve: finish, destination: join(directory, `owned-cut-${String(index)}.m4a`) });
    return { id: `job-${String(index)}`, done };
  });
  let stored: unknown[] = [], copies: unknown[] = [], live: string | null = null, quiet = true;
  const cancel = vi.fn(() => true), notice = vi.fn();
  const info: MediaInfo = { container: 'wav', durationMs: 5000, video: null, audio: { codec: 'pcm_s16le' } };
  const deps = { repo, mediaDir: directory,
    readInfo: (file: string) => Promise.resolve(file === source ? info : { ...info, container: 'mov,mp4,m4a,3gp,3g2,mj2', audio: { codec: 'aac' }, durationMs: 1136 }),
    frameAt: vi.fn(() => Promise.resolve(0)), queue, spaceProblem: vi.fn<() => string | null>(() => null), cancel,
    isLive: (_item: string, mediaId: string) => mediaId === live, quiet: () => quiet,
    hash: (file: string) => sha256File(file),
    kept: { load: () => stored, save: (next: unknown[]) => { stored = structuredClone(next); } },
    copies: { load: () => copies, save: (next: unknown[]) => { copies = structuredClone(next); } },
    saveNow: vi.fn(), trash: (file: string) => rm(file), pendingChanged: vi.fn(), rowChanged: vi.fn(), markersChanged: vi.fn(), notice,
  };
  const make = () => { const service = new PlaylistTrims(deps); services.push(service); return service; };
  const service = make();
  const points = { startMs: 311, endMs: 1447, markers: originalMarkers.markers };
  const apply = (row = itemId, cut = points) => service.apply(row, { mediaId: repo.view(row)?.mediaId ?? '', kind: 'audio', points: cut });
  // Simulate the worker's real filesystem publication boundary; encoding itself has separate actual-FFmpeg controls.
  const complete = async (index = jobs.length - 1) => {
    const job = jobs[index]; if (!job) throw new Error('Missing queued job');
    const part = join(directory, `.${randomUUID()}.m4a`);
    await writeFile(part, `owned audio cut ${String(index)}`);
    try { job.publish(part, job.destination); await rename(part, job.destination); job.resolve({ ok: true, copy: job.destination }); return true; }
    catch (error) { await rm(part, { force: true }); job.resolve({ ok: false, message: String(error) }); return false; }
  };
  return { service, make, repo, media, playlists, itemId, otherId, source, originalMarkers, points, jobs, queue, cancel, notice, deps, apply, complete,
    quiet: (value: boolean) => { quiet = value; for (const s of services) s.activityChanged(); },
    live: (mediaId: string | null) => { live = mediaId; },
    stored: () => stored,
  };
}

function token(result: RowTrimResult): string {
  expect(result).toMatchObject({ ok: true, undoId: expect.any(String) });
  if (!result.ok || !('undoId' in result) || typeof result.undoId !== 'string') throw new Error('No accepted-operation Undo token');
  return result.undoId;
}
function undo(service: PlaylistTrims, id: string): RowTrimResult {
  const method: unknown = Reflect.get(service, 'undo');
  expect(typeof method).toBe('function');
  if (typeof method !== 'function') throw new Error('No real operation-token Undo method');
  return (method as (id: string) => RowTrimResult).call(service, id);
}

describe('audio Trim operation ownership', () => {
  it('cancels only its pending operation and rejects its consumed token after a newer cut starts', async () => {
    const x = await fixture(), first = token(await x.apply());
    expect(undo(x.service, first)).toEqual({ ok: true });
    expect(x.cancel).toHaveBeenCalledExactlyOnceWith('job-0');
    const next = token(await x.apply());
    expect(undo(x.service, first).ok).toBe(false);
    expect(x.cancel).toHaveBeenCalledTimes(1);
    expect(x.service.list()).toEqual([x.itemId]);
    expect(await x.complete(0)).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(undo(x.service, next)).toEqual({ ok: true });
  });

  it('restores the exact previous audio row/reset state after completion and keeps other uses and global markers', async () => {
    const x = await fixture(), first = token(await x.apply());
    expect(await x.complete()).toBe(true);
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const made = x.repo.view(x.itemId)?.mediaId;
    expect(made).not.toBe('source');
    expect(x.repo.view(x.otherId)?.mediaId).toBe('source');
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
    expect(x.media.kindAndFile(made ?? '')?.kind).toBe('audio');
    expect(x.service.heldFiles()).toContain('source.wav');
    expect(undo(x.service, first)).toEqual({ ok: true });
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.repo.view(x.itemId)?.markers).toEqual(x.originalMarkers);
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
    expect(x.media.kindAndFile(made ?? '')).not.toBeNull();
    expect(undo(x.service, first).ok).toBe(false);
  });

  it('refuses an older token while a newer operation owns the same row, then unwinds the exact chain', async () => {
    const x = await fixture(), first = token(await x.apply());
    await x.complete(); await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const prior = x.repo.view(x.itemId)?.mediaId;
    const next = token(await x.apply(x.itemId, { ...x.points, startMs: 500 }));
    expect(undo(x.service, first).ok).toBe(false);
    expect(x.cancel).not.toHaveBeenCalled();
    expect(x.repo.view(x.itemId)?.mediaId).toBe(prior);
    expect(undo(x.service, next)).toEqual({ ok: true });
    expect(undo(x.service, first)).toEqual({ ok: true });
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
  });

  it('holds completed Undo while its actual audio is active and refuses unrelated retargets', async () => {
    const x = await fixture(), id = token(await x.apply());
    await x.complete(); await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const made = x.repo.view(x.itemId)?.mediaId;
    if (!made) throw new Error('No adopted audio');
    x.live(made);
    expect(undo(x.service, id).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe(made);
    x.live(null);
    expect(x.playlists.retarget(x.itemId, { kind: 'media', mediaId: 'source' })).toBe(true);
    expect(undo(x.service, id).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.repo.view(x.otherId)?.mediaId).toBe('source');
  });

  it('rejects publication after the accepted source is replaced at the same path', async () => {
    const x = await fixture();
    expect((await x.apply()).ok).toBe(true);
    const replacement = join(directory, 'replacement.wav');
    await writeFile(replacement, 'owned replaced audio');
    await rename(replacement, x.source);
    expect(await x.complete()).toBe(false);
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(await readFile(x.source, 'utf8')).toBe('owned replaced audio');
  });
});
