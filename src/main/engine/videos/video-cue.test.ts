import { describe, expect, it } from 'vitest';
import {
  goOnStreamFrame,
  VIDEO_GO_LEAD_MS,
  videoCueReady,
  videoFadeProgress,
  type VideoCrossfade,
} from '../../../shared/video-and-sound/video-cue';
import { ShowEngine } from '../show/show-engine';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { makeSource, RecordingTransport } from '../show/testing';
import { EngineMirror } from '../../../shared/engine/mirror';
import { savedFrom } from '../../recovery/live-state';

function setup() {
  let now = 10_000;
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
  const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => now, lists, {
    schedule: () => () => undefined,
    mediaLength: () => 10_000,
    mediaKind: (id) => (id === 'missing' ? null : 'video'),
    mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
    videoCueParticipants: () => ['hall', 'live', 'audio', 'stream'],
  });
  return {
    engine,
    lists,
    at: (t: number) => {
      now = t;
    },
  };
}

function prepare(engine: ShowEngine) {
  engine.dispatch({ type: 'cueVideo', mediaId: 'second', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = engine.current.videoCue;
  expect(cue, 'Cue must publish a paused showing without replacing the live scene').toBeTruthy();
  if (!cue) throw new Error('No cued showing');
  return cue;
}

function ready(engine: ShowEngine, id: string) {
  for (const page of ['hall', 'live', 'audio', 'stream']) engine.reportVideoCue(id, page, true);
}

describe('S5 video cue in the show engine', () => {
  it('loads the first trimmed frame privately and keeps the live picture and sound', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
    const live = engine.current.layers;
    const cue = prepare(engine);
    expect(engine.current.layers).toBe(live);
    expect(cue.background.seek).toEqual({ at: 10_000, toMs: 500, paused: true });
    expect(cue.background.clip).toEqual({ startMs: 500, endMs: 8000 });
    expect(videoCueReady(cue)).toBe(false);
  });

  it('refuses Go until every required page has that showing, ignoring foreign and stale reports', () => {
    const { engine } = setup();
    const cue = prepare(engine);
    engine.reportVideoCue('old', 'hall', true);
    engine.reportVideoCue(cue.id, 'unknown', true);
    expect(engine.current.videoCue?.ready).toEqual([]);
    expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(false);
    ready(engine, cue.id);
    const prepared = engine.current.videoCue;
    if (!prepared) throw new Error('No cue after readiness');
    expect(videoCueReady(prepared)).toBe(true);
  });

  it('Go reuses the prepared showing with one future engine moment', () => {
    const { engine, at } = setup();
    const cue = prepare(engine);
    ready(engine, cue.id);
    at(12_000);
    expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
    const bg = engine.current.layers.background;
    expect(bg?.kind).toBe('media');
    if (bg?.kind !== 'media') throw new Error('No video');
    expect(bg.startedAt).toBe(cue.background.startedAt);
    expect(bg.seek).toEqual({ at: 12_000 + VIDEO_GO_LEAD_MS, toMs: 500 });
    expect(engine.current.videoCue).toBeNull();
    expect(engine.current.live.playlist).toEqual({ playlistId: 'pl', itemId: 'b' });
  });

  it("Go is placed the margin before one of the stream's frames when the stream's page has told its grid", () => {
    const grid = { at: 11_990.5, periodMs: 1000 / 30 };
    let now = 10_000;
    const engine = new ShowEngine(
      makeSource(),
      new RecordingTransport(),
      () => now,
      new MemoryPlaylistSource(),
      {
        schedule: () => () => undefined,
        mediaLength: () => 10_000,
        mediaKind: () => 'video',
        mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
        videoCueParticipants: () => ['hall', 'live', 'audio', 'stream'],
        videoGoFrames: () => grid,
      },
    );
    engine.dispatch({ type: 'cueVideo', mediaId: 'second' });
    const cue = engine.current.videoCue;
    if (!cue) throw new Error('No cue');
    ready(engine, cue.id);
    now = 12_000;
    expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
    const bg = engine.current.layers.background;
    if (bg?.kind !== 'media' || !bg.seek) throw new Error('No video');
    expect(bg.seek.at).toBe(goOnStreamFrame(12_000 + VIDEO_GO_LEAD_MS, grid));
    expect(bg.seek.at).not.toBe(12_000 + VIDEO_GO_LEAD_MS);
    expect(engine.current.videoStart?.at).toBe(bg.seek.at);
  });

  it('Cancel, Clear and a cover invalidate a future Go without changing what was cued into live', () => {
    for (const type of ['cancelVideoCue', 'clearAll', 'toggleBlackout'] as const) {
      const { engine } = setup();
      const cue = prepare(engine);
      ready(engine, cue.id);
      engine.dispatch({ type });
      expect(engine.current.videoCue).toBeNull();
      expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(false);
    }
  });

  // Until alpha.31 any clear dropped it: F6 for a message, and Go found no video.
  it('Clear background drops a cued video; Clear slide, audio, messages, a lower third or the box keeps it for Go', () => {
    for (const layer of ['background', 'slide', 'audio', 'messages', 'lowerThird', 'pip'] as const) {
      const { engine } = setup();
      const cue = prepare(engine);
      ready(engine, cue.id);
      engine.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Placeholder words' } });
      engine.dispatch({ type: 'clearLayer', layer });
      const kept = layer !== 'background';
      expect(engine.current.videoCue?.id, layer).toBe(kept ? cue.id : undefined);
      expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok, layer).toBe(kept);
    }
  });

  it('a failed cue stays unavailable while the live showing carries on', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'a' });
    const before = engine.current.layers;
    const cue = prepare(engine);
    engine.reportVideoCue(cue.id, 'hall', false);
    expect(engine.current.videoCue?.error).toBeTruthy();
    expect(engine.current.layers).toBe(before);
    ready(engine, cue.id);
    expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(false);
  });

  it('refuses a missing video rather than making an empty ready cue', () => {
    const { engine } = setup();
    expect(engine.dispatch({ type: 'cueVideo', mediaId: 'missing' }).ok).toBe(false);
  });
});

describe('S5 engine-clock crossfade curve', () => {
  const fade: VideoCrossfade = {
    id: 'pair',
    from: { kind: 'media', mediaId: 'first', media: 'video', startedAt: 0, fit: 'fit', loop: false },
    at: 10_000,
    durationMs: 2000,
  };
  it('has complementary gains, exact endpoints and no discontinuity through its length', () => {
    expect([-1, 0, 250, 1000, 1750, 2000, 3000].map((t) => videoFadeProgress(fade, 10_000 + t))).toEqual([
      0, 0, 0.125, 0.5, 0.875, 1, 1,
    ]);
  });
  it('holds the same picture and sound curve while paused', () => {
    expect(videoFadeProgress({ ...fade, pausedAt: 10_500 }, 99_000)).toBe(0.25);
  });
});

it('repeated decoder readiness does not broadcast another revision or create a readiness feedback loop', () => {
  const { engine } = setup();
  const cue = prepare(engine);
  expect(engine.reportVideoCue(cue.id, 'hall', true)).toMatchObject({ ok: true, changed: true });
  const revision = engine.rev;
  expect(engine.reportVideoCue(cue.id, 'hall', true)).toMatchObject({ ok: true, changed: false });
  expect(engine.rev).toBe(revision);
  engine.reportVideoCue(cue.id, 'audio', false);
  const failedRevision = engine.rev;
  expect(engine.reportVideoCue(cue.id, 'audio', false)).toMatchObject({ ok: true, changed: false });
  expect(engine.rev).toBe(failedRevision);
});

describe('Go followed by the same playback settings before its start moment (a25 item 52)', () => {
  it.each([false, true])(
    'keeps the cue in commands, wire and saved snapshots, then readies the next cue (video before: %s)',
    (videoBefore) => {
      let now = 10_000;
      const waiting: { at: number; run: () => void; cancelled: boolean }[] = [];
      const transport = new RecordingTransport();
      const engine = new ShowEngine(makeSource(), transport, () => now, new MemoryPlaylistSource(), {
        mediaKind: () => 'video',
        mediaLength: () => 10_000,
        mediaMarkers: () => ({ startMs: 500, endMs: 8000, markers: [] }),
        videoCueParticipants: () => ['hall', 'live', 'audio', 'stream'],
        sourceMediaId: (id) => (id === 'prepared-second' ? 'second' : id),
        schedule: (ms, run) => {
          const task = { at: now + ms, run, cancelled: false };
          waiting.push(task);
          return () => {
            task.cancelled = true;
          };
        },
      });
      if (videoBefore)
        expect(
          engine.dispatch({
            type: 'setBackground',
            background: {
              kind: 'media',
              mediaId: 'first',
              media: 'video',
              fit: 'fit',
              loop: true,
            },
          }),
        ).toMatchObject({ ok: true, changed: true });
      expect(engine.dispatch({ type: 'cueVideo', mediaId: 'prepared-second' })).toMatchObject({
        ok: true,
        changed: true,
      });
      const cue = engine.current.videoCue;
      if (!cue) throw new Error('No cue');
      ready(engine, cue.id);
      const copies = ['phone', 'stream'].map(() => new EngineMirror());
      for (const copy of copies) expect(copy.apply(engine.snapshot())).toBe('applied');
      const messagesAt = transport.messages.length;
      expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id })).toMatchObject({
        ok: true,
        changed: true,
      });
      const started = engine.current.layers.background;
      if (started?.kind !== 'media' || !started.seek) throw new Error('No started video');
      expect(started.seek.at).toBeGreaterThan(now);
      const start = engine.current.videoStart;
      const crossfade = engine.current.videoCrossfade;
      // A logical source id may resolve to the same immutable prepared file. It still carries on.
      expect(
        engine.dispatch({
          type: 'setBackground',
          background: {
            kind: 'media',
            mediaId: 'second',
            media: 'video',
            fit: 'fill',
            loop: true,
          },
        }),
      ).toMatchObject({ ok: true, changed: true, rev: engine.rev });
      const expected = { ...started, fit: 'fill', loop: true, sourceItemId: null };
      expect(engine.current.layers.background).toEqual(expected);
      expect(engine.current.videoStart).toEqual(start);
      expect(engine.current.videoCrossfade).toEqual(crossfade);
      const snapshot = JSON.parse(JSON.stringify(engine.snapshot())) as ReturnType<ShowEngine['snapshot']>;
      expect(snapshot.state.layers.background).toEqual(expected);
      expect(snapshot.state.videoStart?.id).toBe(cue.id);
      // The supported save contract holds a future Go paused for recovery, rather than starting it early.
      const saved = JSON.parse(
        JSON.stringify(savedFrom(snapshot.state, 'placeholder-run', new Date(now))),
      ) as ReturnType<typeof savedFrom>;
      expect(saved.background).toEqual({ ...expected, seek: { ...started.seek, paused: true } });
      for (const copy of copies) {
        for (const message of transport.messages.slice(messagesAt))
          expect(copy.apply(message)).toBe('applied');
        expect(copy.state).toEqual(snapshot.state);
      }
      now = started.seek.at;
      for (const task of waiting.filter((t) => !t.cancelled && t.at <= now)) task.run();
      expect(engine.current.videoStart).toBeNull();
      expect(engine.current.videoCrossfade).toBeNull();
      expect(engine.dispatch({ type: 'cueVideo', mediaId: 'first' })).toMatchObject({
        ok: true,
        changed: true,
      });
      const next = engine.current.videoCue;
      if (!next) throw new Error('No next cue');
      expect(next.id).not.toBe(cue.id);
      engine.reportVideoCue(cue.id, 'hall', true);
      const unready = engine.current.videoCue;
      if (!unready) throw new Error('Next cue was lost');
      expect(videoCueReady(unready)).toBe(false);
      ready(engine, next.id);
      const nextReady = engine.current.videoCue;
      if (!nextReady) throw new Error('Next cue was lost after readiness');
      expect(videoCueReady(nextReady)).toBe(true);
      expect(engine.dispatch({ type: 'goVideoCue', cueId: next.id })).toMatchObject({
        ok: true,
        changed: true,
      });
      expect(engine.current.layers.background).toMatchObject({ mediaId: 'first', cueId: next.id });
    },
  );

  it('does not give a different playback or a finished-video restart the previous cue identity', () => {
    const { engine, at } = setup();
    const cue = prepare(engine);
    ready(engine, cue.id);
    expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
    at(30_000);
    expect(engine.dispatch({ type: 'playItem', playlistId: 'pl', itemId: 'b' }).ok).toBe(true);
    expect(engine.current.layers.background).toMatchObject({ mediaId: 'second', startedAt: 30_000 });
    expect(engine.current.layers.background).not.toHaveProperty('cueId');
    expect(
      engine.dispatch({
        type: 'setBackground',
        background: {
          kind: 'media',
          mediaId: 'first',
          media: 'video',
          fit: 'fill',
          loop: true,
        },
      }).ok,
    ).toBe(true);
    expect(engine.current.layers.background).not.toHaveProperty('cueId');
    expect(engine.current.videoStart).toBeNull();
  });
});
