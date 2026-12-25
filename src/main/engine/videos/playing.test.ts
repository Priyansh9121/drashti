import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import { parseEngineCommand } from '../../../shared/engine/commands';
import { EngineMirror } from '../../../shared/engine/mirror';
import type { EnginePatchMessage } from '../../../shared/engine/protocol';
import { type PlayingRef, playingOf } from '../../../shared/engine/playing';
import type { MusicRun, PipLayer } from '../../../shared/engine/state';
import type { MediaMarkers } from '../../../shared/markers';
import { playbackAtMs } from '../../../shared/video-and-sound/media';
import type { SlideCue } from '../../../shared/library/library';
import type { MediaElement, RenderSlide } from '../../../shared/slides/model';
import { simpleModeRefuses } from '../../../shared/controls/mode';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { savedFrom, toRestore } from '../../recovery/live-state';
import { videoFilesFor } from './playing';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport, textSlide } from '../show/testing';

/*
 * The time bar (Session 54): one "move to" for each kind that plays (the background video, the sound, an audio
 * playlist's track, and a video on the slide up or in the picture-in-picture box; a prop's and the logo's went in
 * Session 55), kept between
 * its file's start and end points; Pause, which holds it where it is on every screen alike, and Play, which plays it
 * on from there. Each is a jump, as to a marker, which every screen, node, key and fill, the stream and the audio
 * player land on in step; none is a change Back or Put it back undo; and each comes back after an unexpected restart
 * where it would be by now. Placeholder media ids only.
 */

/** Each placeholder file's length (ms), as the library has it once a window has played it. */
const LENGTHS: Record<string, number> = {
  video: 60_000,
  clipped: 60_000,
  sound: 90_000,
  a: 60_000,
  b: 30_000,
  boxed: 20_000,
};

/** The library's points and markers (Session 14): 'clipped' plays between 0:10 and 0:40. */
const MARKERS: Record<string, MediaMarkers> = {
  clipped: {
    startMs: 10_000,
    endMs: 40_000,
    markers: [{ id: 'm1', name: 'Placeholder chorus', atMs: 20_000 }],
  },
};

const videoEl = (id: string, mediaId: string, loop = false): MediaElement => ({
  id,
  kind: 'video',
  mediaId,
  frame: { x: 0, y: 0, width: 640, height: 360 },
  fit: 'fit',
  loop,
});

/** A slide with these videos under its words. */
function slideWith(id: string, ...media: MediaElement[]): RenderSlide {
  const words = textSlide(id, 'Placeholder words');
  return { ...words, elements: [...media, ...words.elements] };
}

const music = (over: Partial<Omit<MusicRun, 'index'>> = {}): Omit<MusicRun, 'index'> => ({
  playlistId: 'pl',
  name: 'Placeholder music',
  tracks: [
    { mediaId: 'a', title: 'Track A' },
    { mediaId: 'b', title: 'Track B' },
  ],
  loop: false,
  shuffle: false,
  ...over,
});

function setup() {
  const lengths: Record<string, number> = { ...LENGTHS };
  const markers: Record<string, MediaMarkers> = { ...MARKERS };
  const source = makeSource();
  source.set('videos', [
    slideWith('v1', videoEl('v1-a', 'clipped', true), videoEl('v1-b', 'video')),
    textSlide('v2', 'Placeholder words alone'),
    slideWith('v3', videoEl('v3-a', 'video')),
  ]);
  let clock = 1_000_000;
  const jobs: { at: number; run: () => void; cancelled: boolean }[] = [];
  const transport = new RecordingTransport();
  const engine = new ShowEngine(source, transport, () => clock, undefined, {
    mediaLength: (id) => lengths[id] ?? null,
    mediaMarkers: (id) => markers[id] ?? null,
    mediaKind: (id) => (id === 'still' ? 'image' : 'video'),
    schedule: (delay, run) => {
      const job = { at: clock + delay, run, cancelled: false };
      jobs.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  });
  const elapse = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const next = jobs.filter((j) => !j.cancelled && j.at <= end).sort((x, y) => x.at - y.at)[0];
      if (!next) break;
      jobs.splice(jobs.indexOf(next), 1);
      clock = Math.max(clock, next.at);
      next.run();
    }
    clock = end;
  };
  return { engine, transport, elapse, now: () => clock, lengths, markers, source };
}

const moveTo = (playing: PlayingRef, toMs: number): EngineCommand => ({ type: 'moveTo', playing, toMs });
const pause = (playing: PlayingRef): EngineCommand => ({ type: 'pausePlaying', playing });
const play = (playing: PlayingRef): EngineCommand => ({ type: 'resumePlaying', playing });

const BACKGROUND: PlayingRef = { layer: 'background' };
const AUDIO: PlayingRef = { layer: 'audio' };
const BOX: PlayingRef = { layer: 'pip' };
const onSlide = (mediaId: string): PlayingRef => ({ layer: 'slide', mediaId });

const setVideo = (mediaId: string, loop = false): EngineCommand => ({
  type: 'setBackground',
  background: { kind: 'media', mediaId, media: 'video', fit: 'fit', loop },
});
const playSound = (mediaId: string): EngineCommand => ({
  type: 'playAudio',
  audio: { id: `sound:${mediaId}`, title: 'Placeholder sound', mediaId, volume: 1, loop: false },
});
const goLive = (slideIndex: number): EngineCommand => ({
  type: 'goLive',
  presentationId: 'videos',
  slideIndex,
});

const background = (e: ShowEngine) => {
  const bg = e.current.layers.background;
  return bg?.kind === 'media' ? bg : null;
};

describe('the time bar’s move (Session 54)', () => {
  it('moves the background video and the sound there, in step everywhere, never past the file’s start or end points', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch(setVideo('video'));
    elapse(5000);
    expect(engine.dispatch(moveTo(BACKGROUND, 30_000))).toMatchObject({ ok: true, changed: true });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 30_000 });
    // Past its end: its end, where a file played once holds.
    engine.dispatch(moveTo(BACKGROUND, 99_000));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 60_000 });
    // Between its points: the start point, at the least, and the end point, at the most.
    engine.dispatch(setVideo('clipped'));
    engine.dispatch(moveTo(BACKGROUND, 2000));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 10_000 });
    engine.dispatch(moveTo(BACKGROUND, 50_000));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 40_000 });
    // A single sound the same way.
    engine.dispatch(playSound('sound'));
    elapse(1000);
    engine.dispatch(moveTo(AUDIO, 45_000));
    expect(engine.current.layers.audio).toMatchObject({
      mediaId: 'sound',
      seek: { at: now(), toMs: 45_000 },
    });
  });

  it('moves a video on the slide up and the box’s, each by its file: until now only the background and the sound had moves', () => {
    const { engine, now } = setup();
    engine.dispatch(goLive(0));
    expect(engine.dispatch(moveTo(onSlide('video'), 12_000))).toMatchObject({ ok: true, changed: true });
    // Kept between its file's points: 'clipped' plays from 0:10 to 0:40.
    engine.dispatch(moveTo(onSlide('clipped'), 45_000));
    expect(engine.current.layers.slide?.seeks).toEqual({
      video: { at: now(), toMs: 12_000 },
      clipped: { at: now(), toMs: 40_000 },
    });
    expect(engine.current.layers.slide?.shownAt).toBe(1_000_000);
    engine.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'boxed' } });
    const shown = engine.current.layers.pip?.shownAt;
    engine.dispatch(moveTo(BOX, 15_000));
    expect(engine.current.layers.pip).toMatchObject({
      shownAt: shown,
      seeks: { boxed: { at: now(), toMs: 15_000 } },
    });
  });

  it('refuses what is not playing, and a file whose length is not known yet', () => {
    const { engine, lengths } = setup();
    // Never played on this computer: its length is not known yet.
    delete lengths['video'];
    for (const ref of [BACKGROUND, AUDIO, BOX, onSlide('video')])
      expect(engine.dispatch(moveTo(ref, 1000))).toMatchObject({ ok: false, error: 'nothing-playing' });
    // A picture has no time.
    engine.dispatch({
      type: 'setBackground',
      background: { kind: 'media', mediaId: 'still', media: 'image', fit: 'fit', loop: false },
    });
    expect(engine.dispatch(moveTo(BACKGROUND, 1000))).toMatchObject({ ok: false, error: 'nothing-playing' });
    // Not on the slide up.
    engine.dispatch(goLive(0));
    expect(engine.dispatch(moveTo(onSlide('boxed'), 1000))).toMatchObject({
      ok: false,
      error: 'nothing-playing',
    });
    // No length yet (a moment after it starts, a screen says): nothing to keep to.
    engine.dispatch(setVideo('video'));
    expect(engine.dispatch(moveTo(BACKGROUND, 1000))).toMatchObject({ ok: false, error: 'no-length' });
    expect(engine.dispatch(moveTo(onSlide('video'), 1000))).toMatchObject({ ok: false, error: 'no-length' });
    engine.learnLength('video', 60_000);
    expect(engine.dispatch(moveTo(BACKGROUND, 1000))).toMatchObject({ ok: true, changed: true });
    expect(engine.dispatch(moveTo(onSlide('video'), 1000))).toMatchObject({ ok: true, changed: true });
  });

  it('takes an audio playlist’s track on to the next at its end, as Forward 15 s does; paused, it waits there', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch({ type: 'playMusic', music: music(), index: 0 });
    elapse(2000);
    engine.dispatch(moveTo(AUDIO, 30_000));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'a', seek: { at: now(), toMs: 30_000 } });
    engine.dispatch(moveTo(AUDIO, 60_000));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'b', startedAt: now() });
    // Paused, as Music's Pause does: a move waits where it puts it.
    engine.dispatch(pause(AUDIO));
    expect(engine.current.layers.audio?.pausedAtMs).toBe(0);
    engine.dispatch(moveTo(AUDIO, 12_000));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'b', pausedAtMs: 12_000 });
    elapse(5000);
    engine.dispatch(play(AUDIO));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'b', startedAt: now() - 12_000 });
    expect(engine.current.layers.audio?.pausedAtMs).toBeUndefined();
  });

  it('parses: what plays named by its layer (and its file), the point as whole ms; Simple Mode refuses the move', () => {
    expect(
      parseEngineCommand({ type: 'moveTo', playing: { layer: 'slide', mediaId: 'video' }, toMs: 1500 }).ok,
    ).toBe(true);
    expect(parseEngineCommand({ type: 'moveTo', playing: { layer: 'slide' }, toMs: 1500 }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'moveTo', playing: { layer: 'pip' }, toMs: -1 }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'pausePlaying', playing: { layer: 'messages' } }).ok).toBe(false);
    // A prop's or the logo's video (Session 54) is no longer one of them (Session 55).
    for (const playing of [
      { layer: 'props', propId: 'p', mediaId: 'v' },
      { layer: 'logo', mediaId: 'v' },
    ])
      expect(parseEngineCommand({ type: 'resumePlaying', playing }).ok).toBe(false);
    // Simple Mode moves it, pauses it and plays it on as Pro Mode does (Session 56, the owner's words: drag LIVE's time
    // bar, Pause under LIVE; until then it showed the bar only, with Play).
    const { engine } = setup();
    engine.dispatch(playSound('sound'));
    const sound = engine.current;
    expect(simpleModeRefuses({ type: 'moveTo', playing: { layer: 'background' }, toMs: 1 }, sound)).toBe(
      false,
    );
    expect(simpleModeRefuses({ type: 'pausePlaying', playing: { layer: 'pip' } }, sound)).toBe(false);
    expect(simpleModeRefuses({ type: 'pausePlaying', playing: { layer: 'audio' } }, sound)).toBe(false);
    expect(simpleModeRefuses({ type: 'resumePlaying', playing: { layer: 'audio' } }, sound)).toBe(false);
    engine.dispatch({ type: 'playMusic', music: music(), index: 0 });
    expect(simpleModeRefuses({ type: 'pausePlaying', playing: { layer: 'audio' } }, engine.current)).toBe(
      false,
    );
  });

  it('in Simple Mode a single sound and a track are moved, paused and played on, as its bar now has Pause and Play (Session 56; until then a single sound’s Pause was refused)', () => {
    const lengths: Record<string, number> = { sound: 90_000, a: 60_000 };
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 1_000_000, undefined, {
      mediaLength: (id) => lengths[id] ?? null,
      refuse: (command, state) => (simpleModeRefuses(command, state) ? 'Placeholder Simple Mode' : null),
    });
    engine.dispatch(playSound('sound'));
    expect(engine.dispatch(pause(AUDIO))).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.audio?.seek).toMatchObject({ toMs: 0, paused: true });
    expect(engine.dispatch(moveTo(AUDIO, 30_000))).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.audio?.seek).toMatchObject({ toMs: 30_000, paused: true });
    expect(engine.dispatch(play(AUDIO))).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.audio?.seek).toEqual({ at: 1_000_000, toMs: 30_000 });
    engine.dispatch({ type: 'playMusic', music: music(), index: 0 });
    expect(engine.dispatch(pause(AUDIO))).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.audio?.pausedAtMs).toBe(0);
    expect(engine.dispatch(play(AUDIO))).toMatchObject({ ok: true, changed: true });
  });
});

describe('the time bar’s Pause and Play (Session 54)', () => {
  it('holds what plays where it is, every screen alike, and plays it on from there', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch(setVideo('video'));
    elapse(8000);
    expect(engine.dispatch(pause(BACKGROUND))).toMatchObject({ ok: true, changed: true });
    const at = now();
    expect(background(engine)?.seek).toEqual({ at, toMs: 8000, paused: true });
    // Paused: it waits there, whatever the time.
    elapse(20_000);
    const held = background(engine);
    if (held) expect(playbackAtMs(held, 60_000, now())).toBe(8000);
    expect(engine.dispatch(pause(BACKGROUND))).toMatchObject({ ok: true, changed: false });
    // A move while paused waits where it puts it.
    engine.dispatch(moveTo(BACKGROUND, 15_000));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 15_000, paused: true });
    // Play: on from there.
    elapse(1000);
    expect(engine.dispatch(play(BACKGROUND))).toMatchObject({ ok: true, changed: true });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 15_000 });
    expect(engine.dispatch(play(BACKGROUND))).toMatchObject({ ok: true, changed: false });
    elapse(3000);
    const playing = background(engine);
    if (playing) expect(playbackAtMs(playing, 60_000, now())).toBe(18_000);
  });

  it('pauses a video on the slide and the box’s, each by its file, and a single sound; a looping one where it is this time round', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch(goLive(0));
    // 'clipped' loops between 0:10 and 0:40: 35 s after it went up it is 5 s into its second time round.
    elapse(35_000);
    engine.dispatch(pause(onSlide('clipped')));
    expect(engine.current.layers.slide?.seeks).toEqual({
      clipped: { at: now(), toMs: 15_000, paused: true },
    });
    engine.dispatch(play(onSlide('clipped')));
    expect(engine.current.layers.slide?.seeks).toEqual({ clipped: { at: now(), toMs: 15_000 } });
    engine.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'boxed' } });
    engine.dispatch(playSound('sound'));
    elapse(4000);
    for (const ref of [BOX, AUDIO] as const)
      expect(engine.dispatch(pause(ref)), ref.layer).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.pip?.seeks).toEqual({ boxed: { at: now(), toMs: 4000, paused: true } });
    expect(engine.current.layers.audio?.seek).toEqual({ at: now(), toMs: 4000, paused: true });
  });

  it('plays a file held at its end again from its start point', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch(setVideo('clipped'));
    elapse(45_000);
    // Played once, it holds at its end point: Pause has nothing to hold, Play starts it again.
    expect(engine.dispatch(play(BACKGROUND))).toMatchObject({ ok: true, changed: true });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 10_000 });
    engine.dispatch(moveTo(BACKGROUND, 40_000));
    engine.dispatch(pause(BACKGROUND));
    engine.dispatch(play(BACKGROUND));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 10_000 });
  });

  it('pauses and plays an audio playlist’s track as Music’s buttons do', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch({ type: 'playMusic', music: music(), index: 0 });
    elapse(6000);
    engine.dispatch(pause(AUDIO));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'a', pausedAtMs: 6000 });
    expect(engine.current.layers.audio?.seek).toBeUndefined();
    elapse(30_000);
    engine.dispatch(play(AUDIO));
    expect(engine.current.layers.audio).toMatchObject({ mediaId: 'a', startedAt: now() - 6000 });
  });

  it('keeps a pause through Back 15 s and a slide naming the same file; a marker plays it from there', () => {
    const { engine, elapse, now } = setup();
    engine.dispatch(setVideo('clipped'));
    elapse(20_000);
    engine.dispatch(pause(BACKGROUND));
    engine.dispatch({ type: 'skip', layer: 'background', jump: 'back' });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 15_000, paused: true });
    // The same file again carries on as it is: still paused.
    engine.dispatch(setVideo('clipped'));
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 15_000, paused: true });
    // A marker is a jump to play from.
    engine.dispatch({ type: 'jumpToMarker', layer: 'background', markerId: 'm1' });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 20_000 });
  });
});

describe('the time bar in the show (Session 54)', () => {
  it('reaches every screen and node: a copy kept from the engine’s snapshot and patches has the moves, the pauses and the lengths and markers', () => {
    const { engine, transport, elapse } = setup();
    const mirror = new EngineMirror();
    expect(mirror.apply(engine.snapshot())).toBe('applied');
    let seen = 0;
    const follow = () => {
      for (; seen < transport.messages.length; seen++) {
        const wire = JSON.parse(JSON.stringify(transport.messages[seen])) as EnginePatchMessage;
        expect(mirror.apply(wire)).toBe('applied');
      }
      expect(mirror.state).toEqual(engine.current);
    };
    engine.dispatch(goLive(0));
    engine.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'boxed' } });
    follow();
    // The slide's and the box's videos' lengths and markers, for the bar on LIVE and a phone.
    expect(mirror.state?.videoFiles).toEqual({
      clipped: { durationMs: 60_000, marks: [{ id: 'm1', name: 'Placeholder chorus', atMs: 20_000 }] },
      video: { durationMs: 60_000 },
      boxed: { durationMs: 20_000 },
    });
    elapse(1000);
    engine.dispatch(moveTo(onSlide('video'), 30_000));
    engine.dispatch(pause(BOX));
    follow();
    expect(mirror.state?.layers.slide?.seeks?.['video']?.toMs).toBe(30_000);
    expect(mirror.state?.layers.pip?.seeks?.['boxed']?.paused).toBe(true);
    // Nothing of them up: none.
    engine.dispatch({ type: 'clearAll' });
    follow();
    expect(mirror.state?.videoFiles ?? null).toBeNull();
  });

  it('learns a length a screen tells, and markers saved while it plays', () => {
    const { engine, lengths, markers } = setup();
    delete lengths['video'];
    engine.dispatch(goLive(2));
    expect(engine.current.videoFiles ?? null).toBeNull();
    expect(engine.learnLength('video', 61_000)).toMatchObject({ ok: true, changed: true });
    expect(engine.current.videoFiles).toEqual({ video: { durationMs: 61_000 } });
    markers['video'] = {
      startMs: null,
      endMs: null,
      markers: [{ id: 'm2', name: 'Placeholder verse', atMs: 5000 }],
    };
    expect(engine.refreshMarkers('video')).toMatchObject({ ok: true, changed: true });
    expect(engine.current.videoFiles).toEqual({
      video: { durationMs: 61_000, marks: [{ id: 'm2', name: 'Placeholder verse', atMs: 5000 }] },
    });
  });

  it('is not a change to the show: Back still undoes the Next, keeping what plays where the bar left it', () => {
    const { engine, now } = setup();
    engine.dispatch({ type: 'showPip', source: { kind: 'media', mediaId: 'boxed' } });
    engine.dispatch(setVideo('video'));
    engine.dispatch(goLive(0));
    engine.dispatch({ type: 'next' });
    engine.dispatch(moveTo(BOX, 5000));
    engine.dispatch(moveTo(BACKGROUND, 9000));
    expect(engine.dispatch({ type: 'back' })).toMatchObject({ ok: true, changed: true });
    expect(engine.current.layers.slide?.slideIndex).toBe(0);
    expect(engine.current.layers.pip?.seeks).toEqual({ boxed: { at: now(), toMs: 5000 } });
    expect(background(engine)?.seek).toEqual({ at: now(), toMs: 9000 });
  });

  it('keeps the slide’s moves when the slide up is edited, and drops them with the next slide', () => {
    const { engine, now, source } = setup();
    engine.dispatch(goLive(0));
    engine.dispatch(pause(onSlide('video')));
    // Its words edited while it is up: new content, its videos carrying on as they were.
    const edited = slideWith('v1', videoEl('v1-a', 'clipped', true), videoEl('v1-b', 'video'));
    source.set('videos', [
      {
        ...edited,
        elements: edited.elements.map((e) => (e.kind === 'text' ? { ...e, text: 'Placeholder edit' } : e)),
      },
      textSlide('v2', 'Placeholder words alone'),
    ]);
    engine.refreshLive('videos');
    expect(
      engine.current.layers.slide?.slide.elements.some(
        (e) => e.kind === 'text' && e.text === 'Placeholder edit',
      ),
    ).toBe(true);
    expect(engine.current.layers.slide?.seeks).toEqual({ video: { at: now(), toMs: 0, paused: true } });
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide).not.toHaveProperty('seeks');
  });

  it('comes back after an unexpected stop where it would be by now: moved on from its move, paused where it waited', () => {
    const { engine, now } = setup();
    const box: PipLayer = {
      source: { kind: 'media', mediaId: 'boxed', media: 'video' },
      place: DEFAULT_PIP_PLACE,
      swapped: false,
      shownAt: 900_000,
      seeks: { boxed: { at: 950_000, toMs: 3000, paused: true } },
    };
    const put = engine.restore({
      slide: {
        presentationId: 'videos',
        slideIndex: 0,
        shownAt: 900_000,
        seeks: { video: { at: 990_000, toMs: 20_000 } },
      },
      background: {
        kind: 'media',
        mediaId: 'clipped',
        media: 'video',
        fit: 'fit',
        loop: false,
        startedAt: 800_000,
        seek: { at: 990_000, toMs: 25_000, paused: true },
      },
      blackout: false,
      pip: box,
    });
    expect(put).toMatchObject({ slide: true, background: true, pip: true });
    expect(engine.current.layers.slide?.seeks).toEqual({ video: { at: 990_000, toMs: 20_000 } });
    const slide = engine.current.layers.slide;
    if (slide)
      expect(
        playbackAtMs({ startedAt: slide.shownAt, loop: false, seek: slide.seeks?.['video'] }, 60_000, now()),
      ).toBe(30_000);
    const bg = background(engine);
    expect(bg?.seek).toEqual({ at: 990_000, toMs: 25_000, paused: true });
    if (bg) expect(playbackAtMs(bg, 60_000, now())).toBe(25_000);
    expect(engine.current.layers.pip?.seeks).toEqual(box.seeks);
  });
});

describe('automatic imports keep the points of a file already playing', () => {
  const oldClip = { startMs: 10_000, endMs: 40_000 };
  const newClip = { startMs: 3000, endMs: 9000 };
  const newMarks = [{ id: 'm2', name: 'Placeholder new marker', atMs: 6000 }];
  const oldMarks = [{ id: 'm1', name: 'Placeholder chorus', atMs: 20_000 }];
  const putBox = {
    type: 'showPip',
    source: { kind: 'media', mediaId: 'clipped' },
  } as const;

  function setupImport() {
    const live = setup();
    const automaticImport = () => {
      live.markers['clipped'] = { ...newClip, markers: newMarks };
      live.engine.holdPoints(['clipped']);
    };
    return { ...live, automaticImport };
  }

  it('keeps the background points through Next to the same video cue', () => {
    const { engine, source, automaticImport, elapse } = setupImport();
    const cue: SlideCue = {
      kind: 'background',
      label: '',
      name: 'Placeholder video',
      missing: false,
      unplayable: null,
      background: { kind: 'media', mediaId: 'clipped', media: 'video', fit: 'fit', loop: false },
    };
    source.set(
      'videos',
      [textSlide('s1', 'Placeholder one'), textSlide('s2', 'Placeholder two')],
      [[cue], [cue]],
    );
    engine.dispatch(goLive(0));
    const startedAt = background(engine)?.startedAt;
    expect(background(engine)).toMatchObject({ clip: oldClip, marks: oldMarks });
    automaticImport();
    elapse(1000);
    expect(engine.dispatch({ type: 'next' })).toMatchObject({ changed: true });
    expect(engine.current.layers.slide?.slideIndex).toBe(1);
    expect(background(engine)).toMatchObject({ startedAt, clip: oldClip, marks: oldMarks });
  });

  it.each(['background', 'audio'] as const)('keeps the points when the same %s is chosen again', (layer) => {
    const { engine, automaticImport, elapse } = setupImport();
    const choose = layer === 'background' ? setVideo('clipped') : playSound('clipped');
    const current = () => engine.current.layers[layer];
    engine.dispatch(choose);
    const playing = current();
    expect(playing).toMatchObject({ clip: oldClip, marks: oldMarks });
    automaticImport();
    elapse(1000);
    engine.dispatch(choose);
    expect(current()).toEqual(playing);
  });

  it.each(['background', 'audio'] as const)('jumps to the marker the %s still displays', (layer) => {
    const { engine, automaticImport, now } = setupImport();
    engine.dispatch(layer === 'background' ? setVideo('clipped') : playSound('clipped'));
    automaticImport();
    expect(engine.dispatch({ type: 'jumpToMarker', layer, markerId: 'm1' })).toMatchObject({ ok: true });
    expect(engine.current.layers[layer]).toMatchObject({ seek: { at: now(), toMs: 20_000 } });
    expect(engine.dispatch({ type: 'jumpToMarker', layer, markerId: 'm2' })).toMatchObject({ ok: false });
  });

  it('keeps the live slide video’s points when that slide is clicked again', () => {
    const { engine, automaticImport, elapse } = setupImport();
    engine.dispatch(goLive(0));
    const shownAt = engine.current.layers.slide?.shownAt;
    automaticImport();
    elapse(1000);
    engine.dispatch(goLive(0));
    expect(engine.current.layers.slide).toMatchObject({ shownAt, clips: { clipped: oldClip } });
    expect(playingOf(engine.current, onSlide('clipped'))?.marks).toEqual(oldMarks);
  });

  it('keeps the live slide video’s points when an edit refreshes its words', () => {
    const { engine, source, automaticImport, elapse } = setupImport();
    engine.dispatch(goLive(0));
    const shownAt = engine.current.layers.slide?.shownAt;
    automaticImport();
    elapse(1000);
    const edited = textSlide('v1', 'Placeholder edited words');
    source.set('videos', [{ ...edited, elements: [videoEl('v1-a', 'clipped', true), ...edited.elements] }]);
    engine.refreshLive('videos');
    const slide = engine.current.layers.slide;
    expect(slide?.slide.elements).toContainEqual(
      expect.objectContaining({ text: 'Placeholder edited words' }),
    );
    expect(slide).toMatchObject({ shownAt, clips: { clipped: oldClip } });
    expect(playingOf(engine.current, onSlide('clipped'))?.marks).toEqual(oldMarks);
  });

  it('keeps the points and marker ticks on Back with the same box up', () => {
    const { engine, automaticImport } = setupImport();
    engine.dispatch(putBox);
    engine.dispatch(goLive(1));
    engine.dispatch({ type: 'next' });
    const box = engine.current.layers.pip;
    expect(box?.clips).toEqual({ clipped: oldClip });
    automaticImport();
    expect(engine.dispatch({ type: 'back' })).toMatchObject({ changed: true });
    expect(engine.current.layers.slide?.slideIndex).toBe(1);
    expect(engine.current.layers.pip).toEqual(box);
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(oldMarks);
  });

  it('keeps the box video between the same points when shown again in a new place', () => {
    const { engine, automaticImport, elapse } = setupImport();
    engine.dispatch(putBox);
    const shownAt = engine.current.layers.pip?.shownAt;
    automaticImport();
    elapse(1000);
    const place = { ...DEFAULT_PIP_PLACE, x: 0.2 };
    expect(engine.dispatch({ ...putBox, place })).toMatchObject({ changed: true });
    expect(engine.current.layers.pip).toMatchObject({ shownAt, place, clips: { clipped: oldClip } });
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(oldMarks);
  });

  it('carries on from the same points and marker ticks when putting back a slide and box', () => {
    const { engine, automaticImport } = setupImport();
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    automaticImport();
    engine.dispatch({ type: 'clearAll' });
    expect(engine.dispatch({ type: 'putBack' })).toMatchObject({ changed: true });
    expect(engine.current.layers.slide?.clips).toEqual({ clipped: oldClip });
    expect(engine.current.layers.pip?.clips).toEqual({ clipped: oldClip });
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(oldMarks);
  });

  it('leaves the slide and box marker ticks alone on an unrelated engine change', () => {
    const { engine, automaticImport } = setupImport();
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    automaticImport();
    expect(engine.learnLength('video', 61_000)).toMatchObject({ changed: true });
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(oldMarks);
  });

  it.each(['background', 'audio', 'slide'] as const)(
    'takes the new points when the time bar starts an ended %s again',
    (layer) => {
      const { engine, source, automaticImport, elapse, now } = setupImport();
      const ref = layer === 'slide' ? onSlide('clipped') : { layer };
      if (layer === 'slide') {
        source.set('videos', [slideWith('s1', videoEl('v1', 'clipped'))]);
        engine.dispatch(goLive(0));
        expect(engine.current.layers.slide?.clips?.['clipped']).toEqual(oldClip);
      } else {
        engine.dispatch(layer === 'background' ? setVideo('clipped') : playSound('clipped'));
      }
      automaticImport();
      elapse(31_000);
      expect(engine.dispatch(play(ref))).toMatchObject({ ok: true, changed: true });
      if (layer === 'slide') {
        expect(engine.current.layers.slide?.clips?.['clipped']).toEqual(newClip);
        expect(engine.current.layers.slide?.seeks?.['clipped']).toEqual({ at: now(), toMs: newClip.startMs });
        expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(newMarks);
      } else {
        expect(engine.current.layers[layer]).toMatchObject({
          clip: newClip,
          marks: newMarks,
          seek: { at: now(), toMs: newClip.startMs },
        });
      }
    },
  );

  it.each(['slide', 'box'] as const)(
    'uses separate marker ticks when the %s plays the same file fresh and the other carries on',
    (fresh) => {
      const { engine, source, automaticImport, elapse } = setupImport();
      source.set('videos', [
        slideWith('s1', videoEl('first', 'clipped')),
        slideWith('s2', videoEl('second', 'clipped')),
      ]);
      engine.dispatch(goLive(0));
      engine.dispatch(putBox);
      automaticImport();
      elapse(1000);
      if (fresh === 'slide') engine.dispatch({ type: 'next' });
      else {
        engine.dispatch({ type: 'hidePip' });
        engine.dispatch(putBox);
      }
      const slide = playingOf(engine.current, onSlide('clipped'));
      const box = playingOf(engine.current, BOX);
      expect(slide?.clock.clip).toEqual(fresh === 'slide' ? newClip : oldClip);
      expect(box?.clock.clip).toEqual(fresh === 'box' ? newClip : oldClip);
      expect(slide?.marks).toEqual(fresh === 'slide' ? newMarks : oldMarks);
      expect(box?.marks).toEqual(fresh === 'box' ? newMarks : oldMarks);
    },
  );

  it('takes the new points and marker ticks on a fresh play after Clear all', () => {
    const { engine, automaticImport, elapse } = setupImport();
    engine.dispatch(setVideo('clipped'));
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    automaticImport();
    engine.dispatch({ type: 'clearAll' });
    elapse(1000);
    engine.dispatch(setVideo('clipped'));
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    expect(background(engine)).toMatchObject({ clip: newClip, marks: newMarks });
    expect(engine.current.layers.slide?.clips).toEqual({ clipped: newClip });
    expect(engine.current.layers.pip?.clips).toEqual({ clipped: newClip });
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(newMarks);
  });

  it('uses the operator’s new points and markers at once, through the next carry-on', () => {
    const { engine, markers, automaticImport } = setupImport();
    engine.dispatch(setVideo('clipped'));
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    automaticImport();
    const clip = { startMs: 1000, endMs: 12_000 };
    const marks = [{ id: 'manual', name: 'Placeholder edit', atMs: 4000 }];
    markers['clipped'] = { ...clip, markers: marks };
    expect(engine.refreshMarkers('clipped')).toMatchObject({ changed: true });
    engine.dispatch(setVideo('clipped'));
    expect(background(engine)).toMatchObject({ clip, marks });
    expect(engine.current.layers.slide?.clips).toEqual({ clipped: clip });
    expect(engine.current.layers.pip?.clips).toEqual({ clipped: clip });
    expect(engine.current.videoFiles?.['clipped']?.marks).toEqual(marks);
  });

  it('loads an older saved show and leaves the box’s separate ticks out of a new save', () => {
    const { engine, source, automaticImport, elapse } = setupImport();
    const slides = [
      slideWith('s1', videoEl('first', 'clipped')),
      slideWith('s2', videoEl('second', 'clipped')),
    ];
    source.set('videos', slides);
    engine.dispatch(goLive(0));
    engine.dispatch(putBox);
    const when = new Date('2026-01-01T00:00:00Z');
    const oldShow = savedFrom(engine.current, 'placeholder-old-run', when);
    const mirror = new EngineMirror();
    expect(mirror.apply(engine.snapshot())).toBe('applied');
    expect(mirror.state?.videoFiles?.['clipped']).not.toHaveProperty('boxMarks');
    expect(playingOf(mirror.state, BOX)?.marks).toEqual(oldMarks);

    automaticImport();
    elapse(1000);
    engine.dispatch({ type: 'next' });
    expect(engine.current.videoFiles?.['clipped']).toMatchObject({ marks: newMarks, boxMarks: oldMarks });
    const newShow = savedFrom(engine.current, 'placeholder-new-run', when);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-playback-points-'));
    const files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
    try {
      for (const saved of [oldShow, newShow]) {
        expect(saved).not.toHaveProperty('videoFiles');
        expect(saved.pip).not.toHaveProperty('boxMarks');
        writeFileSync(files.state, JSON.stringify(saved));
        const request = toRestore(files, when);
        if (!request) throw new Error('the saved show should restore');
        const restored = setup();
        restored.source.set('videos', slides);
        restored.markers['clipped'] = { ...newClip, markers: newMarks };
        expect(restored.engine.restore(request)).toMatchObject({ slide: true, pip: true });
        expect(restored.engine.current.layers.slide?.slideIndex).toBe(saved.slide?.slideIndex);
        expect(restored.engine.current.layers.pip?.shownAt).toBe(saved.pip?.shownAt);
        expect(playingOf(restored.engine.current, BOX)).toMatchObject({
          clock: { clip: newClip },
          marks: newMarks,
        });
        expect(restored.engine.current.videoFiles?.['clipped']).not.toHaveProperty('boxMarks');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('restores the current library points after a restart', () => {
    const { engine, automaticImport } = setupImport();
    engine.dispatch(setVideo('clipped'));
    engine.dispatch(putBox);
    automaticImport();
    const restored = setup();
    restored.markers['clipped'] = { ...newClip, markers: newMarks };
    const { background: savedBackground, pip } = engine.current.layers;
    expect(
      restored.engine.restore({ slide: null, background: savedBackground, blackout: false, pip }),
    ).toMatchObject({
      background: true,
      pip: true,
    });
    expect(background(restored.engine)).toMatchObject({ clip: newClip, marks: newMarks });
    expect(restored.engine.current.layers.pip?.clips).toEqual({ clipped: newClip });
    expect(restored.engine.current.videoFiles?.['clipped']?.marks).toEqual(newMarks);
  });
});

describe('the lengths a save waits by (a22-review-trimsave SHOULD-3)', () => {
  it('names a deck’s transition sound beside the slide’s videos and sounds, with its length from Media', () => {
    const state = {
      layers: {
        slide: {
          presentationId: 'placeholder-presentation',
          slideIndex: 0,
          shownAt: 1000,
          notes: '',
          slide: {
            id: 'placeholder-deck-slide',
            elements: [],
            deck: {
              steps: [],
              media: [],
              transition: { name: 'push', durationMs: 500, soundId: 'placeholder-chime' },
            },
          },
        },
        pip: null,
      },
    } as unknown as Parameters<typeof videoFilesFor>[0];
    const files = videoFilesFor(state, {
      lengthOf: (id) => (id === 'placeholder-chime' ? 2000 : null),
      marksOf: () => undefined,
    });
    expect(files).toEqual({ 'placeholder-chime': { durationMs: 2000 } });
  });
});
