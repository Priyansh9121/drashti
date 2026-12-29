import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installScrollEdges30 } from './scroll-edges';

/*
 * alpha.31: a long playlist draws its rows a few a turn, and at each turn every element of the window was looked through
 * for lists that scroll: 3 s of the 12 it took to draw one of 300 rows. Only what was put in need be. Counted on a
 * small page of the test's own (the unit tests have none).
 */

let looked = 0;
/** How often the page was laid out for a size read after a change. */
let laid = 0;
let written = false;
let frames: (() => void)[] = [];
let changed: (records: object[]) => void = () => undefined;
let resized: () => void = () => undefined;
const watched = new Set<El>();

class El {
  children: El[] = [];
  parentElement: El | null = null;
  attributes = new Map<string, string>();
  scrollTop = 0;
  clientHeight = 100;
  /** `pane`: it scrolls; `apart`: it, and all in it, is never faded; `own`: it alone is not. */
  constructor(public kind: '' | 'pane' | 'apart' | 'own' = '') {}
  get scrollHeight() {
    if (written) laid++;
    written = false;
    return this.children.length * 10;
  }
  get isConnected(): boolean {
    return this === body || (this.parentElement?.isConnected ?? false);
  }
  add(...these: El[]) {
    for (const one of these) one.parentElement = this;
    this.children.push(...these);
    return this;
  }
  matches(selector: string) {
    if (selector.includes('overflow-y-auto')) return this.kind === 'pane' || this.kind === 'own';
    return selector.includes('data-layer') ? this.kind === 'apart' : this.kind === 'own';
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  under(): El[] {
    return this.children.flatMap((c) => [c, ...c.under()]);
  }
  querySelectorAll(selector: string) {
    const all = this.under();
    looked += all.length;
    return all.filter((one) => one.matches(selector));
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    written = true;
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
}
let body = new El();
let stop: () => void = () => undefined;

const frame = () => {
  const now = frames;
  frames = [];
  for (const each of now) each();
  resized();
};
const put = (into: El, ...these: El[]) => {
  into.add(...these);
  changed([{ type: 'childList', target: into, addedNodes: these, removedNodes: [] }]);
};
const take = (one: El) => {
  const from = one.parentElement ?? body;
  from.children = from.children.filter((c) => c !== one);
  one.parentElement = null;
  changed([{ type: 'childList', target: from, addedNodes: [], removedNodes: [one] }]);
};
const wear = (one: El, kind: El['kind']) => {
  one.kind = kind;
  changed([{ type: 'attributes', target: one, addedNodes: [], removedNodes: [] }]);
};
const edges = (one: El) => one.getAttribute('data-scroll-edges');
/** A row with a few parts in it. */
const row = () => new El().add(new El(), new El().add(new El(), new El()));
const rows = (n: number) => Array.from({ length: n }, row);

beforeEach(() => {
  looked = 0;
  frames = [];
  watched.clear();
  body = new El();
  vi.stubGlobal('Element', El);
  vi.stubGlobal('HTMLElement', El);
  vi.stubGlobal('requestAnimationFrame', (then: () => void) => frames.push(then));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(then: () => void) {
        resized = then;
      }
      observe = (one: El) => watched.add(one);
      unobserve = (one: El) => watched.delete(one);
      disconnect = () => watched.clear();
    },
  );
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(then: (records: object[]) => void) {
        changed = then;
      }
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});
const install = () => {
  stop = installScrollEdges30({
    body,
    querySelectorAll: (selector: string) => body.querySelectorAll(selector),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as Document);
  frame();
};

describe('the lists that fade at an edge are found', () => {
  it('without the whole window being looked through at each row that comes', () => {
    const list = new El('pane');
    body.add(list.add(...rows(300)));
    install();
    looked = 0;
    for (let turn = 0; turn < 100; turn++) {
      put(list, row());
      frame();
    }
    // A row has four parts under it.
    expect(looked, 'elements looked through as 100 rows came').toBeLessThanOrEqual(1000);
    expect(edges(list)).toBe('bottom');
    expect(list.children.every((one) => watched.has(one))).toBe(true);
  });

  it('all in one look: the page is not laid out once for each of them (alpha.33)', () => {
    const lists = Array.from({ length: 12 }, () => new El('pane').add(...rows(20)));
    body.add(...lists);
    install();
    expect(lists.map(edges)).toEqual(lists.map(() => 'bottom'));
    for (const list of lists) list.children = list.children.slice(0, 2);
    [laid, written] = [0, false];
    resized();
    expect(lists.map(edges)).toEqual(lists.map(() => ''));
    expect(laid, 'layouts for 12 lists that changed at once').toBe(0);
  });

  it('as they come, alone or in something else, and as one that did not scroll begins to', () => {
    const shelf = new El();
    body.add(shelf);
    install();
    const [alone, inside, later] = [
      new El('pane').add(...rows(20)),
      new El('pane').add(...rows(20)),
      new El(),
    ];
    later.add(...rows(20));
    put(body, alone);
    put(shelf, new El().add(new El().add(inside)));
    put(body, later);
    frame();
    expect([edges(alone), edges(inside), edges(later)]).toEqual(['bottom', 'bottom', null]);
    wear(later, 'pane');
    frame();
    expect(edges(later)).toBe('bottom');
    wear(later, '');
    frame();
    expect(edges(later)).toBeNull();
    expect(watched.has(later.children[0] ?? body)).toBe(false);
  });

  it('never in the live picture, nor those that are kept whole', () => {
    install();
    const live = new El('apart').add(new El('pane').add(...rows(20)));
    const whole = new El('own').add(...rows(20));
    put(body, live, whole);
    frame();
    expect([edges(live.children[0] ?? body), edges(whole)]).toEqual([null, null]);
  });

  it('nor is what comes and goes in the live picture kept for a later look', () => {
    const live = new El('apart');
    body.add(live);
    install();
    looked = 0;
    for (const digit of rows(1000)) {
      put(live, digit);
      take(digit);
    }
    expect(frames).toHaveLength(0);
    put(body, row());
    frame();
    expect(looked, 'elements looked through for one row').toBeLessThanOrEqual(10);
  });

  it('and one that goes is let go, also when it went before it was ever drawn', () => {
    const list = new El('pane').add(...rows(20));
    body.add(list);
    install();
    const short = new El('pane').add(...rows(20));
    put(body, short);
    take(short);
    take(list);
    frame();
    expect([edges(list), edges(short)]).toEqual([null, null]);
    expect(watched.size).toBe(0);
    put(body, list);
    frame();
    expect(edges(list)).toBe('bottom');
  });
});
