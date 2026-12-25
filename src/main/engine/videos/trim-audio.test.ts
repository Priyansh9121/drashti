import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { rowAudioLive } from '../../../shared/engine/state';
import type { MediaMarkers } from '../../../shared/markers';
import { savedFrom, toRestore } from '../../recovery/live-state';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport, textSlide } from '../show/testing';

function fixture() {
  const source = makeSource();
  source.set('words', [textSlide('slide', 'Placeholder words')], []);
  const playlists = new MemoryPlaylistSource();
  playlists.set('show', [
    {
      id: 'reset-audio',
      kind: 'media',
      mediaId: 'sound',
      media: 'audio',
      label: 'Placeholder audio',
      whenEnds: 'freeze',
    },
    {
      id: 'other-audio',
      kind: 'media',
      mediaId: 'sound',
      media: 'audio',
      label: 'Placeholder other use',
      whenEnds: 'freeze',
    },
    { id: 'words-row', kind: 'presentation', presentationId: 'words', arrangementId: undefined },
  ]);
  const markers: MediaMarkers = { startMs: 2000, endMs: 6000, markers: [] };
  const make = () =>
    new ShowEngine(source, new RecordingTransport(), () => 1000, playlists, {
      mediaMarkers: (id, itemId) =>
        id !== 'sound'
          ? null
          : itemId === 'reset-audio'
            ? { ...markers, startMs: null, endMs: null }
            : markers,
    });
  const play = (engine: ShowEngine, itemId: string) =>
    engine.dispatch({ type: 'playItem', playlistId: 'show', itemId });
  return { make, play, markers };
}

it('retains the actual audio row under later slides, including marker refresh and reset holds', () => {
  const x = fixture(),
    engine = x.make();
  expect(x.play(engine, 'reset-audio').ok).toBe(true);
  expect(engine.current.layers.audio).toMatchObject({ sourceItemId: 'reset-audio', mediaId: 'sound' });
  expect(engine.current.layers.audio).not.toHaveProperty('clip');
  expect(x.play(engine, 'words-row').ok).toBe(true);
  x.markers.markers.push({ id: 'cue', name: 'Placeholder cue', atMs: 3000 });
  engine.refreshMarkers('sound');
  expect(engine.current.layers.audio).toMatchObject({
    sourceItemId: 'reset-audio',
    marks: x.markers.markers,
  });
  expect(engine.current.layers.audio).not.toHaveProperty('clip');
  expect(rowAudioLive(engine.current, 'reset-audio', 'sound')).toBe(true);
  expect(rowAudioLive(engine.current, 'other-audio', 'sound')).toBe(false);
  expect(x.markers).toMatchObject({ startMs: 2000, endMs: 6000 });
});

it('uses original global points for a direct choice, without claiming that a current row supplied it', () => {
  const x = fixture(),
    engine = x.make();
  x.play(engine, 'reset-audio');
  expect(
    engine.dispatch({
      type: 'playAudio',
      audio: { id: 'sound', title: 'Placeholder direct audio', mediaId: 'sound', volume: 1, loop: false },
    }).ok,
  ).toBe(true);
  engine.refreshMarkers('sound');
  expect(engine.current.layers.audio).toMatchObject({
    sourceItemId: null,
    clip: { startMs: 2000, endMs: 6000 },
  });
  expect(rowAudioLive(engine.current, 'reset-audio', 'sound')).toBe(false);
});

it('holds the known audio owner after media ids diverge, including the over layer, without claiming other rows or direct choices', () => {
  const x = fixture(),
    engine = x.make();
  x.play(engine, 'reset-audio');
  expect(rowAudioLive(engine.current, 'reset-audio', 'repointed-sound')).toBe(true);
  expect(rowAudioLive(engine.current, 'other-audio', 'repointed-sound')).toBe(false);
  const sound = engine.current.layers.audio;
  if (!sound) throw new Error('No row audio');
  const over = {
    layers: {
      ...engine.current.layers,
      audio: { ...sound, mediaId: 'operator', sourceItemId: null, over: sound },
    },
  };
  expect(rowAudioLive(over, 'reset-audio', 'repointed-sound')).toBe(true);
  expect(rowAudioLive(over, 'other-audio', 'repointed-sound')).toBe(false);
  const direct = { layers: { ...engine.current.layers, audio: { ...sound, sourceItemId: null } } };
  expect(rowAudioLive(direct, 'reset-audio', 'sound')).toBe(false);
});

it('uses trusted session associations only to add legacy unknown holds, never to claim a known direct or other-row sound', () => {
  const x = fixture(),
    engine = x.make();
  x.play(engine, 'reset-audio');
  const sound = engine.current.layers.audio;
  if (!sound) throw new Error('No row audio');
  const { sourceItemId: _owner, ...legacy } = sound;
  const unknown = { layers: { ...engine.current.layers, audio: legacy } };
  const holdsAlias = (playing: string, current: string) => playing === 'sound' && current === 'found-audio';
  expect(rowAudioLive(unknown, 'any-row', 'sound')).toBe(true);
  expect(rowAudioLive(unknown, 'any-row', 'found-audio')).toBe(false);
  expect(rowAudioLive(unknown, 'any-row', 'found-audio', holdsAlias)).toBe(true);
  expect(rowAudioLive(unknown, 'any-row', 'unrelated-audio', holdsAlias)).toBe(false);
  const direct = { layers: { ...engine.current.layers, audio: { ...sound, sourceItemId: null } } };
  expect(rowAudioLive(direct, 'any-row', 'found-audio', holdsAlias)).toBe(false);
  expect(rowAudioLive(engine.current, 'other-audio', 'found-audio', holdsAlias)).toBe(false);
  const over = {
    layers: {
      ...engine.current.layers,
      audio: { ...sound, sourceItemId: null, mediaId: 'operator', over: legacy },
    },
  };
  expect(rowAudioLive(over, 'any-row', 'found-audio', holdsAlias)).toBe(true);
});

it.each(['legacy', 'current'] as const)(
  'preserves current audio provenance and conservatively holds legacy matching media after a %s save',
  (version) => {
    const x = fixture(),
      before = x.make();
    x.play(before, 'reset-audio');
    x.play(before, 'words-row');
    const saved = savedFrom(before.current, 'placeholder-run');
    if (!saved.audio) throw new Error('No saved audio');
    const { sourceItemId: _row, ...legacy } = saved.audio;
    const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-owner-'));
    try {
      const files = { state: join(directory, 'state.json'), cleanMark: join(directory, 'clean.json') };
      writeFileSync(
        files.state,
        JSON.stringify({ ...saved, audio: version === 'legacy' ? legacy : saved.audio }),
      );
      const request = toRestore(files);
      if (!request) throw new Error('The saved show was not read.');
      const after = x.make();
      expect(after.restore(request).audio).toBe(true);
      if (version === 'current') {
        expect(after.current.layers.audio).toHaveProperty('sourceItemId', 'reset-audio');
        expect(after.current.layers.audio).not.toHaveProperty('clip');
        expect(rowAudioLive(after.current, 'other-audio', 'sound')).toBe(false);
      } else {
        expect(after.current.layers.audio).not.toHaveProperty('sourceItemId');
        expect(after.current.layers.audio).toMatchObject({ clip: { startMs: 2000, endMs: 6000 } });
        expect(rowAudioLive(after.current, 'other-audio', 'sound')).toBe(true);
      }
      expect(rowAudioLive(after.current, 'reset-audio', 'sound')).toBe(true);
    } finally {
      rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  },
);
