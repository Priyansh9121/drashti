import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../engine/state';
import type { RenderSlide } from '../slides/model';
import {
  cleanLevel,
  EVEN_LOUDNESS_LUFS,
  evenGainDb,
  FULL_LEVELS,
  gainOf,
  gainOfDb,
  kindLevel,
  MUSIC_ASIDE_DB,
  musicAside,
  soundFilesOf,
  silentWords,
  soundGain,
  type SoundLevels,
  StepAside,
} from './sound';

/*
 * Session 55, Part 7: even loudness's gain (the owner's idea L) and the music stepping aside under a video with sound
 * (K), as the engine's state says them and both pages that play sound (the hall's audio player, the stream's page)
 * work them out. Made-up media ids only.
 */

describe('even loudness', () => {
  it('plays every file at −16 LUFS: louder ones down, quieter ones up as far as they stay clean', () => {
    expect(EVEN_LOUDNESS_LUFS).toBe(-16);
    // Music mastered loud comes down by what it is louder.
    expect(evenGainDb({ lufs: -9, peak: -0.1 })).toBe(-7);
    // A quiet talk comes up to the level, its loudest moment still under −1 dBTP.
    expect(evenGainDb({ lufs: -26, peak: -12 })).toBe(10);
    // Up only as far as its loudest moment stays clean.
    expect(evenGainDb({ lufs: -26, peak: -3 })).toBe(2);
    // Never more than 12 dB.
    expect(evenGainDb({ lufs: -40, peak: -30 })).toBe(12);
    // A peak not known: never up.
    expect(evenGainDb({ lufs: -20, peak: null })).toBe(0);
    // At the level already, and no sound (or only silence): as it is.
    expect(evenGainDb({ lufs: -16, peak: -1 })).toBe(0);
    expect(evenGainDb({ lufs: null, peak: null })).toBe(0);
    expect(evenGainDb({ lufs: -70, peak: -60 })).toBe(0);
    expect(gainOfDb(-6)).toBeCloseTo(0.501, 3);
    expect(gainOfDb(0)).toBe(1);
  });

  it("each file's gain from the engine's state, 1 when it says none", () => {
    const state = { sound: { stepsAside: true, gains: { loud: 0.447 }, silent: [] } };
    expect(gainOf(state, 'loud')).toBe(0.447);
    expect(gainOf(state, 'other')).toBe(1);
    expect(gainOf({}, 'loud')).toBe(1);
    expect(gainOf(null, 'loud')).toBe(1);
  });
});

/** A slide with one video on it. */
const videoSlide = (mediaId: string, more: { volume?: number; loop?: boolean } = {}): RenderSlide => ({
  id: 's1',
  width: 1920,
  height: 1080,
  background: '#000000',
  elements: [
    {
      id: 'v1',
      kind: 'video',
      frame: { x: 0, y: 0, width: 1920, height: 1080 },
      mediaId,
      fit: 'fit',
      ...more,
    },
  ],
});

const T0 = 1_000_000;

/** Music on the audio layer since T0, and what else is up. */
function withMusic(over: Partial<EngineState['layers']> = {}, rest: Partial<EngineState> = {}): EngineState {
  const state = initialEngineState();
  return {
    ...state,
    ...rest,
    layers: {
      ...state.layers,
      audio: {
        id: 'music:pl',
        title: 'Placeholder track',
        mediaId: 'track',
        volume: 1,
        loop: false,
        startedAt: T0,
        music: {
          playlistId: 'pl',
          name: 'Placeholder music',
          tracks: [{ mediaId: 'track', title: 'Placeholder track' }],
          index: 0,
          loop: true,
          shuffle: false,
        },
      },
      ...over,
    },
  };
}

/** A video as the background from `startedAt`, 10 s long. */
const videoBackground = (startedAt: number, more: Record<string, unknown> = {}) => ({
  kind: 'media' as const,
  mediaId: 'clip',
  media: 'video' as const,
  fit: 'fit' as const,
  loop: false,
  startedAt,
  durationMs: 10_000,
  ...more,
});

describe('music steps aside under a video with sound', () => {
  it('while a background video plays: from its start to its end, not while paused, not for one with no sound', () => {
    const state = withMusic({ background: videoBackground(T0 + 5000) });
    expect(musicAside(state, T0 + 4000)).toBe(false);
    expect(musicAside(state, T0 + 5000)).toBe(true);
    expect(musicAside(state, T0 + 14_999)).toBe(true);
    // Ended (it holds its last picture): back up.
    expect(musicAside(state, T0 + 15_000)).toBe(false);
    // Paused by the time bar.
    const paused = withMusic({
      background: videoBackground(T0, { seek: { at: T0 + 1000, toMs: 1000, paused: true } }),
    });
    expect(musicAside(paused, T0 + 2000)).toBe(false);
    // A video with no sound of its own, as the sound pass found.
    const quiet = withMusic(
      { background: videoBackground(T0) },
      { sound: { stepsAside: true, gains: {}, silent: ['clip'] } },
    );
    expect(musicAside(quiet, T0 + 1000)).toBe(false);
    // A video going round, and one whose length is not known yet, play on.
    expect(musicAside(withMusic({ background: videoBackground(T0, { loop: true }) }), T0 + 60_000)).toBe(
      true,
    );
    expect(
      musicAside(withMusic({ background: videoBackground(T0, { durationMs: undefined }) }), T0 + 60_000),
    ).toBe(true);
  });

  it('while a video on the slide up plays with its sound, not one turned right down', () => {
    const slide = (s: RenderSlide) => ({
      presentationId: 'p',
      slideIndex: 0,
      slide: s,
      shownAt: T0,
      notes: '',
    });
    const heard = withMusic(
      { slide: slide(videoSlide('clip')) },
      { videoFiles: { clip: { durationMs: 10_000 } } },
    );
    expect(musicAside(heard, T0 + 1000)).toBe(true);
    expect(musicAside(heard, T0 + 11_000)).toBe(false);
    const down = withMusic({ slide: slide(videoSlide('clip', { volume: 0 })) });
    expect(musicAside(down, T0 + 1000)).toBe(false);
  });

  it('never with the switch off, with no music, the music paused, or a deck’s own sound across its slides', () => {
    const bg = { background: videoBackground(T0) };
    expect(
      musicAside(withMusic(bg, { sound: { stepsAside: false, gains: {}, silent: [] } }), T0 + 1000),
    ).toBe(false);
    const none = withMusic(bg);
    expect(musicAside({ ...none, layers: { ...none.layers, audio: null } }, T0 + 1000)).toBe(false);
    const paused = withMusic(bg);
    const audio = paused.layers.audio;
    if (!audio) throw new Error('no music');
    expect(
      musicAside({ ...paused, layers: { ...paused.layers, audio: { ...audio, pausedAtMs: 500 } } }, T0),
    ).toBe(false);
    const across = { ...audio, music: undefined, across: { presentationId: 'deck', lastIndex: 3 } };
    expect(musicAside({ ...paused, layers: { ...paused.layers, audio: across } }, T0 + 1000)).toBe(false);
    // Drashti stopped: no sound at all.
    expect(musicAside(withMusic(bg, { stopped: { at: T0 } }), T0 + 1000)).toBe(false);
  });

  it('under a slide’s or a deck’s own sound playing over it, until that ends (the owner’s answer of 30 Oct)', () => {
    const base = withMusic();
    const audio = base.layers.audio;
    if (!audio) throw new Error('no music');
    const over = {
      id: 'cue',
      title: 'Placeholder cue',
      mediaId: 'cue',
      volume: 0.8,
      loop: false,
      startedAt: T0 + 1000,
      durationMs: 4000,
    };
    const up = (o: typeof over & Record<string, unknown>, rest: Partial<EngineState> = {}) => ({
      ...base,
      ...rest,
      layers: { ...base.layers, audio: { ...audio, over: o } },
    });
    expect(musicAside(up(over), T0 + 500)).toBe(false);
    expect(musicAside(up(over), T0 + 2000)).toBe(true);
    // Played to its end: the music comes back up.
    expect(musicAside(up(over), T0 + 5000)).toBe(false);
    // Going round, it is there until cleared or replaced.
    expect(musicAside(up({ ...over, loop: true }), T0 + 60_000)).toBe(true);
    // Audio's switch off: the music stays as it is.
    expect(musicAside(up(over, { sound: { stepsAside: false, gains: {}, silent: [] } }), T0 + 2000)).toBe(
      false,
    );
    // Its file among those sounding (its even gain too).
    expect(soundFilesOf(up(over)).sort()).toEqual(['cue', 'track']);
  });

  it('not for a video while the operator has Video muted or at 0 %: none of its sound is heard (X33)', () => {
    const at = (video: { level: number; muted: boolean }, audioMuted = false) => ({
      sound: {
        stepsAside: true,
        gains: {},
        silent: [],
        levels: { audio: { level: 1, muted: audioMuted }, video },
      },
    });
    const bg = { background: videoBackground(T0) };
    expect(musicAside(withMusic(bg, at({ level: 1, muted: false })), T0 + 1000)).toBe(true);
    expect(musicAside(withMusic(bg, at({ level: 0.3, muted: false })), T0 + 1000)).toBe(true);
    expect(musicAside(withMusic(bg, at({ level: 1, muted: true })), T0 + 1000)).toBe(false);
    expect(musicAside(withMusic(bg, at({ level: 0, muted: false })), T0 + 1000)).toBe(false);
    // A video on the slide up too.
    const onSlide = withMusic(
      {
        slide: { presentationId: 'p', slideIndex: 0, slide: videoSlide('clip'), shownAt: T0, notes: '' },
      },
      { videoFiles: { clip: { durationMs: 10_000 } } },
    );
    expect(musicAside({ ...onSlide, ...at({ level: 1, muted: false }) }, T0 + 1000)).toBe(true);
    expect(musicAside({ ...onSlide, ...at({ level: 1, muted: true }) }, T0 + 1000)).toBe(false);
    // A slide's or a deck's own sound over the music is Audio's: it still steps the music aside with Video muted.
    const base = withMusic();
    const audio = base.layers.audio;
    if (!audio) throw new Error('no music');
    const over = {
      id: 'cue',
      title: 'Placeholder cue',
      mediaId: 'cue',
      volume: 1,
      loop: false,
      startedAt: T0,
    };
    const withOver = { ...base, layers: { ...base.layers, audio: { ...audio, over } } };
    expect(musicAside({ ...withOver, ...at({ level: 1, muted: true }) }, T0 + 500)).toBe(true);
  });

  it('fades down evenly over about a second, never stopping, and back up as evenly', () => {
    const aside = new StepAside();
    // First asked while a video plays: already aside.
    expect(aside.levelAt(true, 0)).toBeCloseTo(gainOfDb(MUSIC_ASIDE_DB), 5);
    const again = new StepAside();
    expect(again.levelAt(false, 0)).toBe(1);
    expect(again.levelAt(true, 500)).toBeCloseTo(gainOfDb(MUSIC_ASIDE_DB / 2), 5);
    expect(again.levelAt(true, 1000)).toBeCloseTo(gainOfDb(MUSIC_ASIDE_DB), 5);
    expect(again.levelAt(true, 5000)).toBeCloseTo(0.2, 1);
    expect(again.levelAt(false, 5250)).toBeCloseTo(gainOfDb((MUSIC_ASIDE_DB * 3) / 4), 5);
    expect(again.levelAt(false, 6000)).toBe(1);
  });
});

describe('the files sounding now', () => {
  it('are the sound, the background video and the slide’s videos, each once', () => {
    const state = withMusic({
      background: videoBackground(T0),
      slide: { presentationId: 'p', slideIndex: 0, slide: videoSlide('clip'), shownAt: T0, notes: '' },
    });
    expect(soundFilesOf(state).sort()).toEqual(['clip', 'track']);
  });
});

describe('the operator’s levels and mutes (X33): Audio’s and Video’s, on top of everything else', () => {
  /** The engine's state with the levels given (and Part 7's even gains and step aside as they are). */
  const at = (levels: SoundLevels | undefined) => ({
    sound: { stepsAside: true, gains: { loud: 0.5 }, silent: [], ...(levels ? { levels } : {}) },
  });
  const levels = (audio: number, video: number, muted: { audio?: boolean; video?: boolean } = {}) => ({
    audio: { level: audio, muted: muted.audio ?? false },
    video: { level: video, muted: muted.video ?? false },
  });

  it('each kind plays at its own level, 0 while muted, and at 100 % when the state says none', () => {
    expect(kindLevel(at(levels(0.6, 0.25)), 'audio')).toBe(0.6);
    expect(kindLevel(at(levels(0.6, 0.25)), 'video')).toBe(0.25);
    // Muted: nothing, whatever its level; the other kind plays on at its own.
    expect(kindLevel(at(levels(0.6, 0.25, { audio: true })), 'audio')).toBe(0);
    expect(kindLevel(at(levels(0.6, 0.25, { audio: true })), 'video')).toBe(0.25);
    expect(kindLevel(at(levels(0.6, 0.25, { video: true })), 'video')).toBe(0);
    // An older state, an engine with no library, no state yet: as before, full.
    expect(kindLevel(at(undefined), 'audio')).toBe(1);
    expect(kindLevel({}, 'video')).toBe(1);
    expect(kindLevel(null, 'audio')).toBe(1);
    expect(FULL_LEVELS).toEqual(levels(1, 1));
  });

  it('a sound’s gain is its file’s even gain × the music stepping aside × its kind’s level; each still works under it', () => {
    const aside = gainOfDb(MUSIC_ASIDE_DB);
    const state = at(levels(0.5, 0.8));
    // The music: even gain 0.5, stepped aside, at Audio's 50 %.
    expect(soundGain({ gain: 0.5, aside: true, kind: 'audio' }, aside, state)).toBeCloseTo(
      0.5 * aside * 0.5,
      6,
    );
    // Not stepped aside: its even gain × Audio's level.
    expect(soundGain({ gain: 0.5, aside: true, kind: 'audio' }, 1, state)).toBeCloseTo(0.25, 6);
    // A slide's own sound (never steps aside): its even gain × Audio's level, whatever the music does.
    expect(soundGain({ gain: 2, kind: 'audio' }, aside, state)).toBeCloseTo(1, 6);
    // A video's sound: its even gain × Video's level.
    expect(soundGain({ gain: 1.995, kind: 'video' }, aside, state)).toBeCloseTo(1.995 * 0.8, 6);
    // A file played as it is (no even gain): its kind's level alone.
    expect(soundGain({ kind: 'video' }, 1, state)).toBeCloseTo(0.8, 6);
    // At 100 % (or a state that says none): exactly Part 7's gain, as before.
    expect(soundGain({ gain: 0.5, aside: true, kind: 'audio' }, aside, at(FULL_LEVELS))).toBe(0.5 * aside);
    expect(soundGain({ gain: 0.5, aside: true, kind: 'audio' }, aside, at(undefined))).toBe(0.5 * aside);
  });

  it('muted is 0 for every sound of that kind, whatever its own gain; the other kind plays on', () => {
    const state = at(levels(0.5, 0.8, { video: true }));
    expect(soundGain({ gain: 1.995, kind: 'video' }, 1, state)).toBe(0);
    expect(soundGain({ kind: 'video' }, 1, state)).toBe(0);
    expect(soundGain({ gain: 0.5, aside: true, kind: 'audio' }, 1, state)).toBeCloseTo(0.25, 6);
    const both = at(levels(1, 1, { audio: true, video: true }));
    expect(soundGain({ gain: 2, aside: true, kind: 'audio' }, 1, both)).toBe(0);
    expect(soundGain({ gain: 2, kind: 'video' }, 1, both)).toBe(0);
  });

  it('with each file’s own volume, what plays is volume × even gain × step aside × level (the stream’s page’s sum)', () => {
    const aside = gainOfDb(MUSIC_ASIDE_DB);
    const sound = { volume: 0.8, gain: 0.5, aside: true as const, kind: 'audio' as const };
    const plays = (s: typeof sound, music: number, state: ReturnType<typeof at>) =>
      s.volume * soundGain(s, music, state);
    expect(plays(sound, aside, at(levels(0.5, 1)))).toBeCloseTo(0.8 * 0.5 * aside * 0.5, 6);
    expect(plays(sound, aside, at(levels(0.5, 1, { audio: true })))).toBe(0);
  });

  it('the status bar says what cannot be heard: a kind muted, or at 0% (never silent unseen; no space before the %, alpha.27)', () => {
    expect(silentWords(undefined)).toBe('');
    expect(silentWords(FULL_LEVELS)).toBe('');
    expect(silentWords(levels(0.01, 0.5))).toBe('');
    expect(silentWords(levels(0.5, 1, { audio: true }))).toBe('Audio muted');
    expect(silentWords(levels(0.5, 1, { video: true }))).toBe('Video muted');
    expect(silentWords(levels(1, 1, { audio: true, video: true }))).toBe('Audio and Video muted');
    expect(silentWords(levels(1, 0))).toBe('Video at 0%');
    expect(silentWords(levels(0, 1))).toBe('Audio at 0%');
    expect(silentWords(levels(0, 0))).toBe('Audio and Video at 0%');
    // Muted says muted, whatever its level.
    expect(silentWords(levels(0, 1, { audio: true }))).toBe('Audio muted');
    expect(silentWords(levels(1, 0, { audio: true }))).toBe('Audio muted, Video at 0%');
    expect(silentWords(levels(0, 1, { video: true }))).toBe('Audio at 0%, Video muted');
  });

  it('a level is kept and sent in whole percent, between 0 and 100 %', () => {
    expect(cleanLevel(0.5)).toBe(0.5);
    expect(cleanLevel(0.123)).toBe(0.12);
    expect(cleanLevel(0.006)).toBe(0.01);
    expect(cleanLevel(0)).toBe(0);
    expect(cleanLevel(1)).toBe(1);
    expect(cleanLevel(1.4)).toBe(1);
    expect(cleanLevel(-0.2)).toBe(0);
    // Anything that is not a level (a hand-edited setting, an older file): 100 %.
    expect(cleanLevel(Number.NaN)).toBe(1);
    expect(cleanLevel(Infinity)).toBe(1);
    expect(cleanLevel('0.5')).toBe(1);
    expect(cleanLevel(null)).toBe(1);
    expect(cleanLevel(undefined)).toBe(1);
  });
});
