import { expect, it } from 'vitest';
import { CueAcks, cuePagesChanged, pageCueWord } from './cue-participants';
import { ShowEngine } from '../show/show-engine';
import { makeSource, RecordingTransport } from '../show/testing';

/*
 * F1 x U4 (sc-rvmaxk-2's merge rule, the lead's ruling): F1 keeps each page's last ready on a cue (CueAcks) and says it
 * again for a page listed again without loading again (a Stopped screen back, a sound player tried again). U4 lets a
 * page take back a ready it said before it drew the cue (the stream's page, warm before Go). A ready taken back must be
 * forgotten there too: kept, it was said again at the next change of pages, and a Go cut that page in late after all.
 */

function setup() {
  let pages = ['hall', 'stream'];
  const engine = new ShowEngine(
    makeSource(),
    new RecordingTransport(),
    () => 10_000,
    { items: () => [], crossfadeMs: () => 0 },
    {
      mediaKind: () => 'video',
      mediaLength: () => 10_000,
      mediaMarkers: () => ({ startMs: 0, endMs: 10_000, markers: [] }),
      videoCueParticipants: () => pages,
    },
  );
  const acks = new CueAcks();
  const list = (now: string[]) => {
    pages = now;
    cuePagesChanged(engine, acks);
  };
  return { engine, acks, list };
}

it('a ready taken back is not said again when its page is listed again (F1 x U4)', () => {
  const { engine, acks, list } = setup();
  engine.dispatch({ type: 'cueVideo', mediaId: 'clip' });
  const cue = engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  pageCueWord(engine, acks, cue.id, 'hall', true);
  pageCueWord(engine, acks, cue.id, 'stream', true);
  pageCueWord(engine, acks, cue.id, 'stream', 'withdrawn');
  expect(engine.current.videoCue?.ready, 'still counted ready, re-priming (alpha.30)').toEqual([
    'hall',
    'stream',
  ]);
  // The stream's page left out a moment (its renderer gone, say), then listed again, not loaded again.
  list(['hall']);
  list(['hall', 'stream']);
  expect(engine.current.videoCue?.ready, 'the ready it took back stays taken back').toEqual(['hall']);
  expect(engine.current.videoCue?.error).toBeUndefined();
  expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok, 'Go waits for its own first frame').toBe(
    false,
  );
  pageCueWord(engine, acks, cue.id, 'stream', true);
  expect(engine.dispatch({ type: 'goVideoCue', cueId: cue.id }).ok).toBe(true);
});

it('a ready kept is still said again for a page listed again (F1, as before)', () => {
  const { engine, acks, list } = setup();
  engine.dispatch({ type: 'cueVideo', mediaId: 'clip' });
  const cue = engine.current.videoCue;
  if (!cue) throw new Error('No cue');
  pageCueWord(engine, acks, cue.id, 'hall', true);
  pageCueWord(engine, acks, cue.id, 'stream', true);
  list(['hall']);
  list(['hall', 'stream']);
  expect(engine.current.videoCue?.ready).toEqual(['hall', 'stream']);
});
