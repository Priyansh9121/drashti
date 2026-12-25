import { act, createElement, StrictMode } from 'react';
import type { createRoot as CreateRoot, Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundLayer, EngineState, PipLayer, SlideLayer } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../../shared/pip/pip';
import { type LiveZoom, slideShowing } from '../../../../shared/slides/picture-look';
import { TRANSITION_KINDS } from '../../../../shared/slides/transition-registry';
import { setDrawsWithoutChip } from '../lower-third/chipless';
import type { Scene as SceneView } from '../Scene';

/*
 * What stays on a hall screen while a new slide waits for its pictures (alpha.31): the wallpaper, a Black-out's or the
 * Wallpaper button's cover and a background taken off stay until the slide layer says the slide is drawn, never over a
 * slide that is up and never past the slide's own 3 s. The real Scene and slide layer, on a small page of the test's own
 * (the unit tests have none), a picture coming when the test says so.
 */

type Listener = (event: { type: string }) => void;
class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  listeners = new Map<string, Set<Listener>>();
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes: Record<string, string> = {};
  dataset: Record<string, string> = {};
  style: Record<string, unknown>;
  nodeValue: string | null = null;
  complete = false;
  naturalWidth = 0;
  readyState = 0;
  duration = NaN;
  currentTime = 0;
  paused = true;
  src = '';
  frames: (() => void)[] = [];
  coming: { resolve: () => void; reject: (e: Error) => void }[] = [];
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: unknown,
  ) {
    const style: Record<string, unknown> = {};
    style['setProperty'] = (k: string, v: string) => (style[k] = v);
    style['removeProperty'] = (k: string) => Reflect.deleteProperty(style, k);
    this.style = style;
  }
  get tagName() {
    return this.nodeName;
  }
  get localName() {
    return this.nodeName.toLowerCase();
  }
  get children() {
    return this.childNodes.filter((c) => c.nodeType === 1);
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): FakeNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get firstElementChild(): FakeNode | null {
    return this.children[0] ?? null;
  }
  get parentElement() {
    return this.parentNode;
  }
  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get isConnected(): boolean {
    return this.nodeName === 'HTML' || (this.parentNode?.isConnected ?? false);
  }
  set textContent(text: string) {
    this.childNodes =
      text === '' ? [] : [Object.assign(new FakeNode(3, '#text', this.ownerDocument), { nodeValue: text })];
  }
  get textContent(): string {
    return this.nodeValue ?? this.childNodes.map((c) => c.textContent).join('');
  }
  appendChild(child: FakeNode) {
    return this.insertBefore(child, null);
  }
  insertBefore(child: FakeNode, before: FakeNode | null) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child: FakeNode) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    child.parentNode = null;
    return child;
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  contains(other: FakeNode | null): boolean {
    return other !== null && (other === this || this.contains(other.parentNode));
  }
  /** Whatever it is given it keeps as text, as a page does. */
  setAttribute(name: string, value: string | number | boolean) {
    this.attributes[name] = String(value);
    if (name === 'src') this.src = String(value);
    if (name.startsWith('data-'))
      this.dataset[name.slice(5).replace(/-(\w)/gu, (_m, c: string) => c.toUpperCase())] = String(value);
  }
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name: string) {
    return name in this.attributes;
  }
  removeAttribute(name: string) {
    Reflect.deleteProperty(this.attributes, name);
    if (name.startsWith('data-'))
      Reflect.deleteProperty(
        this.dataset,
        name.slice(5).replace(/-(\w)/gu, (_m, c: string) => c.toUpperCase()),
      );
  }
  addEventListener(type: string, fn: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(fn);
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn);
  }
  all(): FakeNode[] {
    return this.childNodes.flatMap((c) => [c, ...c.all()]);
  }
  querySelectorAll(selector: string): FakeNode[] {
    return this.all().filter(
      (n) =>
        n.nodeType === 1 &&
        selector.split(',').some((part) => {
          const m = /^\s*([a-z]*)((?:\[[^\]]+\])*)\s*$/iu.exec(part);
          if (!m || part.trim() === '') return false;
          if (m[1] && m[1].toUpperCase() !== n.nodeName) return false;
          return [...(m[2] ?? '').matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/gu)].every(([, k, v]) =>
            v === undefined ? n.hasAttribute(k ?? '') : n.getAttribute(k ?? '') === v,
          );
        }),
    );
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  getContext() {
    return null;
  }
  load() {
    // Nothing is read here: a test says itself when its file has come.
  }
  /** A video's frame is on the screen soon after its file has come, not before. */
  requestVideoFrameCallback(fn: (now: number, frame: { mediaTime: number }) => void) {
    const look = () =>
      this.readyState >= 2 ? fn(performance.now(), { mediaTime: 0 }) : void (id = setTimeout(look, 16));
    let id = setTimeout(look, 16);
    this.frames.push(() => clearTimeout(id));
    return this.frames.length;
  }
  cancelVideoFrameCallback(id: number) {
    this.frames[id - 1]?.();
  }
  pause() {
    this.paused = true;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  decode() {
    if (this.complete) return Promise.resolve();
    return new Promise<void>((resolve, reject) => this.coming.push({ resolve, reject }));
  }
}

let createRoot: typeof CreateRoot;
let lessMotion = false;
let doc: FakeNode & Record<string, unknown>;
let root: Root;
let host: FakeNode;
let Scene: typeof SceneView;

/** Something done, and all that comes of it drawn. */
const acted = (what: () => void): Promise<void> =>
  act(() => {
    what();
    return Promise.resolve();
  });

beforeAll(async () => {
  const document = new FakeNode(9, '#document', null) as FakeNode & Record<string, unknown>;
  const make = (tag: string) => new FakeNode(1, tag.toUpperCase(), document);
  const html = make('html');
  const body = make('body');
  document.appendChild(html);
  html.appendChild(body);
  Object.assign(body, { classList: { contains: (name: string) => name === 'output' } });
  Object.assign(document, {
    documentElement: html,
    body,
    head: make('head'),
    activeElement: body,
    visibilityState: 'visible',
    hidden: false,
    defaultView: globalThis,
    fonts: {
      ready: Promise.resolve(),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      check: () => true,
      load: () => Promise.resolve([]),
    },
    createElement: make,
    createElementNS: (_ns: string, tag: string) => make(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode(3, '#text', document), { nodeValue: text }),
    createComment: () => new FakeNode(8, '#comment', document),
  });
  doc = document;
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', {
    search: '',
    hash: '',
    href: 'http://localhost/',
    origin: 'http://localhost',
    pathname: '/',
    protocol: 'http:',
  });
  vi.stubGlobal('HTMLIFrameElement', class extends FakeNode {});
  vi.stubGlobal('HTMLElement', FakeNode);
  vi.stubGlobal(
    'HTMLMediaElement',
    Object.assign(class extends FakeNode {}, {
      HAVE_METADATA: 1,
      HAVE_CURRENT_DATA: 2,
      HAVE_FUTURE_DATA: 3,
      HAVE_ENOUGH_DATA: 4,
    }),
  );
  vi.stubGlobal('Element', FakeNode);
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('removeEventListener', () => undefined);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: lessMotion && query.includes('reduce'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      disconnect = () => undefined;
      unobserve = () => undefined;
    },
  );
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) =>
    setTimeout(() => fn(performance.now()), 16),
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  ({ createRoot } = await import('react-dom/client'));
  ({ Scene } = await import('../Scene'));
}, 60_000);
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000, toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  host = (doc['createElement'] as (tag: string) => FakeNode)('div');
  (doc['body'] as FakeNode).appendChild(host);
  root = createRoot(host as unknown as Element);
});
afterEach(async () => {
  await acted(() => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});
afterAll(() => {
  vi.unstubAllGlobals();
});

const slide = (id: string, shownAt: number, picture?: string): SlideLayer =>
  ({
    presentationId: 'p',
    slideIndex: 0,
    shownAt,
    notes: '',
    slide: {
      id,
      width: 1920,
      height: 1080,
      background: null,
      elements: picture
        ? [
            {
              id: `e-${picture}`,
              kind: 'image',
              mediaId: picture,
              frame: { x: 0, y: 0, width: 1920, height: 1080 },
              fit: 'fill',
            },
          ]
        : [],
    },
  }) as unknown as SlideLayer;

function state(over: Partial<EngineState>, layers: Partial<EngineState['layers']> = {}): EngineState {
  const s = initialEngineState();
  return {
    ...s,
    chosenWallpaper: { id: 'w', name: 'W', pictures: ['paper'], secondsEach: 10, fadeMs: 1000, since: 1 },
    ...over,
    layers: { ...s.layers, ...layers },
  };
}
type Props = Partial<Parameters<typeof Scene>[0]>;
type Look = NonNullable<Props['look']>;
async function draw(s: EngineState, props: Props = {}, strict = false) {
  const scene = createElement(Scene, {
    state: s,
    canvas: { width: 1920, height: 1080 },
    scaling: 'fit',
    picturesFirst: true,
    ...props,
  });
  await acted(() => {
    root.render(strict ? createElement(StrictMode, null, scene) : scene);
  });
}
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
/** What this screen shows: its cover, whether the wallpaper is drawn for nothing up, the slides in its layer. */
function seen() {
  const has = (s: string) => host.querySelector(s) !== null;
  return {
    cover: has('[data-testid="blackout"]')
      ? 'blackout'
      : has('[data-testid="wallpaper"]')
        ? 'wallpaper'
        : null,
    nothingUp: host.querySelector('[data-testid="scene"]')?.getAttribute('data-nothing-up') ?? null,
    waiting: host.querySelector('[data-layer="slide"]')?.getAttribute('data-fade-start') ?? null,
    slides:
      host.querySelectorAll('[data-slide-in]').length + host.querySelectorAll('[data-slide-out]').length,
    pictures: host.querySelectorAll('img').map((i) => i.src),
  };
}

/** A picture's file comes (or fails). */
async function comes(name: string, fails = false) {
  await act(async () => {
    for (const img of host.querySelectorAll('img').filter((i) => i.src.includes(name))) {
      img.complete = true;
      img.naturalWidth = fails ? 0 : 1920;
      for (const w of img.coming.splice(0))
        if (fails) w.reject(new Error('no'));
        else w.resolve();
      const type = fails ? 'error' : 'load';
      for (const fn of [...(img.listeners.get(type) ?? [])])
        fn({ type, target: img, currentTarget: img, bubbles: false, timeStamp: 0 } as never);
    }
    await Promise.resolve();
  });
}
/** The videos on the page can be drawn. */
const loaded = () =>
  acted(() => {
    for (const v of host.querySelectorAll('video')) {
      Object.assign(v, { readyState: 4, duration: 10 });
      for (const type of ['loadedmetadata', 'loadeddata'])
        for (const fn of [...(v.listeners.get(type) ?? [])])
          fn({ type, target: v, currentTarget: v, bubbles: false, timeStamp: 0 } as never);
    }
  });
const T = 1_000_000;
const media = (id: string, startedAt = 1) =>
  ({ kind: 'media', mediaId: id, media: 'image', fit: 'cover', startedAt }) as unknown as BackgroundLayer;

/** The slides in the main picture's layer, and whether the newest waits for its pictures still. */
const cover = () => seen().cover;
const nothingUp = () => seen().nothingUp;
const drawnPictures = () => seen().pictures.map((p) => p.split('/').at(-1));
const withSlide = (
  id: string,
  at: number,
  picture?: string,
  over: Partial<EngineState> = {},
  layers: Partial<EngineState['layers']> = {},
) => state(over, { ...layers, slide: slide(id, at, picture) });
const going = (l: SlideLayer, kind: string) =>
  ({ ...l, transition: { kind, durationMs: 600 } }) as unknown as SlideLayer;

for (const strict of [false, true])
  describe(`what stays until a new slide is drawn${strict ? ', drawn twice (StrictMode)' : ''}`, () => {
    it('a slide with no pictures takes the wallpaper or a cover away at once', async () => {
      for (const over of [{}, { blackout: true }, { wallpaper: true }]) {
        await draw(state(over), {}, strict);
        await draw(withSlide('a', T), {}, strict);
        expect([cover(), nothingUp()]).toEqual([null, null]);
      }
    });
    it('a picture that never comes: 3 s, then the slide', async () => {
      await draw(state({ blackout: true }), {}, strict);
      await draw(withSlide('a', T, 'never'), {}, strict);
      await pass(2900);
      expect(cover()).toBe('blackout');
      await pass(200);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('a picture that fails: the slide at once', async () => {
      await draw(state({}), {}, strict);
      await draw(withSlide('a', T, 'bad'), {}, strict);
      expect(nothingUp()).toBe('wallpaper');
      await comes('bad', true);
      await pass(20);
      expect(nothingUp()).toBeNull();
    });
    it('every way of coming on, Calm, Bold and with less motion, on the hall and in the previews', async () => {
      for (const movement of ['calm', 'bold', 'less'] as const) {
        lessMotion = movement === 'less';
        for (const picturesFirst of [true, false])
          for (const kind of TRANSITION_KINDS) {
            const name = `${kind}-${movement}-${String(picturesFirst)}`;
            const look = {
              layers: ['background', 'slide', 'messages'],
              slides: 'designed',
              languages: null,
              movement: movement === 'bold' ? 'bold' : 'calm',
            } as unknown as NonNullable<Props['look']>;
            await draw(state({ wallpaper: true }), { look, picturesFirst }, strict);
            const at = Date.now();
            await draw(
              state({}, { slide: going(slide(name, at, `never-${name}`), kind) }),
              { look, picturesFirst },
              strict,
            );
            if (picturesFirst) expect(cover(), name).toBe('wallpaper');
            await pass(3100);
            expect([cover(), nothingUp()], name).toEqual([null, null]);
          }
      }
      lessMotion = false;
    }, 60_000);
    it('Next pressed again while it waits: the cover stays until the last one is drawn', async () => {
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      for (let i = 0; i < 10; i++) {
        await draw(withSlide(`n${String(i)}`, T + i * 50, `n${String(i)}`), {}, strict);
        expect(cover(), String(i)).toBe('blackout');
        await pass(50);
      }
      await comes('n9');
      await pass(20);
      expect(cover()).toBeNull();
    });
    it('Next pressed again to a slide with no pictures: shown at once', async () => {
      await draw(withSlide('a', T, undefined, { wallpaper: true }), {}, strict);
      await draw(withSlide('b', T, 'never'), {}, strict);
      await draw(withSlide('c', T + 5), {}, strict);
      expect(cover()).toBeNull();
      await pass(4000);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('Black-out pressed again while the slide waits, and taken off by itself: what it hid never shows', async () => {
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('b', T, 'b'), {}, strict);
      await draw(withSlide('b', T, 'b', { blackout: true }), {}, strict);
      await pass(300);
      await draw(withSlide('b', T, 'b'), {}, strict);
      expect(cover()).toBe('blackout');
      await comes('b');
      await pass(20);
      expect(cover()).toBeNull();
      await draw(withSlide('b', T, 'b', { blackout: true }), {}, strict);
      await draw(withSlide('b', T, 'b'), {}, strict);
      expect(cover()).toBeNull();
    });
    it('the Wallpaper pressed while a slide waits under Black-out: the Wallpaper at once, never black over it', async () => {
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('b', T, 'b'), {}, strict);
      expect(cover()).toBe('blackout');
      await draw(withSlide('b', T, 'b', { wallpaper: true }), {}, strict);
      expect(cover()).toBe('wallpaper');
      await draw(withSlide('b', T, 'b'), {}, strict);
      expect(cover()).toBe('wallpaper');
      await pass(3100);
      expect(cover()).toBeNull();
    });
    it('a slide with a video that never loads: 3 s; one that can be drawn: at once', async () => {
      const film = (id: string, at: number) => {
        const l = slide(id, at, id);
        return {
          ...l,
          slide: { ...l.slide, elements: l.slide.elements.map((e) => ({ ...e, kind: 'video' })) },
        } as SlideLayer;
      };
      for (const loads of [false, true]) {
        await draw(state({ blackout: true }), {}, strict);
        await draw(state({}, { slide: film(loads ? 'loads' : 'never', Date.now()) }), {}, strict);
        expect(host.querySelectorAll('video').length).toBeGreaterThan(0);
        expect(cover()).toBe('blackout');
        if (loads) await loaded();
        await pass(loads ? 20 : 3100);
        expect([cover(), nothingUp()]).toEqual([null, null]);
      }
    });
    it('the same slide put up again, at another time and under a cover', async () => {
      await draw(withSlide('a', T), {}, strict);
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('a', T), {}, strict);
      expect(cover()).toBeNull();
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('a', T + 9), {}, strict);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('a page opened while a slide is up shows no wallpaper over it, and Next there still comes', async () => {
      await draw(withSlide('a', T, 'never'), {}, strict);
      expect([cover(), nothingUp()]).toEqual([null, null]);
      await draw(withSlide('b', T + 1, 'never2'), {}, strict);
      await pass(3100);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('the slide taken off while it waits takes the cover with it; put up in the next change it waits again', async () => {
      await draw(state({ blackout: true }), {}, strict);
      await draw(withSlide('a', T, 'a'), {}, strict);
      await draw(state({}), {}, strict);
      expect([cover(), nothingUp()]).toEqual([null, 'wallpaper']);
      await draw(withSlide('b', T + 10, 'never'), {}, strict);
      expect([cover(), nothingUp()]).toEqual([null, 'wallpaper']);
      await pass(3100);
      expect(nothingUp()).toBeNull();
    });
    it('a picture in the box over the wallpaper: it stays behind the box until the slide is drawn, never black', async () => {
      const pip = {
        source: { kind: 'media', mediaId: 'boxed', media: 'image' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: T,
      } as unknown as PipLayer;
      await draw(state({}, { pip }), {}, strict);
      expect(nothingUp()).toBe('wallpaper');
      await draw(withSlide('a', T, 'a', {}, { pip }), {}, strict);
      expect(nothingUp()).toBe('wallpaper');
      await comes('a');
      await pass(20);
      expect(nothingUp()).toBeNull();
      // Black-out over it, taken off by another slide: what it hid never shows, the box up or not.
      await draw(withSlide('a', T, 'a', { blackout: true }, { pip }), {}, strict);
      await draw(withSlide('b', T + 9, 'b', {}, { pip }), {}, strict);
      expect(cover()).toBe('blackout');
      await draw(withSlide('b', T + 9, 'b'), {}, strict);
      expect(cover()).toBe('blackout');
      await comes('b');
      await pass(20);
      expect(cover()).toBeNull();
      await draw(withSlide('b', T + 9, 'b', {}, { pip }), {}, strict);
      expect(cover()).toBeNull();
    });
    it('a box of the slides put up while it waits and taken off again: no cover comes back', async () => {
      const pip = {
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: T,
      } as unknown as PipLayer;
      await draw(withSlide('a', T, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('b', T, 'never'), {}, strict);
      expect(cover()).toBe('blackout');
      await draw(withSlide('b', T, 'never', {}, { pip }), {}, strict);
      expect(cover()).toBeNull();
      await draw(withSlide('b', T, 'never'), {}, strict);
      expect(cover()).toBeNull();
      await pass(3100);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('a box of the slides comes with its slide, never black and empty; the wallpaper or a background stays till then', async () => {
      const pip = {
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: T,
      } as unknown as PipLayer;
      const box = () => host.querySelector('[data-testid="pip-box"]')?.style['visibility'] ?? null;
      for (const over of [{ pip }, { pip, background: media('bg') }]) {
        const behind = 'background' in over ? null : 'wallpaper';
        await draw(state({}, over), {}, strict);
        await comes('bg');
        expect([box(), nothingUp()]).toEqual([null, behind]);
        await draw(withSlide('a', T, 'a', {}, over), {}, strict);
        expect([box(), nothingUp()]).toEqual(['hidden', behind]);
        // Next pressed while it waits: the box waits for that one.
        await draw(withSlide('b', T + 1, 'b', {}, over), {}, strict);
        expect([box(), nothingUp()]).toEqual(['hidden', behind]);
        await comes('b');
        await pass(20);
        expect(box()).not.toBe('hidden');
        expect(nothingUp()).toBeNull();
        // The next one waits behind the one before, in a box that stays.
        await draw(withSlide('c', Date.now(), 'never', {}, over), {}, strict);
        expect(box()).not.toBe('hidden');
        await draw(state({}, over), {}, strict);
        // Never held past the slide's own 3 s.
        await draw(withSlide('d', Date.now(), 'never', {}, over), {}, strict);
        expect(box()).toBe('hidden');
        await pass(3100);
        expect(box()).not.toBe('hidden');
        // A box put up over a slide the hall sees is there at once.
        await draw(withSlide('e', Date.now()), {}, strict);
        await draw(withSlide('e', Date.now(), undefined, {}, over), {}, strict);
        expect(box()).not.toBe('hidden');
        await draw(state({}), {}, strict);
      }
    });
    it('the slide in the box changed, then the box taken off: the slide is up at once', async () => {
      const pip = {
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: T,
      } as unknown as PipLayer;
      await draw(withSlide('a', T), {}, strict);
      await draw(withSlide('a', T, undefined, {}, { pip }), {}, strict);
      await draw(withSlide('b', T + 1, 'never', {}, { pip }), {}, strict);
      await draw(withSlide('b', T + 1, 'never'), {}, strict);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('a background taken off with a slide never comes back when that slide is taken off', async () => {
      await draw(state({}, { background: media('bg') }), {}, strict);
      await comes('bg');
      await draw(withSlide('b', T, 'pic'), {}, strict);
      expect(drawnPictures()).toContain('bg');
      await draw(withSlide('c', T + 5, 'cee'), {}, strict);
      expect(drawnPictures()).toContain('bg');
      await comes('cee');
      await pass(50);
      expect(drawnPictures()).toEqual(['cee']);
      await pass(5000);
      await draw(state({}), {}, strict);
      expect(drawnPictures()).toEqual(['paper']);
    });
    it('groups with no slides, and keyed pairs, keep no cover', async () => {
      const look = {
        layers: ['background', 'messages'],
        slides: 'designed',
        languages: null,
        movement: 'calm',
      } as unknown as NonNullable<Props['look']>;
      await draw(state({ blackout: true }), { look }, strict);
      await draw(withSlide('a', T, 'never'), { look }, strict);
      expect([cover(), nothingUp()]).toEqual([null, 'wallpaper']);
      for (const matte of ['fill', 'key'] as const) {
        await draw(state({ blackout: true }), { matte, picturesFirst: false }, strict);
        await draw(withSlide(`k${matte}`, Date.now(), 'never'), { matte, picturesFirst: false }, strict);
        expect([cover(), nothingUp()], matte).toEqual([null, null]);
      }
    });
    it('a lower-third group: the cover goes as its words are up', async () => {
      const look = {
        layers: ['background', 'slide', 'messages'],
        slides: 'lowerThird',
        languages: null,
        movement: 'calm',
      } as unknown as NonNullable<Props['look']>;
      await draw(state({ blackout: true }), { look, place: 'stream' }, strict);
      await draw(withSlide('a', T, 'never'), { look, place: 'stream' }, strict);
      await pass(3100);
      expect([cover(), nothingUp()]).toEqual([null, null]);
    });
    it('a background that cannot be drawn never keeps a cover over a slide that is up', async () => {
      await draw(state({ blackout: true }), {}, strict);
      await draw(state({}, { background: media('bad', T) }), {}, strict);
      await comes('bad', true);
      await pass(3100);
      await draw(withSlide('a', T + 3100, undefined, {}, { background: media('bad', T) }), {}, strict);
      expect(cover()).toBe('blackout');
      await pass(3100);
      expect(cover()).toBeNull();
      // Black-out over a slide that is up, taken off by that background: the slide is back, never hidden for good.
      await draw(withSlide('a', T + 3100, undefined, { blackout: true }), {}, strict);
      await draw(withSlide('a', T + 3100, undefined, {}, { background: media('bad', T + 7000) }), {}, strict);
      expect(cover()).toBe('blackout');
      await pass(3100);
      expect(cover()).toBeNull();
    });
    it('a background and a slide pressed one after the other: the cover stays until the background is drawn', async () => {
      await draw(state({ blackout: true }, { background: media('old') }), {}, strict);
      await comes('old');
      await draw(state({}, { background: media('new', T) }), {}, strict);
      await draw(withSlide('a', T + 5, undefined, {}, { background: media('new', T) }), {}, strict);
      expect(cover()).toBe('blackout');
      await comes('new');
      await pass(20);
      expect(cover()).toBeNull();
    });
    it('what a cover hid never comes back in the change that takes the cover off: every way of coming on', async () => {
      let n = 0;
      for (const [over, movement] of [
        [{ blackout: true }, 'calm'],
        [{ wallpaper: true }, 'bold'],
      ] as const) {
        const layers = ['background', 'slide', 'messages'];
        const props = { look: { layers, slides: 'designed', languages: null, movement } as unknown as Look };
        // Drawn twice, one kind in six: the way it is worked out is the same for them all.
        for (const kind of TRANSITION_KINDS.filter((_kind, i) => !strict || i % 6 === 0)) {
          const [wrong, right] = [`wrong${String(++n)}`, `right${String(n)}`];
          const name = `${kind}, ${movement}`;
          const at = Date.now();
          await draw(withSlide(wrong, at, wrong), props, strict);
          await comes(wrong);
          expect(drawnPictures(), name).toEqual([wrong]);
          await draw(withSlide(wrong, at, wrong, over), props, strict);
          await draw(state({}, { slide: going(slide(right, at + 1, right), kind) }), props, strict);
          await comes(right);
          for (let ms = 0; ms < 700; ms += 100) {
            if (cover() === null) expect(drawnPictures(), `${name}, ${String(ms)} ms`).toEqual([right]);
            await pass(100);
          }
          expect([cover(), ...drawnPictures()], name).toEqual([null, right]);
        }
        // With no cover the slide before goes out in the change, as it always has.
        await draw(state({}, { slide: going(slide('b', Date.now(), 'next'), 'dissolve') }), props, strict);
        await comes('next');
        await pass(100);
        expect(drawnPictures()).toEqual([`right${String(n)}`, 'next']);
      }
    }, 60_000);
    it('nor its words in a lower-third group', async () => {
      const said = (id: string, at: number) => {
        const l = slide(id, at);
        const words = {
          id: `w-${id}`,
          kind: 'text',
          text: `Placeholder ${id}`,
          style: { fontFamily: null, fontSize: 60, color: '#ffffff', align: 'center' },
          frame: { x: 0, y: 0, width: 9, height: 9 },
        };
        return { ...l, slide: { ...l.slide, elements: [words] } } as unknown as SlideLayer;
      };
      const look = {
        layers: ['background', 'slide', 'messages'],
        slides: 'lowerThird',
        languages: null,
        movement: 'calm',
      } as Look;
      const words = () => host.querySelectorAll('[data-lt-words]').map((w) => w.textContent);
      await draw(state({}, { slide: said('wrong', T) }), { look, place: 'stream' }, strict);
      expect(words()).toEqual(['Placeholder wrong']);
      await draw(state({ blackout: true }, { slide: said('wrong', T) }), { look, place: 'stream' }, strict);
      await draw(state({}, { slide: said('right', Date.now()) }), { look, place: 'stream' }, strict);
      expect([cover(), ...words()]).toEqual([null, 'Placeholder right']);
      await pass(2000);
      await draw(state({}, { slide: said('after', Date.now()) }), { look, place: 'stream' }, strict);
      expect(words()).toEqual(['Placeholder right', 'Placeholder after']);
    });
    it('nor the slide in a box of the slides', async () => {
      const pip = {
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        shownAt: 1,
        swapped: false,
      } as unknown as PipLayer;
      const inBox = (over: Partial<EngineState>, l: SlideLayer) => state(over, { slide: l, pip });
      await draw(inBox({}, slide('wrong', T, 'wrong')), {}, strict);
      await comes('wrong');
      await pass(2000);
      await draw(inBox({ blackout: true }, slide('wrong', T, 'wrong')), {}, strict);
      await draw(inBox({}, going(slide('right', Date.now(), 'right'), 'dissolve')), {}, strict);
      expect(cover()).toBeNull();
      expect(drawnPictures()).not.toContain('wrong');
      await comes('right');
      await pass(100);
      expect(drawnPictures()).not.toContain('wrong');
    });
    it('nor its background: with a new one that fades in, one that cannot come, none, or nothing at all', async () => {
      const fades = (id: string) =>
        ({
          ...media(id, Date.now()),
          fade: { at: Date.now(), durationMs: 600 },
        }) as unknown as BackgroundLayer;
      const hidden = async (over: Partial<EngineState>) => {
        await draw(state({}, { background: media('wrong') }), {}, strict);
        await comes('wrong');
        await pass(700);
        expect(drawnPictures()).toContain('wrong');
        await draw(state(over, { background: media('wrong') }), {}, strict);
      };
      const never = async (name: string, ms: number) => {
        for (let at = 0; at < ms; at += 40) {
          if (cover() === null) expect(drawnPictures(), `${name}, ${String(at)} ms`).not.toContain('wrong');
          await pass(40);
        }
        expect(cover(), name).toBeNull();
      };
      for (const over of [{ blackout: true }, { wallpaper: true }]) {
        await hidden(over);
        await draw(state({}, { background: fades('right') }), {}, strict);
        await comes('right');
        await never('fades in', 900);
        await hidden(over);
        await draw(state({}, { background: fades('bad'), slide: slide('b', Date.now()) }), {}, strict);
        await comes('bad', true);
        await never('cannot come', 3600);
        await hidden(over);
        await draw(state({}, { slide: slide('c', Date.now(), 'cee') }), {}, strict);
        await comes('cee');
        await never('none', 200);
        await hidden(over);
        await draw(state({}), {}, strict);
        await never('nothing at all', 200);
      }
      // Not hidden: the background before goes out as the new one fades in.
      await draw(state({}, { background: media('seen', 5) }), {}, strict);
      await comes('seen');
      await pass(700);
      await draw(state({}, { background: fades('last') }), {}, strict);
      await comes('last');
      await pass(100);
      expect(drawnPictures()).toEqual(expect.arrayContaining(['seen', 'last']));
    });
    it('back to a slide with no background of its own: the background stays behind the words until that slide is drawn', async () => {
      await draw(state({}, { background: media('own'), slide: slide('b', T) }), {}, strict);
      await comes('own');
      await draw(withSlide('a', T + 5, 'late'), {}, strict);
      expect(drawnPictures()).toContain('own');
      await pass(1000);
      expect(drawnPictures()).toContain('own');
      await comes('late');
      await pass(50);
      expect(drawnPictures()).toEqual(['late']);
      // A picture that never comes keeps it no longer than the slide waits.
      await draw(state({}, { background: media('own', 9), slide: slide('b', Date.now()) }), {}, strict);
      await comes('own');
      await draw(withSlide('a', Date.now(), 'never'), {}, strict);
      await pass(2900);
      expect(drawnPictures()).toContain('own');
      await pass(200);
      expect(drawnPictures()).toEqual(['never']);
      // Clear background pressed while a slide waits: at once.
      await draw(state({}, { background: media('own', 20), slide: slide('b', Date.now()) }), {}, strict);
      await comes('own');
      const waits = slide('a', Date.now() + 1, 'waits');
      await draw(state({}, { background: media('own', 20), slide: waits }), {}, strict);
      expect(drawnPictures()).toContain('own');
      await draw(state({}, { slide: waits }), {}, strict);
      expect(drawnPictures()).not.toContain('own');
    });
  });

it('a photo zoomed live stays zoomed while it fades out, and goes back at once when the zoom is taken off it', async () => {
  const place = { zoom: 2, x: 0, y: 0 };
  const liveZoom: LiveZoom = { mediaId: 'a', showing: slideShowing(T), ...place, from: place, at: T - 5000 };
  const zoomed = () =>
    host.querySelectorAll('img').find((i) => i.src.endsWith('/a'))?.parentNode?.style['transform'] ?? '';
  await draw(withSlide('a', T, 'a', { liveZoom }));
  await comes('a');
  expect(zoomed()).toContain('scale(2)');
  await pass(50);
  await draw(state({}, { slide: going(slide('b', Date.now(), 'b'), 'dissolve') }));
  expect(zoomed()).toContain('scale(2)');
  await draw(withSlide('a', T, 'a', { liveZoom }));
  await draw(withSlide('a', T, 'a'));
  expect(zoomed()).toBe('');
});

describe('a video with a Shape of its own keeps it while it fades out', () => {
  const styles = () => {
    const video = host.querySelector('video');
    return JSON.stringify([video?.parentNode?.style, video?.style]);
  };
  const clip = (id: string, at: number) => {
    const s = slide(id, at, id);
    return {
      ...s,
      slide: { ...s.slide, elements: s.slide.elements.map((e) => ({ ...e, kind: 'video', fit: 'fit' })) },
    } as unknown as SlideLayer;
  };
  it('on a slide', async () => {
    await draw(state({ videoShapes: { a: '1:1' } }, { slide: clip('a', T) }));
    await pass(3100);
    const before = styles();
    await draw(state({ videoShapes: {} }, { slide: going(slide('b', Date.now(), 'b'), 'dissolve') }));
    expect(host.querySelector('[data-layer="slide"]')?.getAttribute('data-fading')).toBe('true');
    expect(styles()).toBe(before);
  });
  it('as the background', async () => {
    const video = (id: string, at: number) =>
      ({ ...media(id, at), media: 'video', loop: true, startFrom: 0 }) as unknown as BackgroundLayer;
    await draw(state({ videoShapes: { a: '1:1' } }, { background: video('a', T) }));
    await loaded();
    await pass(100);
    const before = styles();
    expect(before).toContain('container');
    const next = { ...media('b', Date.now()), fade: { at: Date.now(), durationMs: 600 } } as BackgroundLayer;
    await draw(state({ videoShapes: {} }, { background: next }));
    expect(host.querySelectorAll('video').length).toBe(1);
    expect(styles()).toBe(before);
  });
  it('and one taken off it while it is up goes at once', async () => {
    await draw(state({ videoShapes: { a: '1:1' } }, { slide: clip('a', T) }));
    const before = styles();
    await draw(state({ videoShapes: {} }, { slide: clip('a', T) }));
    expect(styles()).not.toBe(before);
  });
});

describe('without a graphics chip, a Fade between two whole photos', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', { escape: (s: string) => s, supports: () => true });
    setDrawsWithoutChip(true);
  });
  afterEach(() => {
    setDrawsWithoutChip(false);
  });
  const whole = { opaquePictures: ['a', 'b'] };
  const both = () => {
    const at = (s: string) => host.querySelector(s)?.style;
    return {
      going: Number(at('[data-slide-out]')?.['opacity']),
      coming: Number(at('[data-slide-in]')?.['opacity']),
      added: at('[data-slide-in]')?.['mixBlendMode'] === 'plus-lighter',
    };
  };
  const start = async () => {
    await draw(withSlide('a', T, 'a', whole));
    await comes('a');
    await pass(50);
    await draw(state(whole, { slide: going(slide('b', Date.now(), 'b'), 'dissolve') }));
  };
  it('lays the coming one over the going one, which stays whole', async () => {
    await start();
    await comes('b');
    await pass(300);
    expect(both().going).toBe(1);
    expect(both().added).toBe(false);
  });
  for (const [what, damaged] of [
    ['is damaged', true],
    ['is later than 3 s', false],
  ] as const)
    it(`whose coming photo ${what} fades the going one out, never keeps it whole and then cuts to black`, async () => {
      await start();
      if (damaged) await comes('b', true);
      else await pass(3020);
      await pass(300);
      const half = both();
      expect(half.coming).toBeGreaterThan(0.2);
      expect(half.coming).toBeLessThan(0.8);
      expect(half.going).toBeCloseTo(1 - half.coming, 5);
      expect(half.added).toBe(true);
    });
});
