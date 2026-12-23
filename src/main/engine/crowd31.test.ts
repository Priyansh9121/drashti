import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import { EngineMirror } from '../../shared/engine/mirror';
import type { RenderSlide } from '../../shared/model';
import { type Entry, Model, mulberry32, type Row, type Slide } from '../../../tests/e2e/crowd-model31';
import { MemoryPlaylistSource, type PlayItem } from './playlist-source';
import { ShowEngine } from './show-engine';
import { MemorySlideSource } from './slide-source';
import { RecordingTransport, textSlide } from './testing';

/*
 * Three helpers and one show (alpha.31, the hard testing's field "crowd"): the operator's keys and mouse, a clicker and a
 * phone all press while others edit, delete, add, move and replace what is up, what comes next and the playlist's rows.
 * First each fault it found, by itself; then thousands of orders by seed against a small show of this file's own, written
 * from the manual (docs/manual/live.md, keys.md, phones.md), never from the engine: what is in the hall, what Up next
 * promises and what then comes, which row is LIVE, and what Back, Oops and Put it back bring.
 */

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

it('a row pressed in a list a moment old puts up its own slide, not the one now at its number', () => {
  const s = show();
  s.edit('ACDE');
  s.press({ ...PRESS_ROW(3), slideId: 'D' } as EngineCommand);
  expect(s.hall()).toBe('D');
  // Deleted, or its presentation replaced: the one in its place, so no press is lost.
  s.press({ ...PRESS_ROW(1), slideId: 'B' } as EngineCommand);
  expect(s.hall()).toBe('C');
});

/** One night's orders: `count` presses and changes by everyone, checked against the model after each. */
function night(seed: number, count: number): void {
  const random = mulberry32(seed);
  const upTo = (n: number) => Math.floor(random() * n);
  const model = new Model();
  let made = 0;
  const newSlide = (): Slide => ({ id: `s${String((made += 1))}`, gone: false, words: `w${String(made)}` });
  for (const pres of ['p', 'q', 'r']) model.pres.set(pres, Array.from({ length: 2 + upTo(5) }, newSlide));
  const newRow = (item: PlayItem | null): Row => ({
    id: item?.id ?? `row${String((made += 1))}`,
    gone: false,
    item,
  });
  model.rows = [
    newRow(null),
    newRow(deck('i-p', 'p')),
    newRow(picture('i-1')),
    newRow(null),
    newRow(deck('i-q', 'q')),
    newRow(deck('i-p2', 'p')),
    newRow(picture('i-2')),
    newRow(deck('i-r', 'r')),
  ];
  const source = new MemorySlideSource();
  const playlists = new MemoryPlaylistSource();
  const read = (pres: string) => {
    source.set(
      pres,
      model.living(pres).map((s) => textSlide(s.id, s.words)),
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
  for (const pres of model.pres.keys()) read(pres);
  readRows();
  let clock = 1000;
  const transport = new RecordingTransport();
  const engine = new ShowEngine(source, transport, () => (clock += 1), playlists);
  const mirror = new EngineMirror();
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
    JSON.stringify([model.up, model.at.slide?.id, model.at.row?.id, model.cover, model.promised()]);
  phone.show = shown();
  const undo: (() => void)[] = [];

  const press = (command: EngineCommand | EngineCommand['type']) =>
    engine.dispatch(typeof command === 'string' ? ({ type: command } as EngineCommand) : command);
  const changedSlides = (pres: string) => {
    read(pres);
    model.libraryChanged(pres);
    engine.refreshLive(pres);
  };
  const changedRows = () => {
    readRows();
    model.libraryChanged(null);
    engine.reorderLive();
    engine.refreshNext();
  };
  /** Where a slide or a row put in at the living place `i` goes: just before the one there now. */
  const put = <T extends Entry>(into: T[], entry: T, i: number) => {
    const living = into.filter((e) => !e.gone);
    const before = living[i];
    into.splice(before ? into.indexOf(before) : into.length, 0, entry);
  };
  /** A move beside what is gone but still counted from leaves two right answers: only where none is. */
  const movable = (entries: Entry[], from: Entry | null) =>
    !entries.some(
      (e) => e.gone && (e === from || model.oops.some((o) => o.at.slide === e || o.at.row === e)),
    );

  /**
   * What Oops or Back may bring back while others were moved about it (a row, or one put in beside it): deleted after
   * that, where it stood among them is told by the order it was in or by the new one, and either is right. Not deleted.
   */
  const stirred = new Set<Entry | null>();
  const stir = (which: 'slide' | 'row') => {
    for (const { at } of [...model.oops, ...model.nexts]) stirred.add(at[which]);
  };

  /** Oops, or Back, to a slide whose presentation was replaced since: no place in the new version is its own. */
  const cameBack = () => {
    const { live } = engine.current;
    // Deleted from the new version too: gone from the place it had there, as any slide deleted.
    if (live.presentationId !== null && live.goneAt === undefined) {
      const slides = model.living(live.presentationId);
      if (model.at.slide?.gone && !slides.some((s) => model.at.among?.includes(s)))
        model.at = { ...model.at, slide: slides[live.slideIndex ?? 0] ?? null };
    }
    // Deleted since, and others put in just beside it meanwhile: whether before or after it nobody can say who was not
    // there. Next brings the new ones or not, but never passes one that was there.
    const { slide, pres, among } = model.at;
    if (!slide?.gone || slide.now || pres === null || live.goneAt === undefined) return;
    const all = model.pres.get(pres) ?? [];
    const living = model.living(pres);
    const mine = all.slice(0, all.indexOf(slide)).filter((s) => !s.gone).length;
    if (mine === live.goneAt) return;
    const between = living.slice(Math.min(mine, live.goneAt), Math.max(mine, live.goneAt));
    expect(
      between.filter((s) => among?.includes(s)).map((s) => s.id),
      'only slides put in since lie between',
    ).toEqual([]);
    all.splice(all.indexOf(slide), 1);
    put(all, slide, live.goneAt);
  };

  const turns: [number, string, () => void][] = [
    [
      12,
      'Next',
      () => {
        const promised = engine.current.next;
        const before = named();
        model.next();
        press('next');
        const id =
          promised?.kind === 'slide'
            ? promised.slide.id
            : promised?.kind === 'media'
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
        press('oops');
        model.takeBack();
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
        if (!slide) return;
        press({
          type: 'goLive',
          presentationId: list.pres,
          slideIndex: index,
          slideId: slide.id,
          arrangementId: null,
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
        const pres = row?.item?.kind === 'presentation' ? row.item.presentationId : 'q';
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
          ...(within ? { within: model.at.pres ?? '' } : {}),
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
        press({ type: 'back', within: model.at.pres });
        model.back(null, true);
      },
    ],
    [
      5,
      'words mended',
      () => {
        const pres = ['p', 'q', 'r'][upTo(3)] ?? 'p';
        const slides = model.living(pres);
        const slide = random() < 0.4 ? slides.find((s) => s === model.at.slide) : slides[upTo(slides.length)];
        if (!slide) return;
        const was = slide.words;
        slide.words = `w${String((made += 1))}`;
        changedSlides(pres);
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
          random() < 0.6 && model.at.pres !== null ? model.at.pres : (['p', 'q', 'r'][upTo(3)] ?? 'p');
        const slides = model.living(pres);
        const kind = random();
        const live = slides.indexOf(model.at.slide as Slide);
        const slide =
          slides[kind < 0.4 && live >= 0 ? live : kind < 0.7 && live >= 0 ? live + 1 : upTo(slides.length)];
        if (!slide || slides.length < 2 || stirred.has(slide)) return;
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
          random() < 0.6 && model.at.pres !== null ? model.at.pres : (['p', 'q', 'r'][upTo(3)] ?? 'p');
        const slide = newSlide();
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
        if (!movable(all, model.at.slide)) return;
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
        const pres = ['p', 'q', 'r'][upTo(3)] ?? 'p';
        const old = model.pres.get(pres) ?? [];
        const now = Array.from({ length: 1 + upTo(6) }, newSlide);
        // Each is the one at its number now; one gone before that is gone still, from the same place.
        const all: Slide[] = [];
        let i = 0;
        for (const slide of old)
          if (slide.gone) all.push(slide);
          else {
            slide.now = now[Math.min(i, now.length - 1)] as Slide;
            slide.gone = true;
            all.push(...now.slice(i, i + 1));
            i += 1;
          }
        model.pres.set(pres, [...all, ...now.slice(i)]);
        changedSlides(pres);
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
    [4, 'Undo of the last change', () => undo.pop()?.()],
  ];
  const total = turns.reduce((sum, [weight]) => sum + weight, 0);
  for (let i = 0; i < count; i += 1) {
    let left = random() * total;
    const turn = turns.find(([weight]) => (left -= weight) < 0) ?? turns[0];
    if (!turn) return;
    log.push(turn[1]);
    const where = () => `seed ${String(seed)}, order ${String(i)}: ${log.slice(-8).join(' > ')}`;
    try {
      turn[2]();
      const { slide } = engine.current.layers;
      const live = engine.current.live;
      const next = engine.current.next;
      const row =
        slide && live.presentationId !== null && live.goneAt === undefined
          ? (source.order(live.presentationId, live.arrangementId)?.slides[live.slideIndex ?? -1]?.id ?? null)
          : null;
      expect({
        slide: slide && [slide.presentationId, slide.slide.id, wordsOf(slide.slide)],
        picture:
          engine.current.layers.background?.kind === 'media'
            ? engine.current.layers.background.mediaId
            : null,
        cover: engine.current.blackout ? 'blackout' : engine.current.wallpaper ? 'wallpaper' : null,
        upNext: next?.kind === 'slide' ? next.slide.id : next?.kind === 'media' ? next.mediaId : null,
        liveRow: row,
        fromRow: live.playlist?.itemId ?? null,
        oops: engine.current.canOops ?? false,
        putBack: engine.current.canPutBack,
      }).toEqual({
        slide: model.up.slide && [model.up.slide.pres, model.up.slide.id, model.up.slide.words],
        picture: model.up.picture,
        cover: model.cover,
        upNext: model.promised(),
        liveRow: model.liveRow(),
        fromRow: model.at.row?.id ?? null,
        oops: model.oops.length > 0,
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

describe('everyone at once, by seed', () => {
  const nights = Number(process.env['CROWD_NIGHTS'] ?? 60);
  const first = Number(process.env['CROWD_SEED'] ?? 31_000);
  it(`${String(nights)} nights of 120 orders from seed ${String(first)}: the hall, Up next, LIVE, Back and Oops as the manual says`, () => {
    for (let seed = first; seed < first + nights; seed += 1) night(seed, 120);
  });
});
