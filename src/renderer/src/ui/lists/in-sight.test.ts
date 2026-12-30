import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nearing31, watching31 } from './in-sight';

describe('the tiles of a grid', () => {
  type Say = (said: { target: object; isIntersecting: boolean }[]) => void;
  const watchers: { say: Say; how: object; watched: Set<object>; on: boolean }[] = [];
  const list = {};
  const tiles = (many: number) =>
    Array.from({ length: many }, () => ({ closest: (of: string) => (of === 'ul' ? list : null) }) as Element);
  beforeEach(() => {
    watchers.length = 0;
    vi.stubGlobal('IntersectionObserver', function (this: object, say: Say, how: object) {
      const one = { say, how, watched: new Set<object>(), on: true };
      watchers.push(one);
      Object.assign(this, {
        observe: (part: object) => one.watched.add(part),
        unobserve: (part: object) => one.watched.delete(part),
        disconnect: () => (one.on = false),
      });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('have one watcher for all of them, and each is told once, as it comes near', () => {
    const nearing = nearing31('ul', 400);
    const all = tiles(3000);
    const told: number[] = [];
    all.forEach((tile, i) => nearing(tile, () => told.push(i)));
    expect(watchers).toHaveLength(1);
    expect(watchers[0]?.how).toEqual({ root: list, rootMargin: '400px 0px' });
    const says = (i: number, isIntersecting: boolean) => ({ target: all[i] ?? {}, isIntersecting });
    watchers[0]?.say([
      says(0, true),
      says(1, false),
      says(2, true),
      says(2, false),
      says(3, false),
      says(3, true),
    ]);
    expect(told).toEqual([0, 3]);
    watchers[0]?.say([says(0, true), says(2, true)]);
    expect(told).toEqual([0, 3, 2]);
    expect(watchers[0]?.watched.size).toBe(2997);
  });

  it('are told screenfuls ahead of what scrolls round them, whichever it is, a list of tiles with one watcher', () => {
    vi.stubGlobal('getComputedStyle', (of: { overflowY?: string }) => ({
      overflowY: of.overflowY ?? 'visible',
    }));
    const scrolls = { overflowY: 'auto', parentElement: { parentElement: null } };
    const tile = () =>
      ({ parentElement: { overflowY: 'hidden', parentElement: scrolls } }) as unknown as Element;
    const watching = watching31(null, { screenfuls: 3 });
    watching(tile(), () => undefined);
    watching(tile(), () => undefined);
    watching({ parentElement: null } as Element, () => undefined);
    expect(watchers.map((one) => one.how)).toEqual([
      { root: scrolls, rootMargin: '300% 0px' },
      { root: null, rootMargin: '300% 0px' },
    ]);
  });

  it('that stand fixed over the page are told of by the page, not by what scrolls behind them', () => {
    vi.stubGlobal('getComputedStyle', (of: { overflowY?: string; position?: string }) => ({
      overflowY: of.overflowY ?? 'visible',
      position: of.position ?? 'static',
    }));
    const scrolls = { overflowY: 'auto', parentElement: null };
    const fixed = { position: 'fixed', parentElement: scrolls };
    const watching = watching31(null, { screenfuls: 1 });
    watching(fixed as unknown as Element, () => undefined);
    watching({ parentElement: fixed } as unknown as Element, () => undefined);
    expect(watchers.map((one) => one.how)).toEqual([{ root: null, rootMargin: '100% 0px' }]);
  });

  it('go by the last word of a busy page, which says in one go all that has been', () => {
    const watching = watching31(null);
    const [one, other] = tiles(2) as [Element, Element];
    const told: [string, boolean][] = [];
    const leave = watching(one, (inSight) => told.push(['one', inSight]));
    watching(other, (inSight) => told.push(['other', inSight]));
    expect(watchers).toHaveLength(1);
    expect(watchers[0]?.how).toEqual({ root: null, rootMargin: '0px 0px' });
    watchers[0]?.say([
      { target: one, isIntersecting: false },
      { target: other, isIntersecting: true },
      { target: one, isIntersecting: true },
      { target: other, isIntersecting: false },
    ]);
    expect(told).toEqual([
      ['one', true],
      ['other', false],
    ]);
    watchers[0]?.say([]);
    expect(told).toHaveLength(2);
    // Told again at every change, until it is left.
    watchers[0]?.say([{ target: one, isIntersecting: false }]);
    expect(told.at(-1)).toEqual(['one', false]);
    leave();
    watchers[0]?.say([{ target: one, isIntersecting: true }]);
    expect(told).toHaveLength(3);
  });

  it('of a long list’s rows are watched once their row is near, and drawn at once where the list has jumped to', () => {
    const at = (top: number) => ({ top, bottom: top + 100, height: 100 });
    let scrolled = () => undefined as unknown;
    const scrolls = {
      overflowY: 'auto',
      parentElement: null,
      scrollTop: 0,
      clientHeight: 600,
      getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
      addEventListener: (_: string, then: () => void) => (scrolled = then),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('getComputedStyle', (of: { overflowY?: string }) => ({ overflowY: of.overflowY ?? '' }));
    const looked = vi.fn();
    const slides = Array.from({ length: 300 }, (_, n) => {
      const row = {
        parentElement: scrolls,
        getBoundingClientRect: () => at(n * 200 - scrolls.scrollTop),
      };
      return Array.from({ length: 20 }, () => ({
        parentElement: row,
        closest: () => row,
        getBoundingClientRect: () => {
          looked();
          return row.getBoundingClientRect();
        },
      })) as unknown as Element[];
    });
    const jumped = vi.fn((say: () => void) => {
      say();
    });
    const watching = watching31(null, { screenfuls: 1, rows: 'li', jumped });
    const told: number[] = [];
    const leave = slides.map((its, n) => its.map((slide) => watching(slide, (is) => is && told.push(n))));
    const [ofSlides, ofRows] = watchers;
    expect(watchers.map((one) => one.how)).toEqual([
      { root: scrolls, rootMargin: '100% 0px' },
      { root: scrolls, rootMargin: '200% 0px' },
    ]);
    expect([ofRows?.watched.size, ofSlides?.watched.size]).toEqual([300, 0]);
    const row = (n: number) => slides[n]?.[0]?.closest('li') ?? {};
    ofRows?.say([
      { target: row(0), isIntersecting: true },
      { target: row(1), isIntersecting: true },
      { target: row(2), isIntersecting: false },
    ]);
    expect(ofSlides?.watched).toEqual(new Set([...(slides[0] ?? []), ...(slides[1] ?? [])]));
    // Those of them that are near already are told so at once.
    expect(told).toEqual([...Array<number>(20).fill(0), ...Array<number>(20).fill(1)]);
    told.length = 0;
    looked.mockClear();
    ofRows?.say([{ target: row(0), isIntersecting: false }]);
    expect(ofSlides?.watched).toEqual(new Set(slides[1]));
    // Gone on at once to the rows 100 to 102: they and those half a screenful round them, of 6,000 slides.
    scrolls.scrollTop = 20_000;
    scrolled();
    expect([...new Set(told)]).toEqual([99, 100, 101, 102, 103, 104]);
    expect(looked).toHaveBeenCalledTimes(6 * 20);
    // One watched, and one far off, go: and with the last, all of it.
    leave[1]?.forEach((go) => {
      go();
    });
    expect([ofRows?.watched.size, ofSlides?.watched.size]).toEqual([299, 0]);
    leave.flat().forEach((go) => {
      go();
    });
    expect([ofRows?.on, ofSlides?.on]).toEqual([false, false]);
    expect(scrolls.removeEventListener).toHaveBeenCalledOnce();
  });

  it('are left alone once they are gone, and the watcher goes with the last', () => {
    const nearing = nearing31('ul', 400);
    const [one, other] = tiles(2) as [Element, Element];
    const told = vi.fn();
    const leave = [nearing(one, told), nearing(other, told)];
    leave[0]?.();
    watchers[0]?.say([{ target: one, isIntersecting: true }]);
    expect(told).not.toHaveBeenCalled();
    expect(watchers[0]?.on).toBe(true);
    leave[1]?.();
    expect(watchers[0]?.on).toBe(false);
    // Another tile, as the search finds more: watched anew.
    nearing(one, told);
    watchers[1]?.say([{ target: one, isIntersecting: true }]);
    expect(told).toHaveBeenCalledOnce();
  });

  it('of two lists at once each have their own list’s watcher', () => {
    const nearing = nearing31('ul', 400);
    const other = {};
    const told = vi.fn();
    const [here] = tiles(1);
    if (here) nearing(here, vi.fn());
    const there = { closest: () => other } as unknown as Element;
    nearing(there, told);
    expect(watchers.map((one) => one.how)).toEqual(
      [list, other].map((root) => ({ root, rootMargin: '400px 0px' })),
    );
    watchers[1]?.say([{ target: there, isIntersecting: true }]);
    expect(told).toHaveBeenCalledOnce();
    expect(watchers.map((one) => one.on)).toEqual([true, false]);
  });
});
