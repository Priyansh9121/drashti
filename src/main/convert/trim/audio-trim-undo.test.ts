import { randomUUID } from 'node:crypto';
import { lstatSync, utimesSync, type BigIntStats } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RowTrimResult } from '../../../shared/video-and-sound/trim';
import { rowAudioLive } from '../../../shared/engine/state';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { TrimmedVideos } from '../../db/media/trimmed';
import { sha256File } from '../../import/media/media-store';
import { MediaRemoval } from '../../library/media/media-removal';
import { ShowEngine } from '../../engine/show/show-engine';
import { makeSource, RecordingTransport, textSlide } from '../../engine/show/testing';
import type { FitResult } from '../plan/convert-service';
import { PlaylistTrims } from './playlist-trims';
import { moveMedia } from '../plan/relink';
import type { MediaInfo } from '../plan/plan';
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
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/**
 * Waits, at most 1 s, until the file system's clock is past `ctimeNs`. Windows stamps a file's times at its system
 * clock's tick (about 15.6 ms), so a write in the same tick as an earlier stat keeps that stat's ctime. A scratch file
 * on the same volume, in its own folder outside the media folder the trims scan, is written until its ctime is newer.
 */
async function clockPast(ctimeNs: bigint): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), 'drashti-ctime-tick-'));
  try {
    const scratch = join(folder, 'tick'),
      deadline = Date.now() + 1000;
    do {
      await writeFile(scratch, randomUUID());
      if (lstatSync(scratch, { bigint: true }).ctimeNs > ctimeNs) return;
      await new Promise((resolve) => setTimeout(resolve, 2));
    } while (Date.now() < deadline);
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

async function fixture() {
  const media = new MediaRepo(db),
    playlists = new PlaylistRepo(db);
  const repo = new TrimmedVideos(db, media, playlists);
  db.prepare(
    "INSERT INTO media (id, kind, name, path, duration_ms, playable) VALUES ('source', 'audio', 'Placeholder audio.wav', 'source.wav', 5000, 1)",
  ).run();
  const source = join(directory, 'source.wav');
  await writeFile(source, 'owned original audio');
  const originalMarkers = {
    startMs: 20,
    endMs: 4800,
    markers: [
      { id: 'before', name: 'Placeholder before', atMs: 100 },
      { id: 'inside', name: 'Placeholder inside', atMs: 1000 },
    ],
  };
  expect(media.setMarkers('source', originalMarkers)).toBe(true);
  const playlist = playlists.createAtTop('Placeholder audio playlist');
  const ids = playlists.addItems(playlist, null, [
    { kind: 'media', mediaId: 'source' },
    { kind: 'media', mediaId: 'source' },
  ]);
  const itemId = ids[0],
    otherId = ids[1];
  if (!itemId || !otherId) throw new Error('Missing fixture rows');
  const jobs: {
    input: TrimCopyInput;
    publish: (part: string, destination: string) => void;
    resolve: (result: FitResult) => void;
    destination: string;
  }[] = [];
  const queue = vi.fn((input: TrimCopyInput, publish: (part: string, destination: string) => void) => {
    const index = jobs.length;
    let finish: (result: FitResult) => void = () => undefined;
    const done = new Promise<FitResult>((resolve) => {
      finish = resolve;
    });
    jobs.push({
      input,
      publish,
      resolve: finish,
      destination: join(directory, `owned-cut-${String(index)}.m4a`),
    });
    return { id: `job-${String(index)}`, done };
  });
  let stored: unknown[] = [],
    copies: unknown[] = [],
    live: string | null = null,
    quiet = true;
  const cancel = vi.fn(() => true),
    notice = vi.fn();
  const info: MediaInfo = { container: 'wav', durationMs: 5000, video: null, audio: { codec: 'pcm_s16le' } };
  const deps = {
    repo,
    mediaDir: directory,
    readInfo: (file: string) =>
      Promise.resolve(
        file === source
          ? info
          : { ...info, container: 'mov,mp4,m4a,3gp,3g2,mj2', audio: { codec: 'aac' }, durationMs: 1136 },
      ),
    frameAt: vi.fn(() => Promise.resolve(0)),
    queue,
    spaceProblem: vi.fn<() => string | null>(() => null),
    cancel,
    isLive: (_item: string, mediaId: string) => mediaId === live,
    quiet: () => quiet,
    hash: (file: string, _signal: AbortSignal) => sha256File(file),
    kept: {
      load: () => stored,
      save: (next: unknown[]) => {
        stored = structuredClone(next);
      },
    },
    copies: {
      load: () => copies,
      save: (next: unknown[]) => {
        copies = structuredClone(next);
      },
    },
    saveNow: vi.fn(),
    trash: (file: string) => rm(file),
    pendingChanged: vi.fn(),
    rowChanged: vi.fn(),
    markersChanged: vi.fn(),
    notice,
  };
  const make = () => {
    const service = new PlaylistTrims(deps);
    services.push(service);
    return service;
  };
  const service = make();
  const points = { startMs: 311, endMs: 1447, markers: originalMarkers.markers };
  const apply = (row = itemId, cut = points) =>
    service.apply(row, { mediaId: repo.view(row)?.mediaId ?? '', kind: 'audio', points: cut });
  // Simulate the worker's real filesystem publication boundary; encoding itself has separate actual-FFmpeg controls.
  const complete = async (index = jobs.length - 1) => {
    const job = jobs[index];
    if (!job) throw new Error('Missing queued job');
    const part = join(directory, `.${randomUUID()}.m4a`);
    await writeFile(part, `owned audio cut ${String(index)}`);
    try {
      job.publish(part, job.destination);
      await rename(part, job.destination);
      job.resolve({ ok: true, copy: job.destination });
      return true;
    } catch (error) {
      await rm(part, { force: true });
      job.resolve({ ok: false, message: String(error) });
      return false;
    }
  };
  return {
    service,
    make,
    repo,
    media,
    playlists,
    playlistId: playlist,
    itemId,
    otherId,
    source,
    originalMarkers,
    points,
    jobs,
    queue,
    cancel,
    notice,
    deps,
    apply,
    complete,
    quiet: (value: boolean) => {
      quiet = value;
      for (const s of services) s.activityChanged();
    },
    live: (mediaId: string | null) => {
      live = mediaId;
    },
    stored: () => stored,
  };
}

function token(result: RowTrimResult): string {
  expect(result.ok).toBe(true);
  expect(result.ok ? result.undoId : undefined).toBeTypeOf('string');
  if (!result.ok || !('undoId' in result) || typeof result.undoId !== 'string')
    throw new Error('No accepted-operation Undo token');
  return result.undoId;
}
function undo(service: PlaylistTrims, id: string): RowTrimResult {
  return service.undo(id);
}

describe('audio Trim operation ownership', () => {
  it('cancels only its pending operation and rejects its consumed token after a newer cut starts', async () => {
    const x = await fixture(),
      first = token(await x.apply());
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
    const x = await fixture(),
      first = token(await x.apply());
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
    const x = await fixture(),
      first = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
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
    const x = await fixture(),
      id = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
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

  it('never consumes a token through the wrong row or overwrites a later custom label', async () => {
    const x = await fixture(),
      id = token(await x.apply());
    expect(x.service.undo(id, x.otherId).ok).toBe(false);
    expect(x.cancel).not.toHaveBeenCalled();
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    db.prepare('UPDATE playlist_items SET label = ? WHERE id = ?').run('Placeholder later label', x.itemId);
    expect(undo(x.service, id).ok).toBe(false);
    expect(db.prepare('SELECT label FROM playlist_items WHERE id = ?').get(x.itemId)).toEqual({
      label: 'Placeholder later label',
    });
  });

  it('restores a previous custom label and row-only full-audio reset exactly', async () => {
    const x = await fixture();
    expect(x.service.reset(x.itemId, 'source')).toEqual({ ok: true });
    db.prepare('UPDATE playlist_items SET label = ? WHERE id = ?').run(
      'Placeholder own audio label',
      x.itemId,
    );
    const before = db.prepare('SELECT * FROM playlist_trim_resets WHERE item_id = ?').get(x.itemId);
    const id = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(undo(x.service, id)).toEqual({ ok: true });
    expect(db.prepare('SELECT label FROM playlist_items WHERE id = ?').get(x.itemId)).toEqual({
      label: 'Placeholder own audio label',
    });
    expect(db.prepare('SELECT * FROM playlist_trim_resets WHERE item_id = ?').get(x.itemId)).toEqual(before);
    expect(x.repo.view(x.itemId)?.markers).toEqual({ ...x.originalMarkers, startMs: null, endMs: null });
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
    expect(x.repo.view(x.otherId)?.markers).toEqual(x.originalMarkers);
  });

  it('keeps each previous materialized cut from the real unused-cut sweep until Undo lets it go', async () => {
    const x = await fixture(),
      first = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const firstMedia = x.repo.view(x.itemId)?.mediaId;
    if (!firstMedia) throw new Error('No first cut');
    const second = token(await x.apply(x.itemId, { ...x.points, startMs: 500 }));
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const secondMedia = x.repo.view(x.itemId)?.mediaId;
    expect(x.service.heldMedia()).toContain(firstMedia);
    const removal = new MediaRemoval(db, { onScreens: () => new Set() });
    const trash = vi.fn((file: string) => rm(file));
    expect(
      await removal.trashUnusedTrims(
        directory,
        trash,
        () => true,
        new AbortController().signal,
        () => x.service.heldMedia(),
      ),
    ).toEqual([]);
    expect(trash).not.toHaveBeenCalled();
    expect(undo(x.service, second)).toEqual({ ok: true });
    expect(x.repo.view(x.itemId)?.mediaId).toBe(firstMedia);
    expect(undo(x.service, first)).toEqual({ ok: true });
    expect(x.service.heldMedia().size).toBe(0);
    expect(
      await removal.trashUnusedTrims(
        directory,
        trash,
        () => true,
        new AbortController().signal,
        () => x.service.heldMedia(),
      ),
    ).toHaveLength(2);
    expect(x.media.kindAndFile(firstMedia)?.missing).toBe(true);
    expect(x.media.kindAndFile(secondMedia ?? '')?.missing).toBe(true);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
  });

  it('a failed newer copy releases its token and leaves the previous completed Undo available', async () => {
    const x = await fixture(),
      first = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const second = token(await x.apply(x.itemId, { ...x.points, startMs: 500 }));
    x.jobs[1]?.resolve({ ok: false, message: 'Stopped: this drive has less than 2 GB free.' });
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(undo(x.service, second).ok).toBe(false);
    expect(undo(x.service, first)).toEqual({ ok: true });
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
  });

  it('does not queue on low space or source replacement during the initial probe', async () => {
    const x = await fixture();
    x.deps.spaceProblem.mockReturnValueOnce('This cut needs room, and Drashti keeps 2 GB free.');
    expect((await x.apply()).ok).toBe(false);
    expect(x.queue).not.toHaveBeenCalled();
    const read = x.deps.readInfo;
    vi.spyOn(x.deps, 'readInfo').mockImplementationOnce(async (file) => {
      const replacement = join(directory, 'replacement.wav');
      await writeFile(replacement, 'owned replaced audio');
      await rename(replacement, x.source);
      return read(file);
    });
    expect((await x.apply()).ok).toBe(false);
    expect(x.queue).not.toHaveBeenCalled();
    expect(x.service.list()).toEqual([]);
    expect(x.service.heldMedia().size).toBe(0);
  });

  it('Stop consumes only its pending token and never adopts its late completion', async () => {
    const x = await fixture(),
      id = token(await x.apply());
    expect(x.service.stop(x.itemId, 'source')).toEqual({ ok: true });
    expect(x.cancel).toHaveBeenCalledExactlyOnceWith('job-0');
    expect(await x.complete()).toBe(false);
    expect(undo(x.service, id).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.stored()).toEqual([]);
  });

  it('keeps an audio copy across restart, resumes it while quiet, and starts fresh session Undo history', async () => {
    const x = await fixture(),
      id = token(await x.apply());
    x.quiet(false);
    await x.complete();
    await vi.waitFor(() => expect(x.service.statuses()[x.itemId]).toMatchObject({ kind: 'audio' }));
    x.service.close();
    const next = x.make();
    expect(next.list()).toEqual([x.itemId]);
    expect(next.reportInterrupted()).toBeNull();
    next.resumeWhenQuiet();
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    x.quiet(true);
    await vi.waitFor(() => expect(next.list()).toEqual([]));
    expect(x.queue).toHaveBeenCalledTimes(1);
    expect(x.repo.view(x.itemId)?.mediaId).not.toBe('source');
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
    expect(undo(next, id).ok).toBe(false);
    expect(next.heldMedia().size).toBe(0);
  });

  it('copies a row-only named-marker edit without changing the shared original audio markers', async () => {
    const x = await fixture();
    const points = {
      ...x.originalMarkers,
      markers: [{ id: 'inside', name: 'Placeholder row marker', atMs: 1100 }],
    };
    const id = token(await x.apply(x.itemId, points));
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.repo.view(x.itemId)?.markers.markers).toEqual(points.markers);
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
    expect(x.repo.view(x.otherId)?.markers).toEqual(x.originalMarkers);
    expect(undo(x.service, id)).toEqual({ ok: true });
  });

  it('aborts a checking hash when audio starts and checks it afresh only after quiet returns', async () => {
    const x = await fixture();
    let release: (() => void) | undefined, firstSignal: AbortSignal | undefined;
    const hash = x.deps.hash;
    const hashes = vi.spyOn(x.deps, 'hash').mockImplementationOnce(async (file, signal) => {
      firstSignal = signal;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      // Even a delivered result from the interrupted attempt must not be taken after its signal aborted.
      return hash(file, signal);
    });
    token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    x.quiet(false);
    expect(firstSignal?.aborted).toBe(true);
    release?.();
    await vi.waitFor(() => expect(x.service.statuses()[x.itemId]).toBeDefined());
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(hashes).toHaveBeenCalledTimes(1);
    x.quiet(true);
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(hashes).toHaveBeenCalledTimes(2);
    expect(x.repo.view(x.itemId)?.mediaId).not.toBe('source');
  });

  it('does not restore a reset exception over changed original bounds or undo an explicit Reset', async () => {
    const x = await fixture();
    expect(x.service.reset(x.itemId, 'source')).toEqual({ ok: true });
    const id = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.media.setMarkers('source', { ...x.originalMarkers, startMs: 30 })).toBe(true);
    expect(undo(x.service, id).ok).toBe(false);
    const current = x.repo.view(x.itemId)?.mediaId;
    if (!current) throw new Error('No current audio row');
    x.live(current);
    expect(x.service.reset(x.itemId, current).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe(current);
    x.live(null);
    expect(x.service.reset(x.itemId, current)).toEqual({ ok: true });
    expect(undo(x.service, id).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.media.markersOf('source')?.startMs).toBe(30);
  });

  it('refuses Undo after newer global edits to either the prior audio or the completed copy', async () => {
    const x = await fixture(),
      id = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.media.setMarkers('source', { ...x.originalMarkers, markers: [] })).toBe(true);
    expect(undo(x.service, id).ok).toBe(false);
    const cut = x.repo.view(x.itemId)?.mediaId;
    if (!cut) throw new Error('No completed cut');
    expect(x.media.setMarkers('source', x.originalMarkers)).toBe(true);
    expect(x.media.setMarkers(cut, { startMs: 50, endMs: 1000, markers: [] })).toBe(true);
    expect(undo(x.service, id).ok).toBe(false);
    expect(x.repo.view(x.itemId)?.mediaId).toBe(cut);
    expect(x.media.markersOf(cut)).toEqual({ startMs: 50, endMs: 1000, markers: [] });
  });

  it('refuses publication if the configured Media root changed after acceptance', async () => {
    const x = await fixture();
    token(await x.apply());
    const different = join(directory, 'different-root');
    await mkdir(different);
    await writeFile(join(different, 'source.wav'), 'owned original audio');
    x.deps.mediaDir = different;
    expect(await x.complete()).toBe(false);
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.service.heldMedia().size).toBe(0);
    expect(await readFile(x.source, 'utf8')).toBe('owned original audio');
  });

  it('recovers a recorded M4A orphan by full bytes when its original folder is unknown, preserving other bytes and suffixes', async () => {
    const x = await fixture();
    token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const cut = x.repo.view(x.itemId)?.mediaId,
      file = x.jobs[0]?.destination;
    if (!cut || !file) throw new Error('No completed cut');
    const bytes = await readFile(file),
      unrelated = join(directory, 'unrelated.m4a'),
      unknown = join(directory, 'unknown.xyz');
    await writeFile(unrelated, Buffer.alloc(bytes.length));
    await writeFile(unknown, bytes);
    x.service.close();
    db.prepare("UPDATE media SET path = '', sha256 = NULL, missing = 1 WHERE id = 'source'").run();
    db.prepare(
      "UPDATE media SET path = '', missing = 1, deleted_at = '2026-12-07T00:00:00Z' WHERE id = ?",
    ).run(cut);
    const removal = new MediaRemoval(db, { onScreens: () => new Set() }),
      trash = vi.fn((owned: string) => rm(owned));
    expect(
      await removal.trashLeftTrims(directory, trash, () => true, new AbortController().signal, {
        held: () => new Set(),
      }),
    ).toEqual(['owned-cut-0.m4a']);
    expect(trash).toHaveBeenCalledExactlyOnceWith(file);
    expect(await readFile(unrelated)).toEqual(Buffer.alloc(bytes.length));
    expect(await readFile(unknown)).toEqual(bytes);
    expect(await readFile(x.source, 'utf8')).toBe('owned original audio');
  });

  it('rejects same-inode same-length output mutation after hashing even when mtime is restored', async () => {
    const x = await fixture();
    token(await x.apply());
    const job = x.jobs[0];
    if (!job) throw new Error('No queued audio');
    const publish = job.publish,
      fixed = new Date('2026-01-01T00:00:00Z');
    job.publish = (part, destination) => {
      utimesSync(part, fixed, fixed);
      publish(part, destination);
    };
    const hash = x.deps.hash;
    let mutation: { before: BigIntStats; after: BigIntStats } | undefined;
    vi.spyOn(x.deps, 'hash').mockImplementationOnce(async (file, signal) => {
      const before = lstatSync(file, { bigint: true }),
        hashed = await hash(file, signal);
      await clockPast(before.ctimeNs);
      await writeFile(file, Buffer.alloc(Number(before.size), 42));
      utimesSync(file, fixed, fixed);
      const after = lstatSync(file, { bigint: true });
      mutation = { before, after };
      return hashed;
    });
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(mutation).toBeDefined();
    if (!mutation) throw new Error('The output mutation did not run.');
    expect([mutation.after.dev, mutation.after.ino, mutation.after.size, mutation.after.mtimeNs]).toEqual([
      mutation.before.dev,
      mutation.before.ino,
      mutation.before.size,
      mutation.before.mtimeNs,
    ]);
    expect(mutation.after.ctimeNs).not.toBe(mutation.before.ctimeNs);
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(await readFile(job.destination)).toEqual(Buffer.alloc(Number(mutation.before.size), 42));
    expect(await readFile(x.source, 'utf8')).toBe('owned original audio');
  });

  it('rejects a replaced audio output after its checked copy waited for the live row, without trashing the replacement', async () => {
    const x = await fixture();
    token(await x.apply());
    const hash = x.deps.hash;
    vi.spyOn(x.deps, 'hash').mockImplementationOnce(async (file, signal) => {
      const result = await hash(file, signal);
      x.live('source');
      return result;
    });
    await x.complete();
    await vi.waitFor(() => expect(x.service.statuses()[x.itemId]?.note).toContain('comes off'));
    const destination = x.jobs[0]?.destination;
    if (!destination) throw new Error('No completed output');
    const replacement = join(directory, 'replacement.m4a');
    await writeFile(replacement, 'Placeholder unrelated replacement');
    await rename(replacement, destination);
    x.live(null);
    x.service.activityChanged();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(await readFile(destination, 'utf8')).toBe('Placeholder unrelated replacement');
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
  });

  it('refuses an Undo token after its accepted root is rebound to the same moved files', async () => {
    const x = await fixture(),
      id = token(await x.apply());
    await x.complete();
    await vi.waitFor(() => expect(x.service.list()).toEqual([]));
    const before = x.repo.view(x.itemId)?.mediaId,
      moved = `${directory}-moved`;
    await rename(directory, moved);
    try {
      await symlink(moved, directory, 'junction');
      expect(undo(x.service, id).ok).toBe(false);
      expect(x.repo.view(x.itemId)?.mediaId).toBe(before);
    } finally {
      await rm(directory, { force: true });
      await rename(moved, directory);
    }
    expect(undo(x.service, id)).toEqual({ ok: true });
  });

  it('holds Reset by the actual audio row after a real database media repoint while its old audio carries under a later slide', async () => {
    const x = await fixture(),
      slides = makeSource();
    slides.set('words', [textSlide('later', 'Placeholder later slide')], []);
    const engine = new ShowEngine(
      slides,
      new RecordingTransport(),
      () => 1000,
      {
        items: (playlistId) => x.playlists.playItems(playlistId),
      },
      { mediaMarkers: (mediaId) => x.media.markersOf(mediaId) },
    );
    vi.spyOn(x.deps, 'isLive').mockImplementation((itemId, mediaId) =>
      rowAudioLive(engine.current, itemId, mediaId),
    );
    expect(engine.dispatch({ type: 'playItem', playlistId: x.playlistId, itemId: x.itemId })).toMatchObject({
      ok: true,
    });
    expect(engine.dispatch({ type: 'goLive', presentationId: 'words', slideIndex: 0 }).ok).toBe(true);
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'source', sourceItemId: x.itemId });
    db.prepare(
      "INSERT INTO media (id, kind, name, path, playable, duration_ms) VALUES ('target', 'audio', 'Placeholder found audio.wav', 'target.wav', 1, 5000)",
    ).run();
    await writeFile(join(directory, 'target.wav'), 'Placeholder found audio');
    const targetMarkers = { startMs: 100, endMs: 2000, markers: [] };
    expect(x.media.setMarkers('target', targetMarkers)).toBe(true);
    moveMedia(db, 'source', 'target');
    engine.refreshFiles();
    engine.refreshNext();
    expect(x.repo.view(x.itemId)?.mediaId).toBe('target');
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'source', sourceItemId: x.itemId });
    expect(x.service.reset(x.otherId, 'target')).toEqual({ ok: true });
    const before = db.prepare('SELECT * FROM playlist_trim_resets WHERE item_id = ?').get(x.itemId);
    expect(x.service.reset(x.itemId, 'target')).toEqual({
      ok: false,
      message: 'Take the audio off before resetting this row.',
    });
    expect(db.prepare('SELECT * FROM playlist_trim_resets WHERE item_id = ?').get(x.itemId)).toEqual(before);
    expect(x.media.markersOf('target')).toEqual(targetMarkers);
    expect(engine.dispatch({ type: 'clearLayer', layer: 'audio' }).ok).toBe(true);
    expect(x.service.reset(x.itemId, 'target')).toEqual({ ok: true });
    expect(x.repo.view(x.itemId)?.markers).toEqual({ ...targetMarkers, startMs: null, endMs: null });
    expect(x.media.markersOf('target')).toEqual(targetMarkers);
  });

  it('Stop removes its unchanged published audio copy while that copy waits for a quiet check', async () => {
    const x = await fixture();
    x.quiet(false);
    token(await x.apply());
    expect(await x.complete()).toBe(true);
    const file = x.jobs[0]?.destination;
    if (!file) throw new Error('No published copy');
    expect((await readFile(file)).length).toBeGreaterThan(0);
    expect(x.service.stop(x.itemId, 'source')).toEqual({ ok: true });
    await vi.waitFor(async () => {
      await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' });
    });
    expect(x.repo.view(x.itemId)?.mediaId).toBe('source');
    expect(x.service.heldMedia().size).toBe(0);
    expect(x.media.markersOf('source')).toEqual(x.originalMarkers);
  });
});
