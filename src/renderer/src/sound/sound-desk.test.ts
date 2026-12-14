import { describe, expect, it } from 'vitest';
import { initialEngineState, type EngineState } from '../../../shared/engine/state';
import type { MusicView } from '../../../shared/music';
import { soundDeskMeter, soundDeskModel } from './sound-desk';

function state(music = true): EngineState {
  const initial = initialEngineState();
  return {
    ...initial,
    sound: {
      stepsAside: true,
      gains: {},
      silent: [],
      levels: { audio: { level: 0.65, muted: false }, video: { level: 0.2, muted: true } },
    },
    layers: {
      ...initial.layers,
      audio: {
        id: 'placeholder-audio',
        title: 'Placeholder track',
        mediaId: 'placeholder-media',
        volume: 1,
        loop: false,
        startedAt: 1000,
        durationMs: 60_000,
        clip: { startMs: 5000, endMs: 45_000 },
        marks: [{ id: 'placeholder-mark', name: 'Placeholder mark', atMs: 12_000 }],
        ...(music
          ? {
              music: {
                playlistId: 'placeholder-list',
                name: 'Playing list',
                index: 0,
                tracks: [],
                loop: false,
                shuffle: false,
              },
            }
          : {}),
      },
    },
  };
}

const view = { playlists: [], lastId: null } satisfies MusicView;

function audioOf(s: EngineState) {
  const audio = s.layers.audio;
  if (!audio) throw new Error('The fixture requires an audio layer');
  return audio;
}

describe('Sounddesk uses the existing audio state', () => {
  it('shows the playing playlist, track, engine time, points and markers', () => {
    const model = soundDeskModel(state(), view, 11_000);
    expect(model.playlistName).toBe('Playing list');
    expect(model.track).toMatchObject({
      title: 'Placeholder track',
      paused: false,
      atMs: 15_000,
      durationMs: 60_000,
      startMs: 5000,
      endMs: 45_000,
    });
    expect(model.track?.markers).toEqual([
      { id: 'placeholder-mark', name: 'Placeholder mark', atMs: 12_000 },
    ]);
    expect(model.volume).toBe(0.65);
    expect(model.meterLevel).toBe(0.65);
  });

  it('keeps a playing key through seek/pause and changes it for the next track', () => {
    const playing = state();
    const first = soundDeskModel(playing, view, 11_000).track;
    const held = state();
    const heldAudio = audioOf(held);
    heldAudio.pausedAtMs = 10_000;
    expect(soundDeskModel(held, view, 25_000).track).toMatchObject({
      key: first?.key,
      paused: true,
      atMs: 15_000,
    });
    if (!heldAudio.music) throw new Error('The fixture requires a music run');
    heldAudio.music.index = 1;
    expect(soundDeskModel(held, view, 25_000).track?.key).not.toBe(first?.key);
  });

  it('single sound cues use their seek clock and never borrow a shown playlist title', () => {
    const cue = state(false);
    audioOf(cue).seek = { at: 9000, toMs: 20_000, paused: true };
    expect(soundDeskModel(cue, view, 30_000)).toMatchObject({
      playlistName: null,
      track: { paused: true, atMs: 20_000 },
      meterLevel: 0,
    });
  });

  it('does not invent a duration, signal or track when none is known', () => {
    const unknown = state(false);
    delete audioOf(unknown).durationMs;
    expect(soundDeskModel(unknown, view, 5000).track?.durationMs).toBeNull();
    expect(soundDeskModel(null, null, 5000)).toEqual({
      playlistName: null,
      track: null,
      volume: 1,
      muted: false,
      meterLevel: null,
    });
  });

  it('a muted, paused, ended or stopped source does not show an active level', () => {
    const muted = state();
    if (!muted.sound) throw new Error('The fixture requires sound levels');
    muted.sound.levels = { audio: { level: 0.65, muted: true }, video: { level: 1, muted: false } };
    expect(soundDeskModel(muted, view, 5000)).toMatchObject({ volume: 0.65, muted: true, meterLevel: 0 });
    const ended = state(false);
    expect(soundDeskModel(ended, view, 90_000)).toMatchObject({ track: { ended: true }, meterLevel: 0 });
    const stopped = state();
    stopped.stopped = { at: 2000 };
    expect(soundDeskModel(stopped, view, 5000).meterLevel).toBe(0);
  });

  it('carries the existing A-B repeat status to the desk', () => {
    const repeating = state(false);
    audioOf(repeating).ab = { loop: false };
    expect(soundDeskModel(repeating, view, 5000).track?.repeating).toBe(true);
  });
});

describe('the Sounddesk decorative meter', () => {
  it('has twenty steps and exactly the final two are hot', () => {
    const meter = soundDeskMeter(1);
    expect(meter).toHaveLength(20);
    expect(meter.filter((step) => step.hot)).toHaveLength(2);
    expect(meter.slice(18)).toEqual([
      { lit: true, hot: true },
      { lit: true, hot: true },
    ]);
  });

  it('bounds configured levels and leaves unknown, silent and malformed values unlit', () => {
    for (const level of [null, 0, -1, Number.NaN])
      expect(soundDeskMeter(level).filter((step) => step.lit)).toHaveLength(0);
    expect(soundDeskMeter(0.5).filter((step) => step.lit)).toHaveLength(10);
    expect(soundDeskMeter(2).filter((step) => step.lit)).toHaveLength(20);
  });
});
