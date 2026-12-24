import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_STOPS } from '../../../../shared/appearance/switch-stops';
import { crossDay, knobWay, windowStyles } from './day-crossing';
import { beadStand, paintDay, standAt, standing } from './day-look';

/*
 * The sun switch's crossing: the window as it was lies over the new look from the first frame it is drawn in, and is cut
 * away by the light; the colours are chosen once; a second press turns it round; and what goes live finds everything done.
 * How it looks is seen in tests/e2e/sun-switch.spec.ts.
 */
let may = true;
vi.mock('../../motion/showpiece31', () => ({ showpiece31: () => may }));
vi.mock('../fold', () => ({ seenOf: (part: Part) => part.getBoundingClientRect() }));
vi.mock('../motion', () => ({ copyCanvases: () => 0 }));

let frames: ((at: number) => void)[] = [];
let moves: Move[] = [];
let looksUp: (() => void)[] = [];
let over: Part[] = [];
let clock = 0;

class Move {
  ends: () => void = () => undefined;
  finished = new Promise<void>((ends) => {
    this.ends = ends;
  });
  cancel = (): void => undefined;
  finish = (): void => {
    this.ends();
  };
}
/** Only what the crossing asks of a page. */
class Part {
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: Part[] = [];
  isConnected = true;
  root: { adoptedStyleSheets: unknown[]; children: Part[] } | null = null;
  scrollTop = 0;
  scrollLeft = 0;
  scrolledTo: number[] = [];
  setAttribute = (): void => undefined;
  removeAttribute = (): void => undefined;
  append(...parts: Part[]): void {
    this.children.push(...parts);
  }
  prepend(...parts: Part[]): void {
    this.children.unshift(...parts);
  }
  attachShadow() {
    const children: Part[] = [];
    this.root = { adoptedStyleSheets: [], children };
    return Object.assign(this.root, { append: (part: Part) => children.push(part) });
  }
  cloneNode(deep = false): Part {
    const copy = new Part();
    copy.dataset = { ...this.dataset };
    if (deep) copy.children = this.children.map((child) => child.cloneNode(true));
    return copy;
  }
  scrollTo(left: number, top: number): void {
    this.scrolledTo = [left, top];
  }
  moved: { transform: string }[][] = [];
  animate(frames: { transform: string }[]): Move {
    this.moved.push(frames);
    const move = new Move();
    moves.push(move);
    return move;
  }
  getBoundingClientRect = () => ({ left: 900, top: 8, width: 32, height: 32 });
  querySelector = (): Part | null => null;
  querySelectorAll = (what: string): Part[] =>
    what === '*' || what === '[data-day-part]' ? this.children : [];
  remove(): void {
    this.isConnected = false;
  }
}
const html = new Part();
let page: Part;
let pill: Part;
let elements = 100;

const turn = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
/** So many ms of frames. */
const pass = async (ms: number): Promise<void> => {
  for (let gone = 0; gone < ms; gone += 16) {
    clock += 16;
    for (const next of frames.splice(0)) next(clock);
    await turn();
  }
};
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
const lit = () => over.filter((part) => part.isConnected);
/** A choice as the app makes it: the window is drawn in it, and then the answer is back. */
const choose = vi.fn((id: string) => {
  html.dataset['appearance'] = id;
  for (const look of looksUp) look();
  return Promise.resolve();
});
const press = (stop: number): Promise<void> =>
  crossDay(pill as unknown as Element, stop, { id: SWITCH_STOPS[stop] ?? '', choose });

beforeEach(() => {
  may = true;
  frames = [];
  moves = [];
  looksUp = [];
  over = [];
  clock = 0;
  elements = 100;
  page = new Part();
  page.append(new Part());
  choose.mockClear();
  html.dataset['appearance'] = 's82';
  pill = new Part();
  for (const name of ['knob', 'disc', 'glass2']) {
    const part = new Part();
    part.dataset['dayPart'] = name;
    pill.append(part);
  }
  // It stands at the day, as the window does.
  paintDay(pill as unknown as Element, standAt(1));
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 900);
  vi.stubGlobal('requestAnimationFrame', (next: (at: number) => void) => frames.push(next));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('setTimeout', (next: () => void) => void Promise.resolve().then(next));
  vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '0px' }));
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
      constructor(private readonly look: () => void) {}
      observe = (): void => {
        looksUp.push(this.look);
      };
      disconnect = (): void => {
        looksUp = looksUp.filter((look) => look !== this.look);
      };
    },
  );
  vi.stubGlobal('document', {
    documentElement: html,
    baseURI: 'file:///page.html',
    styleSheets: [sheet],
    getElementsByTagName: () => ({ length: elements }),
    createElement: () => new Part(),
    querySelector: (what: string) => (what.includes('showpiece31') ? over.at(-1) : null),
    querySelectorAll: (what: string) => (what.includes('[data-day-switch]') ? [pill] : []),
    body: Object.assign(page, { append: (part: Part) => over.push(part) }),
  });
});
afterEach(async () => {
  may = false;
  await pass(64);
  for (const move of moves) move.ends();
  await turn();
  vi.unstubAllGlobals();
});

describe('the way of the knob', () => {
  it('starts where it is, ends at its stop, never turns back, and waits where the sun is dark', () => {
    const way = knobWay(standAt(1), standAt(3), 60);
    expect(way).toHaveLength(61);
    expect(way[0]).toEqual(standAt(1));
    expect(way[60]?.at).toBeCloseTo(3, 6);
    for (let i = 1; i < way.length; i++) expect(way[i]?.at ?? 0).toBeGreaterThanOrEqual(way[i - 1]?.at ?? 9);
    // It is under a third of its way, and takes over a third of its time.
    expect(way.filter(({ sign }) => sign > 1.34 && sign < 1.92).length / 61).toBeGreaterThan(0.33);
    // Out of the bead it comes with the sign it goes to.
    expect(new Set(knobWay(beadStand(true), standAt(0), 10).map(({ sign }) => sign))).toEqual(new Set([0]));
  });
});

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

  it('keeps the colours it had, scrolled as it was, in a closed root nobody finds anything in', async () => {
    const list = page.children[0] ?? new Part();
    list.scrollTop = 140;
    void press(3);
    await pass(48);
    const was = over[0]?.children[0];
    expect(html.dataset['appearance']).toBe('s83');
    const [first] = was?.root?.children ?? [];
    expect(first?.dataset['appearance']).toBe('s82');
    expect(first?.children[0]?.children[0]?.scrolledTo).toEqual([0, 140]);
    // The switch itself is seen through it all the time.
    expect(first?.style['clipPath']).toMatch(/^path\(evenodd/u);
  });
});

describe('the crossing', () => {
  it('answers in the first frame: the light goes out from the knob by itself, before the window is copied', async () => {
    const copied = vi.spyOn(page, 'cloneNode');
    void press(3);
    await turn();
    const [edge, ...rest] = over[0]?.children ?? [];
    expect(edge?.dataset['part']).toBe('edge');
    expect(rest).toEqual([]);
    expect(edge?.moved).toHaveLength(1);
    const sizes = (edge?.moved[0] ?? []).map(({ transform }) =>
      Number(/scale\((.*)\)/u.exec(transform)?.[1]),
    );
    // From the knob's own rim outwards, never back, and at once: nothing the window does then can hold it up.
    expect(sizes[0]).toBeCloseTo(16 / 230.4, 3);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1] ?? 9);
    expect(copied).not.toHaveBeenCalled();
    await pass(16);
    expect(copied).toHaveBeenCalledOnce();
    // The window's copy lies under its edge.
    expect(over[0]?.children.map((part) => part.dataset['part'])).toEqual(['was', 'edge']);
  });

  it('lays the window as it was there first, then chooses, once; the light cuts it away and is gone at its end', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    await pass(16);
    // Nobody sees the new look bare.
    expect(over[0]?.children).toHaveLength(2);
    expect(choose).not.toHaveBeenCalled();
    await pass(16);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    const [was] = over[0]?.children ?? [];
    const before = was?.style['clipPath'];
    await pass(200);
    expect(was?.style['clipPath']).not.toBe(before);
    await pass(500);
    expect(lit()).toHaveLength(0);
    expect(crossed).not.toHaveBeenCalled();
    for (const move of moves) move.ends();
    await turn();
    expect(crossed).toHaveBeenCalledOnce();
    expect(choose).toHaveBeenCalledOnce();
    expect(standing(pill as unknown as Element)).toEqual(standAt(3));
  });

  it('turns round on a second press: the light goes back, and then the look it came from is chosen', async () => {
    void press(3);
    await pass(300);
    void press(1);
    await pass(200);
    expect(over).toHaveLength(1);
    expect(choose).toHaveBeenCalledOnce();
    await pass(200);
    expect(choose.mock.calls).toEqual([['s83'], ['s82']]);
    expect(lit()).toHaveLength(0);
    expect(standing(pill as unknown as Element)).toEqual(standAt(1));
  });

  it('leaves the choice to the last of two presses in one frame', async () => {
    void press(3);
    void press(0);
    await pass(64);
    expect(choose.mock.calls).toEqual([['s75']]);
    expect(lit()).toHaveLength(1);
  });

  it('goes to a third stop from half-way: one light at a time', async () => {
    void press(3);
    await pass(300);
    void press(0);
    await pass(32);
    expect(choose.mock.calls).toEqual([['s83'], ['s75']]);
    expect(over).toHaveLength(2);
    expect(lit()).toHaveLength(1);
    await pass(700);
    expect(lit()).toHaveLength(0);
    expect(choose).toHaveBeenCalledTimes(2);
  });

  it('is done at once when something goes live: the light gone, the look the new one, the knob there', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    await pass(100);
    may = false;
    await pass(48);
    expect(lit()).toHaveLength(0);
    expect(crossed).toHaveBeenCalledOnce();
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
  });

  it('only slides the knob home where the look is already the one asked for', async () => {
    void press(1);
    await turn();
    expect(over).toHaveLength(0);
    expect(choose).not.toHaveBeenCalled();
  });

  it('changes a very full window at once: to copy it would hold up the press', async () => {
    elements = 20_000;
    void press(3);
    await turn();
    expect(over).toHaveLength(0);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
  });

  it('changes at once if the window cannot be copied: the colour asked for always comes', async () => {
    page.cloneNode = () => {
      throw new Error('no copy');
    };
    void press(3);
    await pass(32);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    expect(lit()).toHaveLength(0);
  });
});
