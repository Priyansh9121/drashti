import { describe, expect, it, vi } from 'vitest';
import type { DeckSlide } from '../shared/deck';
import type { PointAt, Pointed, PointedClip } from '../shared/point-ahead';
import { MEMORY_CHECK_MS, places, PointAhead } from './point-ahead';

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

it('gives each page that asks a place of its own, the same each time', () => {
  const placeOf = places(() => true);
  expect([31, 7, 31, 12, 7].map(placeOf)).toEqual([0, 1, 0, 2, 1]);
});

it('gives the place of a page that is gone to the next: a stream opened again and again never has the hall’s', () => {
  const hall = 3;
  let stream = hall;
  const placeOf = places((page) => page === hall || page === stream);
  expect(placeOf(hall)).toBe(0);
  for (let opened = 1; opened <= 9; opened++) {
    stream = hall + opened;
    expect(placeOf(stream)).toBe(1);
    expect(placeOf(hall)).toBe(0);
  }
});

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
    const both = { style: 'lt30-CL-05', timerId: 'placeholder-timer', onAir: false };
    expect(s.all()).toEqual({ ...both, clip: { mediaId: 'placeholder-clip-a', fromMs: 400 } });
    // The pointer off the slides' list lets the clip go, not these; memory running short does.
    s.ahead.point(null);
    expect(s.all()).toEqual({ ...both, clip: null });
    s.setRoom(false);
    s.tick();
    expect(s.all()).toEqual({ clip: null, style: null, timerId: null, onAir: false });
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
    expect(s.all()).toEqual({ clip: null, style: null, timerId: null, onAir: false });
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
