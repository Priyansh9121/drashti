import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../../shared/engine/commands';
import { EngineMirror } from '../../../shared/engine/mirror';
import type { EngineState } from '../../../shared/engine/state';
import type { SlideCue } from '../../../shared/library/library';
import type { RenderSlide } from '../../../shared/slides/model';
import {
  type Entry,
  isGone,
  Model,
  mulberry32,
  presOf,
  type Row,
  type Slide,
  type Up,
} from '../../../../tests/e2e/helpers/shows/crowd-model';
import { stepOf } from '../../../shared/decks/deck-show';
import { ownOrderId } from '../../../shared/playlists/order';
import { DEFAULT_REPEAT, repeatPresentationId } from '../../../shared/playlists/repeat';
import { RepeatSlides } from '../../playlists/repeat-slides';
import { savedFrom } from '../../recovery/live-state';
import { MemoryPlaylistSource, type PlayItem } from './playlist-source';
import { type EngineOptions, ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * Three helpers and one show (alpha.31, the hard testing's field "crowd"): the operator's keys and mouse, a clicker and a
 * phone all press while others edit, delete, add, move and replace what is up, what comes next and the playlist's rows.
 * First each fault it found, by itself; then thousands of orders by seed against a small show of this file's own, written
 * from the manual (docs/manual/live.md, keys.md, phones.md), never from the engine: what is in the hall, what Up next
 * promises and what then comes, which row is LIVE, and what Back, Oops and Put it back bring.
 */

/** What is kept of this show when it stops unexpectedly, as the writer keeps it. */
const stopped = (engine: ShowEngine) =>
  savedFrom(engine.current, engine.session, undefined, 0, engine.slideAt());

const PRESS_ROW = (slideIndex: number, presentationId = 'p', itemId = 'i-p'): EngineCommand => ({
  type: 'goLive',
  presentationId,
  slideIndex,
  playlist: { playlistId: 'pl', itemId },
});
const slides = (names: string, words = 'words') => names.split('').map((n) => textSlide(n, `${words} ${n}`));
const wordsOf = (slide: RenderSlide | undefined) => {
  const el = slide?.elements[0];
  return el?.kind === 'text' ? el.text : null;
};
const deck = (id: string, presentationId: string): PlayItem => ({
  id,
  kind: 'presentation',
  presentationId,
  arrangementId: undefined,
});
const picture = (id: string): PlayItem => ({
  id,
  kind: 'media',
  mediaId: `m-${id}`,
  media: 'image',
  label: id,
});
const soundCue = (mediaId: string): SlideCue => ({
  kind: 'audio',
  label: mediaId,
  name: `${mediaId}.mp3`,
  missing: false,
  unplayable: null,
  mediaId,
  volume: 1,
  loop: false,
});
const sound = (id: string): PlayItem => ({
  id,
  kind: 'media',
  mediaId: `m-${id}`,
  media: 'audio',
  label: id,
});

function show(rows: PlayItem[] = [deck('i-p', 'p'), picture('i-pic'), deck('i-q', 'q')]) {
  const source = new MemorySlideSource();
  source.set('p', slides('ABCDE'));
  source.set('q', slides('XYZ'));
  const playlists = new MemoryPlaylistSource();
  playlists.set('pl', rows);
  let clock = 1000;
  const engine = new ShowEngine(source, new RecordingTransport(), () => (clock += 10), playlists);
  return {
    engine,
    source,
    playlists,
    press: (...commands: (EngineCommand | EngineCommand['type'])[]) => {
      for (const c of commands) engine.dispatch(typeof c === 'string' ? ({ type: c } as EngineCommand) : c);
    },
    /** What is in the hall: a slide by its id, else the picture behind. */
    hall: () => {
      const { slide, background } = engine.current.layers;
      return slide?.slide.id ?? (background?.kind === 'media' ? background.mediaId : null);
    },
    promised: () => {
      const { next } = engine.current;
      return next?.kind === 'slide' ? next.slide.id : next?.kind === 'media' ? next.mediaId : null;
    },
    edit: (names: string, words?: string) => {
      source.set('p', slides(names, words));
      engine.refreshLive('p');
    },
    rows: (now: PlayItem[]) => {
      playlists.set('pl', now);
      engine.reorderLive();
      engine.refreshNext();
    },
  };
}

describe('a slide deleted by another helper while it is on the screens', () => {
  it('Next puts up the one after it, never the one after that, and Back the one before', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    s.edit('ACDE');
    expect([s.hall(), s.promised()]).toEqual(['B', 'C']);
    // No row is LIVE: C's is in its place now, and C is not on the screens.
    expect(s.engine.current.live).toMatchObject({ slideIndex: 1, goneAt: 1, slideCount: 4 });
    s.press('next');
    expect([s.hall(), s.promised()]).toEqual(['C', 'D']);
    expect(s.engine.current.live).toEqual({
      presentationId: 'p',
      slideIndex: 1,
      slideCount: 4,
      arrangementId: null,
      playlist: { playlistId: 'pl', itemId: 'i-p' },
    });
    const b = show();
    b.press(PRESS_ROW(2));
    b.edit('ABDE');
    b.press('back');
    expect([b.hall(), b.promised()]).toEqual(['B', 'D']);
  });

  it('a phone’s Next and Back, inside its deck, too', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    s.edit('ACDE');
    s.press({ type: 'next', within: 'p' });
    expect(s.hall()).toBe('C');
    const b = show();
    b.press(PRESS_ROW(0));
    b.edit('BCDE');
    b.press({ type: 'back', within: 'p' });
    expect(b.hall()).toBe('A');
  });

  it('its neighbours deleted too, after Clear all, and put back by Undo', () => {
    const s = show();
    s.press(PRESS_ROW(2));
    s.edit('ABDE');
    s.edit('BDE');
    s.edit('BE');
    expect(s.promised()).toBe('E');
    s.press('clearAll');
    expect(s.promised()).toBe('E');
    s.edit('BCE');
    expect(s.engine.current.live).toMatchObject({ slideIndex: 1 });
    expect(s.engine.current.live).not.toHaveProperty('goneAt');
    s.press('putBack');
    expect([s.hall(), s.promised()]).toEqual(['C', 'E']);
  });

  it('the last one: on to the next row; a presentation that loops: to its first', () => {
    const s = show();
    s.press(PRESS_ROW(4));
    s.edit('ABCD');
    expect(s.promised()).toBe('m-i-pic');
    s.press('next');
    expect(s.hall()).toBe('m-i-pic');
    const l = show();
    l.source.set('p', slides('ABC'), [], { loop: true });
    l.press(PRESS_ROW(2));
    l.source.set('p', slides('AB'), [], { loop: true });
    l.engine.refreshLive('p');
    expect(l.promised()).toBe('A');
    l.press('next');
    expect(l.hall()).toBe('A');
  });

  it('a click on the row now in its place puts that slide up anew, never carrying on the one that is gone', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    const was = s.engine.current.layers.slide?.shownAt;
    s.edit('ACDE');
    s.press(PRESS_ROW(1));
    expect(s.hall()).toBe('C');
    expect(s.engine.current.layers.slide?.shownAt).toBeGreaterThan(was ?? 0);
  });

  it('that moves on by itself still does, to the one after it', () => {
    let run: (() => void) | null = null;
    const source = new MemorySlideSource();
    const autoAdvance = [5000, 5000, 5000];
    source.set('p', slides('ABC'), [], { autoAdvance });
    const engine = new ShowEngine(source, new RecordingTransport(), () => 1000, undefined, {
      schedule: (_ms, go) => {
        run = go;
        return () => {
          run = null;
        };
      },
    });
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 0 });
    source.set('p', slides('BC'), [], { autoAdvance: [null, null] });
    engine.refreshLive('p');
    expect(engine.current.autoAdvance).toMatchObject({ durationMs: 5000 });
    (run as (() => void) | null)?.();
    expect(engine.current.layers.slide?.slide.id).toBe('B');
  });
});

describe('what is on the screens changed around', () => {
  it('a slide put in before it, or moved: what plays on it plays on', () => {
    const s = show();
    s.press(PRESS_ROW(2));
    const was = s.engine.current.layers.slide?.shownAt;
    s.edit('NABCDE');
    expect(s.engine.current.layers.slide).toMatchObject({ slideIndex: 3, shownAt: was });
    s.edit('NABDEC');
    expect(s.engine.current.layers.slide).toMatchObject({ slideIndex: 5, shownAt: was });
    expect(s.promised()).toBe('m-i-pic');
  });

  it('its words mended while a sound’s row is live over it: the hall has them', () => {
    const s = show([deck('i-p', 'p'), sound('i-s'), deck('i-q', 'q')]);
    s.press(PRESS_ROW(4), 'next');
    expect(s.engine.current.live.playlist?.itemId).toBe('i-s');
    s.edit('ABCDE', 'mended');
    expect(wordsOf(s.engine.current.layers.slide?.slide)).toBe('mended E');
  });

  it('the live row taken out of the playlist: Next and Back go on from where it was', () => {
    for (const [press, comes] of [
      ['next', 'X'],
      ['back', 'E'],
      ['nextItem', 'X'],
    ] as const) {
      const s = show();
      s.press({ type: 'playItem', playlistId: 'pl', itemId: 'i-pic' });
      s.rows([deck('i-p', 'p'), deck('i-q', 'q')]);
      expect(s.promised()).toBe('X');
      expect(s.engine.current.upcoming.map((u) => u.id)).toEqual(['i-q']);
      s.press(press);
      expect(s.hall()).toBe(comes);
    }
    // A deck's row: through its slides first; one row more put in just there comes next.
    const s = show();
    s.press(PRESS_ROW(3));
    s.rows([picture('i-pic'), deck('i-q', 'q')]);
    s.rows([picture('i-new'), picture('i-pic'), deck('i-q', 'q')]);
    s.press('next');
    expect([s.hall(), s.promised()]).toEqual(['E', 'm-i-new']);
  });
});

describe('what comes back as it is now', () => {
  it('Oops, Back and Put it back bring the words mended since, never the old ones', () => {
    const oops = show();
    oops.press(PRESS_ROW(1), PRESS_ROW(3));
    oops.edit('ABCDE', 'mended');
    oops.press('oops');
    expect(wordsOf(oops.engine.current.layers.slide?.slide)).toBe('mended B');
    const back = show();
    back.press(PRESS_ROW(1), 'next', 'next');
    back.source.set('p', [...slides('AB', 'mended'), ...slides('CDE')]);
    back.engine.refreshLive('p');
    back.press('back', 'back');
    expect(wordsOf(back.engine.current.layers.slide?.slide)).toBe('mended B');
    const put = show();
    put.press(PRESS_ROW(1), 'clearAll');
    put.edit('ABCDE', 'mended');
    put.press('putBack');
    expect(wordsOf(put.engine.current.layers.slide?.slide)).toBe('mended B');
  });

  it('Oops goes on from where its slide is now, another taken out or put in before it since', () => {
    for (const [now, promised] of [
      ['BCDE', 'D'],
      ['NABCDE', 'D'],
      ['ABDE', 'D'],
    ] as const) {
      const s = show();
      s.press(PRESS_ROW(2), PRESS_ROW(0, 'q', 'i-q'));
      s.edit(now);
      s.press('oops');
      expect([now, s.hall(), s.promised()]).toEqual([now, 'C', promised]);
      s.press('next');
      expect([now, s.hall()]).toEqual([now, promised]);
    }
  });
});

it('a slide put in just after the one cleared, that then deleted: Oops knows which side of it that is, and Next never passes it over', () => {
  for (const [from, all, rest] of [
    ['AB', 'ABC', 'C'],
    ['ABD', 'ABCD', 'CD'],
  ] as const) {
    const s = show();
    s.edit(from);
    s.press(PRESS_ROW(1), 'clearAll');
    // C put in after B; B deleted, then A.
    s.edit(all);
    s.edit(all.replace('B', ''));
    s.edit(rest);
    expect(s.promised()).toBe('C');
    s.press('oops');
    expect([s.hall(), s.promised()], 'after Oops').toEqual(['B', 'C']);
    // A back, by Undo: on the other side of it.
    s.edit(`A${rest}`);
    expect([s.hall(), s.promised()], 'A back').toEqual(['B', 'C']);
    s.press('next');
    expect(s.hall()).toBe('C');
  }
});

it('so of a playlist’s own order, Repeat Slides and a passage, whose changes name no presentation', () => {
  for (const [id, own] of [
    ['p', ownOrderId('i-p')],
    [repeatPresentationId('x'), null],
    ['shastra:sd#1', null],
  ] as const) {
    const s = show([deck('i-p', id)]);
    const now = (names: string) => {
      const all = own ? 'ABC' : names;
      const order = names.split('').map((n) => all.indexOf(n));
      s.source.set(id, slides(all), [], own ? { arrangements: { [own]: order } } : {});
      s.engine.reorderLive();
      s.engine.refreshNext();
    };
    now('AB');
    s.press({ ...PRESS_ROW(1, id), arrangementId: own } as EngineCommand, 'clearAll');
    for (const names of ['ABC', 'AC', 'C']) now(names);
    s.press('oops');
    now('AC');
    expect([s.hall(), s.promised()], id).toEqual(['B', 'C']);
  }
});

it('every slide replaced by fewer new ones, and put back by Undo: LIVE, Oops and Back are at their own slide again', () => {
  const all = 'ABCDEFGH';
  const replaced = (s: ReturnType<typeof show>, then: string = all) => {
    s.edit('XYZ');
    s.edit('XYZW');
    s.edit(then);
  };
  const start = () => {
    const s = show();
    s.edit(all);
    s.press(PRESS_ROW(5));
    return s;
  };
  const live = start();
  replaced(live);
  expect([live.hall(), live.promised()]).toEqual(['F', 'G']);
  // Undone one by one: at its place in each.
  const twice = start();
  for (const names of ['XYZ', 'MN', 'XYZ']) twice.edit(names);
  expect(twice.engine.current.live).toMatchObject({ slideIndex: 2 });
  twice.edit(all);
  expect([twice.hall(), twice.promised()]).toEqual(['F', 'G']);
  // F itself not among those put back: after E still.
  const gone = start();
  replaced(gone, 'ABCDEGH');
  expect([gone.hall(), gone.promised()]).toEqual(['F', 'G']);
  // One that goes on by itself does so all the same.
  const timed = show();
  for (const names of [all, 'XYZ', 'ABCDEGH']) {
    timed.source.set('p', slides(names), [], { autoAdvance: names.split('').map(() => 5000) });
    timed.engine.refreshLive('p');
    if (names === all) timed.press(PRESS_ROW(5));
  }
  expect(timed.engine.current.autoAdvance).toMatchObject({ durationMs: 5000 });
  for (const back of ['oops', 'back'] as const) {
    const s = start();
    s.press(back === 'back' ? 'next' : PRESS_ROW(1, 'q', 'i-q'));
    replaced(s);
    s.press(back);
    expect([s.hall(), s.promised()], back).toEqual(['F', 'G']);
  }
  // Another presentation went up in between: its own slides are what comes back, never those of the one before.
  const other = start();
  other.press(PRESS_ROW(1, 'q', 'i-q'));
  for (const names of ['M', 'XYZ']) {
    other.source.set('q', slides(names));
    other.engine.refreshLive('q');
  }
  expect([other.hall(), other.promised()]).toEqual(['Y', 'Z']);
  // One of the new ones pressed since: Undo has the show at its number, never back where it was before that press.
  const moved = start();
  moved.edit('XYZ');
  moved.press(PRESS_ROW(1));
  moved.edit(all);
  expect(moved.engine.current.live).toMatchObject({ slideIndex: 1 });
  expect(moved.promised()).toBe('C');
});

it('a change that names its presentation has only that one read again, however many Oops and Back can bring back', () => {
  const s = show(Array.from({ length: 30 }, (_, i) => deck(`i-${String(i)}`, `d-${String(i)}`)));
  for (let i = 0; i < 30; i += 1) s.source.set(`d-${String(i)}`, slides('ABC'));
  s.press(PRESS_ROW(0, 'd-0', 'i-0'), ...Array.from({ length: 20 }, () => 'nextItem' as const));
  const read = new Set<string>();
  const order = s.source.order.bind(s.source);
  s.source.order = (id, arrangementId) => {
    read.add(id);
    return order(id, arrangementId);
  };
  // Media deleted or brought back, an import or a conversion over: no presentation's slides are others now.
  s.engine.refreshNext();
  const [live, after] = ['d-20', 'd-21'];
  expect([...read].filter((id) => id !== live && id !== after)).toEqual([]);
  // One of them written anew: that one.
  s.source.set('d-5', slides('NABC'));
  s.engine.refreshLive('d-5');
  expect([...read].filter((id) => id !== live && id !== after)).toEqual(['d-5']);
  s.press(...Array.from({ length: 15 }, () => 'back' as const));
  expect([s.hall(), s.engine.current.live.slideIndex, s.promised()]).toEqual(['A', 1, 'B']);
});

it('a row put in just after the live one, that then taken out: Oops knows which side of it that is', () => {
  const [first, live, after] = [picture('i-1'), deck('i-p', 'p'), picture('i-2')];
  const s = show([first, live]);
  s.edit('A');
  s.press(PRESS_ROW(0), 'clearAll');
  s.edit('A', 'other');
  s.edit('AB');
  s.edit('A');
  s.rows([first, live, after]);
  s.rows([first, after]);
  s.rows([after]);
  expect(s.promised()).toBe('m-i-2');
  s.press('oops');
  expect([s.hall(), s.promised()], 'after Oops').toEqual(['A', 'm-i-2']);
});

describe('a row pressed in a list a moment old', () => {
  it('puts up its own slide, not the one now at its number', () => {
    const s = show();
    s.edit('ACDE');
    s.press({ ...PRESS_ROW(3), slideId: 'D' } as EngineCommand);
    expect(s.hall()).toBe('D');
  });

  it('of a slide deleted, or its presentation replaced: none that nobody pressed goes up, and it says why', () => {
    const s = show();
    s.press(PRESS_ROW(0));
    s.edit('ACDE');
    expect(s.engine.dispatch({ ...PRESS_ROW(1), slideId: 'B' } as EngineCommand)).toEqual({
      ok: false,
      error: 'unknown-slide',
      message: 'That slide has just been taken out or replaced. Choose one from the list as it is now.',
    });
    expect([s.hall(), s.promised()]).toEqual(['A', 'C']);
  });
});

describe('a row that plays an order of its own', () => {
  /** p in the order A C E, and then a chorus's: A C B C D C. */
  const arranged = (indexes: number[]) => {
    const s = show([{ ...deck('i-p', 'p'), arrangementId: 'x' } as PlayItem, deck('i-q', 'q')]);
    const order = (now: number[]) => {
      s.source.set('p', slides('ABCDE'), [], { arrangements: { x: now } });
      s.engine.refreshLive('p');
    };
    order(indexes);
    return { ...s, order };
  };

  it('gone with every slide replaced, and both put back by Undo: LIVE is at its slide again, not beside it', () => {
    // The chorus C first, and again after B.
    const s = arranged([2, 3, 0, 1, 2]);
    s.press({ ...PRESS_ROW(0), arrangementId: 'x' } as EngineCommand);
    s.edit('XYZ');
    s.order([2, 3, 0, 1, 2]);
    expect(s.engine.current.live).toMatchObject({ slideIndex: 2 });
    expect(s.engine.current.live.goneAt).toBeUndefined();
    expect([s.hall(), s.promised()]).toEqual(['C', 'D']);
  });

  it('deleted while something else is up, and put back by Undo: Oops and Back play it still', () => {
    for (const back of ['oops', 'back'] as const) {
      const s = arranged([0, 2, 4]);
      s.press({ ...PRESS_ROW(1), arrangementId: 'x' } as EngineCommand, 'nextItem');
      s.edit('ABCDE');
      s.order([0, 2, 4]);
      s.press(back);
      expect([s.hall(), s.promised()], back).toEqual(['C', 'E']);
    }
  });

  it('taken out while it is up: the rest of it, never what it leaves out, then the next row', () => {
    const s = arranged([0, 2, 4]);
    s.press({ ...PRESS_ROW(1), arrangementId: 'x' } as EngineCommand);
    s.rows([deck('i-q', 'q')]);
    expect([s.hall(), s.promised()]).toEqual(['C', 'E']);
    s.press('next');
    expect([s.hall(), s.promised()]).toEqual(['E', 'X']);
    s.press('next');
    expect(s.hall()).toBe('X');
  });

  it('the chorus up taken out of it there: the verse after it is next, none passed over', () => {
    const s = arranged([0, 2, 1, 2, 3, 2]);
    s.press({ ...PRESS_ROW(3), arrangementId: 'x' } as EngineCommand);
    s.order([0, 2, 1, 3, 2]);
    expect([s.hall(), s.promised()]).toEqual(['C', 'D']);
    // Its words mended after that are in the hall all the same: the slide is in the presentation still.
    const mended = slides('ABCDE', 'mended');
    s.source.set('p', mended, [], { arrangements: { x: [0, 2, 1, 3, 2] } });
    s.engine.refreshLive('p');
    expect(wordsOf(s.engine.current.layers.slide?.slide)).toBe('mended C');
    s.source.set('p', slides('ABCDE', 'again'), [], { arrangements: { x: [0, 1, 3] } });
    s.engine.refreshLive('p');
    expect(wordsOf(s.engine.current.layers.slide?.slide)).toBe('again C');
    s.press('back');
    expect(s.hall()).toBe('B');
  });
});

const withClicks = (id: string, clicks: number): RenderSlide => ({
  ...textSlide(id, id),
  deck: {
    steps: Array.from({ length: clicks + 1 }, (_, i) => ({
      clipId: `${id}-clip${String(i)}`,
      clipMs: 1000,
      lastId: `${id}-last${String(i)}`,
    })),
    media: [],
  },
});

it('Back after Next onto a sound’s row takes the sound off alone: the deck’s slide still up keeps its click', () => {
  const s = show([deck('i-p', 'p'), sound('i-s')]);
  s.source.set('p', [withClicks('A', 2)]);
  s.press(PRESS_ROW(0), 'next', 'next');
  const at = () => [s.engine.current.layers.slide?.step, s.engine.current.layers.audio?.mediaId];
  expect(at()).toEqual([2, undefined]);
  s.press('next');
  expect(at()).toEqual([2, 'm-i-s']);
  s.press('back');
  expect(at()).toEqual([2, undefined]);
  // And Back again: the last click.
  s.press('back');
  expect(at()).toEqual([1, undefined]);
});

it('a sound’s row live over a deck’s slide, and the slides changed: the one at its number now starts at its first click, and the one up, pressed, goes on', () => {
  const up = () => {
    const { slide } = s.engine.current.layers;
    return [slide?.slide.id, slide?.step, slide?.slideIndex, slide?.shownAt];
  };
  const s = show([deck('i-p', 'p'), sound('i-s')]);
  const change = (...ids: string[]) => {
    s.source.set(
      'p',
      ids.map((id) => withClicks(id, 2)),
    );
    s.engine.refreshLive('p');
  };
  change('A', 'B');
  s.press(PRESS_ROW(0), 'next', 'nextItem');
  const [, , , shownAt] = up();
  expect(up()).toEqual(['A', 1, 0, shownAt]);
  // One put in above it: pressed, it is the one up still, at its click.
  change('N', 'A', 'B');
  s.press(PRESS_ROW(1));
  expect(up()).toEqual(['A', 1, 1, shownAt]);
  s.press('next');
  expect(up()).toEqual(['A', 2, 1, shownAt]);
  // The one up deleted: the slide at its number now is another, and starts as any does.
  s.press('nextItem');
  change('N', 'B');
  s.press(PRESS_ROW(1));
  expect(up()).toEqual(['B', 0, 1, expect.any(Number)]);
  expect(up()[3]).toBeGreaterThan(shownAt as number);
});

it('a deck imported again while a slide of it with a click to come is up: its row pressed, Up next is the new one’s', () => {
  const s = show();
  s.source.set('p', [withClicks('A', 2), withClicks('B', 0)]);
  s.press(PRESS_ROW(0));
  s.source.set('p', [withClicks('V', 0), withClicks('W', 0)]);
  s.engine.refreshAfterImport('p');
  s.press(PRESS_ROW(0));
  expect([s.hall(), s.promised()]).toEqual(['V', 'W']);
});

describe('everything gone, for a moment or for good', () => {
  it('every slide hidden and that undone: on from the one up; before that, from the next row', () => {
    const s = show();
    s.press(PRESS_ROW(2));
    s.edit('');
    expect([s.hall(), s.promised()]).toEqual(['C', 'm-i-pic']);
    s.edit('ABCDE');
    expect(s.engine.current.live).toMatchObject({ slideIndex: 2 });
    expect(s.engine.current.live).not.toHaveProperty('goneAt');
    expect(s.promised()).toBe('D');
    s.press('next');
    expect(s.hall()).toBe('D');
  });

  it('the playlist deleted whole: on through the presentation up, and at its end it says why nothing comes', () => {
    const s = show();
    s.press(PRESS_ROW(3));
    s.playlists.items = () => null;
    s.engine.reorderLive();
    s.engine.refreshNext();
    s.press('next');
    expect(s.hall()).toBe('E');
    const said = {
      ok: false,
      error: 'unknown-item',
      message: 'The playlist that was playing is no longer there. Choose what goes up next.',
    };
    expect(s.engine.dispatch({ type: 'next' })).toEqual(said);
    expect(s.engine.dispatch({ type: 'nextItem' })).toEqual(said);
    expect(s.hall()).toBe('E');
  });

  it('Repeat Slides of two, the one up taken out: the other comes by itself', () => {
    let run: (() => void) | null = null;
    const source = new MemorySlideSource();
    const autoAdvance = [5000, 5000];
    source.set('p', slides('AB'), [], { autoAdvance, loop: true });
    const engine = new ShowEngine(source, new RecordingTransport(), () => 1000, undefined, {
      schedule: (_ms, go) => {
        run = go;
        return () => {
          run = null;
        };
      },
    });
    engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 1 });
    source.set('p', slides('A'), [], { autoAdvance, loop: true });
    engine.refreshLive('p');
    expect(engine.current.next).toMatchObject({ slide: { id: 'A' } });
    expect(engine.current.autoAdvance).toMatchObject({ durationMs: 5000 });
    (run as (() => void) | null)?.();
    expect(engine.current.layers.slide?.slide.id).toBe('A');
    // Alone now, it stays: nothing else to go to.
    expect(engine.current.autoAdvance).toBeNull();
  });
});

describe('a start after a crash', () => {
  /** What this show saved, put back by a new run once the library reads `now`. */
  const again = (s: ReturnType<typeof show>, now: string) => {
    const saved = stopped(s.engine);
    s.source.set('p', slides(now));
    const engine = new ShowEngine(s.source, new RecordingTransport(), () => 90_000, s.playlists);
    const put = engine.restore(saved);
    /** What each press puts in the hall, one after another, from that start. */
    const then = (...presses: ('next' | 'nextItem' | 'previousItem' | 'back')[]) =>
      presses.map((type) => {
        engine.dispatch({ type });
        const { slide, background } = engine.current.layers;
        return slide?.slide.id ?? (background?.kind === 'media' ? background.mediaId : null);
      });
    return { put, then, hall: engine.current.layers.slide?.slide.id ?? null, next: engine.current.next };
  };

  it('whose slide does not come back: nothing goes up by itself, and Next, Back and Next item go on from where it was', () => {
    const at =
      (index: number, before: string, after = before) =>
      () => {
        const s = show();
        s.press(PRESS_ROW(index));
        if (before !== 'ABCDE') s.edit(before);
        return again(s, after);
      };
    // Deleted while it was up; imported again; and only while Drashti was stopped.
    for (const [start, next, back] of [
      [at(1, 'ACDE'), 'C', 'A'],
      [at(1, 'VWXYZ'), 'W', 'V'],
      [at(1, 'ABCDE', 'ACDE'), 'C', 'A'],
      [at(4, 'ABCD'), 'm-i-pic', 'D'],
      // Fewer slides now: its place is the last one's.
      [at(4, 'VW'), 'W', 'V'],
    ] as const) {
      const one = start();
      expect(one).toMatchObject({ put: { slide: false }, hall: null });
      const up =
        one.next?.kind === 'slide' ? one.next.slide.id : one.next?.kind === 'media' && one.next.mediaId;
      expect(up, 'Up next').toBe(next);
      expect(one.then('next')).toEqual([next]);
      expect(start().then('back')).toEqual([back]);
      expect(start().then('nextItem', 'nextItem')).toEqual(['m-i-pic', 'X']);
    }
  });

  it('after Clear all: nothing goes up by itself, and every press then does what it did with no stop', () => {
    const cleared = (index: number, press: EngineCommand, change?: string) => {
      const s = show();
      s.press(press);
      if (change !== undefined) s.edit(change);
      s.press('clearAll');
      expect([s.hall(), index]).toEqual([null, s.engine.current.live.slideIndex]);
      return s;
    };
    for (const start of [
      () => cleared(1, PRESS_ROW(1)),
      () => cleared(4, PRESS_ROW(4)),
      // From the library, no playlist; and deleted while it was up, before Clear all.
      () => cleared(1, { type: 'goLive', presentationId: 'p', slideIndex: 1 }),
      () => cleared(1, PRESS_ROW(1), 'ACDE'),
    ]) {
      const now =
        start()
          .source.order('p', null)
          ?.slides.map((one) => one.id) ?? [];
      const saved = stopped(start().engine);
      // What alpha.30 reads of the same file: no slide, so it puts none up.
      expect(saved.slide).toBeNull();
      const one = again(start(), now.join(''));
      expect(one).toMatchObject({ put: { slide: false }, hall: null });
      const stayed = start();
      expect(one.next).toEqual(stayed.engine.current.next);
      for (const press of ['next', 'back', 'nextItem'] as const) {
        const without = start();
        without.press(press);
        expect(again(start(), now.join('')).then(press), press).toEqual([without.hall()]);
      }
      // Found by itself, not by its number: another put before it since, or it put back by Undo.
      const { goneAt, slideIndex } = start().engine.current.live;
      const since = goneAt === undefined ? 'NABCDE' : 'ABCDE';
      expect(again(start(), since).then('next')).toEqual([slideIndex === 4 ? 'm-i-pic' : 'C']);
      // And stopped once more before anything went up.
      const twice = start();
      const first = new ShowEngine(twice.source, new RecordingTransport(), () => 90_000, twice.playlists);
      first.restore(stopped(twice.engine));
      const second = new ShowEngine(twice.source, new RecordingTransport(), () => 95_000, twice.playlists);
      second.restore(stopped(first));
      expect(second.current.live).toEqual(twice.engine.current.live);
      expect(second.current.layers.slide).toBeNull();
    }
  });

  it('after Clear all and a timer shown alone, that timer deleted: nothing goes up by itself, and Next goes on', () => {
    const s = show();
    s.press(PRESS_ROW(1), 'clearAll');
    const put = { ...stopped(s.engine), timer: { timerId: 'gone' } };
    // As alpha.30 and 31 save a timer alone: the slide the show was at as the slide, up or not.
    const engine = new ShowEngine(s.source, new RecordingTransport(), () => 90_000, s.playlists);
    expect(engine.restore({ ...put, slide: put.place ?? null, place: null })).toMatchObject({ slide: false });
    expect(engine.current.layers.slide).toBeNull();
    expect(engine.current.next).toMatchObject({ slide: { id: 'C' } });
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide?.slide.id).toBe('C');
  });

  it('after Clear all of slides that were repeating: Next goes on along them, and they repeat no more, as with no stop', () => {
    const s = show();
    const round = repeatPresentationId('x');
    s.source.set(round, slides('VWX'));
    s.press({ type: 'goLive', presentationId: round, slideIndex: 1 }, 'clearAll');
    const one = again(s, 'ABCDE');
    expect(one).toMatchObject({ put: { slide: false }, hall: null });
    expect(one.then('next')).toEqual(['X']);
    s.press('next');
    expect(s.hall(), 'with no stop').toBe('X');
  });

  it('with a sound’s row live over the slide: Next goes on from the sound, as with no stop', () => {
    for (const index of [1, 4]) {
      const s = show([deck('i-p', 'p'), sound('i-s'), deck('i-q', 'q')]);
      s.press(PRESS_ROW(index), 'nextItem');
      expect(s.engine.current.live.playlist?.itemId).toBe('i-s');
      const one = again(s, 'ABCDE');
      expect(one).toMatchObject({ put: { slide: true }, hall: 'ABCDE'[index], next: { slide: { id: 'X' } } });
      expect(one.then('next', 'next')).toEqual(['X', 'Y']);
      s.press('next');
      expect(s.hall(), 'with no stop').toBe('X');
      // The slide under it gone too: from the sound still.
      const gone = show([deck('i-p', 'p'), sound('i-s'), deck('i-q', 'q')]);
      gone.press(PRESS_ROW(index), 'nextItem');
      expect(again(gone, 'VW').then('next')).toEqual(['X']);
    }
  });

  it('with that sound’s row taken out, and the slide under it: Next and Back go on from where the slide was', () => {
    for (const [index, edits, next, back] of [
      // The last one, deleted before the sound; and one deleted under it, after another was put in before it.
      [4, ['ABCD', null], null, 'D'],
      [3, [null, 'NABCDE', 'NABCE'], 'E', 'C'],
      // Every slide there another since, and fewer: the one at its number, or the last.
      [4, [null, 'VW'], 'W', 'V'],
      [1, [null, 'X'], 'X', null],
    ] as const) {
      const start = () => {
        const s = show([deck('i-p', 'p'), sound('i-s'), deck('i-q', 'q')]);
        s.press(PRESS_ROW(index));
        for (const edit of edits)
          if (edit === null) s.press('nextItem');
          else s.edit(edit);
        s.rows([deck('i-p', 'p'), deck('i-q', 'q')]);
        expect([s.hall(), s.engine.current.live.playlist?.itemId]).toEqual(['ABCDE'[index], 'i-s']);
        return again(s, edits.findLast((edit) => edit !== null) ?? '');
      };
      const one = start();
      expect(one).toMatchObject({ put: { slide: false }, hall: null });
      expect(one.next?.kind === 'slide' ? one.next.slide.id : one.next, 'Up next').toBe(next);
      expect(one.then('next')).toEqual([next]);
      expect(start().then('back')).toEqual([back]);
    }
  });

  it('and a second time, two slides deleted since the first: Next passes none over', () => {
    const s = show([deck('i-p', 'p'), sound('i-s'), deck('i-q', 'q')]);
    s.press(PRESS_ROW(2), 'nextItem');
    const start = (saved: ReturnType<typeof stopped>) => {
      const engine = new ShowEngine(s.source, new RecordingTransport(), () => 90_000, s.playlists);
      engine.restore(saved);
      return engine;
    };
    const first = start(stopped(s.engine));
    expect(first.current.layers.slide?.slide.id).toBe('C');
    s.source.set('p', slides('BDE'));
    first.refreshLive('p');
    s.playlists.set('pl', [deck('i-p', 'p'), deck('i-q', 'q')]);
    first.reorderLive();
    expect(start(stopped(first)).current.next).toMatchObject({ slide: { id: 'D' } });
  });

  it('a chorus whose place was taken out while it was up: its words are back, and the verse after it is next', () => {
    const s = show([{ ...deck('i-p', 'p'), arrangementId: 'x' } as PlayItem, deck('i-q', 'q')]);
    // A B C B D, the second B up; and then A B C D.
    const order = (x: number[]) => {
      s.source.set('p', slides('ABCDE'), [], { arrangements: { x } });
      s.engine.refreshLive('p');
    };
    order([0, 1, 2, 1, 3]);
    s.press({ ...PRESS_ROW(3), arrangementId: 'x' } as EngineCommand);
    order([0, 1, 2, 3]);
    expect([s.hall(), s.promised()]).toEqual(['B', 'D']);
    const start = () => {
      const engine = new ShowEngine(s.source, new RecordingTransport(), () => 90_000, s.playlists);
      expect(engine.restore(stopped(s.engine)).slide).toBe(true);
      expect(engine.current.layers.slide?.slide.id).toBe('B');
      return engine;
    };
    const engine = start();
    expect(engine.current.next).toMatchObject({ slide: { id: 'D' } });
    // Another taken out above it since: its place is still before D.
    s.source.set('p', slides('ABCDE'), [], { arrangements: { x: [1, 2, 3] } });
    engine.refreshLive('p');
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.slide?.slide.id).toBe('D');
    order([0, 1, 2, 3]);
    const back = start();
    back.dispatch({ type: 'back' });
    expect(back.current.layers.slide?.slide.id).toBe('C');
  });

  it('whose presentation is gone from the library: Next goes on to the playlist’s next row', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    const saved = stopped(s.engine);
    const source = new MemorySlideSource();
    source.set('q', slides('XYZ'));
    const [, ...rest] = [deck('i-p', 'p'), picture('i-pic'), deck('i-q', 'q')];
    s.playlists.set('pl', [{ id: 'i-p', kind: 'skip', why: 'It is no longer in the library' }, ...rest]);
    const engine = new ShowEngine(source, new RecordingTransport(), () => 90_000, s.playlists);
    expect(engine.restore(saved).slide).toBe(false);
    engine.dispatch({ type: 'next' });
    expect(engine.current.layers.background).toMatchObject({ mediaId: 'm-i-pic' });
  });

  it('with a slide up that was deleted: never the one after it by itself, but that it is gone', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    s.edit('ACDE');
    expect(again(s, 'ACDE')).toMatchObject({ put: { slide: false }, hall: null });
    // Put back by Undo before the start: it is there again.
    expect(again(s, 'ABCDE')).toMatchObject({
      put: { slide: true },
      hall: 'B',
      next: { slide: { id: 'C' } },
    });
  });

  it('finds the slide by itself, not by its number', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    expect(again(s, 'NABCDE')).toMatchObject({ hall: 'B', next: { slide: { id: 'C' } } });
  });

  it('with its presentation imported again, or its arrangement written anew without it: never another at its number', () => {
    const s = show();
    s.press(PRESS_ROW(1));
    s.edit('VWXYZ');
    expect(again(s, 'VWXYZ')).toMatchObject({ put: { slide: false }, hall: null });
    const own = show();
    own.source.set('p', slides('ABCDE'), [], { arrangements: { x: [0, 1] } });
    own.engine.dispatch({ type: 'goLive', presentationId: 'p', slideIndex: 1, arrangementId: 'x' });
    expect(own.hall()).toBe('B');
    const saved = stopped(own.engine);
    own.source.set('p', slides('ABCDE'), [], { arrangements: { x: [3, 4] } });
    const engine = new ShowEngine(own.source, new RecordingTransport(), () => 90_000, own.playlists);
    expect(engine.restore(saved).slide).toBe(false);
    expect(engine.current.layers.slide).toBeNull();
  });
});

/** An audio playlist's tracks and slides' own sounds, and how long each lasts (ms); a sound's row never ends here. */
const TRACKS = ['t1', 't2', 't3'];
const LASTS: Record<string, number> = { t1: 60_000, t2: 20_000, t3: 45_000, bell: 4000, gong: 90_000 };

/** What is heard, and what of it: a sound's row, a track or a slide's own, and a slide's own over the operator's. */
const heardIn = ({ audio }: EngineState['layers']): Pick<Up, 'sound' | 'from' | 'over'> => ({
  sound: audio?.mediaId ?? undefined,
  from: audio?.music ? 'music' : audio?.cue ? 'slide' : undefined,
  over: audio?.over?.mediaId ?? undefined,
});

/** The same `now` ms later or so, by the lengths alone: one track after another, then the slide's own sound, or nothing. */
function heardAt({ audio }: EngineState['layers'], now: number): Pick<Up, 'sound' | 'from' | 'over'> {
  if (!audio?.music) return heardIn({ audio } as EngineState['layers']);
  const over = audio.over?.mediaId ?? undefined;
  // Brought back after it was taken off, it goes on from where it was.
  let ends = audio.seek ? audio.seek.at - audio.seek.toMs : audio.startedAt;
  for (let i = audio.music.index; ; i += 1) {
    const track = TRACKS[audio.music.loop ? i % TRACKS.length : i];
    if (track === undefined) return { sound: over, from: over ? 'slide' : undefined, over: undefined };
    ends += LASTS[track] ?? 0;
    if (ends > now) return { sound: track, from: 'music', over };
  }
}

/**
 * One night's orders: `count` presses and changes by everyone, checked against the model after each. `music`: audio
 * playlists that run out, slides with their own sound, and time that goes by between the presses.
 */
function night(seed: number, count: number, music = false): void {
  const random = mulberry32(seed);
  const upTo = (n: number) => Math.floor(random() * n);
  const model = new Model();
  let made = 0;
  /** q is a deck: some of its slides have clicks. */
  const newSlideOf = (pres: string): Slide =>
    pres === 'q' ? { ...newSlide(), clicks: upTo(3) } : newSlide();
  let other = 0;
  const ownSound = () => (music && random() < 0.3 ? { own: random() < 0.5 ? 'bell' : 'gong' } : {});
  const newSlide = (): Slide => ({
    id: `s${String((made += 1))}`,
    gone: false,
    words: `w${String(made)}`,
    ...ownSound(),
  });
  for (const pres of ['p', 'q', 'r'])
    model.pres.set(
      pres,
      Array.from({ length: 2 + upTo(5) }, () => newSlideOf(pres)),
    );
  const newRow = (item: PlayItem | null): Row => ({
    id: item?.id ?? `row${String((made += 1))}`,
    gone: false,
    item,
  });
  // r's row plays an order of its own: verses with their chorus between them, one verse left out.
  const inR = model.pres.get('r') ?? [];
  inR.push(newSlide(), newSlide());
  const [chorus, , ...verses] = inR;
  model.pres.set(
    'r@x',
    verses.flatMap((of, i) =>
      [of, ...(chorus && i < verses.length - 1 ? [chorus] : [])].map((of) => ({ ...of, of })),
    ),
  );
  model.rows = [
    newRow(null),
    newRow(deck('i-p', 'p')),
    newRow(sound('i-s')),
    newRow(picture('i-1')),
    newRow({ ...deck('i-x', 'r'), arrangementId: 'x' } as PlayItem),
    newRow(null),
    newRow(deck('i-q', 'q')),
    newRow(deck('i-p2', 'p')),
    newRow(picture('i-2')),
    newRow(sound('i-s2')),
    newRow({ ...deck('i-r', 'r'), arrangementId: null } as PlayItem),
  ];
  const source = new MemorySlideSource();
  const playlists = new MemoryPlaylistSource();
  const read = (pres: string) => {
    const living = model.living(pres);
    const own = model.living(`${pres}@x`).map((place) => living.findIndex((s) => s === place.of));
    source.set(
      pres,
      living.map((s) => ({
        ...textSlide(s.id, s.words),
        ...(s.clicks === undefined
          ? {}
          : {
              deck: {
                steps: Array.from({ length: s.clicks + 1 }, (_, i) => ({
                  clipId: `${s.id}-clip${String(i)}`,
                  clipMs: 1000,
                  lastId: `${s.id}-last${String(i)}`,
                })),
                media: [],
              },
            }),
      })),
      living.map(({ own }) => (own === undefined ? [] : [soundCue(own)])),
      own.length > 0 ? { arrangements: { x: own } } : {},
    );
  };
  const readRows = () => {
    playlists.set(
      'pl',
      model.rows
        .filter((r) => !r.gone)
        .map((r) => r.item ?? { id: r.id, kind: 'skip' as const, why: 'header', header: true }),
    );
  };
  for (const pres of ['p', 'q', 'r']) read(pres);
  readRows();
  let clock = 1000;
  let transport = new RecordingTransport();
  /** With music, no track ends in the middle of an order: time goes by between them (pass). */
  const tick = () => (music ? clock : (clock += 1));
  /** What is waited for: it comes as time goes by, and a crash forgets it. */
  let waiting: { at: number; run: () => void }[] = [];
  const options: EngineOptions = music
    ? {
        mediaLength: (id) => LASTS[id] ?? null,
        schedule: (delay, run) => {
          const wait = { at: clock + delay, run };
          waiting.push(wait);
          return () => {
            waiting = waiting.filter((w) => w !== wait);
          };
        },
      }
    : {};
  let engine = new ShowEngine(source, transport, tick, playlists, options);
  let mirror = new EngineMirror();
  mirror.apply(engine.snapshot());
  let heard = 0;
  const log: string[] = [];
  const named = () => {
    const { slide, background } = engine.current.layers;
    return slide?.slide.id ?? (background?.kind === 'media' ? background.mediaId : null);
  };
  /** A helper's list on a phone, as it last read it: a press in it can come after another's change. */
  let list = { pres: 'p', row: model.rows[1] ?? null, slides: model.living('p') };
  /** What a phone last heard. */
  let phone = { rev: engine.rev, show: '' };
  const shown = () =>
    JSON.stringify([
      // Music alone, started or at its next track, is no move of the show.
      music ? [model.up.slide, model.up.picture] : model.up,
      model.at.slide?.id,
      model.at.step,
      model.at.row?.id,
      model.cover,
      model.promised(),
    ]);
  phone.show = shown();
  const undo: (() => void)[] = [];

  const press = (command: EngineCommand | EngineCommand['type']) =>
    engine.dispatch(typeof command === 'string' ? ({ type: command } as EngineCommand) : command);
  const changedSlides = (pres: string, imported = false) => {
    read(pres);
    model.libraryChanged(pres, imported);
    if (imported) engine.refreshAfterImport(pres);
    else engine.refreshLive(pres);
  };
  const changedRows = () => {
    readRows();
    model.libraryChanged(null);
    engine.reorderLive();
    engine.refreshNext();
  };
  /** Where a slide or a row put in at the living place `i` goes: just before the one there now. */
  const put = <T extends Entry>(into: T[], entry: T, i: number) => {
    const living = into.filter((e) => !isGone(e));
    const before = living[i];
    into.splice(before ? into.indexOf(before) : into.length, 0, entry);
  };
  /** A move beside what is gone but still counted from leaves two right answers: only where none is. */
  const movable = (entries: Entry[], from: Entry | null) =>
    !from?.gone && !entries.some((e) => e.gone && model.oops.some((o) => o.at.slide === e || o.at.row === e));

  /**
   * What Oops or Back may bring back while others were moved about it (a row, or one put in beside it): deleted after
   * that, where it stood among them is told by the order it was in or by the new one, and either is right. Not deleted.
   */
  const stirred = new Set<Entry | null>();
  const stir = (which: 'slide' | 'row') => {
    for (const { at } of [...model.oops, ...model.nexts]) stirred.add(at[which]);
  };

  /** The slide the show is at, in its presentation (not its place in an order of a row's own). */
  const upNow = () => model.at.slide?.of ?? model.at.slide;

  /** Oops, or Back, to a slide whose presentation was replaced since: no place in the new version is its own. */
  const cameBack = () => {
    const { live } = engine.current;
    // Deleted from the new version too: gone from the place it had there, as any slide deleted.
    if (live.presentationId !== null && live.goneAt === undefined) {
      const slides = model.living(model.at.pres ?? live.presentationId);
      const now = slides[live.slideIndex ?? 0] ?? null;
      // Or one of a chorus's places gone, and what told it from the next one too, while the show was elsewhere.
      if (
        model.at.slide?.gone &&
        (!slides.some((s) => model.at.among?.includes(s)) || (now?.of && now.of === model.at.slide.of))
      )
        model.at = { ...model.at, slide: now };
      // Or another of its places back, and the verse beside it, that were not there when it went up: either is it.
      const { slide, among } = model.at;
      if (slide?.of && now !== slide && now?.of === slide.of && among && !among.includes(now))
        model.at = { ...model.at, slide: now };
    }
    // Deleted since, and others put in just beside it meanwhile: whether before or after it nobody can say who was not
    // there. Next brings the new ones or not, but never passes one that was there.
    const { slide, pres, among } = model.at;
    if (!slide || pres === null || live.goneAt === undefined) return;
    const all = model.pres.get(pres) ?? [];
    const living = model.living(pres);
    // A chorus's two places and the verses that told them apart, all but one of the places gone: which one stayed nobody
    // can say either. The one up may be the one gone, just beside the other.
    if (!isGone(slide)) {
      const beside = [living[live.goneAt - 1], living[live.goneAt]];
      if (!slide.of || !beside.includes(slide) || !among?.some((s) => s !== slide && s.of === slide.of))
        return;
      const lost: Slide = { id: slide.id, of: slide.of, gone: true, words: slide.words };
      put(all, lost, live.goneAt);
      model.at = { ...model.at, slide: lost };
      return;
    }
    // Deleted and back while the show was elsewhere, and all of it new since: none of the new ones is it.
    if (slide.now) {
      // At the place of the new one at its number still, that one hidden or taken out meanwhile.
      let now: Slide = slide;
      while (now.now) now = now.now as Slide;
      if (all.slice(0, all.indexOf(now)).filter((s) => !isGone(s)).length === live.goneAt && isGone(now))
        return;
      const lost: Slide = { id: slide.id, gone: true, words: slide.words };
      model.at = { ...model.at, slide: lost };
      if (live.goneAt === 0) all.unshift(lost);
      else put(all, lost, live.goneAt);
      return;
    }
    const mine = all.slice(0, all.indexOf(slide)).filter((s) => !isGone(s)).length;
    if (mine === live.goneAt) return;
    const between = living.slice(Math.min(mine, live.goneAt), Math.max(mine, live.goneAt));
    expect(
      between.filter((s) => among?.includes(s)).map((s) => s.id),
      'only slides put in since lie between',
    ).toEqual([]);
    all.splice(all.indexOf(slide), 1);
    put(all, slide, live.goneAt);
  };

  const everHeard = new Set<string | undefined>([undefined]);
  /** What is heard is the model's; brought back, it is where it would be by now, but never one nobody has heard. */
  const hear = () => {
    if (!music) return;
    const heard = heardIn(engine.current.layers);
    if (model.restored) {
      // Over the music, which plays on, a slide's own sound comes and goes with its slide.
      if (heard.from === 'music' && model.up.from === 'music') expect(heard.over).toBe(model.up.over);
      expect([heard.sound, heard.over].filter((id) => !everHeard.has(id))).toEqual([]);
      model.up = { ...model.up, ...heard };
      model.restored = false;
    }
    for (const id of [heard.sound, heard.over, ...(heard.from === 'music' ? TRACKS : [])]) everHeard.add(id);
    const { sound, from, over } = model.up;
    expect(heard, 'what is heard').toEqual({ sound, from, over });
  };

  /** Time goes by, and what was waited for comes. */
  const pass = (ms: number) => {
    const till = clock + ms;
    const { layers } = engine.current;
    for (;;) {
      const [due] = waiting.filter((w) => w.at <= till).sort((x, y) => x.at - y.at);
      if (!due) break;
      waiting = waiting.filter((w) => w !== due);
      clock = Math.max(clock, due.at);
      due.run();
    }
    clock = till;
    model.up = { ...model.up, ...heardAt(layers, till) };
  };

  const turns: [number, string, () => void][] = [
    [
      12,
      'Next',
      () => {
        const promised = engine.current.next;
        const before = named();
        const heard = promised?.kind === 'media' && promised.media === 'audio' ? promised.mediaId : null;
        model.next();
        press('next');
        if (heard !== null) expect(engine.current.layers.audio?.mediaId, 'the sound promised').toBe(heard);
        const id =
          promised?.kind === 'slide'
            ? promised.slide.id
            : promised?.kind === 'media' && heard === null
              ? promised.mediaId
              : before;
        expect(named(), 'Next put up what Up next promised').toBe(id);
      },
    ],
    [
      5,
      'Back',
      () => {
        press('back');
        const { slide, background } = engine.current.layers;
        model.back({
          slide: slide?.slide.id ?? null,
          picture: background?.kind === 'media' ? background.mediaId : null,
          click: slide ? stepOf(slide) : 0,
          place: engine.current.live.slideIndex,
          row: engine.current.live.playlist?.itemId ?? null,
          // What comes back after a while may have run out since.
          ...(music
            ? { heard: heardIn(engine.current.layers) }
            : { sound: engine.current.layers.audio?.mediaId ?? null }),
          covered: engine.current.blackout || engine.current.wallpaper,
        });
        cameBack();
      },
    ],
    [
      3,
      'Previous',
      () => {
        press('previous');
        const to = model.step(-1);
        if (to) model.change(to, 'put');
      },
    ],
    [
      5,
      'Oops',
      () => {
        press('oops');
        model.takeBack();
        cameBack();
      },
    ],
    [
      2,
      'Oops twice',
      () => {
        press('oops');
        model.takeBack();
        hear();
        press('oops');
        model.takeBack();
        cameBack();
      },
    ],
    [
      3,
      'Black-out',
      () => {
        press('toggleBlackout');
        model.coverPressed('blackout');
      },
    ],
    [
      2,
      'Wallpaper',
      () => {
        press('toggleWallpaper');
        model.coverPressed('wallpaper');
      },
    ],
    [
      3,
      'Clear all',
      () => {
        press('clearAll');
        model.clearAll();
      },
    ],
    [
      3,
      'Put it back',
      () => {
        press('putBack');
        model.putBack();
      },
    ],
    [
      2,
      'Next item',
      () => {
        press('nextItem');
        if (model.at.row) model.nextRow(1);
      },
    ],
    [
      2,
      'Previous item',
      () => {
        press('previousItem');
        if (model.at.row) model.nextRow(-1);
      },
    ],
    [
      5,
      'a slide in a list a moment old',
      () => {
        const index = upTo(list.slides.length);
        const slide = list.slides[index];
        // An order of its own is its row's: with the row gone, the presentation's own from the next change on.
        if (!slide || (list.row?.gone && list.pres.includes('@'))) return;
        press({
          type: 'goLive',
          presentationId: presOf(list.pres),
          slideIndex: index,
          slideId: slide.id,
          arrangementId: list.pres.split('@')[1] ?? null,
          playlist: list.row ? { playlistId: 'pl', itemId: list.row.id } : null,
        });
        model.press(list.pres, slide.id, index, list.row);
      },
    ],
    [
      5,
      'the list read again',
      () => {
        const rows = model.rows.filter((r) => !r.gone && r.item?.kind === 'presentation');
        const row = random() < 0.2 ? null : (rows[upTo(rows.length)] ?? null);
        const pres = (row && model.orderOf(row)) ?? 'q';
        list = { pres, row, slides: model.living(pres) };
      },
    ],
    [
      3,
      'a row',
      () => {
        const row = model.rows[upTo(model.rows.length)];
        if (!row) return;
        press({ type: 'playItem', playlistId: 'pl', itemId: row.id });
        model.pressRow(row);
      },
    ],
    [
      4,
      'the phone hears',
      () => {
        phone = { rev: engine.rev, show: shown() };
      },
    ],
    [
      6,
      'a phone’s Next',
      () => {
        const within = random() < 0.5 && model.at.pres !== null;
        const before = shown();
        const did = press({
          type: 'next',
          rev: phone.rev,
          session: engine.session,
          ...(within ? { within: presOf(model.at.pres ?? '') } : {}),
        });
        // Two people pressing Next at once move one slide: pressed at what is no longer up, it does nothing.
        if (phone.show !== before) expect(did, 'a phone a moment behind').toMatchObject({ changed: false });
        if (did.ok && did.changed) model.next(within);
        else if (phone.show === before && phone.rev === engine.rev)
          expect(model.step(1, within), 'a phone’s Next was lost').toBeNull();
      },
    ],
    [
      2,
      'a phone’s Back',
      () => {
        if (model.at.pres === null) return;
        press({ type: 'back', within: presOf(model.at.pres) });
        model.back(null, true);
      },
    ],
    [
      5,
      'words mended, or imported anew',
      () => {
        const pres = ['p', 'q', 'r'][upTo(3)] ?? 'p';
        const slides = model.living(pres);
        const slide = random() < 0.4 ? slides.find((s) => s === upNow()) : slides[upTo(slides.length)];
        if (!slide) return;
        const was = slide.words;
        slide.words = `w${String((made += 1))}`;
        changedSlides(pres, random() < 0.4);
        undo.push(() => {
          slide.words = was;
          changedSlides(pres);
        });
      },
    ],
    [
      6,
      'a slide deleted',
      () => {
        const pres =
          random() < 0.6 && model.at.pres !== null
            ? presOf(model.at.pres)
            : (['p', 'q', 'r'][upTo(3)] ?? 'p');
        const slides = model.living(pres);
        const kind = random();
        const shown = upNow();
        const live = slides.findIndex((s) => s === shown);
        const slide =
          slides[kind < 0.4 && live >= 0 ? live : kind < 0.7 && live >= 0 ? live + 1 : upTo(slides.length)];
        if (!slide || slides.length < 2 || stirred.has(slide)) return;
        // Its places in the row's own order go with it; never its last ones, as the row then plays every slide.
        const places = model.living('r@x');
        if (places.some((s) => s.of === slide && stirred.has(s)) || places.every((s) => s.of === slide))
          return;
        slide.gone = true;
        changedSlides(pres);
        undo.push(() => {
          slide.gone = false;
          changedSlides(pres);
        });
      },
    ],
    [
      6,
      'a slide put in',
      () => {
        const pres =
          random() < 0.6 && model.at.pres !== null
            ? presOf(model.at.pres)
            : (['p', 'q', 'r'][upTo(3)] ?? 'p');
        const slide = newSlideOf(pres);
        put(model.pres.get(pres) ?? [], slide, upTo(model.living(pres).length + 1));
        changedSlides(pres);
        undo.push(() => {
          slide.gone = true;
          changedSlides(pres);
        });
      },
    ],
    [
      4,
      'a slide moved',
      () => {
        const pres = ['p', 'q', 'r'][upTo(3)] ?? 'p';
        const all = model.pres.get(pres) ?? [];
        if (!movable(all, model.at.pres === pres ? model.at.slide : null)) return;
        const slide = model.living(pres)[upTo(model.living(pres).length)];
        if (!slide) return;
        stir('slide');
        all.splice(all.indexOf(slide), 1);
        put(all, slide, upTo(model.living(pres).length + 1));
        changedSlides(pres);
        undo.length = 0;
      },
    ],
    [
      1,
      'a presentation replaced',
      () => {
        const pres = ['p', 'q'][upTo(2)] ?? 'p';
        // Each of them first with every slide replaced, twice, and undone, nothing pressed meanwhile: as if never done.
        for (const id of ['p', 'q', 'r']) {
          for (const many of [1 + (made % 4), 1 + (made % 3)]) {
            // Each time slides of its own, as an import's are: the same ones again are an Undo.
            const others = Array.from({ length: many }, () =>
              textSlide(`other${String((other += 1))}`, 'other'),
            );
            source.set(id, others, [], id === 'r' ? { arrangements: { x: others.map((_, i) => i) } } : {});
            engine.refreshLive(id);
          }
          changedSlides(id);
        }
        const old = model.pres.get(pres) ?? [];
        const now = Array.from({ length: 1 + upTo(6) }, () => newSlideOf(pres));
        // Each is the one at its number now; one gone before that is gone still, from the same place.
        const all: Slide[] = [];
        let i = 0;
        for (const slide of old)
          if (slide.gone) all.push(slide);
          else {
            slide.now = now[Math.min(i, now.length - 1)];
            slide.gone = true;
            all.push(...now.slice(i, i + 1));
            i += 1;
          }
        model.pres.set(pres, [...all, ...now.slice(i)]);
        changedSlides(pres, true);
        undo.length = 0;
      },
    ],
    [
      3,
      'a row taken out',
      () => {
        const rows = model.rows.filter((r) => !r.gone);
        const row = random() < 0.5 && model.at.row?.gone === false ? model.at.row : rows[upTo(rows.length)];
        if (!row || rows.length < 3 || stirred.has(row)) return;
        // Nor what stands between one gone that may come back and a row put in since: that one is beside it then.
        if ([...model.oops, ...model.nexts].some(({ at }) => at.row?.gone && stirred.has(at.row))) return;
        row.gone = true;
        changedRows();
        undo.push(() => {
          row.gone = false;
          changedRows();
        });
      },
    ],
    [
      2,
      'a row put in',
      () => {
        const item =
          random() < 0.5 ? picture(`i-n${String((made += 1))}`) : deck(`i-n${String((made += 1))}`, 'r');
        stir('row');
        put(model.rows, newRow(item), upTo(model.rows.filter((r) => !r.gone).length + 1));
        changedRows();
      },
    ],
    [
      2,
      'a row moved',
      () => {
        const rows = model.rows.filter((r) => !r.gone);
        const row = rows[upTo(rows.length)];
        if (!row || !movable(model.rows, model.at.row)) return;
        stir('row');
        model.rows.splice(model.rows.indexOf(row), 1);
        put(model.rows, row, upTo(rows.length));
        changedRows();
        undo.length = 0;
      },
    ],
    [
      2,
      'every slide hidden',
      () => {
        const pres = ['p', 'q'][upTo(2)] ?? 'p';
        const slides = model.living(pres);
        if (slides.length === 0 || slides.some((s) => stirred.has(s))) return;
        for (const slide of slides) slide.gone = true;
        changedSlides(pres);
        undo.push(() => {
          for (const slide of slides) slide.gone = false;
          changedSlides(pres);
        });
      },
    ],
    [
      2,
      'a chorus taken out of its row’s own order',
      () => {
        const all = model.pres.get('r@x') ?? [];
        const living = model.living('r@x');
        // Between two verses, so it is plain which of its places went.
        const places = living.filter(
          (s, i) =>
            s.of === chorus &&
            [living[i - 1], living[i + 1]].every((beside) => beside && beside.of !== chorus),
        );
        const place = places[upTo(places.length)];
        if (!place || all.length === 0 || stirred.has(place)) return;
        place.gone = true;
        changedSlides('r');
        undo.push(() => {
          place.gone = false;
          changedSlides('r');
        });
      },
    ],
    [
      1,
      'stopped unexpectedly, and started again',
      () => {
        if (model.at.row?.gone && model.at.pres?.includes('@')) return;
        const saved = stopped(engine);
        transport = new RecordingTransport();
        waiting = [];
        engine = new ShowEngine(source, transport, tick, playlists, options);
        engine.restore(JSON.parse(JSON.stringify(saved)) as typeof saved);
        mirror = new EngineMirror();
        mirror.apply(engine.snapshot());
        heard = transport.messages.length;
        model.restart();
        phone = { rev: engine.rev, show: shown() };
      },
    ],
    [
      4,
      'Undo of the last change',
      () => {
        const { among, pres } = model.at;
        const rows = model.rows.filter((r) => !r.gone).length;
        undo.pop()?.();
        // A row back is one put in, to what Oops may bring back.
        if (model.rows.filter((r) => !r.gone).length > rows) stir('row');
        // One put back beside the deleted one up, that it was never in a list with: before or after it, either is right.
        if (!model.at.slide || pres === null) return;
        model.at = { ...model.at, among: among ?? [] };
        cameBack();
        model.at = { ...model.at, among: model.living(pres) };
      },
    ],
    [
      music ? 5 : 0,
      'the music starts',
      () => {
        const loop = random() < 0.2;
        const tracks = TRACKS.map((mediaId) => ({ mediaId, title: mediaId }));
        press({
          type: 'playMusic',
          music: { playlistId: 'm', name: 'Music', tracks, loop, shuffle: false },
          index: 0,
        });
        model.startMusic('t1');
      },
    ],
    [
      music ? 9 : 0,
      'time goes by',
      () => {
        pass(1000 + upTo(random() < 0.3 ? 200_000 : 40_000));
      },
    ],
  ];
  const total = turns.reduce((sum, [weight]) => sum + weight, 0);
  for (let i = 0; i < count; i += 1) {
    let left = random() * total;
    const turn = turns.find(([weight]) => (left -= weight) < 0) ?? turns[0];
    if (!turn) return;
    log.push(turn[1]);
    const where = () => `seed ${String(seed)}, order ${String(i)}: ${log.slice(-8).join(' > ')}`;
    try {
      if (music) pass(50);
      turn[2]();
      hear();
      const { slide } = engine.current.layers;
      const live = engine.current.live;
      const next = engine.current.next;
      const row =
        slide && live.presentationId !== null && live.goneAt === undefined
          ? [
              source.order(live.presentationId, live.arrangementId)?.slides[live.slideIndex ?? -1]?.id,
              live.slideIndex,
            ]
          : null;
      expect({
        slide: slide && [slide.presentationId, slide.slide.id, wordsOf(slide.slide)],
        picture:
          engine.current.layers.background?.kind === 'media'
            ? engine.current.layers.background.mediaId
            : null,
        sound: engine.current.layers.audio?.mediaId ?? null,
        cover: engine.current.blackout ? 'blackout' : engine.current.wallpaper ? 'wallpaper' : null,
        upNext:
          next?.kind === 'slide'
            ? `${next.slide.id}${next.step === undefined ? '' : ` click ${String(next.step)}`}`
            : next?.kind === 'media'
              ? next.mediaId
              : null,
        click: slide ? stepOf(slide) : 0,
        liveRow: row,
        fromRow: live.playlist?.itemId ?? null,
        oops: engine.current.canOops ?? false,
        putBack: engine.current.canPutBack,
      }).toEqual({
        slide: model.up.slide && [model.up.slide.pres, model.up.slide.id, model.up.slide.words],
        picture: model.up.picture,
        sound: model.up.sound ?? null,
        cover: model.cover,
        upNext: model.promised(),
        click: model.up.slide ? (model.at.step ?? 0) : 0,
        liveRow: model.liveRow(),
        fromRow: model.at.row?.id ?? null,
        oops: model.oopsLeft().length > 0,
        putBack: model.cleared !== null,
      });
      for (; heard < transport.messages.length; heard += 1) {
        const message = transport.messages[heard];
        if (message) expect(mirror.apply(message)).toBe('applied');
      }
      expect(mirror.state, 'every window shows the same').toEqual(engine.current);
    } catch (error) {
      if (error instanceof Error) error.message = `${where()}\n${error.message}`;
      throw error;
    }
  }
}

/** One evening of Repeat Slides, its pictures taken out, put in and put back by others while it goes round. */
function goingRound(seed: number, count: number): void {
  const random = mulberry32(seed);
  const upTo = (n: number) => Math.floor(random() * n);
  let made = 0;
  const newPicture = (): Entry => ({ id: `i${String((made += 1))}`, gone: false });
  const pictures = Array.from({ length: 1 + upTo(4) }, newPicture);
  const living = () => pictures.filter((e) => !e.gone);
  const repeating = new RepeatSlides({
    playlist: () => ({ name: 'Placeholder pictures', settings: DEFAULT_REPEAT }),
    items: () => living().map(({ id }) => picture(id)),
    slides: new MemorySlideSource(),
  });
  let due = null as (() => void) | null;
  let clock = 1000;
  const engine = new ShowEngine(
    { order: (id) => repeating.order(id) },
    new RecordingTransport(),
    () => (clock += 1),
    new MemoryPlaylistSource(),
    {
      repeatName: () => 'Placeholder pictures',
      schedule: (_ms, run) => {
        due = run;
        return () => {
          if (due === run) due = null;
        };
      },
    },
  );
  engine.dispatch({ type: 'startRepeat', playlistId: 'round' });
  let up = pictures[0];
  /** The one after it (1) or before it (-1), going round; null when there is no other. */
  const beside = (delta: 1 | -1): Entry | null => {
    const at = pictures.findIndex((e) => e === up);
    for (let i = 1; i <= pictures.length; i += 1) {
      const e = pictures[(at + delta * i + pictures.length * 2) % pictures.length];
      if (e && !e.gone) return e === up ? null : e;
    }
    return null;
  };
  const undo: Entry[] = [];
  const log: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const turn = upTo(10);
    let changed = false;
    if (turn < 4) {
      log.push('its seconds are up');
      const run = due;
      if (run) {
        up = beside(1) ?? up;
        run();
      }
    } else if (turn < 6) {
      const delta = turn === 4 ? 1 : -1;
      log.push(delta > 0 ? 'Next' : 'Back');
      up = beside(delta) ?? up;
      engine.dispatch({ type: delta > 0 ? 'next' : 'previous' });
    } else if (turn < 8) {
      log.push('one taken out');
      const gone = random() < 0.6 && up?.gone === false ? up : living()[upTo(living().length)];
      if (gone) {
        gone.gone = true;
        undo.push(gone);
        changed = true;
      }
    } else if (turn === 8) {
      log.push('one put in');
      const before = living()[upTo(living().length + 1)];
      // Never just beside one gone while it is up: before or after it, either is right.
      if (pictures.length < 9 && up?.gone === false) {
        pictures.splice(before ? pictures.indexOf(before) : pictures.length, 0, newPicture());
        changed = true;
      }
    } else {
      log.push('Undo');
      const back = undo.pop();
      if (back) {
        back.gone = false;
        changed = true;
      }
    }
    if (changed) {
      engine.reorderLive();
      engine.refreshNext();
    }
    const { layers, next, autoAdvance } = engine.current;
    const coming = beside(1);
    expect(
      {
        up: layers.slide?.slide.id,
        next: next?.kind === 'slide' ? next.slide.id : null,
        goesOn: autoAdvance !== null && due !== null,
      },
      `seed ${String(seed)}, order ${String(i)}: ${log.slice(-8).join(' > ')}; ${pictures.map((e) => `${e.id}${e.gone ? '-' : ''}`).join(' ')}`,
    ).toEqual({
      up: `${up?.id ?? ''}/picture`,
      next: coming && `${coming.id}/picture`,
      goesOn: coming !== null,
    });
  }
}

describe('everyone at once, by seed', () => {
  const nights = Number(process.env['CROWD_NIGHTS'] ?? 60);
  const first = Number(process.env['CROWD_SEED'] ?? 31_000);
  it(`${String(nights)} nights of 120 orders from seed ${String(first)}: the hall, Up next, LIVE, Back and Oops as the manual says`, () => {
    for (let seed = first; seed < first + nights; seed += 1) night(seed, 120);
  });
  it(`${String(nights)} nights with music from seed ${String(first)}: a playlist that runs out, slides' own sounds, and no press lost to either`, () => {
    for (let seed = first; seed < first + nights; seed += 1) night(seed, 120, true);
  });
  it(`${String(nights)} evenings of Repeat Slides from seed ${String(first)}: it goes round whatever is taken out, to what Up next said`, () => {
    for (let seed = first; seed < first + nights; seed += 1) goingRound(seed, 120);
  });
});
