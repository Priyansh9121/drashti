import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as Build from './window-build';
import type * as Piece from './showpiece';

/*
 * When the window builds itself, and how far and how long: the movement itself, what never moves in it and a press in the
 * middle of it are seen in tests/e2e/buttons-and-movement/build-in.spec.ts.
 */
const page = vi.hoisted(() => ({ live: false, lively: true, mouse: false, show: [] as (() => void)[] }));
vi.mock('../../ui/movement/motion', () => ({ livelyNow: () => page.lively }));
// No hand has touched the window as it starts.
vi.mock('../../ui/buttons/use-console-motion', () => ({ consolePointerMotion30: () => page.mouse }));

interface Played {
  part: string;
  from: Keyframe;
  timing: { delay: number; duration: number };
  gone: boolean;
  state: 'running' | 'paused' | 'idle';
}
let played: Played[] = [];
let panel = { width: 281, height: 709 };
let heard = new Map<string, (event: object) => void>();

/** As much of the page as it asks for: each part is told by the words that found it. */
class Part {
  offsetWidth = panel.width;
  offsetHeight = panel.height;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  parentElement: Part | null = null;
  constructor(readonly name: string) {}
  setAttribute = () => undefined;
  removeAttribute = () => undefined;
  remove = () => undefined;
  append(part: Part) {
    part.parentElement = this;
  }
  querySelector = (words: string) => new Part(words);
  getBoundingClientRect = () => ({ width: 1440, height: 56 });
  animate(frames: Keyframe[] | PropertyIndexedKeyframes, timing: Played['timing']) {
    const one: Played = {
      part: this.name,
      from: Array.isArray(frames) ? (frames[0] ?? {}) : {},
      timing,
      gone: false,
      state: 'running',
    };
    played.push(one);
    const ends: (() => void)[] = [];
    return {
      finished: new Promise(() => undefined),
      get playState() {
        return one.state;
      },
      pause: () => (one.state = 'paused'),
      play: () => (one.state = 'running'),
      addEventListener: (kind: string, over: () => void) => kind === 'cancel' && ends.push(over),
      cancel: () => {
        one.gone = true;
        one.state = 'idle';
        // The browser says so only later.
        queueMicrotask(() => ends.forEach((over) => over()));
      },
    };
  }
}

let build: typeof Build;
let piece: typeof Piece;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  played = [];
  heard = new Map();
  Object.assign(page, { live: false, lively: true, mouse: false, show: [] });
  vi.stubGlobal('document', {
    documentElement: { dataset: { consoleMotion30: 'on', perf: 'capable' } },
    body: new Part('body'),
    createElement: () => new Part('light'),
    querySelector: (words: string) => new Part(words),
    querySelectorAll: (words: string) =>
      Array.from({ length: words.includes('today') ? 8 : 10 }, (_, n) => new Part(`${words} ${String(n)}`)),
  });
  vi.stubGlobal('window', {
    addEventListener: (kind: string, does: (event: object) => void) => heard.set(kind, does),
    removeEventListener: (kind: string) => heard.delete(kind),
  });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  const show = await import('./show-asked');
  show.tellShow31(
    () => page.live,
    (changed) => page.show.push(changed),
  );
  build = await import('./window-build');
  piece = await import('./showpiece');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('is one movement of 700 ms at most, begun by its first part at once', () => {
  expect(build.buildWindow31(100)).toBe(true);
  const ends = played.map(({ timing }) => timing.delay + timing.duration);
  expect(Math.min(...played.map(({ timing }) => timing.delay))).toBe(100);
  expect(Math.max(...ends)).toBeLessThanOrEqual(100 + build.BUILD31.all);
  expect(Math.max(...ends)).toBeGreaterThan(600);
});

/** How far the furthest corner of a part this large is drawn from its place, by its transform's own words. */
function furthest(transform: string, { width, height }: typeof panel): number {
  const steps = [...transform.matchAll(/(\w+)\((-?[\d.]+)(?:px|deg)?\)/gu)].reverse();
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => ({ x: (x * width) / 2, y: (y * height) / 2 })));
  return Math.max(
    ...corners.map((home) => {
      let { x, y } = home;
      let z = 0;
      for (const [, step, words] of steps) {
        const by = Number(words);
        const [sin, cos] = [Math.sin((by * Math.PI) / 180), Math.cos((by * Math.PI) / 180)];
        if (step === 'translateX') x += by;
        else if (step === 'translateY') y += by;
        else if (step === 'scale') [x, y] = [x * by, y * by];
        else if (step === 'rotate') [x, y] = [x * cos - y * sin, x * sin + y * cos];
        else if (step === 'rotateX') [y, z] = [y * cos - z * sin, y * sin + z * cos];
        else if (step === 'rotateY') [x, z] = [x * cos + z * sin, z * cos - x * sin];
        else if (step === 'perspective') [x, y] = [(x * by) / (by - z), (y * by) / (by - z)];
        else throw new Error(`not known here: ${step ?? ''}`);
      }
      return Math.hypot(x - home.x, y - home.y);
    }),
  );
}
it.each([
  ['the lists', '"left"', 220, 500],
  ['the lists', '"left"', 281, 709],
  ['the lists', '"left"', 480, 1300],
  ['the middle', 'main', 420, 540],
  ['the middle', 'main', 703, 750],
  ['the middle', 'main', 1800, 1300],
  ['a tool', 'tool-rail', 64, 44],
  ['a tool', 'tool-rail', 110, 64],
  ['a tool, two in a row', 'tool-rail', 166, 32],
  ['a tool, one in a row', 'tool-rail', 268, 32],
  ['Simple Mode’s Audio', 'tool-rail', 349, 32],
  ['Simple Mode’s Audio in the widest column', 'tool-rail', 592, 44],
  ['a card', 'data-today', 310, 56],
  ['a card', 'data-today', 940, 143],
])('no corner of %s (%s, %i × %i) is drawn further than 28 px from its place', (_, words, width, height) => {
  panel = { width, height };
  build.buildWindow31(0);
  const starts = played.flatMap(({ part, from }) =>
    part.includes(words) && typeof from['transform'] === 'string' ? [from['transform']] : [],
  );
  expect(starts.length).toBeGreaterThan(0);
  for (const start of starts) {
    expect(furthest(start, panel)).toBeLessThanOrEqual(28);
    // And it is seen to move.
    expect(furthest(start, panel)).toBeGreaterThan(15);
  }
});

it('brings in the lists, the middle, Today’s cards and the tools one after another, and names nothing of the show', () => {
  build.buildWindow31(0);
  const parts = played.map(({ part }) => part);
  expect(new Set(parts.filter((part) => part.includes('today'))).size).toBe(8);
  expect(new Set(parts.filter((part) => part.includes('tool-rail'))).size).toBe(10);
  expect(parts.join(' ')).not.toMatch(/live|layer-bar|show-|blackout|clear|wallpaper/u);
  const tools = played.filter(({ part }) => part.includes('tool-rail')).map(({ timing }) => timing.delay);
  expect(tools).toEqual([...tools].sort((a, b) => a - b));
  expect(new Set(tools).size).toBe(10);
});

it('plays once in a page, and with no hand asked for only while it does', () => {
  expect(piece.flourish31()).toBe(false);
  expect(build.buildWindow31(0)).toBe(true);
  expect(piece.flourish31()).toBe(true);
  vi.runAllTimers();
  expect(piece.flourish31()).toBe(false);
  played = [];
  expect(build.buildWindow31(0)).toBe(false);
  expect(played).toEqual([]);
});

it.each([
  ['something live', () => (page.live = true)],
  ['Motion Calm, Off or reduced', () => (page.lively = false)],
  ['a slow computer', () => (document.documentElement.dataset['perf'] = 'light')],
  ['no graphics chip', () => (document.documentElement.dataset['consoleMotion30'] = 'off')],
])('plays nothing with %s, and does not wait for another moment', (_, hold) => {
  hold();
  expect(build.buildWindow31(0)).toBe(false);
  expect(played).toEqual([]);
  Object.assign(page, { live: false, lively: true });
  Object.assign(document.documentElement.dataset, { perf: 'capable', consoleMotion30: 'on' });
  expect(build.buildWindow31(0)).toBe(false);
});

it.each([
  ['a key', () => heard.get('keydown')?.({})],
  [
    'something that goes live',
    () => {
      page.live = true;
      for (const changed of page.show) changed();
    },
  ],
])('everything is in its place at once for %s', (_, comes) => {
  build.buildWindow31(0);
  const parts = played.filter(({ part }) => part !== 'light');
  expect(parts.some(({ gone }) => gone)).toBe(false);
  comes();
  expect(parts.every(({ gone }) => gone)).toBe(true);
  expect(piece.useBuilding31.getState().words).toBeNull();
});

it('stands still while the mouse is down, so that its click finds what was pressed, and then goes on', () => {
  build.buildWindow31(0);
  const parts = played.filter(({ part }) => part !== 'light');
  const states = () => [...new Set(parts.map(({ state }) => state))];
  const press = (type: string) => heard.get(type)?.({ type });
  for (const up of ['pointerup', 'pointercancel']) {
    press('pointerdown');
    expect(states()).toEqual(['paused']);
    press(up);
    expect(states()).toEqual(['running']);
  }
  // Held longer than all of it takes: under the finger until it is up, and not kept half-way for good.
  press('pointerdown');
  vi.runAllTimers();
  expect(states()).toEqual(['paused']);
  press('pointerup');
  expect(states()).toEqual(['running']);
  // A second press finds it standing still too: it has its way before it yet.
  press('pointerdown');
  expect(states()).toEqual(['paused']);
  press('pointerup');
  vi.runAllTimers();
  expect(states()).toEqual(['running']);
  expect(heard.size).toBe(0);
});
it('goes on once the mouse moves with no button down, where nothing heard it let go', () => {
  build.buildWindow31(0);
  const parts = played.filter(({ part }) => part !== 'light');
  const states = () => [...new Set(parts.map(({ state }) => state))];
  heard.get('pointerdown')?.({ type: 'pointerdown' });
  vi.runAllTimers();
  heard.get('pointermove')?.({ type: 'pointermove', buttons: 1 });
  expect(states()).toEqual(['paused']);
  heard.get('pointermove')?.({ type: 'pointermove', buttons: 0 });
  expect(states()).toEqual(['running']);
  vi.runAllTimers();
  expect(heard.size).toBe(0);
});
it('is not begun again by a hand let go after something went live', () => {
  build.buildWindow31(0);
  const parts = played.filter(({ part }) => part !== 'light');
  const up = heard.get('pointerup');
  heard.get('pointerdown')?.({ type: 'pointerdown' });
  page.live = true;
  for (const changed of page.show) changed();
  up?.({ type: 'pointerup' });
  expect(parts.every(({ state }) => state === 'idle')).toBe(true);
});
