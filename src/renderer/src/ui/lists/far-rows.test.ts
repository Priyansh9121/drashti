import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followFarRows } from './far-rows';

/*
 * alpha.31: the browser went through all 100,000 elements of a playlist of 300 rows at every frame in which anything in
 * the window changed. Rows more than a screenful out of sight are marked, for it to leave their insides out. On a small
 * page of the test's own (the unit tests have none), whose watchers say what they saw when the test says.
 */

interface Entry {
  target: Row;
  isIntersecting: boolean;
  boundingClientRect: { width: number; height: number };
  time: number;
}
let clock = 1;
let watched = new Set<Row>();
let say: (seen: Entry[]) => void = () => undefined;
let changed: (records: object[]) => void = () => undefined;
let sized: (seen: { target: Row; contentRect: { height: number } }[]) => void = () => undefined;
let frame: () => void = () => undefined;
let given: { root?: unknown; rootMargin?: string } = {};
let ended = 0;

class Row {
  parentElement: Row | null = null;
  children: Row[] = [];
  attributes = new Map<string, string>();
  clientWidth = 600;
  style = { contain: '', containIntrinsicHeight: '', width: '', clipPath: '' };
  constructor(id?: string) {
    if (id !== undefined) this.attributes.set('data-item-row', id);
  }
  add(...these: Row[]) {
    for (const one of these) one.parentElement = this;
    this.children.push(...these);
    return this;
  }
  hasAttribute = (name: string) => this.attributes.has(name);
  setAttribute = (name: string, value: string) => void this.attributes.set(name, value);
  removeAttribute = (name: string) => void this.attributes.delete(name);
  closest(): Row | null {
    return this.attributes.has('data-item-row') ? this : (this.parentElement?.closest() ?? null);
  }
}

let list = new Row();
let stop: () => void = () => undefined;
const inside = new Map<Row, Row>();
const row = (id: string) => {
  const part = new Row();
  const made = new Row(id).add(part);
  inside.set(made, part);
  return made;
};
const seen = (target: Row, isIntersecting: boolean, height = 900, time = ++clock): Entry => ({
  target,
  isIntersecting,
  boundingClientRect: { width: 600, height },
  time,
});
const far = () =>
  list.children.filter((one) => one.hasAttribute('data-far')).map((one) => list.children.indexOf(one));
const change = (target: Row, addedNodes: Row[] = [], removedNodes: Row[] = []) => {
  clock++;
  changed([{ target, addedNodes, removedNodes }]);
};

beforeEach(() => {
  clock = 1;
  ended = 0;
  watched = new Set();
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('Element', Row);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(then: typeof say, options: typeof given) {
        say = then;
        given = options;
      }
      observe = (one: Row) => watched.add(one);
      unobserve = (one: Row) => watched.delete(one);
      disconnect = () => ended++;
    },
  );
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(then: typeof changed) {
        changed = then;
      }
      observe = () => undefined;
      disconnect = () => ended++;
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(then: typeof sized) {
        sized = then;
      }
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => ended++;
    },
  );
  frame = () => undefined;
  vi.stubGlobal('requestAnimationFrame', (then: () => void) => {
    frame = then;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    frame = () => undefined;
  });
  list = new Row().add(row('a'), row('b'), row('c'), new Row());
  stop = followFarRows(list as unknown as HTMLElement, 'data-item-row');
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a long list’s rows far out of sight', () => {
  it('are marked, as high as they were, once a screenful away; what is near never is', () => {
    expect(given).toEqual({ root: list, rootMargin: '100% 0px' });
    const [a, b, c] = list.children as [Row, Row, Row];
    // The rows alone are watched, not the list's other parts.
    expect([...watched]).toEqual([a, b, c]);
    say([seen(a, true), seen(b, false, 812.5), seen(c, false, 44)]);
    // A row with its name alone holds next to nothing.
    expect(far()).toEqual([1]);
    expect(b.style).toEqual({
      contain: 'strict',
      containIntrinsicHeight: '812.5px',
      width: '600px',
      clipPath: 'inset(0)',
    });
    say([seen(b, true, 812.5)]);
    expect(far()).toEqual([]);
    expect(b.style).toEqual({ contain: '', containIntrinsicHeight: '', width: '', clipPath: '' });
  });

  it('one whose slides come, go or fold takes its own height again, and is looked at anew', () => {
    const [, b] = list.children as [Row, Row];
    say([seen(b, false, 812)]);
    watched.delete(b);
    change(inside.get(b) ?? b);
    expect(far()).toEqual([]);
    expect(watched.has(b)).toBe(true);
    // What was seen before that change says its old height: not taken.
    say([seen(b, false, 812, clock - 1)]);
    expect(far()).toEqual([]);
    say([seen(b, false, 1624)]);
    expect(b.style.containIntrinsicHeight).toBe('1624px');
  });

  it('a row put in is followed, one taken out is not any more', () => {
    const [a] = list.children as [Row];
    const d = row('d');
    list.add(d);
    change(list, [d]);
    expect(watched.has(d)).toBe(true);
    list.children = list.children.filter((one) => one !== a);
    a.parentElement = null;
    change(list, [], [a]);
    expect(watched.has(a)).toBe(false);
  });

  it('a list made wider or narrower gives each row its own height again; one only made higher does not', () => {
    say(list.children.slice(0, 3).map((one) => seen(one, false)));
    expect(far()).toEqual([0, 1, 2]);
    sized([{ target: list, contentRect: { height: 700 } }]);
    frame();
    expect(far()).toEqual([0, 1, 2]);
    list.clientWidth = 500;
    sized([{ target: list, contentRect: { height: 700 } }]);
    frame();
    expect(far()).toEqual([]);
  });

  // alpha.33: at each step of a zoom every row of the playlist, seen or not, was laid out anew.
  it('while the window is made larger or smaller, the rows out of sight are let be until its size stands still', async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const system = new EventTarget();
    vi.stubGlobal('window', system);
    const { followFarRows: follow } = await import('./far-rows');
    stop();
    stop = follow(list as unknown as HTMLElement, 'data-item-row');
    say(list.children.slice(0, 3).map((one) => seen(one, false)));
    const step = (width: number) => {
      clock += 16;
      system.dispatchEvent(new Event('resize'));
      list.clientWidth = width;
      sized([{ target: list, contentRect: { height: 700 } }]);
      frame();
      vi.advanceTimersByTime(16);
    };
    for (let width = 610; width <= 900; width += 10) step(width);
    expect(far()).toEqual([0, 1, 2]);
    expect(list.children[0]?.style.width).toBe('600px');
    clock += 200;
    vi.advanceTimersByTime(200);
    expect(far()).toEqual([]);
    expect(list.children[0]?.style.width).toBe('');
    vi.useRealTimers();
  });

  it('a list laid out otherwise, which a row in sight shows by its height, gives each row its own again', () => {
    const [a, b, c] = list.children as [Row, Row, Row];
    const high = (target: Row, height: number) => ({ target, contentRect: { height } });
    sized([high(a, 900), high(b, 900), high(c, 900)]);
    say([seen(a, true), seen(b, false), seen(c, false)]);
    frame();
    expect(far()).toEqual([1, 2]);
    // Its slides folded: that is this row's alone.
    change(inside.get(a) ?? a);
    sized([high(a, 48)]);
    frame();
    expect(far()).toEqual([1, 2]);
    sized([high(a, 60)]);
    frame();
    expect(far()).toEqual([]);
  });

  it('once it ends no row is marked, and nothing is watched', () => {
    say(list.children.slice(0, 3).map((one) => seen(one, false)));
    stop();
    expect(far()).toEqual([]);
    expect(ended).toBe(3);
  });
});
