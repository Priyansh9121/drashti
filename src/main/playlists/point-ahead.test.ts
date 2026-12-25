import { describe, expect, it, vi } from 'vitest';
import type { DeckSlide } from '../../shared/decks/deck';
import type { PointAt, Pointed, PointedClip } from '../../shared/playlists/point-ahead';
import { MEMORY_CHECK_MS, PointAhead } from './point-ahead';

/*
 * The deck slide the operator points at, told to the screens that load ahead (C3, Session 58: Q57-26): only as it
 * changes, never while memory is short, and let go of when memory runs short while it is loaded.
 */

const clipDeck = (clipId: string, transitionMs = 400): DeckSlide => ({
  steps: [{ clipId, clipMs: 1500, transitionMs, lastId: `${clipId}-last` }],
  media: [],
});

const decks: Record<string, DeckSlide | undefined> = {
  '0': clipDeck('placeholder-clip-a'),
  '1': clipDeck('placeholder-clip-b', 0),
  '2': undefined,
};

function setUp() {
  const told: (PointedClip | null)[] = [];
  let all: Pointed | null = null;
  let room: boolean | null = true;
  const asked: boolean[] = [];
  const changes: Record<string, string[]> = { a: ['universes', 'dissolve'], b: ['cut', 'dawn'] };
  const read: string[] = [];
  let onAir = false;
  let tick: (() => void) | null = null;
  const stopped = vi.fn();
  const ahead = new PointAhead({
    deckAt: (t: PointAt) => {
      if (t.presentationId === 'unreadable') throw new Error('cannot read');
      return decks[String(t.slideIndex)];
    },
    room: (again) => {
      asked.push(again);
      if (room === null) throw new Error('cannot ask');
      return room;
    },
    styleOf: (id) => {
      if (id === 'unreadable') throw new Error('cannot read');
      return id === 'placeholder-name' ? 'lt30-CL-05' : null;
    },
    changesIn: function* ({ presentationId, playlistId }) {
      for (const id of [presentationId, ...(playlistId?.split('+') ?? [])]) {
        if (id === null) continue;
        read.push(id);
        if (id === 'unreadable') throw new Error('cannot read');
        yield* changes[id] ?? [null];
      }
    },
    onAir: () => onAir,
    tell: (pointed) => {
      all = pointed;
      told.push(pointed.clip);
    },
    every: (fn, ms) => {
      expect(ms).toBe(MEMORY_CHECK_MS);
      tick = fn;
      return () => {
        tick = null;
        stopped();
      };
    },
  });
  const at = (slideIndex: number, presentationId = 'placeholder-deck'): PointAt => ({
    presentationId,
    slideIndex,
    arrangementId: null,
  });
  return {
    ahead,
    told,
    at,
    stopped,
    all: () => all,
    asked,
    changes,
    read,
    setRoom: (r: boolean | null) => {
      room = r;
    },
    setOnAir: (on: boolean) => {
      onAir = on;
    },
    tick: () => {
      tick?.();
    },
    watching: () => tick !== null,
  };
}

describe('PointAhead', () => {
  it('tells the screens a deck slide’s first clip and its jump’s start, only as it changes', () => {
    const s = setUp();
    s.ahead.point(s.at(0));
    s.ahead.point(s.at(0));
    expect(s.told).toEqual([{ mediaId: 'placeholder-clip-a', fromMs: 400 }]);
    s.ahead.point(s.at(1));
    expect(s.told.at(-1)).toEqual({ mediaId: 'placeholder-clip-b', fromMs: 0 });
    // A slide with no clip, the pointer off the list, a presentation that cannot be read: nothing loaded ahead.
    s.ahead.point(s.at(2));
    expect(s.told.at(-1)).toBeNull();
    s.ahead.point(s.at(0));
    s.ahead.point(null);
    expect(s.told.at(-1)).toBeNull();
    s.ahead.point(s.at(0, 'unreadable'));
    expect(s.told).toHaveLength(5);
    expect(s.ahead.current().clip).toBeNull();
  });

  it('loads nothing ahead while memory is short, lets go of what it loaded when memory runs short, and loads it again when memory is back', () => {
    const s = setUp();
    s.setRoom(false);
    s.ahead.point(s.at(0));
    expect(s.told).toEqual([]);
    expect(s.watching()).toBe(true);
    s.setRoom(true);
    s.tick();
    expect(s.told).toEqual([{ mediaId: 'placeholder-clip-a', fromMs: 400 }]);
    s.setRoom(false);
    s.tick();
    expect(s.told.at(-1)).toBeNull();
    // Off the list: memory is no longer watched.
    s.ahead.point(null);
    expect(s.watching()).toBe(false);
    expect(s.stopped).toHaveBeenCalledTimes(1);
    s.ahead.point(s.at(0));
    s.setRoom(true);
    s.ahead.stop();
    expect(s.told.at(-1)).toBeNull();
    expect(s.watching()).toBe(false);
  });

  it('says the lower third’s style and the timer whose rows were come to last, beside the slide’s clip', () => {
    const s = setUp();
    s.ahead.point({ lowerThirdId: 'placeholder-name' });
    s.ahead.point({ lowerThirdId: 'placeholder-name' });
    expect(s.told).toHaveLength(1);
    s.ahead.point({ timerId: 'placeholder-timer' });
    s.ahead.point(s.at(0));
    const both = { style: 'lt30-CL-05', timerId: 'placeholder-timer', changes: [], onAir: false };
    expect(s.all()).toEqual({ ...both, clip: { mediaId: 'placeholder-clip-a', fromMs: 400 } });
    // The pointer off the slides' list lets the clip go, not these; memory running short does.
    s.ahead.point(null);
    expect(s.all()).toEqual({ ...both, clip: null });
    s.setRoom(false);
    s.tick();
    expect(s.all()).toEqual({ clip: null, style: null, timerId: null, changes: [], onAir: false });
    s.setRoom(true);
    s.tick();
    expect(s.all()).toEqual({ ...both, clip: null });
    // One that is no longer there.
    s.ahead.point({ lowerThirdId: 'placeholder-gone' });
    expect(s.all()?.style).toBeNull();
  });

  it('takes what cannot be asked now for none, and never stops what is done beside it', () => {
    const s = setUp();
    s.ahead.point({ lowerThirdId: 'placeholder-name' });
    s.setRoom(null);
    expect(() => {
      s.ahead.point({ timerId: 'placeholder-timer' });
      s.ahead.update();
    }).not.toThrow();
    expect(s.all()).toEqual({ clip: null, style: null, timerId: null, changes: [], onAir: false });
    s.setRoom(true);
    s.ahead.point({ lowerThirdId: 'unreadable' });
    expect(s.all()).toMatchObject({ style: null, timerId: 'placeholder-timer' });
  });

  it('once let go of for want of memory, asks for clearly more of it until it is loaded again', () => {
    const s = setUp();
    s.ahead.point({ lowerThirdId: 'placeholder-name' });
    s.setRoom(false);
    s.tick();
    s.tick();
    s.setRoom(true);
    s.tick();
    s.tick();
    expect(s.asked).toEqual([false, false, true, true, false]);
  });

  it('says the slide changes of the presentation that is open, and again as one is chosen', async () => {
    const s = setUp();
    s.ahead.point({ presentationId: 'a' });
    expect(s.all()?.changes).toEqual(['universes']);
    // The pointer on a slide of it, and off again, reads nothing anew.
    s.ahead.point(s.at(0));
    s.ahead.point(null);
    expect(s.read).toEqual(['a']);
    expect(s.told).toHaveLength(3);
    s.changes['a'] = ['lens', 'universes'];
    await s.ahead.read();
    expect(s.all()?.changes).toEqual(['lens', 'universes']);
    // The same again tells nobody; memory running short lets go of them.
    await s.ahead.read();
    expect(s.told).toHaveLength(4);
    s.setRoom(false);
    s.tick();
    expect(s.all()?.changes).toEqual([]);
    s.setRoom(true);
    s.tick();
    expect(s.all()?.changes).toEqual(['lens', 'universes']);
    // One that cannot be read has none, and stops nothing.
    s.ahead.point({ presentationId: 'unreadable' });
    expect(s.all()?.changes).toEqual([]);
    expect(s.watching()).toBe(false);
  });

  it('reads what is open in portions of a few milliseconds, and no more of it once another is open', async () => {
    // Each look at the clock is a millisecond later: a portion ends after three steps.
    let at = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => at++);
    const s = setUp();
    s.ahead.opened({ playlistId: 'c+c+a+b+c' });
    expect(s.read, 'the first portion, in the turn that opened it').toEqual(['c', 'c', 'a']);
    expect(s.told).toEqual([]);
    await vi.waitFor(() => {
      expect(s.all()?.changes).toEqual(['universes', 'dawn']);
    });
    // The presentation chosen in the window goes first, and counts beside the playlist; a later reading takes over.
    s.read.length = 0;
    s.ahead.point({ presentationId: 'b' });
    s.ahead.opened({ playlistId: 'c' });
    for (let turn = 0; turn < 4; turn++) await new Promise(setImmediate);
    expect(s.read).toEqual(['b', 'c', 'b', 'c']);
    expect(s.all()?.changes).toEqual(['dawn']);
    // What cannot be read ends it there, with those found before.
    s.ahead.opened({ playlistId: 'a+unreadable+c' });
    for (let turn = 0; turn < 4; turn++) await new Promise(setImmediate);
    expect(s.all()?.changes).toEqual(['dawn', 'universes']);
    // At quit, what was still to be read is not.
    s.ahead.opened({ playlistId: 'c+c+c+c+c+c' });
    s.ahead.stop();
    s.read.length = 0;
    await new Promise(setImmediate);
    expect(s.read).toEqual([]);
    clock.mockRestore();
  });

  it('says whether the stream or a recording runs, as that changes', () => {
    const s = setUp();
    s.ahead.update();
    expect(s.told).toEqual([]);
    s.setOnAir(true);
    s.ahead.update();
    s.ahead.update();
    expect(s.told).toHaveLength(1);
    expect(s.all()?.onAir).toBe(true);
  });
});
