import { describe, expect, it } from 'vitest';
import { MemoryPlaylistSource } from '../show/playlist-source';
import { ShowEngine } from '../show/show-engine';
import { MemorySlideSource } from '../show/slide-source';
import { RecordingTransport, textSlide } from '../show/testing';

/*
 * A presentation that loops (alpha.27, the owner's "loop continuously until Esc", as PowerPoint's Set Up Slide Show
 * has it): after its last slide its first comes again, by Next as well as by its slides' own time, round and round
 * until something else goes up. Next by hand went round only in Repeat Slides; a presentation's loop moved on from
 * its last slide only when the slide moved on by itself. Back at its first slide stays, as in PowerPoint's loop; a
 * presentation of one slide has nothing to go round to.
 */

function setup(options: { loop?: boolean; count?: number; times?: (number | null)[] } = {}) {
  const source = new MemorySlideSource();
  const slides = [textSlide('a', 'One'), textSlide('b', 'Two'), textSlide('c', 'Three')].slice(
    0,
    options.count ?? 3,
  );
  source.set('p', slides, [], {
    loop: options.loop ?? true,
    ...(options.times ? { autoAdvance: options.times } : {}),
  });
  source.set('q', [textSlide('x', 'Next item')]);
  const playlists = new MemoryPlaylistSource();
  playlists.set('list', [
    { id: 'i1', kind: 'presentation', presentationId: 'p', arrangementId: null },
    { id: 'i2', kind: 'presentation', presentationId: 'q', arrangementId: null },
  ]);
  let clock = 100_000;
  const waiting: { delay: number; run: () => void; cancelled: boolean }[] = [];
  const engine = new ShowEngine(source, new RecordingTransport(), () => clock, playlists, {
    schedule: (delay, run) => {
      const job = { delay, run, cancelled: false };
      waiting.push(job);
      return () => {
        job.cancelled = true;
      };
    },
  });
  /** Let time pass and run what came due (each wait once). */
  const elapse = (ms: number) => {
    clock += ms;
    for (const job of [...waiting]) {
      if (job.cancelled || job.delay > ms) continue;
      waiting.splice(waiting.indexOf(job), 1);
      job.run();
    }
  };
  return { engine, elapse };
}

const up = (e: ShowEngine) => ({
  presentation: e.current.live.presentationId,
  slide: e.current.layers.slide?.slide.id ?? null,
});

describe('a presentation that loops goes round by Next too (alpha.27 loop)', () => {
  it('Next from its last slide puts its first up again, and goes on round', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 2 });
    expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: true });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
    engine.dispatch({ type: 'next' });
    engine.dispatch({ type: 'next' });
    engine.dispatch({ type: 'next' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
  });

  it('in a playlist it goes round in itself: Next at its last slide never goes on to the next item', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    engine.dispatch({ type: 'next' });
    engine.dispatch({ type: 'next' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'c' });
    engine.dispatch({ type: 'next' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
    expect(engine.current.live.playlist?.itemId).toBe('i1');
  });

  it('shows its first slide as up next at its last', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    engine.dispatch({ type: 'next' });
    engine.dispatch({ type: 'next' });
    expect(engine.current.next).toMatchObject({ kind: 'slide', presentationId: 'p', slideIndex: 0 });
  });

  it('Back at its first slide stays there', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    engine.dispatch({ type: 'previous' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
  });

  it('a slide that moves on by itself goes from the last to the first with no Next, as before', () => {
    const { engine, elapse } = setup({ times: [4000, 4000, 4000] });
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 2 });
    elapse(4000);
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
  });

  it('not looping, as before: Next at its last slide stays alone, and goes on to the next item in a playlist', () => {
    const alone = setup({ loop: false }).engine;
    alone.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 2 });
    alone.dispatch({ type: 'next' });
    expect(up(alone)).toEqual({ presentation: 'p', slide: 'c' });
    const listed = setup({ loop: false }).engine;
    listed.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    listed.dispatch({ type: 'next' });
    listed.dispatch({ type: 'next' });
    expect(listed.current.next).toMatchObject({ kind: 'slide', presentationId: 'q', itemId: 'i2' });
    listed.dispatch({ type: 'next' });
    expect(up(listed)).toEqual({ presentation: 'q', slide: 'x' });
  });

  it('a presentation of one slide has nothing to go round to: Next goes on as before', () => {
    const { engine } = setup({ count: 1 });
    engine.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    expect(engine.current.next).toMatchObject({ kind: 'slide', presentationId: 'q', itemId: 'i2' });
    engine.dispatch({ type: 'next' });
    expect(up(engine)).toEqual({ presentation: 'q', slide: 'x' });
  });
});

describe("a phone's Next goes round a looping presentation too, inside it (alpha.27 loop, reviewer27's SHOULD-1)", () => {
  // A phone's Next always carries `within` (the PowerPoint or PDF live), and so goes through steppingWithin.
  it('Next from its last slide puts its first up again, in the same playlist row, and goes on round', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    engine.dispatch({ type: 'next', within: 'p' });
    engine.dispatch({ type: 'next', within: 'p' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'c' });
    expect(engine.dispatch({ type: 'next', within: 'p' })).toMatchObject({ ok: true, changed: true });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
    expect(engine.current.live.playlist?.itemId).toBe('i1');
    engine.dispatch({ type: 'next', within: 'p' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'b' });
  });

  it('Back at its first slide stays there, and a presentation of one slide has nothing to go round to', () => {
    const { engine } = setup();
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    engine.dispatch({ type: 'previous', within: 'p' });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'a' });
    const one = setup({ count: 1 }).engine;
    one.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    expect(one.dispatch({ type: 'next', within: 'p' })).toMatchObject({ ok: true, changed: false });
    expect(up(one)).toEqual({ presentation: 'p', slide: 'a' });
    expect(one.current.live.playlist?.itemId).toBe('i1');
  });

  it("not looping, as before: a phone's Next at its last slide changes nothing, never the next item", () => {
    const { engine } = setup({ loop: false });
    engine.dispatch({ type: 'playItem', playlistId: 'list', itemId: 'i1' });
    engine.dispatch({ type: 'next', within: 'p' });
    engine.dispatch({ type: 'next', within: 'p' });
    expect(engine.dispatch({ type: 'next', within: 'p' })).toMatchObject({ ok: true, changed: false });
    expect(up(engine)).toEqual({ presentation: 'p', slide: 'c' });
    expect(engine.current.live.playlist?.itemId).toBe('i1');
  });
});
