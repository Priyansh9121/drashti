import { expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import type { PlaybackMarker } from '../../../shared/markers';
import { playbackAtMs } from '../../../shared/video-and-sound/media';
import { videoCueReady, videoFadeProgress } from '../../../shared/video-and-sound/video-cue';
import { savedFrom } from '../../recovery/live-state';
import { ShowEngine } from '../show/show-engine';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { makeSource, RecordingTransport } from '../show/testing';

function setup(crossfadeMs = 2000, markers: PlaybackMarker[] = []) {
  let now = 10_000;
  let participants = ['hall', 'audio'];
  const waits: { at: number; run: () => void; canceled: boolean }[] = [];
  const lists = new MemoryPlaylistSource();
  lists.set('pl', [
    {
      id: 'a',
      kind: 'media',
      mediaId: 'first',
      media: 'video',
      label: 'Placeholder first',
      whenEnds: 'next',
    },
    {
      id: 'b',
      kind: 'media',
      mediaId: 'second',
      media: 'video',
      label: 'Placeholder second',
      whenEnds: 'freeze',
    },
  ]);
  const engine = new ShowEngine(
    makeSource(),
    new RecordingTransport(),
    () => now,
    {
      items: (id) => lists.items(id),
      repeatAll: (id) => lists.repeatAll(id),
      crossfadeMs: () => crossfadeMs,
    },
    {
      mediaKind: () => 'video',
      mediaLength: () => 10_000,
      mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers }),
      videoCueParticipants: () => participants,
      schedule: (ms, run) => {
        const job = { at: now + ms, run, canceled: false };
        waits.push(job);
        return () => {
          job.canceled = true;
        };
      },
    },
  );
  const advance = (to: number) => {
    for (let n = 0; n < 100; n++) {
      const job = waits.filter((j) => !j.canceled && j.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!job) {
        now = to;
        return;
      }
      job.canceled = true;
      now = Math.max(now, job.at);
      job.run();
    }
    throw new Error('The engine repeatedly scheduled an already due transition');
  };
  const ready = () => {
    const cue = engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    for (const p of participants) engine.reportVideoCue(cue.id, p, true);
  };
  const play = () => engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  return {
    engine,
    lists,
    play,
    ready,
    advance,
    wakeEarly: () => {
      const job = waits.filter((j) => !j.canceled && j.at > now).sort((a, b) => a.at - b.at)[0];
      if (!job) throw new Error('No completion timer to wake early');
      job.canceled = true;
      job.run();
    },
    addPage: () => {
      participants = [...participants, 'new-page'];
      engine.videoCuePageJoined('new-page');
    },
    /** A page gone (its window closed, or no longer waited for): Main tells the engine, as index.ts does. */
    removePage: (page: string) => {
      participants = participants.filter((p) => p !== page);
      engine.videoCuePageJoined('');
    },
  };
}

it('prepares the next row silently and uses one exact overlap moment, then releases the outgoing showing', () => {
  const x = setup();
  x.play();
  expect(x.engine.current.videoCue?.playlist?.itemId).toBe('b');
  expect(x.engine.current.live.playlist?.itemId).toBe('a');
  x.ready();
  x.advance(15_380);
  const pair = x.engine.current.videoCrossfade;
  expect(pair).toMatchObject({ at: 15_500, durationMs: 2000 });
  if (!pair) throw new Error('No overlap');
  expect(videoFadeProgress(pair, 16_000)).toBe(0.25);
  expect(playbackAtMs(pair.from, 10_000, 16_000)).toBe(6500);
  const incoming = x.engine.current.layers.background;
  if (incoming?.kind !== 'media') throw new Error('No incoming showing');
  expect(playbackAtMs(incoming, 10_000, 16_000)).toBe(1000);
  x.advance(17_500);
  expect(x.engine.current.videoCrossfade).toBeNull();
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
});

it('sends an automatic crossfade’s Go a second before its moment, its moment unchanged (QA23-FADE-9)', () => {
  // The owner, QA23-FADE-9 QFP-4: "Start it early, unheard (Rec.)". On CI's two-core Windows the stream's sound page
  // did nothing for 0.77 s from a fade's start, so a Go that reached it one Go lead (120 ms) ahead started the incoming
  // sound 0.44 s late. A second ahead, each page starts it before that, behind its lead, heard from the moment itself.
  const x = setup();
  x.play();
  x.ready();
  x.advance(14_499);
  expect(x.engine.current.videoCrossfade, 'not yet, more than a second before').toBeFalsy();
  x.advance(14_500);
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
  const incoming = x.engine.current.layers.background;
  expect(incoming?.kind === 'media' ? incoming.seek : null).toEqual({ at: 15_500, toMs: 500 });
});

it('a cue ready under a second before its automatic crossfade goes at once, at the playlist’s own moment, never later', () => {
  const x = setup();
  x.play();
  x.advance(15_200);
  x.ready();
  x.advance(15_200);
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
});

/**
 * The states the screens are sent from now on in which they would show black: no video up as the background, or the
 * blackout (K24c, the lead's ruling, 17 Dec: no black frame at any moment, before or after the hold's end).
 */
function blackFrom(x: ReturnType<typeof setup>) {
  const black: string[] = [];
  x.engine.onChange((state) => {
    const bg = state.layers.background;
    if (state.blackout || bg?.kind !== 'media' || bg.media !== 'video')
      black.push(
        `rev ${String(x.engine.rev)}: ${bg?.kind ?? 'nothing'}${state.blackout ? ', blackout' : ''}`,
      );
  });
  return () => black;
}

/*
 * K24c (alpha.30; the lead's ruling, 17 Dec: "hold to the bound, then cut"): the hall holds the outgoing video's end for
 * its crossfade at most 2 s (CROSSFADE_HOLD_MS); before, a first frame that failed and never came held it for ever.
 */
it('holds on the current video when the next first frame failed, with no black fallback: 2 s past its end, then b cuts in (K24c)', () => {
  const x = setup();
  x.play();
  const black = blackFrom(x);
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  x.engine.reportVideoCue(cue.id, 'hall', false);
  // a ends at 17,500.
  x.advance(19_499);
  expect(x.engine.current.live.playlist?.itemId).toBe('a');
  expect(x.engine.current.videoCue?.error).toBeTruthy();
  expect(x.engine.current.videoCrossfade).toBeFalsy();
  expect(black(), 'no black while it holds').toEqual([]);
  x.advance(19_500);
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
  const bg = x.engine.current.layers.background;
  expect(bg?.kind === 'media' ? bg.mediaId : null, 'b is up').toBe('second');
  expect(x.engine.current.videoCrossfade, 'a cut, no crossfade').toBeFalsy();
  expect(x.engine.current.videoCue, 'the cue is gone').toBeFalsy();
  x.advance(25_000);
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
  expect(black(), 'no black at any moment, before or after the cut').toEqual([]);
});

/*
 * N1 (BH-CUEMAIN, the owner's "fix the real bugs"): a page's decoder lost to a GPU-process restart says the next row's
 * first frame failed, then its retry says it came (BackgroundMedia's F17: false, then true). One failed answer pinned the
 * automatic cue's error, so the crossfade never armed and the hall held the outgoing video's end until the operator
 * acted. An automatic cue's failure is over once every page it waits for has said ready since; a page that never
 * recovers keeps it in error, and a manual cue keeps its error until Cancel (video-cue.test.ts).
 */
it('a page whose next first frame failed, then came (a GPU-process restart’s retry): the automatic crossfade arms and goes at its own moment (N1)', () => {
  const x = setup();
  x.play();
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  x.engine.reportVideoCue(cue.id, 'hall', false);
  expect(x.engine.current.videoCue?.error, 'the failure is said').toBeTruthy();
  x.advance(12_000);
  x.ready();
  expect(x.engine.current.videoCue?.error, 'over once every page said ready').toBeUndefined();
  x.advance(14_500);
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
  x.advance(17_500);
  expect(x.engine.current.videoCrossfade).toBeNull();
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
});

it('two pages whose first frame failed, one come back: the error stays and nothing arms until the other comes too (N1)', () => {
  const x = setup();
  x.play();
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  x.engine.reportVideoCue(cue.id, 'hall', false);
  x.engine.reportVideoCue(cue.id, 'audio', false);
  x.engine.reportVideoCue(cue.id, 'hall', true);
  expect(x.engine.current.videoCue?.error, 'the sound player has not come back').toBeTruthy();
  x.advance(14_600);
  expect(x.engine.current.videoCrossfade, 'not armed while a page is still failed').toBeFalsy();
  x.engine.reportVideoCue(cue.id, 'audio', true);
  expect(x.engine.current.videoCue?.error).toBeUndefined();
  x.advance(14_600);
  expect(
    x.engine.current.videoCrossfade,
    'ready under a second before: at once, at its own moment',
  ).toMatchObject({
    at: 15_500,
    durationMs: 2000,
  });
});

it('a page whose first frame failed and never comes keeps the automatic cue in error, every other page ready: the hall holds 2 s past the end, then b cuts in (N1, K24c)', () => {
  const x = setup();
  x.play();
  const black = blackFrom(x);
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  x.engine.reportVideoCue(cue.id, 'hall', false);
  x.engine.reportVideoCue(cue.id, 'audio', true);
  x.advance(19_499);
  expect(x.engine.current.videoCue?.error).toBeTruthy();
  expect(x.engine.current.videoCrossfade).toBeFalsy();
  expect(x.engine.current.live.playlist?.itemId).toBe('a');
  expect(black(), 'no black while it holds').toEqual([]);
  x.advance(19_500);
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
  expect(x.engine.current.videoCrossfade, 'a cut, no crossfade').toBeFalsy();
  expect(x.engine.current.videoCue, 'the cue is gone').toBeFalsy();
  x.advance(25_000);
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
  expect(black(), 'no black at any moment, before or after the cut').toEqual([]);
});

it('a page whose first frame failed, then gone (its window closed): no longer waited for, the crossfade goes on the pages left (N1, a22-review-x86 S1)', () => {
  const x = setup();
  x.play();
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  x.engine.reportVideoCue(cue.id, 'hall', false);
  x.engine.reportVideoCue(cue.id, 'audio', true);
  x.advance(12_000);
  expect(x.engine.current.videoCue?.error).toBeTruthy();
  x.removePage('hall');
  expect(x.engine.current.videoCue?.error).toBeUndefined();
  x.advance(14_500);
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
});

it('Pause and Play hold and reanchor both source clocks and the same curve', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(16_000);
  x.engine.dispatch({ type: 'pausePlaying', playing: { layer: 'background' } });
  x.advance(19_000);
  const held = x.engine.current.videoCrossfade;
  if (!held) throw new Error('No held overlap');
  expect(videoFadeProgress(held, 19_000)).toBe(0.25);
  expect(held.from.seek).toEqual({ at: 16_000, toMs: 6500, paused: true });
  x.engine.dispatch({ type: 'resumePlaying', playing: { layer: 'background' } });
  const resumed = x.engine.current.videoCrossfade;
  if (!resumed) throw new Error('No resumed overlap');
  expect(resumed.at).toBe(18_500);
  expect(videoFadeProgress(resumed, 19_000)).toBe(0.25);
  x.advance(20_500);
  expect(x.engine.current.videoCrossfade).toBeNull();
});

it('an early Next uses the prepared pair at once, never a third decoder', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(11_000);
  x.engine.dispatch({ type: 'next' });
  // The owner, QA23-FADE-9 QFP-5: "Blend 1 s after the press (Rec.)": its incoming sound starts a second early,
  // unheard behind its lead, as an automatic crossfade's does (was one Go lead, 11,120).
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 12_000, durationMs: 2000 });
  expect(x.engine.current.videoCue).toBeNull();
  expect(x.engine.dispatch({ type: 'cueVideo', mediaId: 'first' }).ok).toBe(false);
});

it('Cancel holds this showing through its end until an explicit Next', () => {
  const x = setup();
  x.play();
  x.ready();
  x.engine.dispatch({ type: 'cancelVideoCue' });
  x.advance(25_000);
  expect(x.engine.current.videoCue).toBeNull();
  expect(x.engine.current.live.playlist?.itemId).toBe('a');
  x.engine.dispatch({ type: 'next' });
  expect(x.engine.current.live.playlist?.itemId).toBe('b');
});

it('a newly opened page or reload needs its own fresh first-frame acknowledgement', () => {
  const x = setup();
  x.play();
  x.ready();
  x.addPage();
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  expect(videoCueReady(cue)).toBe(false);
  expect(x.engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(false);
  x.ready();
  expect(videoCueReady(x.engine.current.videoCue ?? cue)).toBe(true);
  x.engine.videoCuePageJoined('hall');
  expect(videoCueReady(x.engine.current.videoCue ?? cue)).toBe(false);
});

it('a same-file cue has a distinct decoder identity from the video already playing', () => {
  const x = setup(0);
  x.play();
  const live = x.engine.current.layers.background;
  x.engine.dispatch({ type: 'cueVideo', mediaId: 'first' });
  expect(x.engine.current.videoCue?.background.startedAt).not.toBe(
    live?.kind === 'media' ? live.startedAt : 0,
  );
});

it('recovery brings a manual cue back paused with new participant identities and pins its points', () => {
  const x = setup();
  x.engine.dispatch({ type: 'cueVideo', mediaId: 'second' });
  x.ready();
  const before = x.engine.current.videoCue;
  const saved = savedFrom(x.engine.current, 'placeholder-run', new Date(10_000));
  const next = setup();
  next.advance(20_000);
  next.engine.restore(saved);
  const cue = next.engine.current.videoCue;
  expect(cue?.id).not.toBe(before?.id);
  expect(cue?.ready).toEqual([]);
  expect(cue?.background.seek).toEqual({ at: 20_000, toMs: 500, paused: true });
  expect(next.engine.current.layers.background).toBeNull();
});

it('takes a failed outgoing showing off with its sound while the playable incoming video carries on', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(16_000);
  expect(x.engine.cannotPlay('first')).toEqual({ background: true, slide: false, box: false });
  expect(x.engine.current.videoCrossfade).toBeNull();
  expect(x.engine.current.layers.background).toMatchObject({ mediaId: 'second' });
});

it('takes an outgoing video with no picture off without removing the incoming showing', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(16_000);
  expect(x.engine.noPicture('first')).toBe(true);
  expect(x.engine.current.videoCrossfade).toBeNull();
  expect(x.engine.current.layers.background).toMatchObject({ mediaId: 'second' });
});

it('Go on an automatic crossfade cue keeps the playlist blend instead of cutting', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(11_000);
  const cue = x.engine.current.videoCue;
  if (!cue) throw new Error('No automatic cue');
  x.engine.dispatch({ type: 'goVideoCue', cueId: cue.id });
  // QFP-5 (the owner: "Blend 1 s after the press (Rec.)"): a second after the press (was one Go lead, 11,120).
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 12_000, durationMs: 2000 });
});

it('a press within a second of the playlist’s own crossfade blends at that moment, never later (QFP-5)', () => {
  // Its cue ready only 0.5 s before the moment (15,500), Next pressed before its own Go: a second after the press would
  // be 16,000, past the moment the outgoing video's end allows for the whole blend.
  const x = setup();
  x.play();
  x.advance(15_000);
  x.ready();
  x.engine.dispatch({ type: 'next' });
  expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
});

it('rearms a completion timer that wakes early instead of leaving an ended pair in the engine', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(17_499);
  expect(x.engine.current.videoCrossfade).toBeTruthy();
  x.wakeEarly();
  expect(x.engine.current.videoCrossfade, 'it must not finish before the shared end').toBeTruthy();
  x.advance(17_500);
  expect(
    x.engine.current.videoCrossfade,
    'it must release at the end even after an early callback',
  ).toBeNull();
});

it('keeps the future Go marker until its engine moment when the start timer wakes early', () => {
  const x = setup();
  x.play();
  x.ready();
  x.advance(15_499);
  expect(x.engine.current.videoStart?.at).toBe(15_500);
  x.wakeEarly();
  expect(x.engine.current.videoStart?.at, 'a timer cannot clear the old-scene hold before Go').toBe(15_500);
  x.advance(15_500);
  expect(x.engine.current.videoStart).toBeNull();
});

it('a skip or a marker jump on the background in a crossfade ends it, as the time bar’s Move does (mount’s C1)', () => {
  // The lead's ruling (a), 2 Dec 2026 (S5): a crossfade's pictures are no longer jumped to catch up inside
  // it. A jump the operator asks for (Back or Forward 15 s, a marker) is not catching up: left in the fade,
  // its picture would be eased at 8% toward a place up to 15 s away while its sounds jumped there at once,
  // the two apart until the fade's end. So, as the time bar's Move already does, it ends the crossfade, and
  // every page puts picture and sound there together.
  const marker = { id: 'm1', name: 'Placeholder marker', atMs: 4000 };
  const jumps: EngineCommand[] = [
    { type: 'skip', layer: 'background', jump: 'forward' },
    { type: 'skip', layer: 'background', jump: 'back' },
    { type: 'jumpToMarker', layer: 'background', markerId: 'm1' },
    { type: 'moveTo', playing: { layer: 'background' }, toMs: 4000 },
  ];
  for (const jump of jumps) {
    const x = setup(2000, [marker]);
    x.play();
    x.ready();
    x.advance(16_000);
    expect(x.engine.current.videoCrossfade, `in the fade before ${jump.type}`).toBeTruthy();
    expect(x.engine.dispatch(jump).ok, jump.type).toBe(true);
    expect.soft(x.engine.current.videoCrossfade, `${jump.type} ends the crossfade`).toBeNull();
    const incoming = x.engine.current.layers.background;
    expect
      .soft(incoming?.kind === 'media' ? incoming.seek?.at : null, `${jump.type}: sent there now`)
      .toBe(16_000);
  }
});

it('an A-B repeat set on the background in a crossfade ends it, its picture and sound sent to A together (ui3-help-rail’s A/V S1)', () => {
  // A-B repeat puts the background at A at once (playing.ts), anywhere in the file: a jump the operator asks for, as
  // Back or Forward 15 s, a marker and Move are (mount's C1). Left in the fade, its picture would be eased toward A at
  // 8% for the rest of the fade while its sound jumped there.
  const x = setup();
  x.play();
  x.ready();
  x.advance(16_000);
  expect(x.engine.current.videoCrossfade, 'in the fade').toBeTruthy();
  const repeat: EngineCommand = {
    type: 'repeatAb',
    playing: { layer: 'background' },
    fromMs: 2000,
    toMs: 6000,
  };
  expect(x.engine.dispatch(repeat).ok).toBe(true);
  const incoming = x.engine.current.layers.background;
  expect(
    incoming?.kind === 'media' ? [incoming.seek?.at, incoming.seek?.toMs, incoming.clip] : null,
    'sent to A now, going round A to B',
  ).toEqual([16_000, 2000, { startMs: 2000, endMs: 6000 }]);
  expect(x.engine.current.videoCrossfade, 'the crossfade ended').toBeNull();
});
