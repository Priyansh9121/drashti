import { expect, it } from 'vitest';
import type { MediaMarkers } from '../../../shared/markers';
import { playbackAtMs } from '../../../shared/video-and-sound/media';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';
import { videoEditTimes } from '../../../shared/video-and-sound/video-edit-time';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport } from '../show/testing';
import { prepareVideoEdits } from './video-edit-ready';

/** Two rows of one video, ten seconds long, each with its own trim. */
function fixture() {
  const rows: Record<string, MediaMarkers> = {
    first: { startMs: 1000, endMs: 9000, markers: [] },
    second: { startMs: 6000, endMs: 8000, markers: [] },
  };
  const playlists = new MemoryPlaylistSource();
  playlists.set(
    'show',
    Object.keys(rows).map((id) => ({
      ...{ id, kind: 'media' as const, mediaId: 'video', media: 'video' as const },
      ...{ label: 'Placeholder clip', whenEnds: 'freeze' as const },
    })),
  );
  let now = 100_000;
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => now, playlists, {
    mediaLength: () => 10_000,
    mediaMarkers: (_id, itemId) => rows[itemId ?? ''] ?? null,
  });
  const bg = () => {
    const layer = engine.current.layers.background;
    if (layer?.kind !== 'media') throw new Error('No video is up.');
    return layer;
  };
  return {
    engine,
    bg,
    at: () => playbackAtMs(bg(), 10_000, now),
    play: (itemId: string) => engine.dispatch({ type: 'playItem', playlistId: 'show', itemId }),
    trim: (id: string, startMs: number | null, endMs: number | null) => {
      rows[id] = { startMs, endMs, markers: [] };
      engine.refreshMarkers('video');
    },
    pass: (ms: number) => {
      now += ms;
    },
  };
}

it('keeps a live video where it is when its start or end moves round it (alpha.33)', () => {
  const x = fixture();
  expect(x.play('first').ok).toBe(true);
  x.pass(3000);
  expect(x.at()).toBe(4000);
  x.trim('first', 2000, 7000);
  expect(x.bg().clip).toEqual({ startMs: 2000, endMs: 7000 });
  expect(x.at()).toBe(4000);
  x.pass(500);
  x.trim('first', null, null);
  expect(x.bg()).not.toHaveProperty('clip');
  expect(x.at()).toBe(4500);
});

it('lets a showing play on as it began when the trim leaves out where it is, and the next one has the trim', () => {
  const x = fixture();
  x.play('first');
  x.pass(3000);
  x.trim('first', 1000, 2000);
  expect(x.bg().clip).toEqual({ startMs: 1000, endMs: 9000 });
  expect(x.at()).toBe(4000);
  x.trim('first', 5000, 9500);
  expect(x.at()).toBe(4000);
  x.engine.dispatch({ type: 'clearAll' });
  x.play('first');
  expect(x.bg().clip).toEqual({ startMs: 5000, endMs: 9500 });
  expect(x.at()).toBe(5000);
});

it('keeps one played to its end on that picture for a later end, and its row pressed again plays the new part', () => {
  const x = fixture();
  x.play('first');
  x.pass(20_000);
  expect(x.at()).toBe(9000);
  x.trim('first', 2000, 9500);
  x.pass(5000);
  expect(x.at()).toBe(9000);
  expect(x.play('first')).toMatchObject({ ok: true, changed: true });
  expect(x.bg().clip).toEqual({ startMs: 2000, endMs: 9500 });
  expect(x.at()).toBe(2000);
  x.pass(1000);
  expect(x.at()).toBe(3000);
});

it('Play on the time bar, too, plays the new part of one that had played to its end', () => {
  const x = fixture();
  x.play('first');
  x.pass(20_000);
  x.trim('first', 2000, 9500);
  const playing = { layer: 'background', mediaId: 'video' } as const;
  expect(x.engine.dispatch({ type: 'resumePlaying', playing })).toMatchObject({ ok: true, changed: true });
  x.pass(1000);
  expect(x.at()).toBe(3000);
});

it('starts another row’s part of the same video from that part’s start, and carries on one with the same part', () => {
  const x = fixture();
  x.play('first');
  x.pass(1000);
  const { startedAt } = x.bg();
  x.play('second');
  expect(x.bg().startedAt).toBeGreaterThan(startedAt);
  expect(x.at()).toBe(6000);
  x.trim('first', 6000, 8000);
  x.pass(500);
  x.play('first');
  expect(x.at()).toBe(6500);
});

it('takes a cue off that waits on the old first frame', () => {
  const x = fixture();
  const playlist = { playlistId: 'show', itemId: 'second' };
  expect(x.engine.dispatch({ type: 'cueVideo', mediaId: 'video', playlist }).ok).toBe(true);
  x.trim('first', 0, 5000);
  expect(x.engine.current.videoCue).not.toBeNull();
  x.trim('second', 3000, 5000);
  expect(x.engine.current.videoCue ?? null).toBeNull();
});

it('goes to a row’s part, and takes a new trim, that the made file up holds nothing of', () => {
  // The file up holds 0:02 to 0:03 of the video: the times of what is up are its own (index.ts mediaMarkers).
  const recipe = {
    ...PLAIN_VIDEO_EDIT,
    trim: { startMs: 2000, endMs: 3000 },
    fades: { ...PLAIN_VIDEO_EDIT.fades, pictureInMs: 500 },
  };
  const rows: Record<string, MediaMarkers> = {
    first: { startMs: null, endMs: null, markers: [] },
    second: { startMs: 4000, endMs: 5000, markers: [] },
  };
  const resolution = {
    renditionOf: (id: string) => (id === 'made' ? { sourceId: 'video', recipe } : null),
    lengthOf: () => 10_000,
  };
  const playlists = new MemoryPlaylistSource();
  playlists.set(
    'show',
    Object.keys(rows).map((id) => ({
      ...{ id, kind: 'media' as const, mediaId: 'video', media: 'video' as const },
      ...{ label: 'Placeholder clip', whenEnds: 'freeze' as const },
    })),
  );
  let now = 100_000;
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => now, playlists, {
    sourceMediaId: (id) => resolution.renditionOf(id)?.sourceId ?? id,
    mediaLength: (id) => (id === 'made' ? 1000 : 10_000),
    mediaMarkers: (id, itemId) => {
      const marks = rows[itemId ?? ''] ?? null;
      return marks && id === 'made' ? videoEditTimes(recipe, 10_000).markers(marks) : marks;
    },
    prepareVideoEdits: (before, next, historic) =>
      prepareVideoEdits(
        before,
        next,
        (mediaId) =>
          mediaId === 'video'
            ? { mediaId, revision: 1, recipe, state: 'ready', readyMediaId: 'made', message: null }
            : null,
        historic,
        resolution,
      ),
  });
  const play = (itemId: string) => engine.dispatch({ type: 'playItem', playlistId: 'show', itemId }).ok;
  expect(play('first')).toBe(true);
  expect(engine.current.layers.background).toMatchObject({ mediaId: 'made' });
  now += 200;
  rows['first'] = { startMs: 6000, endMs: 7000, markers: [] };
  expect(engine.refreshMarkers('made').ok).toBe(true);
  expect(engine.current.layers.background).toMatchObject({ mediaId: 'made', startedAt: 100_000 });
  expect(play('second')).toBe(true);
  expect(engine.current.layers.background).toMatchObject({
    mediaId: 'video',
    clip: { startMs: 4000, endMs: 5000 },
  });
});
