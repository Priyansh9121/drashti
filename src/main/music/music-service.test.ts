import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import { initialEngineState, type EngineState } from '../../shared/engine/state';
import { openDatabase } from '../db/base/database';
import { AudioPlaylistRepo } from '../db/media/audio-playlists';
import { MusicService } from './music-service';

/* Audio playlists in the library, and starting one (made-up sounds; the engine stood in for). */

function setup() {
  const db = openDatabase(':memory:');
  const sound = (id: string, extra = '') =>
    db
      .prepare(
        `INSERT INTO media (id, kind, name, path, duration_ms${extra ? ', playable' : ''}) VALUES (?, 'audio', ?, ?, 60000${extra ? ', 0' : ''})`,
      )
      .run(id, `Placeholder ${id}`, `${id}.mp3`);
  for (const id of ['s1', 's2', 's3', 's4']) sound(id);
  sound('broken', 'unplayable');
  db.prepare(
    "INSERT INTO media (id, kind, name, path) VALUES ('pic', 'image', 'Placeholder picture', 'pic.png')",
  ).run();
  let state: EngineState = initialEngineState();
  const commands: EngineCommand[] = [];
  const settings = new Map<string, unknown>();
  let r = 0;
  const service = new MusicService({
    repo: new AudioPlaylistRepo(db),
    settings: { get: (k) => settings.get(k), set: (k, v) => settings.set(k, v) },
    engine: {
      state: () => state,
      dispatch: (c) => {
        commands.push(c);
        return { ok: true, changed: true, rev: commands.length };
      },
    },
    changed: () => undefined,
    log: () => undefined,
    random: () => [0.9, 0.1, 0.5, 0.3][r++ % 4] ?? 0,
  });
  return {
    service,
    db,
    commands,
    setState: (s: EngineState) => {
      state = s;
    },
  };
}

describe('audio playlists', () => {
  it('can be deleted, and a track taken out, with Undo; both go for good when Drashti next starts (Session 26a)', () => {
    const { service, db } = setup();
    const made = service.create('Placeholder before sabha');
    if (!made.ok || !made.id) throw new Error('not made');
    const id = made.id;
    service.addTracks(id, ['s1', 's2', 's3'], null);
    const tracks = () =>
      service
        .view()
        .playlists.find((p) => p.id === id)
        ?.tracks.map((t) => t.mediaId);
    const middle = service.view().playlists[0]?.tracks[1]?.id ?? '';
    expect(service.removeTrack(middle).ok).toBe(true);
    expect(tracks()).toEqual(['s1', 's3']);
    // Undo puts it back where it was.
    expect(service.restoreTrack(middle, 1).ok).toBe(true);
    expect(tracks()).toEqual(['s1', 's2', 's3']);
    expect(service.restoreTrack(middle, 1).ok).toBe(false);
    // The whole list, then Undo: back with its tracks.
    expect(service.remove(id).ok).toBe(true);
    expect(service.view().playlists).toHaveLength(0);
    expect(service.addTracks(id, ['s4'], null).ok).toBe(false);
    expect(service.restore(id).ok).toBe(true);
    expect(tracks()).toEqual(['s1', 's2', 's3']);
    // Marked rows go at the next start: a list deleted and a track taken out.
    service.removeTrack(service.view().playlists[0]?.tracks[0]?.id ?? '');
    const other = service.create('Placeholder after sabha');
    if (!other.ok || !other.id) throw new Error('not made');
    service.remove(other.id);
    new AudioPlaylistRepo(db).purge();
    expect(db.prepare('SELECT COUNT(*) AS n FROM audio_playlists').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM audio_playlist_tracks').get()).toEqual({ n: 2 });
    expect(tracks()).toEqual(['s2', 's3']);
  });

  it('keep sounds in order (only sounds), move and take them out', () => {
    const { service } = setup();
    const made = service.create('Placeholder before sabha');
    if (!made.ok || !made.id) throw new Error('not made');
    const id = made.id;
    expect(service.addTracks(id, ['s1', 's2', 'pic', 's3'], null).ok).toBe(true);
    expect(service.addTracks(id, ['pic'], null).ok).toBe(false);
    service.addTracks(id, ['s4'], 0);
    let list = service.view().playlists[0];
    expect(list?.tracks.map((t) => t.mediaId)).toEqual(['s4', 's1', 's2', 's3']);
    const [first] = list?.tracks ?? [];
    if (!first) throw new Error('no tracks');
    service.moveTrack(first.id, 3);
    list = service.view().playlists[0];
    expect(list?.tracks.map((t) => t.mediaId)).toEqual(['s1', 's2', 's3', 's4']);
    service.removeTrack(list?.tracks[1]?.id ?? '');
    list = service.view().playlists[0];
    expect(list?.tracks.map((t) => t.mediaId)).toEqual(['s1', 's3', 's4']);
    expect(list).toMatchObject({ loop: true, shuffle: false });
  });

  it('start from a track, its playable sounds in order; with none chosen, the last one played; paused, play on', () => {
    const { service, commands, setState } = setup();
    const made = service.create('Placeholder music');
    const id = made.ok ? (made.id ?? '') : '';
    service.addTracks(id, ['s1', 'broken', 's2', 's3'], null);
    expect(service.play(id, 2).ok).toBe(true);
    expect(commands.at(-1)).toMatchObject({
      type: 'playMusic',
      index: 1,
      music: {
        playlistId: id,
        tracks: [{ mediaId: 's1' }, { mediaId: 's2' }, { mediaId: 's3' }],
        loop: true,
      },
    });
    expect(service.view().lastId).toBe(id);
    // Paused: Play (no playlist named) plays on.
    const audio = {
      id: 'music',
      title: 'x',
      mediaId: 's2',
      volume: 1,
      loop: false,
      startedAt: 0,
      pausedAtMs: 5000,
      music: { playlistId: id, name: 'Placeholder music', tracks: [], index: 0, loop: true, shuffle: false },
    };
    setState({ ...initialEngineState(), layers: { ...initialEngineState().layers, audio } });
    service.play(null);
    expect(commands.at(-1)).toEqual({ type: 'resumeMusic' });
    // Nothing playing: the last one starts.
    setState(initialEngineState());
    service.play(null);
    expect(commands.at(-1)).toMatchObject({ type: 'playMusic', index: 0 });
  });

  it('shuffle, the chosen track first; and say so when nothing can play', () => {
    const { service, commands } = setup();
    const made = service.create('Placeholder shuffled');
    const id = made.ok ? (made.id ?? '') : '';
    service.addTracks(id, ['s1', 's2', 's3', 's4'], null);
    service.setOptions(id, { loop: false, shuffle: true });
    service.play(id, 2);
    const run = commands.at(-1) as Extract<EngineCommand, { type: 'playMusic' }>;
    expect(run.index).toBe(0);
    expect(run.music.tracks[0]?.mediaId).toBe('s3');
    expect(run.music.tracks.map((t) => t.mediaId).sort()).toEqual(['s1', 's2', 's3', 's4']);
    const empty = service.create('Placeholder empty');
    const emptyId = empty.ok ? (empty.id ?? '') : '';
    service.addTracks(emptyId, ['broken'], null);
    const refused = service.play(emptyId, 0);
    expect(refused.ok ? '' : refused.message).toContain('has no sound that can play');
  });
});

describe('an audio playlist’s name (Session 58, X3)', () => {
  it('is cleaned as Rename… cleans a file’s, made or renamed; one only looking empty is refused; one kept before stays', () => {
    const { service, db } = setup();
    const names = () => service.view().playlists.map((p) => p.name);
    const made = service.create(' Placeholder\u202E tunes\u200F ');
    if (!made.ok || !made.id) throw new Error('not made');
    expect(names()).toEqual(['Placeholder tunes']);
    expect(service.rename(made.id, 'Placeholder\tevening\u2066').ok).toBe(true);
    expect(names()).toEqual(['Placeholder evening']);
    expect(service.rename(made.id, '\u200B\u2060')).toEqual({
      ok: false,
      message: 'Give it a name (up to 120 characters).',
    });
    expect(service.create('\u200D').ok).toBe(false);
    expect(names()).toEqual(['Placeholder evening']);
    // A name kept before (as an older Drashti kept it) is never cleaned again: only a name given now is.
    new AudioPlaylistRepo(db).create('Placeholder\u202E older');
    expect(names()).toContain('Placeholder\u202E older');
  });
});

describe('an audio playlist stopped part-way (alpha.20, the owner’s "Yes, all A" to Q60-39, P1)', () => {
  /** The engine playing this playlist's track `index` of s1, s2, s3, started `ago` ms ago, each 60 s long. */
  const playingTrack = (playlistId: string, index: number, ago = 10_000): EngineState => {
    const base = initialEngineState();
    const tracks = ['s1', 's2', 's3'].map((mediaId) => ({ mediaId, title: `Placeholder ${mediaId}` }));
    return {
      ...base,
      layers: {
        ...base.layers,
        audio: {
          id: 'track',
          title: tracks[index]?.title ?? '',
          mediaId: tracks[index]?.mediaId ?? '',
          volume: 1,
          loop: false,
          startedAt: Date.now() - ago,
          durationMs: 60_000,
          music: { playlistId, name: 'Placeholder before sabha', tracks, index, loop: false, shuffle: false },
        },
      },
    };
  };
  const startedAt = (commands: EngineCommand[]) => {
    const last = commands.at(-1);
    return last?.type === 'playMusic' ? last.music.tracks[last.index]?.mediaId : undefined;
  };

  it('plays on from the track it stopped on when no track is asked; a track asked plays as asked', () => {
    const { service, commands } = setup();
    const made = service.create('Placeholder before sabha');
    if (!made.ok || !made.id) throw new Error('not made');
    service.addTracks(made.id, ['s1', 's2', 's3'], null);
    service.follow(playingTrack(made.id, 1));
    service.follow(initialEngineState());
    expect(service.play(made.id).ok).toBe(true);
    expect(startedAt(commands)).toBe('s2');
    // Played on from there: Play with no track asked again starts at its first.
    expect(service.play(made.id).ok).toBe(true);
    expect(startedAt(commands)).toBe('s1');
    service.follow(playingTrack(made.id, 2));
    service.follow(initialEngineState());
    expect(service.play(made.id, 0).ok).toBe(true);
    expect(startedAt(commands)).toBe('s1');
  });

  it('played to the end of its last track keeps nothing; a quit keeps the track playing', () => {
    const { service, commands } = setup();
    const made = service.create('Placeholder before sabha');
    if (!made.ok || !made.id) throw new Error('not made');
    service.addTracks(made.id, ['s1', 's2', 's3'], null);
    service.follow(playingTrack(made.id, 2, 60_000));
    service.follow(initialEngineState());
    expect(service.play(made.id).ok).toBe(true);
    expect(startedAt(commands)).toBe('s1');
    service.follow(playingTrack(made.id, 1));
    service.quitting();
    expect(service.play(made.id).ok).toBe(true);
    expect(startedAt(commands)).toBe('s2');
  });
});
