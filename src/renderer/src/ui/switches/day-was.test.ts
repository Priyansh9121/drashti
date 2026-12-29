import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layWas, near, windowStyles } from './day-was';

/*
 * The window as it was, over the window, for the sun switch's crossing: drawn by the page's own styles in the colours it
 * had, only what is in sight, ready while the hand rests on the switch and never of a window that has changed since.
 * The whole of it in the running app: tests/e2e/appearance/sun-switch.spec.ts.
 */
let may = true;
let changed: ((all: unknown[]) => void)[] = [];
let frames: (() => void)[] = [];
/** What the window itself is asked to tell. */
let told: Record<string, (event: { target: unknown }) => void> = {};
vi.mock('../../motion/showpieces/showpiece', () => ({ showpiece31: () => may }));
vi.mock('../panels/fold', () => ({ seenOf: (part: Part) => part.getBoundingClientRect() }));
vi.mock('../movement/motion', () => ({ copyCanvases: () => 0 }));

type Look = Record<string, string>;
/** Only what a copy asks of a page: a box from the left, the top, wide and high, and how it is drawn. */
class Part {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  look: Look;
  attributes: Record<string, string> = {};
  children: Part[] = [];
  parent: Part | null = null;
  root: { adoptedStyleSheets: unknown[]; children: Part[] } | null = null;
  scrollTop = 0;
  scrollLeft = 0;
  scrolledTo: number[] = [];
  hovered = true;
  constructor(
    readonly localName = 'div',
    readonly box: readonly [number, number, number, number] = [0, 0, 1440, 900],
    look: Look = {},
    ...children: Part[]
  ) {
    this.look = {
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      position: 'static',
      overflowX: 'visible',
      overflowY: 'visible',
      width: `${String(box[2])}px`,
      height: `${String(box[3])}px`,
      borderTopLeftRadius: '0px',
      paddingLeft: '0px',
      paddingRight: '0px',
      paddingTop: '0px',
      paddingBottom: '0px',
      borderLeftWidth: '0px',
      borderRightWidth: '0px',
      borderTopWidth: '0px',
      borderBottomWidth: '0px',
      transform: 'none',
      scale: 'none',
      ...look,
    };
    this.append(...children);
  }
  get childNodes(): Part[] {
    return this.children;
  }
  contains = (part: unknown): boolean => part === this || this.children.some((child) => child.contains(part));
  querySelector = (what: string): Part | null =>
    this.children.find((child) => child.matches(what) || child.querySelector(what)) ?? null;
  get parentElement(): Part | null {
    return this.parent;
  }
  get isConnected(): boolean {
    return this.parent !== null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  removeAttribute = (): void => undefined;
  hasAttribute = (name: string): boolean => name in this.attributes;
  toggleAttribute(name: string, on: boolean): void {
    if (on) this.attributes[name] = '';
    else Reflect.deleteProperty(this.attributes, name);
  }
  told: Record<string, () => void> = {};
  addEventListener(name: string, tell: () => void): void {
    this.told[name] = tell;
  }
  append(...parts: Part[]): void {
    for (const part of parts) part.parent = this;
    this.children.push(...parts);
  }
  before(part: Part): void {
    if (!this.parent) return;
    part.parent = this.parent;
    this.parent.children.splice(this.parent.children.indexOf(this), 0, part);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((one) => one !== this);
    this.parent = null;
  }
  attachShadow() {
    const children: Part[] = [];
    this.root = { adoptedStyleSheets: [], children };
    return Object.assign(this.root, { append: (part: Part) => children.push(part) });
  }
  cloneNode(): Part {
    const copy = new Part(this.localName, this.box, this.look);
    copy.dataset = { ...this.dataset };
    return copy;
  }
  scrollTo(left: number, top: number): void {
    this.scrolledTo = [left, top];
  }
  getBoundingClientRect = () => {
    const [left, top, width, height] = this.box;
    return { left, top, width, height, right: left + width, bottom: top + height };
  };
  matches = (what: string): boolean =>
    what === ':hover'
      ? this.hovered
      : (what.includes('[data-day-was]') && ('dayWas' in this.dataset || 'showpiece' in this.dataset)) ||
        (what.includes('[data-day-switch]') && 'daySwitch' in this.dataset) ||
        (what.includes('[data-header]') && 'header' in this.dataset) ||
        (what.includes('.light31') && this.attributes['class'] === 'light31') ||
        (what.includes('[data-day-moving]') && 'dayMoving' in this.dataset) ||
        what.includes(`[data-testid='${this.dataset['testid'] ?? '-'}']`);
  closest = (what: string): Part | null => (this.matches(what) ? this : (this.parent?.closest(what) ?? null));
}
/** A list to choose from: a clone of one forgets which. */
class Chooser extends Part {
  selectedIndex = 0;
}
const html = new Part('html');
let body: Part;
let hand: Part;
const sheet = {
  href: 'file:///styles/app.css',
  cssRules: [
    { cssText: ":root[data-base='dark'] .x { color: red; }" },
    {
      cssText: '.y { --silk: url(./pearl.webp); mask: url("data:image/svg+xml,%3Csvg/%3E"); fill: url(#a); }',
    },
    { cssText: '.z { background-image: url("../silk.webp"); }' },
  ],
};
const copies = () => body.children.filter((part) => 'dayWas' in part.dataset);
/** What the copy holds of the page: the page's own parts are its first two. */
const inside = (copy: Part | undefined): Part[] => copy?.root?.children[0]?.children[0]?.children ?? [];
const changes = (target: Part): void => {
  for (const tell of changed) tell([{ target, addedNodes: [], removedNodes: [] }]);
};

beforeEach(() => {
  vi.useFakeTimers();
  may = true;
  changed = [];
  frames = [];
  told = {};
  hand = new Part('div', [900, 8, 132, 32], {}, new Part('span', [900, 8, 132, 32]));
  hand.dataset['daySwitch'] = '';
  body = new Part('body', [0, 0, 1440, 900], {}, hand);
  html.dataset['appearance'] = 's82';
  body.parent = html;
  vi.stubGlobal('Element', Part);
  vi.stubGlobal('HTMLElement', Part);
  vi.stubGlobal('HTMLSelectElement', Chooser);
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 900);
  vi.stubGlobal('addEventListener', (name: string, tell: () => void) => (told[name] = tell));
  vi.stubGlobal('removeEventListener', (name: string) => Reflect.deleteProperty(told, name));
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => frames.push(next));
  vi.stubGlobal('getComputedStyle', (part: Part) => part.look);
  vi.stubGlobal(
    'CSSStyleSheet',
    class {
      words = '';
      replaceSync = (words: string): void => {
        this.words = words;
      };
    },
  );
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(private readonly tell: (all: unknown[]) => void) {}
      observe = (): void => {
        changed.push(this.tell);
      };
      disconnect = (): void => {
        changed = changed.filter((tell) => tell !== this.tell);
      };
    },
  );
  vi.stubGlobal('document', {
    documentElement: html,
    baseURI: 'file:///page.html',
    styleSheets: [sheet],
    getElementsByTagName: () => ({ length: 100 }),
    createElement: (name: string) => new Part(name),
    querySelectorAll: (what: string) => (what.includes('[data-day-switch]') ? [hand] : []),
    body,
  });
});
afterEach(() => {
  hand.told['pointerleave']?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** The next frame, and all that waits for it. */
const nextFrame = async (): Promise<void> => {
  for (const next of frames.splice(0)) next();
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
/** Laid under a light over the window; `gone` as the light is taken away. */
const lay = () => {
  const light = new Part();
  light.dataset['showpiece'] = 'day';
  body.append(light);
  const laid = layWas(light as unknown as Element);
  const gone = (): void => {
    light.remove();
    changes(body);
  };
  return { light, was: laid.was as unknown as Part, turned: laid.turned, gone };
};

describe('the window as it was', () => {
  it('is drawn by the page’s own styles, made once, with its first element for the page’s', () => {
    const made = windowStyles() as unknown as { words: string }[];
    expect(made).toHaveLength(1);
    const [root, y, z] = made[0]?.words.split('\n') ?? [];
    expect(root).toBe("[data-day-first][data-base='dark'] .x { color: red; }");
    // A picture is where its sheet says, not beside the page; what is whole already, or a part of the page, stays.
    expect(y).toBe(
      '.y { --silk: url(file:///styles/pearl.webp); mask: url("data:image/svg+xml,%3Csvg/%3E"); fill: url(#a); }',
    );
    expect(z).toBe('.z { background-image: url("file:///silk.webp"); }');
    expect(windowStyles()).toEqual(made);
    expect(windowStyles()[0]).toBe(made[0]);
  });

  it('keeps the colours it had, scrolled as it was, under the light, in a closed root; the switch is seen through it', async () => {
    const list = new Part();
    list.scrollTop = 140;
    const chosen = new Chooser('select');
    chosen.selectedIndex = 2;
    body.append(list, chosen);
    const { was, light, gone } = lay();
    html.dataset['appearance'] = 's83';
    expect(body.children.indexOf(was)).toBeLessThan(body.children.indexOf(light));
    const [first] = was.root?.children ?? [];
    expect(first?.dataset['appearance']).toBe('s82');
    expect(first?.style['clipPath']).toMatch(/^path\(evenodd/u);
    await nextFrame();
    expect(inside(was)[1]?.scrolledTo).toEqual([0, 140]);
    expect(inside(was)[2]).toHaveProperty('selectedIndex', 2);
    // It is there as long as its light is: that is over, or something went live.
    changes(body);
    expect(copies()).toHaveLength(1);
    gone();
    expect(copies()).toHaveLength(0);
    expect(changed).toHaveLength(0);
  });

  it('is only what is in sight: the rest is empty boxes of the same size, and nothing beside them moves', () => {
    const words = () => new Part('p', [0, 0, 100, 20]);
    const row = (top: number, look: Look = {}) => new Part('li', [0, top, 300, 40], look, words(), words());
    const scrolls = { overflowY: 'auto' };
    const menu = new Part('div', [40, 40, 200, 300], { position: 'fixed' }, words());
    body.append(
      // Two rows of four are in the list's own sight; the shade of the third may just be.
      new Part('ul', [0, 100, 300, 80], scrolls, row(100), row(140), row(200), row(240)),
      new Part('aside', [2000, 0, 300, 900], {}, words(), menu),
      new Part('div', [0, 0, 300, 300], { opacity: '0' }, words()),
      new Part('div', [0, 0, 300, 300], { visibility: 'hidden' }, words(), row(0)),
      new Part('div', [0, 0, 0, 0], { display: 'none', width: 'auto' }, words()),
      // In a line of words an empty one would stand differently: it stays whole.
      new Part('span', [0, 0, 30, 20], { display: 'inline-block', opacity: '0' }, words()),
    );
    const { was, gone } = lay();
    const [held, list, aside, clear, hidden, none, inline] = inside(was);
    // The switch itself, a hole in the copy.
    expect(held?.children).toHaveLength(0);
    expect(list?.children.map(({ children }) => children.length)).toEqual([2, 2, 2, 0]);
    expect(list?.children[3]?.style).toMatchObject({ width: '300px', height: '40px', flex: 'none' });
    // Out of the window itself, but a menu of its own is not.
    expect(aside?.children.map(({ children }) => children.length)).toEqual([0, 1]);
    expect(clear?.children).toHaveLength(0);
    // A part in it may be seen by itself.
    expect(hidden?.children).toHaveLength(2);
    expect(none?.children).toHaveLength(0);
    expect(none?.style).toEqual({});
    expect(inline?.children).toHaveLength(1);
    gone();
  });
});

describe('while the window changes under it', () => {
  /** The window's parts that are held, by name. */
  const held = (): string[] => {
    const all = (part: Part): Part[] => [part, ...part.children.flatMap(all)];
    return all(body).flatMap((part) =>
      part.style['contentVisibility'] === 'hidden' ? [part.attributes['name'] ?? '?'] : [],
    );
  };
  const named = (name: string, look: Look = {}, ...children: Part[]): Part => {
    const part = new Part('div', [0, 0, 300, 200], look, ...children);
    part.attributes['name'] = name;
    return part;
  };

  it('is styled in one frame and the window in the next: the window’s parts are held until then', async () => {
    const [scrolled, typed] = [named('scrolled', {}, named('rows')), named('typed')];
    scrolled.scrollTop = 40;
    vi.stubGlobal('document', Object.assign(document, { activeElement: typed }));
    body.append(
      named('list', { paddingLeft: '8px', paddingRight: '11.5px', borderTopWidth: '1px' }),
      named('none', { display: 'none' }),
      named('moving', { transform: 'matrix(1, 0, 0, 1, 40, 0)' }, named('in it')),
      named('growing', { scale: '0.98' }),
      // Not the one with the switch, nor the one with the focus or the scrolled one: only what is in them.
      named('bar', {}, named('menu'), hand),
      named('form', {}, named('beside'), typed),
      scrolled,
    );
    const { turned, gone } = lay();
    const change = vi.fn(() => Promise.resolve(true));
    let done: boolean | undefined;
    void turned(change).then((is) => (done = is));
    // From before the change, or measuring anything in it would style it all at once.
    expect(change).toHaveBeenCalledOnce();
    expect(held()).toEqual(['list', 'menu', 'beside', 'rows']);
    expect(body.children[1]?.style['containIntrinsicSize']).toBe('280.5px 199px');
    await nextFrame();
    await nextFrame();
    expect(held()).toHaveLength(4);
    await nextFrame();
    expect(held()).toEqual([]);
    expect(done).toBe(true);
    gone();
  });

  it('lets the parts go in their new colours at once: no fade from the old ones, and what else moves goes on', async () => {
    class Fade {
      cancel = vi.fn();
    }
    vi.stubGlobal('CSSTransition', Fade);
    const [fade, other] = [new Fade(), { cancel: vi.fn() }];
    const getAnimations = vi.fn(() => {
      // Asked before they are let go, there would be none yet.
      expect(held()).toEqual([]);
      return [fade, other];
    });
    vi.stubGlobal('document', Object.assign(document, { getAnimations }));
    body.append(named('list'));
    const { turned, gone } = lay();
    const over = async (change: () => Promise<boolean>) => {
      const whole = turned(change);
      for (let i = 0; i < 3; i++) await nextFrame();
      await whole;
    };
    // Refused: nothing has another colour.
    await over(() => Promise.resolve(false));
    expect(getAnimations).not.toHaveBeenCalled();
    await over(() => {
      html.dataset['appearance'] = 's83';
      return Promise.resolve(true);
    });
    expect(fade.cancel).toHaveBeenCalledOnce();
    expect(other.cancel).not.toHaveBeenCalled();
    gone();
  });

  it('never holds the show’s own: LIVE with Next, Back and Oops, the bar with Clear all and Black-out, and the top bar, which measures itself', () => {
    const own = ['live-column', 'arrangement-live', 'layer-bar'].map((testid) => {
      const part = named(testid, {}, named(`in ${testid}`));
      part.dataset['testid'] = testid;
      return part;
    });
    const top = named('top', {}, named('in the top bar'));
    top.dataset['header'] = '';
    body.append(named('middle', {}, named('beside'), ...own, top));
    const { turned, gone } = lay();
    void turned(() => new Promise(() => undefined));
    expect(held()).toEqual(['beside']);
    gone();
  });

  it('is free after a moment whatever happens: in a window that is hidden no next frame comes', () => {
    body.append(named('list'));
    const { turned, gone } = lay();
    void turned(() => Promise.resolve(true));
    expect(held()).toEqual(['list']);
    vi.advanceTimersByTime(300);
    expect(held()).toEqual([]);
    gone();
  });

  it('changes all the same if it cannot be held', async () => {
    body.append(named('list'));
    const { turned, gone } = lay();
    vi.stubGlobal('getComputedStyle', () => {
      throw new Error('no style');
    });
    const change = vi.fn(() => Promise.resolve(true));
    const is = turned(change);
    expect(held()).toEqual([]);
    expect(change).toHaveBeenCalledOnce();
    for (let i = 0; i < 3; i++) await nextFrame();
    expect(await is).toBe(true);
    gone();
  });

  it('is free as the hand is on its way to it: no press there is lost', () => {
    const list = named('list');
    body.append(list);
    const { turned, gone } = lay();
    void turned(() => new Promise(() => undefined));
    told['pointermove']?.({ target: hand });
    expect(held()).toEqual(['list']);
    told['pointermove']?.({ target: list });
    expect(held()).toEqual([]);
    expect(told).not.toHaveProperty('pointermove');
    gone();
  });

  it('is free at once as its light goes, and when the change is refused', async () => {
    body.append(named('list'));
    const first = lay();
    void first.turned(() => new Promise(() => undefined));
    expect(held()).toEqual(['list']);
    first.gone();
    expect(held()).toEqual([]);
    const second = lay();
    const refused = second.turned(() => Promise.resolve(false));
    await nextFrame();
    await nextFrame();
    await nextFrame();
    expect(await refused).toBe(false);
    expect(held()).toEqual([]);
    second.gone();
  });
});

describe('while the hand rests on the switch', () => {
  const rests = () => {
    near(hand as unknown as Element);
  };

  it('is made ready, not yet seen, and the press takes that one', () => {
    rests();
    expect(copies()).toHaveLength(0);
    vi.advanceTimersByTime(100);
    const [ready] = copies();
    expect(ready?.style['opacity']).toBe('0');
    const { was, gone } = lay();
    expect(was).toBe(ready);
    expect(was.style['opacity']).toBe('');
    expect(copies()).toHaveLength(1);
    gone();
    expect(copies()).toHaveLength(0);
    expect(changed).toHaveLength(0);
  });

  it('is made once the top bar has opened for it, never on its way: that takes 280 ms', () => {
    const opens = new Part();
    opens.dataset['dayMoving'] = '';
    opens.append(hand);
    rests();
    vi.advanceTimersByTime(280);
    expect(copies()).toHaveLength(0);
    delete opens.dataset['dayMoving'];
    changes(opens);
    vi.advanceTimersByTime(100);
    expect(copies()).toHaveLength(1);
  });

  it('never is of a window that has changed since, and lets one be that changes all the time', () => {
    rests();
    vi.advanceTimersByTime(100);
    // The switch's own answer to the hand is no change of the window.
    changes(hand);
    expect(copies()).toHaveLength(1);
    const clock = new Part();
    body.append(clock);
    changes(clock);
    expect(copies()).toHaveLength(0);
    const { was, gone } = lay();
    expect(inside(was)).toHaveLength(2);
    gone();
    rests();
    let made = 0;
    for (let i = 0; i < 60; i++) {
      vi.advanceTimersByTime(1000);
      made += copies().length;
      changes(clock);
    }
    expect(made).toBeLessThan(6);
  });

  it('waits for the press also under a light that moves all the time, which is in it where it is by then (alpha.33)', () => {
    const [pool, light] = [new Part('canvas'), new Part()];
    light.attributes['class'] = 'light31';
    light.append(pool);
    body.append(light);
    rests();
    for (let step = 1; step <= 20; step++) {
      vi.advanceTimersByTime(84);
      pool.style['cssText'] = `transform: translate(${String(step)}vw, 0)`;
      changes(pool);
    }
    const [ready] = copies();
    expect(ready, 'made while the hand rests').toBeDefined();
    const { was, gone } = lay();
    expect(was).toBe(ready);
    expect(inside(was)[1]?.children[0]?.style['cssText']).toBe('transform: translate(20vw, 0)');
    gone();
  });

  it('has the light as it is drawn by the press: come to rest since, or on its way again (alpha.33)', () => {
    for (const rests31 of [true, false]) {
      const [still, light] = [new Part('span'), new Part()];
      light.attributes['class'] = 'light31';
      light.toggleAttribute('data-rests', !rests31);
      light.append(still);
      body.append(light);
      rests();
      vi.advanceTimersByTime(100);
      light.toggleAttribute('data-rests', rests31);
      still.style['cssText'] = rests31 ? 'background-image: radial-gradient(red, blue)' : '';
      changes(light);
      const { was, gone } = lay();
      const copy = inside(was)[1];
      expect(copy?.hasAttribute('data-rests')).toBe(rests31);
      expect(copy?.children[0]?.style['cssText']).toBe(still.style['cssText']);
      gone();
      light.remove();
    }
  });

  it('is gone as the hand leaves, or something goes live; then none is made', () => {
    rests();
    vi.advanceTimersByTime(100);
    hand.told['pointerleave']?.();
    expect(copies()).toHaveLength(0);
    expect(changed).toHaveLength(0);
    // The pill over the bar is gone with the choice, and says nothing of the hand.
    rests();
    hand.hovered = false;
    changes(body);
    vi.advanceTimersByTime(1000);
    expect(copies()).toHaveLength(0);
    expect(changed).toHaveLength(0);
    hand.hovered = true;
    rests();
    vi.advanceTimersByTime(100);
    expect(copies()).toHaveLength(1);
    may = false;
    changes(body);
    expect(copies()).toHaveLength(0);
    expect(changed).toHaveLength(0);
    rests();
    vi.advanceTimersByTime(1000);
    expect(copies()).toHaveLength(0);
  });
});
