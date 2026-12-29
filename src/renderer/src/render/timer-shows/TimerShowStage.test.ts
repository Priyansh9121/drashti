import { act, createElement, type FunctionComponent } from 'react';
import type { createRoot as CreateRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../../shared/engine/state';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  type TimerShow,
} from '../../../../shared/messages-and-timers/timer-look';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { fontFamilyFor } from '../letters/fonts';
import type { ShowFrame } from './frame';
import type * as MomentModule from './moment';
import type { SHOWS as Shows } from './shows';
import type * as StoreModule from './store';
import type * as AheadModule from './ShowsAhead';
import type * as StageModule from './TimerShowStage';

/*
 * One animated timer on a page (alpha.31): the real component in a real React root, on a small page of the test's own
 * (the unit tests have none) whose frames and fonts come when the test says so. What it looks at is what was drawn on the
 * canvas, how often in one frame, and in which font: the first of the list that is there, as a browser takes it.
 */

const askAgain = vi.hoisted(() => vi.fn());
vi.mock('../letters/font-again', () => ({ askAgainForFonts: askAgain, askAgainOnFailure: () => undefined }));

const T0 = new Date(2026, 11, 23, 19, 30, 0, 0).getTime();
const TIMER: TimerState = {
  id: 't',
  name: 'Placeholder',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: T0,
  elapsedMs: 0,
};

class Page {
  parentNode: Page | null = null;
  childNodes: Page[] = [];
  readonly attributes: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, unknown> = { setProperty: () => undefined };
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  width = 300;
  height = 150;
  private readonly context: object;
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: unknown,
  ) {
    this.context = paper(this);
  }
  get tagName(): string {
    return this.nodeName;
  }
  get firstChild(): Page | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): Page | null {
    return this.childNodes.at(-1) ?? null;
  }
  set textContent(_text: string) {
    this.childNodes = [];
  }
  appendChild(child: Page): Page {
    return this.insertBefore(child, null);
  }
  insertBefore(child: Page, before: Page | null): Page {
    child.parentNode?.removeChild(child);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child: Page): Page {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }
  removeAttribute(name: string): void {
    Reflect.deleteProperty(this.attributes, name);
  }
  /** Nobody presses anything here; a canvas may be told that it was taken from the graphics chip. */
  private readonly hears = new Map<string, Set<() => void>>();
  addEventListener(what: string, tell: () => void): void {
    this.hears.set(what, (this.hears.get(what) ?? new Set()).add(tell));
  }
  removeEventListener(what: string, tell: () => void): void {
    this.hears.get(what)?.delete(tell);
  }
  tell(what: string): void {
    for (const tell of this.hears.get(what) ?? []) tell();
  }
  /** Seen as wide as the test says, whatever it is scaled by. */
  getBoundingClientRect(): { width: number } {
    return { width: seen };
  }
  getContext(): object {
    return this.context;
  }
}

/** One drawing: what the show, or the time alone (`by` null), wrote, and in which font. */
interface Drawing {
  by: TimerShow | null;
  text: string;
  font: string;
}
let drawings: Drawing[] = [];
let seenOf: number[] = [];
/** Every frame a show was given. */
let shown: ShowFrame[] = [];
/** Whether the page is a screen of the audience's, or the operator's window. */
let audience = true;
/** The canvases that were drawn on anew. */
const wiped = new Set<unknown>();
let seen = 1920;

/** The fonts of the page's own rules, each as far as it is: any other name in a list is one nobody has. */
let web: Record<string, 'here' | 'coming' | 'failed'> = {};
/** Those whose file did not come once: Chromium says so of them for good, whatever came in its place (font-again.ts). */
let refused = new Set<string>();
const waiting = new Map<string, { come: () => void; fail: (why: Error) => void }[]>();
const families = (list: string): string[] => list.split(', ').map((name) => name.replace(/["']/gu, ''));
const GENERIC: Record<string, number> = { monospace: 24, serif: 20, 'sans-serif': 22 };
/** What a browser draws a list in: its first that is there. */
const drawnIn = (list: string): string =>
  families(list).find((name) => web[name] === 'here' || name in GENERIC) ?? 'serif';
const listOf = (font: unknown): string => String(font).replace(/^\d+ [\d.]+px /u, '');

function paper(canvas: { width: number; height: number }): object {
  const set: Record<string, unknown> = { font: '10px sans-serif' };
  const own: Record<string, unknown> = {
    canvas,
    clearRect: () => {
      wiped.add(canvas);
      drawings.push({ by: null, text: '', font: '' });
    },
    // A show that comes in over its time: how much of it is seen.
    fillRect: () => {
      if (set['globalCompositeOperation'] === 'destination-in') seenOf.push(Number(set['globalAlpha']));
    },
    fillText: (text: string) => {
      const now = drawings.at(-1);
      if (now?.by !== null) return;
      now.text += text;
      now.font = drawnIn(listOf(set['font']));
    },
    measureText: (text: string) => {
      const font = drawnIn(listOf(set['font']));
      return { width: text.length * (GENERIC[font] ?? 30 + font.length) };
    },
    createLinearGradient: () => ({ addColorStop: () => undefined }),
  };
  return new Proxy(own, {
    get: (_, name) => own[String(name)] ?? set[String(name)] ?? (() => undefined),
    set: (_, name, value) => {
      set[String(name)] = value;
      return true;
    },
  });
}

class Fonts extends EventTarget {
  async load(font: string): Promise<object[]> {
    const own = families(listOf(font)).filter((name) => name in web);
    await Promise.all(
      own.map(async (name) => {
        if (refused.has(name)) throw new Error('Placeholder: no such file');
        if (web[name] === 'here') return;
        await new Promise<void>((come, fail) => {
          waiting.set(name, [...(waiting.get(name) ?? []), { come, fail }]);
        });
      }),
    );
    return own.map((family) => ({ family }));
  }
  check(): boolean {
    return true;
  }
}
/** A font's file comes, or is known not to. */
async function comes(name: string, how: 'here' | 'failed'): Promise<void> {
  await act(async () => {
    web[name] = how;
    if (how === 'failed') refused.add(name);
    for (const one of waiting.get(name)?.splice(0) ?? [])
      if (how === 'here') one.come();
      else one.fail(new Error('Placeholder: no such file'));
    if (how === 'here') document.fonts.dispatchEvent(new Event('loadingdone'));
    await vi.advanceTimersByTimeAsync(0);
  });
}

let due: Map<number, (at: number) => void>;
/** Those the page has made: the timer's own is the first. */
let canvases: Page[];
let looks: { fresh: boolean; tell: () => void }[];
let stage: typeof StageModule;
let ahead: typeof AheadModule;
let showMoment: typeof MomentModule.showMoment;
let shows: typeof Shows;
let store: typeof StoreModule;
let createRoot: typeof CreateRoot;
let root: Root;

beforeEach(async () => {
  vi.useFakeTimers({ now: T0, toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  drawings = [];
  seenOf = [];
  shown = [];
  audience = true;
  seen = 1920;
  due = new Map();
  looks = [];
  web = { 'Noto Sans': 'here' };
  refused = new Set();
  waiting.clear();
  askAgain.mockClear();
  const page = new Page(9, '#document', null);
  canvases = [];
  const make = (tag: string) => {
    const made = new Page(1, tag.toUpperCase(), page);
    if (tag === 'canvas') canvases.push(made);
    return made;
  };
  Object.assign(page, {
    documentElement: make('html'),
    body: Object.assign(make('body'), {
      classList: { contains: (name: string) => name === 'output' && audience },
    }),
    activeElement: null,
    visibilityState: 'visible',
    defaultView: globalThis,
    fonts: new Fonts(),
    createElement: make,
    createElementNS: (_: string, tag: string) => make(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  const quiet = { addEventListener: () => undefined, removeEventListener: () => undefined };
  let n = 0;
  const own = {
    ...quiet,
    document: page,
    window: globalThis,
    devicePixelRatio: 1,
    HTMLIFrameElement: Fonts,
    matchMedia: () => ({ matches: false, ...quiet }),
    requestAnimationFrame: (run: (at: number) => void) => {
      due.set(++n, run);
      return n;
    },
    cancelAnimationFrame: (id: number) => due.delete(id),
    ResizeObserver: class {
      private readonly own: { fresh: boolean; tell: () => void };
      constructor(tell: () => void) {
        this.own = { fresh: false, tell };
        looks.push(this.own);
      }
      observe() {
        this.own.fresh = true;
      }
      disconnect() {
        looks = looks.filter((one) => one !== this.own);
      }
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(own)) vi.stubGlobal(name, value);
  vi.resetModules();
  ({ createRoot } = await import('react-dom/client'));
  [stage, ahead, { showMoment }, { SHOWS: shows }, store] = await Promise.all([
    import('./TimerShowStage'),
    import('./ShowsAhead'),
    import('./moment'),
    import('./shows'),
    import('./store'),
  ]);
  for (const show of ['volcano', 'rocket'] as const)
    vi.spyOn(shows, show).mockImplementation((_, f) => {
      const now = drawings.at(-1);
      if (now) Object.assign(now, { by: show, text: f.text, font: drawnIn(f.font) });
      shown.push(f);
    });
  root = createRoot(make('div') as unknown as Element);
}, 60_000);
afterEach(async () => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A frame of the page, `ms` after the one before: what is due in it, then what looks at sizes. What it drew. */
async function frame(ms = 16): Promise<Drawing[]> {
  await vi.advanceTimersByTimeAsync(ms);
  const now = [...due.values()];
  due.clear();
  await act(async () => {
    for (const run of now) run(performance.now());
    for (const one of looks.filter(({ fresh }) => fresh)) {
      one.fresh = false;
      one.tell();
    }
    await Promise.resolve();
  });
  return drawings.splice(0);
}
/** Frames for `ms`, and all they drew. */
async function frames(ms: number, gap = 16): Promise<Drawing[]> {
  const all: Drawing[] = [];
  for (let t = 0; t < ms; t += gap) all.push(...(await frame(gap)));
  return all;
}
/** The timer up, or as it is now: every new state of the show makes all this anew. */
async function up(show: TimerShow, look: Partial<AudienceTimerLook> = {}, timer = TIMER): Promise<void> {
  const now = { look: { ...DEFAULT_TIMER_LOOK, ...look }, timer: { ...timer }, shownAt: T0, style: null };
  const props: Parameters<typeof StageModule.TimerShowStage>[0] = {
    show,
    frameAt: (at, w, h) => showMoment(now, at, w, h),
    width: 1920,
    height: 1080,
  };
  await act(async () => {
    root.render(createElement(stage.TimerShowStage as FunctionComponent<typeof props>, props));
    await Promise.resolve();
  });
}
const kinds = (all: readonly Drawing[]) => [
  ...new Set(all.map(({ by, font }) => `${by ?? 'the time'} in ${font}`)),
];
const times = (all: readonly Drawing[]) => [...new Set(all.map(({ text }) => text))];

describe('an animated timer whose font is not here yet', () => {
  it('has its time soon, in the next font, second after second; and its show once the font is here', async () => {
    web['Hind'] = 'coming';
    await up('volcano', { font: 'Hind' });
    // A font that is here in a moment, as nearly every one is, is never seen as another.
    expect(await frames(250)).toEqual([]);
    const late = await frames(4000);
    expect(kinds(late)).toEqual(['the time in Noto Sans']);
    expect(times(late)).toEqual(['5:00', '4:59', '4:58', '4:57', '4:56']);
    await comes('Hind', 'here');
    expect(kinds(await frames(500))).toEqual(['volcano in Hind']);
    expect(askAgain).not.toHaveBeenCalled();
  });

  it('goes on in the font it had when the operator chooses another, until that one is here', async () => {
    web['Hind'] = 'coming';
    await up('volcano');
    expect(kinds(await frames(1000))).toEqual(['volcano in Noto Sans']);
    await up('volcano', { font: 'Hind' });
    const meanwhile = await frames(3000);
    expect(kinds(meanwhile)).toEqual(['volcano in Noto Sans']);
    expect(times(meanwhile).length).toBeGreaterThanOrEqual(3);
    await comes('Hind', 'here');
    expect(kinds(await frames(500))).toEqual(['volcano in Hind']);
  });

  it('is drawn in the next font when its own does not come, asked for again, and in its own once that is there', async () => {
    web['Hind'] = 'coming';
    await up('volcano', { font: 'Hind' });
    await comes('Hind', 'failed');
    expect(kinds(await frames(1000))).toEqual(['volcano in Noto Sans']);
    expect(askAgain).toHaveBeenCalled();
    // The shows keep their digits by the name of their font: these must never be taken for its own.
    expect(shown.filter(({ font }) => font.includes('Hind'))).toEqual([]);
    shown = [];
    await comes('Hind', 'here');
    expect(kinds(await frames(500))).toEqual(['volcano in Hind']);
    expect(shown.filter(({ font }) => !font.startsWith('"Hind"'))).toEqual([]);
  });

  it('has its time where no font of its list has come, and never goes back from its own to the next', async () => {
    web = { 'Noto Sans': 'coming', Hind: 'coming' };
    await up('volcano', { font: 'Hind' });
    expect(kinds(await frames(1000))).toEqual(['the time in sans-serif']);
    await comes('Hind', 'failed');
    expect(kinds(await frames(1000))).toEqual(['the time in sans-serif']);
    await comes('Hind', 'here');
    expect(kinds(await frames(500))).toEqual(['volcano in Hind']);
    await comes('Noto Sans', 'here');
    expect(kinds(await frames(500))).toEqual(['volcano in Hind']);
  });

  it('is in the next font of its list on a page that has none of that name, and asks for none', async () => {
    await up('volcano', { font: 'Montserrat' });
    expect(kinds(await frames(500))).toEqual(['volcano in Noto Sans']);
    expect(askAgain).not.toHaveBeenCalled();
  });
});

describe('how often an animated timer is drawn in one frame', () => {
  it('once as it goes up, and once in each after', async () => {
    await up('volcano');
    for (let i = 0; i < 5; i++) expect(await frame(), `frame ${String(i)}`).toHaveLength(1);
  });

  it('once when any timer is started, paused or edited, and at once', async () => {
    await up('volcano');
    await frames(1000);
    for (let i = 0; i < 3; i++) {
      await up('volcano');
      expect(await frame(), `the show's new state ${String(i)}`).toHaveLength(1);
      expect(await frame()).toHaveLength(1);
    }
    await up('volcano', {}, { ...TIMER, durationMs: 600_000 });
    expect(times(await frame())).toEqual(['9:59']);
  });

  it('not while it is folded away, and at once at its new size', async () => {
    await up('volcano');
    await frames(1100);
    seen = 0;
    for (const one of looks) one.fresh = true;
    await frame();
    expect(await frames(100)).toEqual([]);
    seen = 960;
    for (const one of looks) one.fresh = true;
    // Not only when it looks at its size again, each second.
    expect(await frames(48)).not.toEqual([]);
    expect(shown.at(-1)?.w).toBe(960);
  });
});

describe('an animated timer that the page held up', () => {
  /** A heavy slide loads: four frames, each of them half a second. */
  const heldUp = () => frames(2000, 500);
  const drawnInASecond = async () => (await frames(1000)).length;

  it('moves again when another show is chosen', async () => {
    await up('volcano');
    await frames(1000);
    await heldUp();
    // It stands: drawn as its time changes.
    expect(await drawnInASecond()).toBeLessThanOrEqual(2);
    await up('rocket');
    expect(await drawnInASecond()).toBeGreaterThan(50);
  });

  it('moves again after a minute', async () => {
    await up('volcano');
    await frames(1000);
    await heldUp();
    expect(await drawnInASecond()).toBeLessThanOrEqual(2);
    await frames(57_000, 50);
    await frames(4000);
    expect(await drawnInASecond()).toBeGreaterThan(50);
  });
});

describe('the pictures made before a timer goes up', () => {
  it('are made on a page that had no width when their turn came, once it has one', async () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (run: () => void) => idle.push(run));
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ close: () => undefined }));
    /** The page has nothing to do for this long. */
    const rests = async (ms: number) => {
      for (let t = 0; t < ms; t += 20) {
        await vi.advanceTimersByTimeAsync(20);
        for (const run of idle.splice(0)) run();
      }
    };
    seen = 0;
    const look = { ...DEFAULT_TIMER_LOOK, digits: 'volcano' as const };
    const props: Parameters<typeof AheadModule.ShowsAhead>[0] = {
      show: initialEngineState(),
      timers: [{ ...TIMER, startedAt: null, look }],
      canvas: { width: 1920, height: 1080 },
      up: false,
    };
    await act(async () => {
      root.render(createElement(ahead.ShowsAhead, props));
      await Promise.resolve();
    });
    await rests(10_000);
    expect(shown).toEqual([]);
    seen = 1920;
    await rests(6000);
    expect(shown.length).toBeGreaterThan(10);
    expect(shown[0]).toMatchObject({ w: 1920, h: 1080 });
  });
});

describe('an animated timer put up before its pictures are made', () => {
  /** What it is drawn from: 40 pictures that take 10 ms each, by the page's own clock. */
  let made: Set<number>;
  /** The moments it was asked for while some of them were missing. */
  let asked: Set<number>;
  let longest = 0;
  const slowly = (show: TimerShow) => {
    made = new Set();
    asked = new Set();
    longest = 0;
    let ran = 0;
    const sorts: string[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now() - T0 + ran);
    vi.spyOn(shows, show).mockImplementation((_, f) => {
      const from = ran;
      if (made.size < 40) asked.add(f.t);
      // Each colour, font and size has its own.
      const sort = [f.color, f.font, f.numbers.h].join('|');
      if (!sorts.includes(sort)) sorts.push(sort);
      try {
        for (let i = 0; i < 40; i++) {
          const one = 100 * sorts.indexOf(sort) + i;
          if (made.has(one)) continue;
          ran += 10;
          made.add(one);
          store.mayStop();
        }
      } finally {
        longest = Math.max(longest, ran - from);
      }
      const now = drawings.at(-1);
      if (now) Object.assign(now, { by: show, text: f.text, font: drawnIn(f.font) });
      shown.push(f);
    });
  };
  /** What is on the screen after each frame. */
  const screens = async (ms: number): Promise<Drawing[]> => {
    const all: Drawing[] = [];
    for (let t = 0; t < ms; t += 16) all.push(...(await frame()).slice(-1));
    return all;
  };

  it('has its time at once, and nothing stands still while they are made; its show comes in over it', async () => {
    slowly('volcano');
    await up('volcano');
    const first = (await frame()).at(-1);
    expect(first).toEqual({ by: null, text: '5:00', font: 'Noto Sans' });
    const all = await screens(2500);
    // Every frame has the time: alone until all of them are made, in its show from then on.
    expect(all.filter(({ text }) => text === '')).toEqual([]);
    const from = all.findIndex(({ by }) => by === 'volcano');
    expect(kinds(all.slice(0, from))).toEqual(['the time in Noto Sans']);
    expect(kinds(all.slice(from))).toEqual(['volcano in Noto Sans']);
    expect(times(all.slice(0, from)).at(0)).toBe('5:00');
    // 400 ms of work, a little in every second frame, is there within a second.
    expect(from).toBeLessThan(60);
    expect(longest).toBeLessThanOrEqual(20);
    // It is seen a little more with every frame, and whole after that.
    expect(seenOf.length).toBeGreaterThan(15);
    expect(seenOf).toEqual([...seenOf].sort((a, b) => a - b));
    expect(seenOf[0]).toBeLessThan(0.1);
    expect(seenOf.at(-1)).toBeGreaterThan(0.9);
    seenOf = [];
    await frames(500);
    expect(seenOf).toEqual([]);
  });

  it('has its show from its first moment, whole, where they were made before', async () => {
    slowly('volcano');
    for (let i = 0; i < 40; i++) made.add(i);
    await up('volcano');
    expect(kinds(await frames(600))).toEqual(['volcano in Noto Sans']);
    expect(seenOf).toEqual([]);
  });

  it('is drawn from the pictures of one moment until they are made: a time that goes on wants no others', async () => {
    slowly('volcano');
    await up('volcano');
    await frames(1000);
    expect(made.size).toBe(40);
    expect([...asked]).toEqual([0]);
  });

  it.each<[string, Partial<AudienceTimerLook>, (f: ShowFrame) => unknown]>([
    ['colour', { color: '#ff0000' }, (f: ShowFrame) => f.color],
    ['font', { font: 'Hind' }, (f: ShowFrame) => f.font],
    ['size', { size: -3 }, (f: ShowFrame) => f.numbers.h],
  ])(
    'in another %s while it is up keeps the one it had until its pictures are made, and nothing stands still',
    async (_, chosen, of) => {
      web['Hind'] = 'here';
      slowly('volcano');
      await up('volcano');
      await frames(1500);
      longest = 0;
      const had = shown.slice(-1).map(of);
      await up('volcano', chosen);
      const seen: unknown[] = [];
      for (let i = 0; i < 90; i++) {
        expect((await frame()).slice(-1).map((d) => d.by)).not.toContain(null);
        seen.push(...shown.slice(-1).map(of));
      }
      const from = seen.findIndex((one) => one !== had[0]);
      expect(from).toBeGreaterThan(10);
      expect(from).toBeLessThan(60);
      expect(new Set(seen.slice(0, from))).toEqual(new Set(had));
      expect(new Set(seen.slice(from)).size).toBe(1);
      expect(longest).toBeLessThanOrEqual(20);
      // Set to another time it goes on.
      await up('volcano', chosen, { ...TIMER, durationMs: 420_000 });
      expect((await frames(300)).filter((d) => d.by === null)).toEqual([]);
    },
  );

  it.each([
    ['running', {}],
    ['paused', { startedAt: null, elapsedMs: 20_000 }],
  ])(
    '%s, has its time at once and then its show where the graphics chip was taken away and is back',
    async (_, run) => {
      slowly('volcano');
      await up('volcano', {}, { ...TIMER, ...run });
      expect((await screens(2500)).at(-1)?.by).toBe('volcano');
      longest = 0;
      // Every canvas is empty, the timer's own too, and all of its pictures with them.
      made.clear();
      const [canvas] = canvases;
      await act(async () => {
        canvas?.tell('contextlost');
        await Promise.resolve();
      });
      await screens(500);
      drawings = [];
      await act(async () => {
        canvas?.tell('contextrestored');
        await Promise.resolve();
      });
      // Drawn on it at once, and not with the next number: a paused one has none.
      expect(drawings.at(-1)?.text).toMatch(/^[45]:/u);
      const all = await screens(2000);
      expect(all.filter(({ text }) => text === '')).toEqual([]);
      expect(all.at(-1)?.by).toBe('volcano');
      expect(longest, 'nothing stands still for its pictures').toBeLessThanOrEqual(20);
    },
  );

  it('moves as fast as the page can after that: what making them took is not held against it', async () => {
    slowly('volcano');
    await up('volcano');
    // A frame each 70 ms while they are made, as on an old computer.
    while (made.size < 40) await frame(70);
    await frames(500);
    expect((await frames(1000)).length).toBeGreaterThan(50);
  });

  it('without a graphics chip an audience’s screen whose frames are long never makes pictures and draws in one of them', async () => {
    (await import('../lower-third/chipless')).setDrawsWithoutChip(true);
    slowly('volcano');
    for (const color of [undefined, '#ff0000']) {
      await up('volcano', { color });
      await frames(240, 120);
      // Its own canvas, and the sheet the pictures are made with.
      const all = new Set<unknown>();
      for (let i = 0; i < 100; i++) {
        wiped.clear();
        await frame(120);
        expect(wiped.size, `${color ?? 'its own colour'}, frame ${String(i)}`).toBeLessThanOrEqual(1);
        for (const one of wiped) all.add(one);
      }
      expect(all.size).toBe(2);
      expect(shown.at(-1)?.color ?? undefined).toBe(color);
    }
  });

  it.each([
    ['the operator’s window', false, 120],
    ['an audience’s screen whose frames are not long', true, 70],
  ])(
    'without a graphics chip %s has every second frame free while pictures are made',
    async (_, screen, ms) => {
      (await import('../lower-third/chipless')).setDrawsWithoutChip(true);
      audience = screen;
      slowly('volcano');
      await up('volcano');
      await frame(ms);
      const each: boolean[] = [];
      while (made.size < 40) {
        wiped.clear();
        await frame(ms);
        each.push(wiped.size === 0);
      }
      expect(each.length).toBeGreaterThan(10);
      expect(each.filter((free, i) => free === each[i + 1])).toEqual([]);
    },
  );

  it('without a graphics chip rests while a press in its window is answered, and goes on after that', async () => {
    (await import('../lower-third/chipless')).setDrawsWithoutChip(true);
    let press: ((event: { timeStamp: number }) => void) | undefined;
    vi.stubGlobal('addEventListener', (kind: string, told: typeof press) => {
      if (kind === 'pointerdown') press = told;
    });
    await up('volcano');
    await frames(1000);
    press?.({ timeStamp: performance.now() });
    expect(await frames(90)).toEqual([]);
    expect(kinds(await frames(200))).toEqual(['volcano in Noto Sans']);
    // A key held down tells of itself again and again.
    const seen: Drawing[] = [];
    for (let i = 0; i < 30; i++) {
      press?.({ timeStamp: performance.now() });
      seen.push(...(await frames(33)));
    }
    expect(seen.length).toBeGreaterThan(10);
  });

  it('without a graphics chip has the pictures of a later second made before it comes, a few at a time', async () => {
    (await import('../lower-third/chipless')).setDrawsWithoutChip(true);
    // From 4:55 on it is drawn from 40 pictures more, 10 ms each: as the lotus with one more petal open.
    const all = new Set<number>();
    let ran = 0;
    let onScreen = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => Date.now() - T0 + ran);
    vi.spyOn(shows, 'rocket').mockImplementation((_, f) => {
      const from = ran;
      for (let i = 0; f.left !== null && f.left <= 295_000 && i < 40; i++) {
        if (all.has(i)) continue;
        ran += 10;
        all.add(i);
        store.mayStop();
      }
      if (!store.forPictures()) onScreen = Math.max(onScreen, ran - from);
      const now = drawings.at(-1);
      if (now) Object.assign(now, { by: 'rocket', text: f.text, font: drawnIn(f.font) });
    });
    await up('rocket');
    await frames(4000);
    expect(all.size).toBe(40);
    await frames(2000);
    expect(onScreen).toBe(0);
    // A timer that is set otherwise has other ones.
    await up('rocket', {}, { ...TIMER, durationMs: 600_000 });
    expect(times((await frames(200)).slice(-1))).toEqual(['9:54']);
  });
});

describe('the words of a timer on a page that gets its fonts over the network (words-font.ts)', () => {
  const MUKTA = fontFamilyFor('Mukta', null);
  const OWN = fontFamilyFor(null, null);
  /** The families its words were drawn in since the last look. */
  const drawnWith: string[] = [];
  const look: Pick<AudienceTimerLook, 'font' | 'label' | 'zeroText'> = {
    font: 'Mukta',
    label: 'Placeholder begins in',
    zeroText: 'Placeholder',
  };
  async function words(now: typeof look, protocol = 'https:'): Promise<string[]> {
    vi.stubGlobal('location', { protocol });
    const { useWordsFont } = await import('../timer/words-font');
    await act(async () => {
      root.render(
        createElement(() => {
          drawnWith.push(useWordsFont(now));
          return null;
        }),
      );
      await Promise.resolve();
    });
    return drawnWith.splice(0);
  }

  it('stand at once in the font every page has, and change when theirs has come', async () => {
    web['Mukta'] = 'coming';
    expect(new Set(await words(look))).toEqual(new Set([OWN]));
    await comes('Mukta', 'here');
    expect(drawnWith.splice(0).at(-1)).toBe(MUKTA);
    // The next one has it from its first moment, whatever its words.
    expect(new Set(await words(look))).toEqual(new Set([MUKTA]));
    expect(new Set(await words({ ...look, label: 'Placeholder ends' }))).toEqual(new Set([MUKTA]));
  });

  it('are given their own list when its font does not come: the browser takes the next one there is', async () => {
    web['Mukta'] = 'coming';
    await words(look);
    await comes('Mukta', 'failed');
    expect(drawnWith.splice(0).at(-1)).toBe(MUKTA);
  });

  it('are as ever in Drashti’s own windows, whose fonts are on this computer', async () => {
    web['Mukta'] = 'coming';
    expect(new Set(await words(look, 'file:'))).toEqual(new Set([MUKTA]));
    expect(waiting.size).toBe(0);
  });
});
