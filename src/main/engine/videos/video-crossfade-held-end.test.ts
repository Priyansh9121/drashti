import { describe, expect, it } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { ShowEngine } from '../show/show-engine';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { makeSource, RecordingTransport } from '../show/testing';

/*
 * K24c (alpha.30, the lead's word, 17 Dec): a playlist's automatic crossfade whose cue a page never readies (a page that
 * never answers, or answers that its first frame failed and never comes back) held the hall on the outgoing video's
 * last frame past its end with no limit: no crossfade, no cut, no step, until the operator cancelled and pressed Next.
 * Now the hall holds for the crossfade at most 2 s past the end. A ready said in that time still crossfades, at once;
 * past it the next row cuts in, as with no crossfade, and the operator is told why.
 *
 * Two videos in a playlist: a (goes on to the next) and b (holds its end). a plays from 10,000 on the engine's clock,
 * its trimmed 7.5 s ending at 17,500; with a 2 s crossfade the playlist's own crossfade into b is at 15,500. The cue
 * waits for two pages, the hall's and the sound's.
 */

/** How long past the outgoing video's end the hall holds for its crossfade's cue (the fix's bound, K24c). */
const HOLD = 2000;
const END = 17_500;

function setup(crossfadeMs = 2000, pages = ['hall', 'audio']) {
  let now = 10_000;
  let participants = pages;
  const fadeMs = { v: crossfadeMs };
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
  const cuts: { text: string; waiting: string[]; error: string | null }[] = [];
  const engine = new ShowEngine(
    makeSource(),
    new RecordingTransport(),
    () => now,
    {
      items: (id) => lists.items(id),
      repeatAll: (id) => lists.repeatAll(id),
      crossfadeMs: () => fadeMs.v,
    },
    {
      mediaKind: () => 'video',
      mediaLength: () => 10_000,
      mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
      videoCueParticipants: () => participants,
      crossfadeCut: (said) => cuts.push(said),
      schedule: (ms, run) => {
        const job = { at: now + ms, run, canceled: false };
        waits.push(job);
        return () => {
          job.canceled = true;
        };
      },
    },
  );
  const seen: EngineState[] = [];
  engine.onChange((state) => seen.push(state));
  const advance = (to: number) => {
    for (let n = 0; n < 200; n++) {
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
  engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const cue = engine.current.videoCue;
  if (!cue?.automatic) throw new Error('No automatic crossfade cue for b');
  expect(cue.automatic).toMatchObject({ at: 15_500, durationMs: 2000 });
  const say = (page: string, ready: boolean) => engine.reportVideoCue(cue.id, page, ready);
  const background = () => {
    const bg = engine.current.layers.background;
    return bg?.kind === 'media' ? bg.mediaId : null;
  };
  /** Every crossfade the engine made, by its id, in order. */
  const fades = () => [...new Set(seen.flatMap((s) => (s.videoCrossfade ? [s.videoCrossfade.id] : [])))];
  /** Every video put on the background, in order. */
  const shown = () =>
    seen
      .map((s) => (s.layers.background?.kind === 'media' ? s.layers.background.mediaId : null))
      .filter((id, i, all) => id !== null && id !== all[i - 1]);
  const live = () => engine.current.live.playlist?.itemId;
  /** The states sent in which the screens would show black: no video up as the background, or the blackout. */
  const black = () =>
    seen.filter(
      (s) => s.blackout || s.layers.background?.kind !== 'media' || s.layers.background.media !== 'video',
    );
  const setPages = (pages: string[]) => {
    participants = pages;
  };
  return {
    engine,
    clockOnly: (to: number) => {
      now = to;
    },
    activeJobs: () => waits.filter((job) => !job.canceled),
    seen,
    advance,
    say,
    background,
    fades,
    shown,
    live,
    black,
    cuts,
    fadeMs,
    setPages,
    now: () => now,
  };
}

/** The hall holds a's last frame for the crossfade, the cue still waiting. */
function holding(x: ReturnType<typeof setup>, why: string) {
  expect(x.live(), `${why}: still a`).toBe('a');
  expect(x.background(), `${why}: a's last frame`).toBe('first');
  expect(x.engine.current.videoCue?.automatic, `${why}: the crossfade's cue still waits`).toBeTruthy();
  expect(x.engine.current.videoCrossfade, `${why}: no crossfade`).toBeFalsy();
  expect(x.cuts, `${why}: nothing told yet`).toEqual([]);
  expect(x.black(), `${why}: never black`).toEqual([]);
}

/** b cut in, as with no crossfade: no crossfade made, its cue gone, the operator told once. */
function cutIn(x: ReturnType<typeof setup>, waiting: string[], error: boolean) {
  expect(x.live(), 'b is the live row').toBe('b');
  expect(x.background(), 'b is up').toBe('second');
  expect(x.engine.current.videoCrossfade, 'a cut, no crossfade').toBeFalsy();
  expect(x.engine.current.videoCue, 'the crossfade’s cue is gone').toBeFalsy();
  const bg = x.engine.current.layers.background;
  expect(bg?.kind === 'media' ? bg.startedAt : null, 'b starts from the cut').toBe(END + HOLD);
  expect(x.cuts, 'the operator is told once').toHaveLength(1);
  expect(x.cuts[0]?.text).toContain('“Placeholder second”');
  expect(x.cuts[0]?.text).toMatch(/crossfade/u);
  expect(x.cuts[0]?.waiting, 'the pages it still waited for, for the log').toEqual(waiting);
  expect(x.cuts[0]?.error !== null, 'whether a page said its first frame failed').toBe(error);
  x.advance(60_000);
  expect(x.live(), 'and stays on b').toBe('b');
  expect(x.fades(), 'no crossfade ever').toEqual([]);
  expect(x.shown(), 'a, then b').toEqual(['first', 'second']);
  expect(x.cuts, 'told once only').toHaveLength(1);
  expect(x.black(), 'never black, before or after the cut').toEqual([]);
}

describe('an automatic crossfade whose cue a page never readies holds the hall at most 2 s past the end (K24c)', () => {
  it('a page that never answers: the hall holds a’s end 2 s for it, then b cuts in and the operator is told', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END - 1);
    expect(x.live(), 'a plays on to its end').toBe('a');
    x.advance(END + HOLD - 1);
    holding(x, '2 s past the end, less a millisecond');
    x.advance(END + HOLD);
    cutIn(x, ['hall'], false);
  });

  it('a page whose first frame failed before the end, and never comes: the same hold, then the cut (N1 had no limit)', () => {
    const x = setup();
    x.say('audio', true);
    x.say('hall', false);
    expect(x.engine.current.videoCue?.error, 'the failure is said').toBeTruthy();
    x.advance(END + HOLD - 1);
    holding(x, 'failed, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    cutIn(x, ['hall'], true);
  });

  it('a page whose first frame failed after the end: the hold still counts from the end', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 500);
    holding(x, 'half a second past the end');
    x.say('hall', false);
    x.advance(END + HOLD - 1);
    holding(x, 'failed after the end, 2 s past it less a millisecond');
    x.advance(END + HOLD);
    cutIn(x, ['hall'], true);
  });

  it('no page answers at all: the same hold, then the cut', () => {
    const x = setup();
    x.advance(END + HOLD - 1);
    holding(x, 'no page answered');
    x.advance(END + HOLD);
    cutIn(x, ['hall', 'audio'], false);
  });

  it('a ready said inside the hold still crossfades, at once, and nothing is told', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 1500);
    holding(x, '1.5 s past the end');
    x.say('hall', true);
    x.advance(END + 1500);
    expect(x.engine.current.videoCrossfade, 'the crossfade goes at once').toMatchObject({
      at: END + 1500 + 120,
      durationMs: 2000,
    });
    expect(x.live()).toBe('b');
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades(), 'one crossfade').toHaveLength(1);
    expect(x.shown(), 'a, then b').toEqual(['first', 'second']);
    expect(x.cuts, 'nothing told').toEqual([]);
  });

  it('a failed page that comes back inside the hold (N1’s retry): the crossfade goes, nothing told', () => {
    const x = setup();
    x.say('audio', true);
    x.say('hall', false);
    x.advance(END + 1000);
    holding(x, 'failed, 1 s past the end');
    x.say('hall', true);
    expect(x.engine.current.videoCue?.error, 'over once every page said ready').toBeUndefined();
    x.advance(END + 1000);
    expect(x.engine.current.videoCrossfade).toMatchObject({ at: END + 1000 + 120, durationMs: 2000 });
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades()).toHaveLength(1);
    expect(x.cuts).toEqual([]);
  });

  it('a page gone inside the hold, the pages left ready: it crossfades on them, nothing told', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 1000);
    holding(x, '1 s past the end');
    x.setPages(['audio']);
    x.engine.videoCuePageJoined('');
    x.advance(END + 1000);
    expect(x.engine.current.videoCrossfade).toMatchObject({ at: END + 1000 + 120, durationMs: 2000 });
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades()).toHaveLength(1);
    expect(x.cuts).toEqual([]);
  });

  it('a page gone without Main working the cue’s pages out again: at the hold’s end the pages left still crossfade', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 1000);
    x.setPages(['audio']);
    x.advance(END + HOLD - 1);
    holding(x, 'the cue still lists the gone page');
    x.advance(END + HOLD);
    expect(x.engine.current.videoCrossfade, 'the pages there now are all ready: a crossfade').toMatchObject({
      at: END + HOLD + 120,
      durationMs: 2000,
    });
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades()).toHaveLength(1);
    expect(x.cuts).toEqual([]);
  });

  it('the crossfade turned off after the end still cuts at once, with nothing told (as before K24c)', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 500);
    holding(x, 'half a second past the end');
    x.fadeMs.v = 0;
    x.engine.refreshEnds();
    x.advance(END + 500);
    expect(x.live(), 'b at once').toBe('b');
    const bg = x.engine.current.layers.background;
    expect(bg?.kind === 'media' ? bg.startedAt : null).toBe(END + 500);
    x.advance(60_000);
    expect(x.fades()).toEqual([]);
    expect(x.cuts).toEqual([]);
  });

  // Pressed again by another helper, or twice by one (alpha.31), it is cancelled still.
  it.each([1, 2])(
    'Cancel on the crossfade’s cue, %i time(s): the end does nothing by itself, as before (the operator’s own choice)',
    (times) => {
      const x = setup();
      x.say('audio', true);
      x.advance(END - 3000);
      for (let i = 0; i < times; i++) expect(x.engine.dispatch({ type: 'cancelVideoCue' }).ok).toBe(true);
      // Another change in the show looks for the next video's cue again.
      x.engine.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Placeholder message' } });
      expect(x.engine.current.videoCue).toBeNull();
      x.advance(60_000);
      expect(x.live()).toBe('a');
      expect(x.cuts).toEqual([]);
      expect(x.engine.dispatch({ type: 'next' }).ok, 'Next goes on').toBe(true);
      expect(x.live()).toBe('b');
    },
  );

  it('a ready at 1,999 ms past the end still crossfades, at once, and nothing is told', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + HOLD - 1);
    holding(x, '1,999 ms past the end');
    x.say('hall', true);
    x.advance(END + HOLD - 1);
    expect(x.engine.current.videoCrossfade, 'the crossfade goes at once').toMatchObject({
      at: END + HOLD - 1 + 120,
      durationMs: 2000,
    });
    expect(x.live()).toBe('b');
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades(), 'one crossfade').toHaveLength(1);
    expect(x.shown(), 'a, then b').toEqual(['first', 'second']);
    expect(x.cuts, 'nothing told').toEqual([]);
    expect(x.black(), 'never black').toEqual([]);
  });

  it('Cancel inside the hold: the end then does nothing by itself, for good, and nothing is told (as before K24c)', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 1000);
    holding(x, '1 s past the end');
    expect(x.engine.dispatch({ type: 'cancelVideoCue' }).ok).toBe(true);
    x.advance(60_000);
    expect(x.live(), 'the hall holds a for good').toBe('a');
    expect(x.background()).toBe('first');
    expect(x.cuts, 'nothing told').toEqual([]);
    expect(x.black(), 'never black').toEqual([]);
    expect(x.engine.dispatch({ type: 'next' }).ok, 'Next goes on').toBe(true);
    expect(x.live()).toBe('b');
  });

  it('quitting while it holds: dispose() ends the hold, so nothing moves and nothing is told after (the library closes at quit)', () => {
    const x = setup();
    x.say('audio', true);
    x.advance(END + 500);
    holding(x, 'half a second past the end');
    const sent = x.seen.length;
    x.engine.dispose();
    x.advance(60_000);
    expect(x.seen.length, 'nothing applied after dispose()').toBe(sent);
    expect(x.live(), 'still a').toBe('a');
    expect(x.cuts, 'nothing told').toEqual([]);
  });

  it('many changes while it holds (pages answering, taking a ready back, listed again): told exactly once, at the cut', () => {
    const x = setup();
    const id = x.engine.current.videoCue?.id ?? '';
    x.say('audio', true);
    x.advance(END + 200);
    x.say('hall', false);
    x.advance(END + 600);
    x.engine.withdrawVideoCue(id, 'audio');
    x.advance(END + 900);
    x.say('audio', true);
    x.advance(END + 1300);
    x.engine.videoCuePageJoined('hall');
    x.advance(END + 1700);
    x.say('hall', false);
    x.advance(END + HOLD - 1);
    holding(x, 'after many changes, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    expect(x.cuts, 'told once, at the cut').toHaveLength(1);
    x.engine.refreshEnds();
    x.advance(END + HOLD + 500);
    cutIn(x, ['hall'], true);
  });
});

/*
 * bh-soak's M-1 (the lead's ruling, 17 Dec: bh-outputs' grace-then-go folded into K24c). A sound page, the audio window's
 * or the stream's, says ready only on its first frame and has no start watch: one whose element never has its first data
 * says nothing, ever. A picture page waits for its trimmed frame until its start watch says no, up to 30 s from the cue's
 * prepare (here 40,000). Either way the hall goes on 2 s past the end, told once, never black, and what the page says
 * after that does not touch b. Pages as Main names them (cue-participants.ts): picture:<id>, sound:<id>.
 */
describe('a sound page with no start watch, or a slow picture page, holds the hall no longer (M-1, K24c)', () => {
  it('(A) the sound page never answers: b cuts in 2 s past the end; its ready after makes no second crossfade', () => {
    const x = setup(2000, ['picture:1', 'sound:2']);
    x.say('picture:1', true);
    x.advance(END + HOLD - 1);
    holding(x, 'the sound page silent, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    expect(x.live(), 'b at the bound').toBe('b');
    x.advance(END + HOLD + 500);
    expect(x.say('sound:2', true), 'a ready for a cue gone changes nothing').toMatchObject({
      changed: false,
    });
    cutIn(x, ['sound:2'], false);
  });

  it('(A) the stream’s sound page never answers, while streaming: the same', () => {
    const x = setup(2000, ['picture:1', 'picture:4', 'sound:2', 'sound:5']);
    x.say('picture:1', true);
    x.say('picture:4', true);
    x.say('sound:2', true);
    x.advance(END + HOLD - 1);
    holding(x, 'the stream’s sound page silent, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    x.advance(END + HOLD + 500);
    expect(x.say('sound:5', true)).toMatchObject({ changed: false });
    cutIn(x, ['sound:5'], false);
  });

  it('(A, control) every page ready in time: the crossfade at 15,500 exactly, as before', () => {
    const x = setup(2000, ['picture:1', 'sound:2']);
    x.say('picture:1', true);
    x.say('sound:2', true);
    x.advance(15_500);
    expect(x.engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
    x.advance(60_000);
    expect(x.live()).toBe('b');
    expect(x.fades(), 'one crossfade').toHaveLength(1);
    expect(x.cuts, 'nothing told').toEqual([]);
    expect(x.black(), 'never black').toEqual([]);
  });

  it('(B) a picture page silent until its 30 s “no”, after the cut: b cuts in 2 s past the end and stays on every screen', () => {
    const x = setup(2000, ['picture:1', 'picture:3', 'sound:2']);
    x.say('picture:1', true);
    x.say('sound:2', true);
    x.advance(END + HOLD - 1);
    holding(x, 'one picture page silent, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    expect(x.live(), 'b at the bound').toBe('b');
    expect(x.cuts, 'told at the cut').toHaveLength(1);
    x.advance(40_000);
    expect(x.say('picture:3', false), 'no failure path for a cue gone (no N1)').toMatchObject({
      changed: false,
    });
    expect(x.engine.current.videoCue, 'nothing to fail').toBeFalsy();
    cutIn(x, ['picture:3'], false);
  });

  it('(B, control) the same page saying no before the bound: N1’s failure is said, the hold, then the cut', () => {
    const x = setup(2000, ['picture:1', 'picture:3', 'sound:2']);
    x.say('picture:1', true);
    x.say('sound:2', true);
    x.advance(END + 1000);
    x.say('picture:3', false);
    expect(x.engine.current.videoCue?.error, 'the failure is said').toBeTruthy();
    x.advance(END + HOLD - 1);
    holding(x, 'failed inside the hold, 2 s past the end less a millisecond');
    x.advance(END + HOLD);
    cutIn(x, ['picture:3'], true);
  });
});

it.each(['late', 'dispose', 'cancel', 'repeat', 'frame'] as const)(
  'keeps the end plus 2 s outer bound while Go re-primes (%s)',
  (mode) => {
    const s = setup();
    const cue = s.engine.current.videoCue;
    if (!cue) throw new Error('No automatic cue');
    s.say('hall', true);
    s.advance(18_500);
    s.say('audio', true);
    s.engine.withdrawVideoCue(cue.id, 'audio');
    s.advance(18_500);
    if (mode === 'dispose') s.engine.dispose();
    if (mode === 'cancel') s.engine.dispatch({ type: 'cancelVideoCue' });
    if (mode === 'repeat') {
      s.engine.dispatch({ type: 'goVideoCue', cueId: cue.id });
      s.engine.dispatch({ type: 'goVideoCue', cueId: cue.id });
    }
    s.advance(19_499);
    expect(s.fades()).toEqual([]);
    if (mode === 'frame') s.say('audio', true);
    s.advance(19_500);
    if (mode === 'dispose' || mode === 'cancel') {
      expect(s.cuts).toHaveLength(0);
    } else if (mode === 'frame') {
      expect(s.fades()).toHaveLength(1);
      expect(s.cuts).toHaveLength(0);
    } else {
      expect(s.fades()).toEqual([]);
      expect(s.cuts).toHaveLength(1);
      expect(s.background()).toBe('second');
      expect(s.cuts[0]?.waiting).toContain('audio');
      expect(s.shown()).toEqual(['first', 'second']);
    }
    const before = { cuts: s.cuts.length, fades: s.fades(), shown: s.shown() };
    s.advance(22_000);
    s.say('audio', true);
    expect({ cuts: s.cuts.length, fades: s.fades(), shown: s.shown() }).toEqual(before);
  },
);

it('ignores a priming page that left before the outer crossfade deadline without a membership refresh (GO3)', () => {
  const s = setup();
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No automatic cue');
  s.say('hall', true);
  s.advance(18_500);
  s.say('audio', true);
  s.engine.withdrawVideoCue(cue.id, 'audio');
  s.advance(18_500);
  s.advance(19_000);
  s.setPages(['hall']);
  s.advance(19_500);
  expect(s.cuts).toEqual([]);
  expect(s.fades()).toHaveLength(1);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 19_620, durationMs: 2000 });
});

it('keeps the actual end deadline when the outgoing callback arrives late (GO4)', () => {
  const s = setup();
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  s.say('hall', true);
  s.advance(17_499);
  s.clockOnly(18_500);
  s.advance(18_500);
  s.say('audio', true);
  s.engine.withdrawVideoCue(cue.id, 'audio');
  s.advance(18_500);
  s.advance(19_499);
  holding(s, 'one millisecond before actual deadline');
  s.advance(19_500);
  expect(s.live()).toBe('b');
  expect(s.fades()).toEqual([]);
  expect(s.cuts).toHaveLength(1);
});

it.each([false, true])(
  'does not rearm disposed automatic cue on late failure, then success=%s (GO5)',
  (success) => {
    const s = setup();
    const cue = s.engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    s.say('hall', true);
    s.advance(18_500);
    s.say('audio', true);
    s.engine.withdrawVideoCue(cue.id, 'audio');
    s.advance(18_500);
    s.engine.dispose();
    const count = s.seen.length;
    s.clockOnly(18_501);
    s.say('audio', false);
    if (success) {
      s.clockOnly(18_502);
      s.say('audio', true);
    }
    expect(s.seen).toHaveLength(count);
    expect(s.activeJobs()).toEqual([]);
    s.advance(60_000);
    expect(s.fades()).toEqual([]);
    expect(s.cuts).toEqual([]);
  },
);

it('a frame arriving after the outer deadline cannot overtake the delayed cut callback (GO4)', () => {
  const s = setup();
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  s.say('hall', true);
  s.advance(18_500);
  s.say('audio', true);
  s.engine.withdrawVideoCue(cue.id, 'audio');
  s.advance(18_500);
  s.clockOnly(19_501);
  s.say('audio', true);
  s.advance(19_501);
  expect(s.fades()).toEqual([]);
  expect(s.cuts).toHaveLength(1);
});

it('does not let a late first ready overtake the first overdue end callback (GO4)', () => {
  const s = setup();
  s.say('hall', true);
  s.advance(17_499);
  s.clockOnly(19_501);
  s.say('audio', true);
  s.advance(19_501);
  expect(s.fades()).toEqual([]);
  expect(s.cuts).toHaveLength(1);
});

it.each([true, false])(
  'decides exact outer-bound readiness in delivered event order, frame first=%s',
  (frameFirst) => {
    const s = setup();
    const cue = s.engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    s.say('hall', true);
    s.advance(18_500);
    s.say('audio', true);
    s.engine.withdrawVideoCue(cue.id, 'audio');
    s.advance(18_500);
    s.advance(19_499);
    holding(s, 'before equality boundary');
    if (frameFirst) {
      s.clockOnly(19_500);
      s.say('audio', true);
      s.advance(19_500);
      expect(s.fades()).toHaveLength(1);
      expect(s.engine.current.videoCrossfade).toMatchObject({ at: 19_620 });
      expect(s.cuts).toEqual([]);
    } else {
      s.advance(19_500);
      s.say('audio', true);
      s.say('audio', false);
      expect(s.fades()).toEqual([]);
      expect(s.cuts).toHaveLength(1);
    }
    s.advance(22_000);
    s.say('audio', true);
    s.say('audio', false);
    expect(s.cuts).toHaveLength(frameFirst ? 0 : 1);
    expect(s.fades()).toHaveLength(frameFirst ? 1 : 0);
  },
);

it('ignores a late page reload after disposing an automatic cue', () => {
  const s = setup();
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  s.say('hall', true);
  s.advance(18_500);
  s.say('audio', true);
  s.engine.withdrawVideoCue(cue.id, 'audio');
  s.advance(18_500);
  s.engine.dispose();
  const count = s.seen.length;
  s.clockOnly(18_501);
  s.engine.videoCuePageJoined('audio');
  expect(s.seen).toHaveLength(count);
  expect(s.activeJobs()).toEqual([]);
  s.advance(60_000);
  expect(s.shown()).toEqual(['first']);
  expect(s.cuts).toEqual([]);
});
