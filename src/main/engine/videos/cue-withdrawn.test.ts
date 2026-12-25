import { expect, it } from 'vitest';
import { videoCueReady } from '../../../shared/video-and-sound/video-cue';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { GO_WAITS_FOR_PRIMING_MS, GO_WENT_PRIMING, ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport } from '../show/testing';

/*
 * U4 (review-2's window on 332cf1fc74, alpha.29): the stream's page says a cue ready at once while it draws its GPU
 * warm-up in place of the show (audm). Warm before Go, its BackgroundMedia then primes the cue's real first frame, but the
 * early ready was still counted, so a Go cut the stream in late by that priming time. The page now takes its early ready
 * back once it draws the cue (render/video/start/warming-cue.ts streamCueWord): no failure, and Go waits for its own first frame, a
 * playlist's crossfade included.
 *
 * Alpha.30 (the lead, 17 Dec; O43 in alpha.29): in alpha.29 that page was not ready any more, so the operator's Go was
 * refused ("still preparing") while it primed, and the stream's take-back was left out. Now it stays counted ready (the
 * cue ready, Go never refused for it) and a Go pressed meanwhile is held for its first frame, up to
 * GO_WAITS_FOR_PRIMING_MS, then goes all the same with a notice (GO_WENT_PRIMING).
 */

function setup() {
  let now = 10_000;
  let pages = ['hall', 'stream'];
  const told: string[] = [];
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
    { items: (id) => lists.items(id), crossfadeMs: () => 2000 },
    {
      mediaKind: () => 'video',
      mediaLength: () => 10_000,
      mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
      videoCueParticipants: () => pages,
      crossfadeCut: ({ text }) => told.push(text),
      tellOperator: (text) => {
        told.push(text);
      },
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
  const list = (now: string[]) => {
    pages = now;
    engine.videoCuePageJoined('');
  };
  return {
    engine,
    advance,
    told,
    list,
    now: () => now,
    stallUntil: (to: number) => {
      now = to;
    },
  };
}

/** A manual cue of the second video, said ready by both pages, then taken back by the stream's (its warm-up over). */
function repriming(s: ReturnType<typeof setup>) {
  s.engine.dispatch({ type: 'cueVideo', mediaId: 'second', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  s.engine.reportVideoCue(cue.id, 'hall', true);
  s.engine.reportVideoCue(cue.id, 'stream', true);
  s.engine.withdrawVideoCue(cue.id, 'stream');
  return cue.id;
}

const gone = (engine: ShowEngine) =>
  engine.current.layers.background?.kind === 'media' &&
  engine.current.layers.background.mediaId === 'second' &&
  engine.current.videoCue === null;

it('a manual cue’s early ready taken back: still ready, no failure; a Go pressed then is held, never refused, and goes on the page’s own first frame (U4, alpha.30)', () => {
  const s = setup();
  const { engine } = s;
  engine.dispatch({ type: 'cueVideo', mediaId: 'second', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  engine.reportVideoCue(cue.id, 'hall', true);
  engine.reportVideoCue(cue.id, 'stream', true);
  const both = engine.current.videoCue;
  if (!both) throw new Error('No cue');
  expect(videoCueReady(both), 'ready on the early word').toBe(true);
  engine.withdrawVideoCue(cue.id, 'stream');
  expect(engine.current.videoCue, 'the cue as it was: still ready, re-priming is Main’s own').toBe(both);
  expect(engine.current.videoCue?.error, 'no failure').toBeUndefined();
  expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }), 'never refused for it').toMatchObject({
    ok: true,
  });
  expect(engine.current.videoCue, 'held for its first frame').toBe(both);
  expect(engine.current.videoStart, 'no Go yet').toBeFalsy();
  s.advance(s.now() + 300);
  expect(engine.current.videoCue, 'still held').toBe(both);
  engine.reportVideoCue(cue.id, 'stream', true);
  expect(gone(engine), 'it goes on that first frame').toBe(true);
  expect(engine.current.videoStart?.at, 'every page from the one moment, after that frame').toBeGreaterThan(
    10_300,
  );
  expect(s.told, 'in time: no notice').toEqual([]);
});

it('a held Go whose page is still priming at the bound goes all the same, the operator told (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.advance(10_000 + GO_WAITS_FOR_PRIMING_MS - 1);
  expect(gone(s.engine), 'held until the bound').toBe(false);
  s.advance(10_000 + GO_WAITS_FOR_PRIMING_MS);
  expect(gone(s.engine), 'gone at the bound, as in alpha.28').toBe(true);
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('a second press while held changes nothing; Cancel drops the held Go (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.advance(10_500);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId: id })).toMatchObject({ ok: true });
  expect(gone(s.engine), 'a second press: still held').toBe(false);
  s.engine.dispatch({ type: 'cancelVideoCue' });
  s.advance(20_000);
  expect(s.engine.current.layers.background, 'never gone after Cancel').toBeNull();
  expect(s.engine.current.videoCue).toBeNull();
  expect(s.told).toEqual([]);
});

it('another command while a Go is held lets the Go go first, so the two keep their order (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.engine.dispatch({ type: 'goLive', presentationId: 'p1', slideIndex: 0 });
  expect(gone(s.engine), 'the Go first').toBe(true);
  expect(s.engine.current.layers.slide, 'the slide after it stays up').not.toBeNull();
  expect(s.told, 'it went before the stream was primed').toEqual([GO_WENT_PRIMING]);
  s.advance(20_000);
  expect(s.engine.current.layers.slide, 'nothing held goes later').not.toBeNull();
});

it('the page re-priming fails its first frame while the Go is held: refused then, the operator told why (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.engine.reportVideoCue(id, 'stream', false);
  expect(gone(s.engine)).toBe(false);
  expect(s.told).toEqual(['The cued video could not load its first frame: Cancel and cue it again.']);
  s.advance(20_000);
  expect(gone(s.engine), 'nothing goes at the bound').toBe(false);
});

it('the page re-priming loaded again while the Go is held: waited for within the bound, and the Go goes on its frame (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  // It loaded again (engine:subscribe): still listed, its frame forgotten.
  s.engine.videoCuePageJoined('stream');
  expect(s.engine.current.videoCue?.ready).toEqual(['hall']);
  s.advance(11_000);
  expect(gone(s.engine), 'held for its frame').toBe(false);
  s.engine.reportVideoCue(id, 'stream', true);
  expect(gone(s.engine)).toBe(true);
  expect(s.told).toEqual([]);
});

it('the page re-priming left out while the Go is held (its renderer gone): the Go goes without it, as K1 does (alpha.30)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.list(['hall']);
  expect(gone(s.engine), 'a page that can say nothing is not waited for').toBe(true);
  expect(s.told).toEqual([]);
});

it('a Go pressed with nothing re-priming goes at once, as before (alpha.30)', () => {
  const s = setup();
  s.engine.dispatch({ type: 'cueVideo', mediaId: 'second' });
  const cue = s.engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  s.engine.reportVideoCue(cue.id, 'hall', true);
  s.engine.reportVideoCue(cue.id, 'stream', true);
  s.engine.dispatch({ type: 'goVideoCue', cueId: cue.id });
  expect(gone(s.engine)).toBe(true);
});

it('a playlist crossfade armed on an early ready, taken back before its Go: it waits for the page’s own first frame, then goes at its moment (U4)', () => {
  const { engine, advance } = setup();
  engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const cue = engine.current.videoCue;
  if (!cue?.automatic) throw new Error('No automatic cue');
  engine.reportVideoCue(cue.id, 'hall', true);
  engine.reportVideoCue(cue.id, 'stream', true);
  advance(12_000);
  engine.withdrawVideoCue(cue.id, 'stream');
  advance(14_600);
  expect(engine.current.videoCrossfade, 'not gone on a ready taken back').toBeFalsy();
  expect(engine.current.videoCue?.error).toBeUndefined();
  engine.reportVideoCue(cue.id, 'stream', true);
  advance(14_600);
  expect(engine.current.videoCrossfade).toMatchObject({ at: 15_500, durationMs: 2000 });
});

it('an automatic crossfade never enters private priming: hold the outgoing through its outer bound, then cut once', () => {
  const s = setup();
  s.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const outgoing = s.engine.current.layers.background;
  const cue = s.engine.current.videoCue;
  if (!cue?.automatic) throw new Error('No automatic cue');
  s.engine.reportVideoCue(cue.id, 'hall', true);
  s.engine.reportVideoCue(cue.id, 'stream', true);
  s.advance(12_000);
  s.engine.withdrawVideoCue(cue.id, 'stream');
  // Lead ruling 17 Dec 22:33 supersedes the old 16,500 crossfade expectation:
  // that expectation transitioned into a video whose first frame still did not exist.
  // Inputs and both timing constants stay unchanged; manual Go keeps its separate bound.
  for (const at of [16_499, 16_500, 17_500, 19_499]) {
    s.advance(at);
    expect(s.engine.current.videoCrossfade, `no transition into priming at ${at}`).toBeFalsy();
    expect(s.engine.current.layers.background).toEqual(outgoing);
    expect(s.told).toEqual([]);
  }
  s.advance(19_500);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  // K24c uses the existing step/cut path, not a scheduled crossfade: it starts at the cut decision.
  // The late ready-frame crossfade below separately preserves its 120 ms transport lead.
  expect(s.engine.current.layers.background).toMatchObject({ mediaId: 'second', startedAt: 19_500 });
  const cut = s.engine.current.layers.background;
  expect(
    cut?.kind === 'media' ? cut.seek : undefined,
    'the existing step/cut schedules no seek',
  ).toBeUndefined();
  expect(s.told).toHaveLength(1);
  expect(s.told[0]).toContain('came in with a cut');
  s.advance(25_000);
  expect(s.told).toHaveLength(1);
});

it('an automatic held Go receives its frame at 17,000: decide then and retain the existing 120 ms transport lead', () => {
  const s = setup();
  s.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const cue = s.engine.current.videoCue;
  if (!cue?.automatic) throw new Error('No automatic cue');
  s.engine.reportVideoCue(cue.id, 'hall', true);
  s.engine.reportVideoCue(cue.id, 'stream', true);
  s.advance(12_000);
  s.engine.withdrawVideoCue(cue.id, 'stream');
  s.advance(17_000);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  s.engine.reportVideoCue(cue.id, 'stream', true);
  // Lead ruling 22:38: 17,000 is the decision time; 17,120 is the unchanged transport lead.
  expect(s.now()).toBe(17_000);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 17_120, durationMs: 2000 });
  expect(s.told).toEqual([]);
});

function automaticPrivateWait(s: ReturnType<typeof setup>, at = 17_000) {
  s.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const cue = s.engine.current.videoCue;
  if (!cue?.automatic) throw new Error('No automatic cue');
  s.engine.reportVideoCue(cue.id, 'hall', true);
  s.engine.reportVideoCue(cue.id, 'stream', true);
  s.advance(12_000);
  s.engine.withdrawVideoCue(cue.id, 'stream');
  s.advance(at);
  return cue.id;
}

it('manual promotion before the automatic timer expires preserves its existing earlier bound', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s, 15_000);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(16_500);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 16_620, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('an overdue automatic callback cannot shorten the first manual wait after its absolute deadline', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s, 14_500);
  // Main was busy: its clock advanced, but the automatic 16,500 callback was not delivered yet.
  s.stallUntil(17_000);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(17_000);
  expect(
    s.engine.current.videoCrossfade,
    'the overdue automatic callback is not the manual bound',
  ).toBeFalsy();
  s.advance(18_999);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  s.advance(19_000);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 19_120, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('manual promotion at the automatic deadline gets the same bound before or after callback delivery', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s, 14_500);
  s.stallUntil(16_500);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(16_500);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  s.advance(18_500);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 18_620, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('manual promotion before an undelivered automatic deadline retains that earlier live bound', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s, 14_500);
  s.stallUntil(16_499);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(16_500);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 16_620, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('manual promotion after the automatic wait timer spent still has its own two-second bound', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(18_999);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  s.advance(19_000);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 19_120, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('repeating a promoted manual Go does not extend its two-second bound', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(18_000);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(19_000);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 19_120, durationMs: 2000 });
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('Cancel removes a promoted manual wait and its late first-frame callback', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(18_000);
  expect(s.engine.dispatch({ type: 'cancelVideoCue' }).ok).toBe(true);
  s.engine.reportVideoCue(cueId, 'stream', true);
  s.advance(19_000);
  expect(s.engine.current.videoCrossfade).toBeFalsy();
  expect(s.engine.current.videoCue).toBeNull();
  expect(s.told).toEqual([]);
});

it('a promoted manual Go still goes on an in-time first frame without a priming notice', () => {
  const s = setup();
  const cueId = automaticPrivateWait(s);
  expect(s.engine.dispatch({ type: 'goVideoCue', cueId }).ok).toBe(true);
  s.advance(18_500);
  s.engine.reportVideoCue(cueId, 'stream', true);
  expect(s.engine.current.videoCrossfade).toMatchObject({ at: 18_620, durationMs: 2000 });
  expect(s.told).toEqual([]);
});

it('a page whose first frame never comes: the held Go goes at the bound, once, the video on air until then, the operator told once (alpha.30, the lead’s condition)', () => {
  const s = setup();
  s.engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
  const playing = s.engine.current.layers.background;
  if (playing?.kind !== 'media' || playing.mediaId !== 'first') throw new Error('Nothing on air');
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  for (let t = 10_100; t < 10_000 + GO_WAITS_FOR_PRIMING_MS; t += 100) {
    s.advance(t);
    expect(
      s.engine.current.layers.background,
      `never black meanwhile: the video on air stays (${String(t)})`,
    ).toBe(playing);
  }
  s.advance(10_000 + GO_WAITS_FOR_PRIMING_MS);
  const gone = s.engine.current.layers.background;
  expect(gone?.kind === 'media' && gone.cueId === id, 'gone at the bound').toBe(true);
  expect(s.engine.current.videoCrossfade, 'cut from the video on air, as any Go').toMatchObject({
    from: { mediaId: 'first' },
  });
  // Its frame after all, too late, and time going on: nothing goes again, nothing more is told.
  s.engine.reportVideoCue(id, 'stream', true);
  s.advance(10_000 + GO_WAITS_FOR_PRIMING_MS + 5000);
  expect(s.engine.current.layers.background, 'once').toBe(gone);
  expect(s.told).toEqual([GO_WENT_PRIMING]);
});

it('a Go held when the engine is disposed (Drashti quitting) never goes, and nothing is told (alpha.30, sc-rvmaxk-2)', () => {
  const s = setup();
  const id = repriming(s);
  s.engine.dispatch({ type: 'goVideoCue', cueId: id });
  s.engine.dispose();
  s.advance(10_000 + GO_WAITS_FOR_PRIMING_MS + 5000);
  expect(s.engine.current.layers.background, 'never applied after dispose').toBeNull();
  s.engine.reportVideoCue(id, 'stream', true);
  expect(s.engine.current.layers.background, 'nor on a late frame').toBeNull();
  expect(s.told).toEqual([]);
});

it('a withdrawal for another cue, or from a page not counted ready, changes nothing (U4)', () => {
  const { engine } = setup();
  engine.dispatch({ type: 'cueVideo', mediaId: 'second' });
  const cue = engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  engine.reportVideoCue(cue.id, 'hall', true);
  const before = engine.current.videoCue;
  engine.withdrawVideoCue('another-cue', 'hall');
  engine.withdrawVideoCue(cue.id, 'stream');
  expect(engine.current.videoCue).toBe(before);
});
