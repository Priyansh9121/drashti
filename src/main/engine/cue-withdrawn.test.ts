import { expect, it } from 'vitest';
import { videoCueReady } from '../../shared/video-cue';
import { MemoryPlaylistSource } from './playlist-source';
import { ShowEngine } from './show-engine';
import { makeSource, RecordingTransport } from './testing';

/*
 * U4 (review-2's window on 332cf1fc74, alpha.29): the stream's page says a cue ready at once while it draws its GPU
 * warm-up in place of the show (audm). Warm before Go, its BackgroundMedia then primes the cue's real first frame, but the
 * early ready was still counted, so a Go cut the stream in late by that priming time. The page now takes its early ready
 * back once it draws the cue (render/warming-cue.ts streamCueWord): not ready and no failure, so Go waits for its own
 * first frame, a playlist's crossfade included.
 */

function setup() {
  let now = 10_000;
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
      videoCueParticipants: () => ['hall', 'stream'],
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
  return { engine, advance };
}

it('a manual cue’s early ready taken back: not ready and no failure, Go waits until the page says its own first frame (U4)', () => {
  const { engine } = setup();
  engine.dispatch({ type: 'cueVideo', mediaId: 'second', playlist: { playlistId: 'pl', itemId: 'b' } });
  const cue = engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  engine.reportVideoCue(cue.id, 'hall', true);
  engine.reportVideoCue(cue.id, 'stream', true);
  const both = engine.current.videoCue;
  if (!both) throw new Error('No cue');
  expect(videoCueReady(both), 'ready on the early word').toBe(true);
  engine.withdrawVideoCue(cue.id, 'stream');
  expect(engine.current.videoCue?.ready).toEqual(['hall']);
  expect(engine.current.videoCue?.error, 'no failure').toBeUndefined();
  expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id })).toMatchObject({
    ok: false,
    message: 'The video is still preparing: wait for Cue ready before Go.',
  });
  engine.reportVideoCue(cue.id, 'stream', true);
  expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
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
