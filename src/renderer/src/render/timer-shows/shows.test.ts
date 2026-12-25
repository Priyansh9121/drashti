import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
} from '../../../../shared/messages-and-timers/timer-look';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { type DrawShow, END_MS, type ShowFrame } from './frame';
import type * as Kit from './kit';
import { showMoment, standing } from './moment';
import type * as Shows from './shows';

/** The places of characters a show asked for in its last drawing, while they are noted. */
const placed = vi.hoisted(() => ({ on: false, all: [] as Kit.Cell[][] }));
vi.mock('./kit', async (own) => {
  const kit = await own<typeof Kit>();
  const cells: typeof Kit.cells = (...of) => {
    const made = kit.cells(...of);
    if (placed.on) placed.all.push(made);
    return made;
  };
  return { ...kit, cells };
});

/*
 * The animated timers, each held to what every one must be (alpha.31): the same picture for the same moment on
 * every screen, whatever that screen drew before; no chance and no clock of its own; nothing dear in a frame; and right
 * at every size, with every time and in every state a hall can meet.
 */

// ---- a canvas that draws nothing and writes down everything ----------------------------------------

/**
 * What a canvas, a gradient or a path was made of: each call's name, and a number for what it was given (a frame has
 * thousands, so they are never kept as words). Two are the same picture when these are.
 */
interface Noted {
  names: string[];
  marks: number[];
  /** All its marks in one. */
  whole: number;
}
interface FakeCanvas extends Noted {
  width: number;
  height: number;
  /** What a browser would have refused, or drawn nothing for. */
  wrong: Set<string>;
  /** How often a filter or a shadow was set on it, or its pixels read or written: too dear for each frame. */
  dear: number;
  /** How often it was drawn on in all, whatever was cleared away since. */
  calls: number;
  /** Every character on it, written or laid there as a picture. */
  says: Set<string>;
  context: CanvasRenderingContext2D;
  getContext: () => CanvasRenderingContext2D;
}
type Tell = (what: string) => void;

/** What a browser takes for a colour; one mixed of two is known by its parts. */
const PLAIN = /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgb|hsl)a?\([\d.,%\s/e+-]+\)|[a-z]+)$/iu;
const MIXED = /^color-mix\(in srgb, (.+?)(?: [\d.]+%)?, ([^,]+?)(?: [\d.]+%)?\)$/u;
const COLOUR = {
  test: (text: string): boolean => {
    const [, one, other] = MIXED.exec(text) ?? [];
    return (
      PLAIN.test(text) || (one !== undefined && other !== undefined && PLAIN.test(one) && PLAIN.test(other))
    );
  },
};

/** What is known of the words given so far: a number for them, whether they hold no number, whether they are a colour. */
const words = new Map<string, { mark: number; bad: boolean; colour: boolean }>();
function known(text: string): { mark: number; bad: boolean; colour: boolean } {
  let own = words.get(text);
  if (!own) {
    let mark = 5381;
    for (let i = 0; i < text.length; i++) mark = (Math.imul(mark, 33) + text.charCodeAt(i)) | 0;
    own = { mark, bad: /NaN|undefined|Infinity/u.test(text), colour: COLOUR.test(text) };
    if (words.size > 50_000) words.clear();
    words.set(text, own);
  }
  return own;
}
const more = (mark: number, by: number): number => (Math.imul(mark, 16_777_619) ^ by) | 0;

/** One number for what a call was given; what is no number, and a picture of nothing, is told. */
function markOf(value: unknown, tell: Tell): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) tell(`the number ${String(value)}`);
    return Math.round(value * 1000) | 0;
  }
  if (typeof value === 'string') {
    const { bad, mark } = known(value);
    if (bad) tell(`the words “${value}”`);
    return mark;
  }
  if (Array.isArray(value)) return value.reduce<number>((mark, v) => more(mark, markOf(v, tell)), 7);
  if (typeof value !== 'object' || value === null) return known(String(value)).mark;
  if ('marks' in value) {
    let mark = (value as Noted).whole;
    if (value instanceof Object && 'width' in value) {
      const { width, height } = value as FakeCanvas;
      if (!(width >= 1 && height >= 1)) tell(`a picture of ${String(width)} x ${String(height)}`);
      mark = more(more(mark, width), height);
    }
    return mark;
  }
  return Object.entries(value).reduce((mark, [k, v]) => more(more(mark, known(k).mark), markOf(v, tell)), 11);
}

/**
 * What repeats is moved or turned within one round. A graphics card counts with 24 bits: far out, nothing is left of them
 * for a part of a pixel, and a clock that has stood for days is torn in stripes, or its light hops.
 */
/** In pixels; an angle, which a canvas keeps in degrees, in turns' own measure. */
const FAR = { matrix: 16_384, lineDashOffset: 16_384, createConicGradient: 1000, rotate: 1000 } as Record<
  string,
  number
>;

/** The arguments a browser throws at. */
function refused(call: string, args: readonly unknown[]): boolean {
  const below = (i: number) => Number(args[i] ?? 0) < 0;
  switch (call) {
    case 'arc':
      return below(2);
    case 'arcTo':
      return below(4);
    case 'ellipse':
      return below(2) || below(3);
    case 'createRadialGradient':
      return below(2) || below(5);
    case 'roundRect':
      return [args[4]].flat().some((r) => typeof r === 'number' && r < 0);
    case 'addColorStop':
      return below(0) || Number(args[0]) > 1 || !known(String(args[1])).colour;
    default:
      return false;
  }
}

/** A picture taken from or laid on a size below nothing: a canvas does not turn it over for that, it is laid as ever. */
const overturned = (args: readonly unknown[]): boolean =>
  (args.length === 9 ? [3, 4, 7, 8] : args.length === 5 ? [3, 4] : []).some((i) => Number(args[i]) < 0);

function write(on: Noted, name: string, args: readonly unknown[], tell: Tell): void {
  const told: Tell = (what) => {
    tell(`${what} in ${name}`);
  };
  let mark = known(name).mark;
  for (const arg of args) {
    mark = more(mark, markOf(arg, told));
    for (const n of [arg].flat())
      if (typeof n === 'number' && Math.abs(n) > (FAR[name] ?? Infinity))
        tell(`${name} as far out as ${String(n)}`);
  }
  if (refused(name, args)) tell(`${name}(${args.join(', ')})`);
  if (name === 'drawImage' && overturned(args)) tell('a picture turned over by a size below nothing');
  on.names.push(name);
  on.marks.push(mark);
  on.whole = more(on.whole, mark);
}

/** A gradient, a pattern, a path or a matrix: what was done to it is what it is. */
function noted(name: string, args: readonly unknown[], tell: Tell): object {
  const target: Noted = { names: [], marks: [], whole: 0 };
  write(target, name, args, tell);
  const first = target.whole;
  return new Proxy(target, {
    get: (_, key) => {
      if (key === 'names' || key === 'marks' || key === 'whole') return target[key];
      if (typeof key === 'symbol') return undefined;
      return (...given: unknown[]) => {
        // A pattern kept from frame to frame is moved, not moved on.
        if (key === 'setTransform') {
          target.marks.length = target.names.length = 1;
          target.whole = first;
        }
        write(target, key, given, tell);
      };
    },
  });
}

function fakeCanvas(width = 300, height = 150): FakeCanvas {
  const wrong = new Set<string>();
  const tell: Tell = (what) => {
    wrong.add(what);
  };
  const set: Record<string, unknown> = { globalAlpha: 1, globalCompositeOperation: 'source-over', font: '' };
  const size = { width, height };
  const canvas = {
    names: [],
    marks: [],
    whole: 0,
    wrong,
    dear: 0,
    calls: 0,
    says: new Set(),
  } as unknown as FakeCanvas;
  const emptied = () => {
    canvas.says = new Set();
    canvas.names = [];
    canvas.marks = [];
    canvas.whole = 0;
  };
  for (const side of ['width', 'height'] as const)
    Object.defineProperty(canvas, side, {
      enumerable: true,
      get: () => size[side],
      // As a browser has it: whole pixels, and empty again.
      set: (v: number) => {
        if (!Number.isFinite(v)) tell(`a canvas with a ${side} of ${String(v)}`);
        size[side] = Math.trunc(v);
        emptied();
      },
    });
  const ways = new Map<string, unknown>([
    ['canvas', canvas],
    ['getTransform', () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })],
    [
      'measureText',
      (text: string) => {
        const em = Number(/(\d+(?:\.\d+)?)px/u.exec(String(set['font']))?.[1] ?? 10);
        const across = text.length * em * 0.58;
        return {
          width: across,
          actualBoundingBoxAscent: em * digitsTall,
          actualBoundingBoxDescent: 0,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: across,
          fontBoundingBoxAscent: em,
          fontBoundingBoxDescent: em * 0.3,
        };
      },
    ],
  ]);
  const call = (name: string) => {
    if (name.endsWith('ImageData'))
      return (...args: unknown[]) => {
        canvas.dear++;
        // Room for pixels is no drawing: a picture made in parts has it from the canvas it was begun on.
        const on = name === 'createImageData' ? { names: [], marks: [], whole: 0 } : canvas;
        write(on, name, name === 'putImageData' ? args.slice(1) : args, tell);
        const [w = 1, h = 1] = args.slice(-2).map(Number);
        return name === 'putImageData'
          ? undefined
          : { width: w, height: h, data: new Uint8ClampedArray(4 * w * h) };
      };
    if (name.startsWith('create')) return (...args: unknown[]) => noted(name, args, tell);
    return (...args: unknown[]) => {
      canvas.calls++;
      // Cleared whole, it is a new picture: one a show draws into again each frame.
      if (name === 'clearRect' && args[0] === 0 && args[1] === 0)
        if (Number(args[2]) >= size.width && Number(args[3]) >= size.height) emptied();
      if (name === 'fillText' || name === 'strokeText') for (const ch of String(args[0])) canvas.says.add(ch);
      // A rendered picture (art.ts) says nothing.
      if (name === 'drawImage')
        for (const ch of (args[0] as Partial<FakeCanvas>).says ?? []) canvas.says.add(ch);
      write(canvas, name, args, tell);
    };
  };
  const context = new Proxy(set, {
    get: (_, key) => {
      if (typeof key === 'symbol') return undefined;
      if (key in set) return set[key];
      let own = ways.get(key);
      if (own === undefined) {
        own = call(key);
        ways.set(key, own);
      }
      return own;
    },
    set: (_, key, value: unknown) => {
      const name = String(key);
      if (/Style$|^shadowColor$/u.test(name) && typeof value === 'string' && !known(value).colour)
        tell(`${name} set to no colour: ${value}`);
      if ((name === 'filter' && value !== 'none') || (name === 'shadowBlur' && value !== 0)) canvas.dear++;
      set[name] = value;
      write(canvas, name, [value], tell);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  canvas.context = context;
  canvas.getContext = () => context;
  return canvas;
}

/** A page's own ways to make a canvas, a path or a matrix; `stop` takes them away again. */
function fakePage() {
  const made: FakeCanvas[] = [];
  const wrong = new Set<string>();
  const tell: Tell = (what) => {
    wrong.add(what);
  };
  const make = (w?: number, h?: number) => {
    const canvas = fakeCanvas(w, h);
    made.push(canvas);
    return canvas;
  };
  const madeBy = (how: (...args: unknown[]) => object) =>
    function By(...args: unknown[]) {
      return how(...args);
    };
  const own = {
    // Its fonts have come: no show is drawn before (paint.ts, showFont).
    document: { createElement: () => make(), fonts: { check: () => true } },
    OffscreenCanvas: madeBy((w, h) => make(Number(w), Number(h))),
    Path2D: madeBy((...from) => noted('path', from, tell)),
    DOMMatrix: madeBy((...from) => noted('matrix', from, tell)),
  };
  for (const [name, value] of Object.entries(own)) vi.stubGlobal(name, value);
  return { made, wrong };
}

// ---- every moment a hall can meet ----------------------------------------------------------------

const T0 = new Date(2026, 11, 23, 19, 30, 0, 0).getTime();
const timer = (over: Partial<TimerState> = {}): TimerState => ({
  id: 't',
  name: 'Placeholder',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: false,
  startedAt: T0,
  elapsedMs: 0,
  ...over,
});
interface Moment {
  name: string;
  timer?: Partial<TimerState>;
  look?: Partial<AudienceTimerLook>;
  /** Since it started; else what is left of it, past its zero when below. */
  at?: number;
  left?: number;
}
const LEFTS = [
  ...[300_000, 299_960, 242_400, 180_000, 119_950, 60_000, 59_900, 31_300, 12_300, 10_000, 9_990, 9_850],
  ...[9_400, 7_600, 5_000, 4_970, 3_200, 1_000, 960, 500, 16],
];
const ENDS = [0, 1, 40, 150, 200, 450, 700, 1000, 1700, 2500, 3199, END_MS, 9_000, 3_600_000];
const COLOURED = { color: '#7fa6ff', warn: { fromMs: 30_000, color: '#ff5a3c' } };
const MOMENTS: readonly Moment[] = [
  ...LEFTS.map((left) => ({ name: `${String(left)} ms left`, left })),
  ...ENDS.map((past) => ({ name: `${String(past)} ms past zero`, left: -past })),
  ...[0, 60, 900, END_MS].map((past) => ({
    name: `a message, ${String(past)} ms past zero`,
    left: -past,
    look: { atZero: 'message' as const },
  })),
  ...[0, 60, 900, 2700, END_MS].map((past) => ({
    name: `gone, ${String(past)} ms past zero`,
    left: -past,
    look: { atZero: 'gone' as const },
  })),
  { name: 'below zero', left: -72_300, timer: { allowsOverrun: true } },
  { name: 'far below zero', left: -4_000_300, timer: { allowsOverrun: true } },
  { name: 'ten minutes', at: 40, timer: { durationMs: 600_000 } },
  { name: '10:00 to 9:59', at: 1040, timer: { durationMs: 600_000 } },
  { name: 'an hour and five', at: 40, timer: { durationMs: 3_900_000 } },
  { name: '1:00:00 to 59:59', left: 3_599_960, timer: { durationMs: 3_900_000 } },
  { name: 'a whole day', at: 0, timer: { durationMs: 86_400_000 } },
  { name: 'not started', at: 5000, timer: { startedAt: null } },
  { name: 'paused', at: 5000, timer: { startedAt: null, elapsedMs: 121_300 } },
  { name: 'paused in its last seconds', at: 5000, timer: { startedAt: null, elapsedMs: 295_400 } },
  { name: 'paused past zero', at: 5000, timer: { startedAt: null, elapsedMs: 301_000 } },
  { name: 'nothing to count', at: 0, timer: { durationMs: 0 } },
  { name: 'nothing to count, not started', at: 0, timer: { durationMs: 0, startedAt: null } },
  { name: 'a clock', at: 12_300, timer: { kind: 'clock' } },
  { name: 'a clock as its minute turns', at: 60_050, timer: { kind: 'clock' } },
  { name: 'a count up', at: 65_100, timer: { kind: 'countup' } },
  { name: 'a count up, paused', at: 0, timer: { kind: 'countup', startedAt: null, elapsedMs: 5_400_000 } },
  {
    name: 'to a time',
    at: 60_020,
    timer: { kind: 'countdown_to_time', targetTime: '19:35', startedAt: null },
  },
  {
    name: 'to a time gone',
    at: 0,
    timer: { kind: 'countdown_to_time', targetTime: '08:00', startedAt: null },
  },
  { name: 'to no time', at: 0, timer: { kind: 'countdown_to_time', targetTime: null, startedAt: null } },
  { name: 'in a colour', left: 45_300, look: COLOURED },
  { name: 'in its warning', left: 8_300, look: COLOURED },
  { name: 'its end in its warning', left: -700, look: COLOURED },
  { name: 'with a label', left: 8_300, look: { label: 'Placeholder ends in' } },
  { name: 'as small as it goes', left: 8_300, look: { size: -3 } },
  { name: 'as large as it goes', left: 8_300, look: { size: 4 } },
  { name: 'a clock up for two months', at: 60 * 86_400_000 + 12_300, timer: { kind: 'clock' } },
  { name: 'in minutes alone', at: 40, look: { format: 'mss' }, timer: { durationMs: 7_200_000 } },
];
/** A hall, a corner of one, and (some of the moments) a 4:3 hall, one on its side, a wide wall, small pictures. */
const SIZES = [
  { w: 1920, h: 1080, each: 1 },
  { w: 499, h: 281, each: 4 },
  { w: 1440, h: 1080, each: 13 },
  { w: 1080, h: 1920, each: 12 },
  { w: 1920, h: 480, each: 11 },
  { w: 232, h: 131, each: 10 },
  { w: 64, h: 36, each: 9 },
];
function frameOf({ timer: own, look, at, left = 0 }: Moment, w: number, h: number): ShowFrame {
  const t = timer(own);
  return showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, ...look, ...(w === 499 ? { place: 'top-right' as const } : {}) },
      timer: t,
      shownAt: T0 - 700,
      style: null,
    },
    at === undefined ? T0 + t.durationMs - left : T0 + at,
    w,
    h,
  );
}

let page: ReturnType<typeof fakePage>;
beforeEach(() => {
  page = fakePage();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** The shows as a page that has just opened has them: no picture made yet. */
async function justOpened(): Promise<typeof Shows.SHOWS> {
  vi.resetModules();
  return (await import('./shows')).SHOWS;
}

/** A frame as a page draws it, with chance and every clock taken away meanwhile. */
function draw(show: DrawShow, frame: ShowFrame): FakeCanvas {
  const never = (what: string) => () => {
    throw new Error(`${what} in a drawing`);
  };
  const away = [
    vi.spyOn(Math, 'random').mockImplementation(never('chance')),
    vi.spyOn(Date, 'now').mockImplementation(never('the computer’s clock')),
    vi.spyOn(performance, 'now').mockImplementation(never('the page’s clock')),
  ];
  const canvas = fakeCanvas(frame.w, frame.h);
  try {
    show(canvas.context, frame);
  } finally {
    for (const spy of away) spy.mockRestore();
  }
  return canvas;
}
const count = (names: readonly string[], what: string): number => names.filter((n) => n === what).length;
/** The first call in which two drawings differ. */
function differ(a: Noted, b: Noted): string | null {
  const at = a.marks.findIndex((mark, i) => mark !== b.marks[i]);
  if (at < 0) return a.marks.length === b.marks.length ? null : 'one draws on where the other ends';
  return `call ${String(at)} of ${String(a.marks.length)}: ${String(a.names[at])}, ${String(b.names[at])}`;
}
const dearOnes = (): number => page.made.reduce((sum, c) => sum + c.dear, 0);

// Some work their pictures out pixel by pixel, for each size and for each page just opened: seconds on a busy computer.
describe.each(TIMER_SHOWS)('%s', { timeout: 90_000 }, (name) => {
  it('is right at every size, with every time and in every state, and leaves nothing behind it', async () => {
    const show = (await justOpened())[name];
    const faults: string[] = [];
    const look = (moment: Moment, w: number, h: number, stands: boolean) => {
      const own = frameOf(moment, w, h);
      const f = stands ? standing(own) : own;
      const where = `${moment.name}, ${String(w)} x ${String(h)}${stands ? ', standing' : ''}`;
      try {
        const { names, wrong, dear } = draw(show, f);
        // On every sheet, those made for an earlier moment and drawn on again too.
        const all = new Set([...wrong, ...page.wrong, ...page.made.flatMap((c) => [...c.wrong])]);
        for (const { wrong: told } of [page, ...page.made]) told.clear();
        faults.push(...[...all].slice(0, 2).map((what) => `${where}: ${what}`));
        if (dear > 0) faults.push(`${where}: a filter, a shadow or pixels read in a frame`);
        if (names.length === 0 && !f.message) faults.push(`${where}: nothing drawn`);
        if (count(names, 'save') !== count(names, 'restore'))
          faults.push(`${where}: a save without its restore`);
      } catch (error) {
        faults.push(`${where}: ${String(error)}`);
      }
    };
    for (const { w, h, each } of SIZES)
      MOMENTS.forEach((moment, i) => {
        if (i % each !== 0) return;
        look(moment, w, h, false);
        if (i % 7 === 0) look(moment, w, h, true);
      });
    expect(faults.slice(0, 12), `${String(faults.length)} faults`).toEqual([]);
  });

  it('draws a moment the same whatever its page drew before, with the pictures it has already', async () => {
    const watched = [...[242_400, 59_900, 9_850, 7_600, 4_970, 960], ...[0, -150, -700, -1700, -END_MS]].map(
      (left, i) => ({
        left,
        young: i % 3 === 0,
        frame: frameOf({ name: '', left }, i % 2 ? 499 : 1920, i % 2 ? 281 : 1080),
      }),
    );
    // A page that has been open all evening: every state, in two sizes, colours and fonts, and what it kept of them.
    const old = (await justOpened())[name];
    for (const moment of MOMENTS.filter((_, i) => i % 3 === 0)) {
      draw(old, frameOf(moment, 1920, 1080));
      draw(
        old,
        frameOf({ ...moment, look: { ...moment.look, color: '#d0b0ff', font: 'Noto Serif' } }, 499, 281),
      );
    }
    for (const { left, young, frame } of watched) {
      const where = `${String(left)} ms left`;
      const first = draw(old, frame);
      const [pictures, dear] = [page.made.length, dearOnes()];
      expect(differ(first, draw(old, frame)), `${where}, twice`).toBeNull();
      expect(page.made.length, `${where}: pictures made again for the same moment`).toBe(pictures);
      expect(dearOnes(), `${where}: a filter, a shadow or pixels read again for the same moment`).toBe(dear);
      if (young)
        expect(
          differ(first, draw((await justOpened())[name], frame)),
          `${where}, on a page just opened`,
        ).toBeNull();
    }
  });

  // As the number of each of the last ten seconds comes, all look: what is made anew in each frame of that is a jerk.
  // Given another colour while it is up, it is drawn in the old one until all is made in the new one: both by turns.
  it('keeps nothing for one colour alone: drawn in two by turns, neither has to be made again', async () => {
    const show = (await justOpened())[name];
    const [old, next] = [{}, { color: '#ff5a4f' }].map((look) =>
      frameOf({ name: '', left: 242_400, look }, 1920, 1080),
    );
    const work = (...frames: (ShowFrame | undefined)[]): number => {
      const all = () => page.made.reduce((sum, c) => sum + c.calls, 0);
      const before = all();
      for (const frame of frames) if (frame) draw(show, frame);
      return all() - before;
    };
    work(old, next);
    const alone = [work(old, old), work(next, next)];
    work(old);
    expect(work(next, old, next, old)).toBe((alone[0] ?? 0) + (alone[1] ?? 0));
  });

  it('has its time where the time alone stands while its pictures are made', async () => {
    const show = (await justOpened())[name];
    const { TIMES } = await import('./shows');
    const { cells } = await import('./kit');
    const row = (all: readonly Kit.Cell[], high = true) =>
      all.map(({ ch, x, y, w, h }) =>
        [ch, ...[x, w, h, high ? y : 0].map((v) => Math.round(v * 100))].join(' '),
      );
    for (const [w, h, look, durationMs] of [
      [1920, 1080, {}, 300_000],
      [1920, 1080, { label: 'Placeholder ends in' }, 300_000],
      [1920, 1080, { size: 3 }, 300_000],
      [1920, 1080, {}, 3_900_000],
      [1440, 1080, {}, 300_000],
      [1080, 1920, {}, 300_000],
      [499, 281, {}, 300_000],
    ] as const) {
      const frame = frameOf({ name: '', at: 1700, look, timer: { durationMs } }, w, h);
      placed.all = [];
      placed.on = true;
      const { context } = draw(show, frame);
      placed.on = false;
      const alone = TIMES[name]?.(frame, context) ?? cells(frame);
      expect(alone.map(({ ch }) => ch).join('')).toBe(frame.text);
      for (const { x, y, w: wide, h: tall } of alone) {
        expect(Math.min(x, y, frame.w - x - wide, frame.h - y - tall * 0.9)).toBeGreaterThan(-0.05 * h);
        expect(tall).toBeGreaterThan(0.15 * Math.min(w, h));
      }
      // These two have a row of their own (rowOf), which the time alone is given; two lay theirs on what is under it.
      if (name === 'cubes' || name === 'drums') continue;
      const high = name !== 'lion' && name !== 'race';
      expect(placed.all.map((all) => row(all, high))).toContainEqual(row(alone, high));
    }
  });

  it('makes its pictures once for each of its last ten seconds, not in every frame as the number comes', async () => {
    const show = (await justOpened())[name];
    const at = (left: number) => draw(show, frameOf({ name: '', left }, 1920, 1080));
    for (const left of [11_990, 11_500, 10_990, 10_500]) at(left);
    const dear: string[] = [];
    for (let second = 10; second > 0; second--) {
      const before = page.made.length;
      for (const since of [0, 17, 50, 83, 117, 150, 200, 250, 400, 800]) at(second * 1000 - since);
      const made = page.made.slice(before);
      const pixels = made.reduce((sum, c) => sum + c.width * c.height, 0);
      if (made.length > 20 || pixels > 6 * 1920 * 1080)
        dear.push(`at ${String(second)}: ${String(made.length)} canvases, ${String(pixels)} pixels`);
    }
    expect(dear).toEqual([]);
  });

  // Three are not read here: two draw their numbers in lines, and a barrel shows the numbers beside its own.
  const reads = name !== 'liquid' && name !== 'neon' && name !== 'drums';

  it('shows no number that is not the time as it starts, as it stands paused, and where it is drawn once', async () => {
    const show = (await justOpened())[name];
    const wrong: string[] = [];
    const look = (where: string, frame: ShowFrame, own: string, other: string) => {
      const { says } = draw(show, frame);
      if (reads && (!says.has(own) || says.has(other))) wrong.push(`${where}: ${[...says].join('')}`);
    };
    for (const second of [3, 5, 8]) {
      const other = String(second + 1);
      const durationMs = second * 1000;
      for (const at of [0, 16, 60, 120, 400]) {
        const frame = frameOf({ name: '', at, timer: { durationMs } }, 1920, 1080);
        expect(frame).toMatchObject({ text: `0:0${String(second)}`, since: Infinity });
        look(`${String(at)} ms after a start at ${String(second)}`, frame, String(second), other);
      }
      for (const since of [0, 10, 60, 500]) {
        const left = durationMs - since;
        const paused = { startedAt: null, elapsedMs: 300_000 - left };
        const where = `${String(left)} ms left`;
        look(
          `paused, ${where}`,
          frameOf({ name: '', at: 0, timer: paused }, 1920, 1080),
          String(second),
          other,
        );
        look(
          `drawn once, ${where}`,
          standing(frameOf({ name: '', left }, 1920, 1080)),
          String(second),
          other,
        );
      }
    }
    expect(wrong).toEqual([]);
  });

  // Drawn by paint.ts a show that fails is the time alone, and every page draws on: only here is it a failure.
  it('is drawn as a page draws it, its rendered pictures with it, and nothing it fails at is passed over', async () => {
    // What it was drawn from is let go a minute later (let-go.ts): no page is there any more.
    vi.useFakeTimers();
    vi.resetModules();
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        decode = () => Promise.resolve();
      },
    );
    vi.stubGlobal('fetch', () => Promise.resolve({ blob: () => Promise.resolve({}) }));
    vi.stubGlobal('createImageBitmap', () =>
      Promise.resolve({ width: 512, height: 512, getContext: () => null, close: () => undefined }),
    );
    const { SHOWS } = await import('./shows');
    const own = vi.spyOn(SHOWS, name);
    const { drawShow } = await import('./paint');
    const { loadArt } = await import('./art');
    await loadArt(name);
    for (const moment of MOMENTS) {
      drawShow(fakeCanvas(1920, 1080).context, name, frameOf(moment, 1920, 1080));
      drawShow(fakeCanvas(499, 281).context, name, standing(frameOf(moment, 499, 281)));
    }
    expect(said.mock.calls.map((call) => call.map(String).join(' '))).toEqual([]);
    // By its own drawing each time, not as the time alone while its pictures are waited for.
    expect(own).toHaveBeenCalledTimes(2 * MOMENTS.length);
    said.mockRestore();
    vi.useRealTimers();
  });

  it('made ahead a little at a time, is the same as drawn at once, and stops after each picture or part', async () => {
    const frame = frameOf({ name: '', left: 45_000 }, 1280, 720);
    const at = async (ms: number) => {
      const show = (await justOpened())[name];
      const { drawnWithin, isLater } = await import('./store');
      // A clock that only goes by what is made: a millisecond each time it is asked.
      let clock = 0;
      const now = vi.spyOn(performance, 'now').mockImplementation(() => clock++);
      const longest = { turns: 0, asked: 0 };
      let whole = false;
      try {
        while (!whole && longest.turns < 3000) {
          const from = clock;
          whole = drawnWithin(ms, () => {
            try {
              show(fakeCanvas(frame.w, frame.h).context, frame);
              return true;
            } catch (error) {
              if (!isLater(error)) throw error;
              return false;
            }
          });
          longest.turns++;
          longest.asked = Math.max(longest.asked, clock - from);
        }
      } finally {
        now.mockRestore();
      }
      expect(whole).toBe(true);
      return { ...longest, canvas: draw(show, frame) };
    };
    const once = await at(Infinity);
    const slowly = await at(200);
    expect(differ(once.canvas, slowly.canvas)).toBeNull();
    expect(once.turns).toBe(1);
    expect(slowly.asked).toBeLessThanOrEqual(202);
  });

  it('never shows a part of the time before as one digit goes: the noughts of 10:00 not without its 1', async () => {
    const show = (await justOpened())[name];
    const wrong: string[] = [];
    for (const durationMs of [600_000, 3_600_000])
      for (const since of [0, 16, 33, 50, 66, 100, 300, 600]) {
        const { says } = draw(
          show,
          frameOf({ name: '', at: 1000 + since, timer: { durationMs } }, 1920, 1080),
        );
        const old = says.has('0') || says.has('1');
        if (reads && (old ? !says.has('0') || !says.has('1') : !says.has('5') || !says.has('9')))
          wrong.push(`${String(since)} ms after ${String(durationMs / 60_000)}:00: ${[...says].join('')}`);
      }
    expect(wrong).toEqual([]);
  });
});

it(
  'the film’s hand goes round with the seconds of a count up, and stands while it is paused',
  { timeout: 90_000 },
  async () => {
    const { film } = await justOpened();
    /** How far round its hand is, 0 to 1. */
    const hand = (moment: Omit<Moment, 'name'>): number => {
      const turns: number[] = [];
      const own = fakeCanvas(1920, 1080).context;
      const context = new Proxy(own, {
        get: (_, key) =>
          key === 'createConicGradient'
            ? (...[from, x, y]: [number, number, number]) => {
                turns.push(from / (2 * Math.PI) + 0.25);
                return own.createConicGradient(from, x, y);
              }
            : (Reflect.get(own, key) as unknown),
      });
      film(context, frameOf({ name: '', ...moment }, 1920, 1080));
      return turns[0] ?? NaN;
    };
    // Put up at any moment of a second: the hand is at the top as the number changes, never as the timer went up.
    const up = { kind: 'countup' } as const;
    for (const [at, round] of [
      [250, 0.25],
      [5000, 0],
      [65_500, 0.5],
    ] as const)
      expect(hand({ at, timer: up }), `${String(at)} ms counted`).toBeCloseTo(round);
    for (const at of [0, 400, 5900])
      expect(hand({ at, timer: { ...up, startedAt: null, elapsedMs: 5300 } }), 'paused').toBeCloseTo(0.3);
    expect(hand({ at: 60_250, timer: { kind: 'clock' } }), 'a clock').toBeCloseTo(0.25);
  },
);

it(
  'none of the film’s last ten numbers stands or comes in over a label, and without one they are as tall as its circle',
  { timeout: 90_000 },
  async () => {
    const { film } = await justOpened();
    /** The highest edge and the height of the digits drawn in a frame, in shares of its height. */
    const digits = (w: number, h: number, left: number, label: string) => {
      const own = fakeCanvas(w, h).context;
      const found = { top: 1, tall: 0 };
      const cuts: number[] = [];
      let [cut, box] = [0, 0];
      const ways: Record<string, (...args: never[]) => void> = {
        save: () => cuts.push(cut),
        restore: () => {
          cut = cuts.pop() ?? 0;
        },
        rect: (_x: number, y: number) => {
          box = y;
        },
        clip: () => {
          cut = Math.max(cut, box);
        },
        drawImage: (made: FakeCanvas, _x: number, y: number, _w?: number, high = made.height) => {
          if (!/^\d$/u.test([...made.says].join(''))) return;
          // A digit has 0.12 of its height about it, and its rim begins 0.075 down: 0.195 of 1.24.
          found.top = Math.min(found.top, Math.max(cut, y + (0.195 / 1.24) * high) / h);
          found.tall = Math.max(found.tall, high / 1.24 / h);
        },
      };
      const context = new Proxy(own, {
        get: (_, key) => ways[String(key)] ?? (Reflect.get(own, key) as unknown),
      });
      film(context, frameOf({ name: '', left, look: { label } }, w, h));
      return found;
    };
    for (const [w, h] of [
      [1920, 1080],
      [1440, 1080],
      [1080, 1920],
      [499, 281],
    ] as const)
      for (const n of [10, 9, 4, 1])
        for (const since of [0, 17, 33, 50, 67, 83, 100, 150, 250, 299, 300, 500, 999]) {
          const { top, tall } = digits(w, h, n * 1000 - since, 'Placeholder');
          expect(top, `${String(w)} x ${String(h)}, ${String(since)} ms after ${String(n)}`).toBeGreaterThan(
            0.259,
          );
          // Still far larger than the time before them.
          if (w > h && since >= 100) expect(tall).toBeGreaterThan(0.55);
        }
    expect(digits(1920, 1080, 8500, '').tall).toBeGreaterThan(0.8);
  },
);

/** How tall the digits of the timer's font are, as a share of its size. */
let digitsTall = 0.72;

it(
  'the star at the film’s zero stands between a label of two lines and the time, and without one where it stood',
  { timeout: 90_000 },
  async () => {
    const { film } = await justOpened();
    /** From where to where it stands, at the most, as shares of the height; the last while: once it has come. */
    const star = (w: number, h: number, look: Partial<AudienceTimerLook>) => {
      const own = fakeCanvas(w, h).context;
      let [middle, size] = [0, 1];
      const seen = { top: 1, foot: 0, high: 0 };
      const ways: Record<string, (...args: never[]) => void> = {
        translate: (_x: number, y: number) => {
          middle = y;
        },
        scale: (_x: number, y: number) => {
          size = y;
        },
        drawImage: (made: FakeCanvas, x: number, y: number, ...rest: unknown[]) => {
          if (rest.length > 0 || x !== -made.width / 2 || y !== -made.height / 2) return;
          // Its points reach 1 of its 1.15 each way, those at its foot 0.81.
          const r = (made.height / 2.3) * size;
          seen.top = Math.min(seen.top, (middle - r) / h);
          seen.foot = Math.max(seen.foot, (middle + 0.81 * r) / h);
          seen.high = r / h;
        },
      };
      const context = new Proxy(own, {
        get: (_, key) => ways[String(key)] ?? (Reflect.get(own, key) as unknown),
        set: (_, key, value) => Reflect.set(own, key, value),
      });
      // As it lands it is a little larger for a moment.
      for (const past of [900, 1300, 1400, 1500, 1700, END_MS])
        film(context, frameOf({ name: '', left: -past, look }, w, h));
      return seen;
    };
    for (digitsTall of [0.72, 0.8, 0.86])
      for (const [w, h] of [
        [1920, 1080],
        [1440, 1080],
        [1080, 1920],
        [499, 281],
      ] as const)
        for (const size of [-3, 0, 4])
          for (const atZero of size === 0 ? (['stay', 'message'] as const) : (['stay'] as const)) {
            const look = { label: 'Placeholder', size, atZero };
            const { numbers } = frameOf({ name: '', left: -END_MS, look }, w, h);
            // The time at its end (film.ts): lower than before, and as tall as its font's digits.
            const paper = w - 2.1 * Math.min(0.085 * w, 0.15 * h);
            const tall = Math.min(0.72 * numbers.h, (0.81 * paper) / 2.16);
            const time = (numbers.y + 0.56 * numbers.h - 1.12 * (digitsTall - 0.357) * tall) / h;
            const { top, foot, high } = star(w, h, look);
            const where = `${String(w)} x ${String(h)}, size ${String(size)}, digits ${String(digitsTall)}, ${atZero}`;
            expect(top, where).toBeGreaterThan(0.25);
            expect(foot, where).toBeLessThan(time);
            expect(high, where).toBeGreaterThan(0.04);
          }
    digitsTall = 0.72;
    const { top, high } = star(1920, 1080, {});
    expect(high).toBeCloseTo(0.115, 2);
    expect(top).toBeCloseTo(0.285 - 0.115 * 1.1, 1);
  },
);
/** Where a digit's upper edge is in its picture, so much taller than the digit's place as a show makes it (kit.ts, put). */
const edgeIn = (picture: number) => () => 0.5 - (1.12 * (digitsTall - 0.357)) / picture;
const EDGES = {
  sand: edgeIn(1.24),
  ring: edgeIn(1.3),
  sparks: edgeIn(1.16),
  // A tall one stands whole on its glass.
  cubes: () => Math.max(0.07, edgeIn(1.12 / 1.17)()),
  lion: edgeIn(1.24),
  flight: edgeIn(1.48),
  garland: edgeIn(1.48),
  rangoli: edgeIn(1.24),
  diyas: edgeIn(1.32),
  circle: edgeIn(1.3),
  watch: edgeIn(1.3),
} as const;
/** Whose digits throw a light on the air, made small and laid larger than this: it has no edge of its own. */
const SOFT: Partial<Record<keyof typeof EDGES, number>> = { diyas: 4 };

/** The highest a digit's upper edge has come in the frame being drawn (px). */
let top = Infinity;
/** How high the digits of a frame come, as a share of its height: of all that is drawn whole on a canvas its size. */
function highest(show: DrawShow, f: ShowFrame, edge: number, soft = Infinity): number {
  top = Infinity;
  const watched = (canvas: FakeCanvas): FakeCanvas => {
    const own = canvas.context;
    let [a, b, c, d, e, y] = [1, 0, 0, 1, 0, 0];
    let [cut, box] = [-Infinity, 0];
    const kept: number[][] = [];
    const turn = (m: readonly number[]) => {
      const [k = 1, l = 0, n = 0, o = 1, q = 0, r = 0] = m;
      [a, b, c, d, e, y] = [
        a * k + c * l,
        b * k + d * l,
        a * n + c * o,
        b * n + d * o,
        a * q + c * r + e,
        b * q + d * r + y,
      ];
    };
    const ways: Record<string, (...args: never[]) => void> = {
      save: () => kept.push([a, b, c, d, e, y, cut]),
      restore: () => {
        [a = 1, b = 0, c = 0, d = 1, e = 0, y = 0, cut = -Infinity] = kept.pop() ?? [];
      },
      translate: (by: number, down: number) => {
        turn([1, 0, 0, 1, by, down]);
      },
      scale: (across: number, down: number) => {
        turn([across, 0, 0, down, 0, 0]);
      },
      rotate: (by: number) => {
        turn([Math.cos(by), Math.sin(by), -Math.sin(by), Math.cos(by), 0, 0]);
      },
      transform: (...m: number[]) => {
        turn(m);
      },
      setTransform: (...m: number[]) => {
        [a, b, c, d, e, y] = [1, 0, 0, 1, 0, 0];
        turn(m);
      },
      rect: (_x: number, from: number) => {
        box = b === 0 && d > 0 ? d * from + y : -Infinity;
      },
      clip: () => {
        cut = Math.max(cut, box);
      },
      drawImage: (made: FakeCanvas, ...at: number[]) => {
        if (canvas.width !== f.w || canvas.height !== f.h || own.globalAlpha < 0.02) return;
        if (
          made.width === f.w ||
          Math.hypot(a, b) > soft ||
          !/^(?:\d|10)$/u.test([...((made.says as Set<string> | undefined) ?? [])].join(''))
        )
          return;
        const whole = [0, 0, made.width, made.height];
        const [sx = 0, sy = 0, sw = 1, sh = 1, dx = 0, dy = 0, dw = sw, dh = sh] =
          at.length === 8 ? at : [...whole, ...at];
        // A part of it, or a strip: as much of the digit's middle as is on it.
        const down = Math.max(0, (edge * made.height - sy) / sh);
        const from = Math.max(0, (0.25 * made.width - sx) / sw);
        const to = Math.min(1, (0.75 * made.width - sx) / sw);
        if (down > 1 || from > to) return;
        for (const over of [from, to])
          top = Math.min(top, Math.max(cut, b * (dx + over * dw) + d * (dy + down * dh) + y));
      },
    };
    canvas.context = new Proxy(own, {
      get: (_, key) =>
        ways[String(key)]
          ? (...args: unknown[]) => {
              (ways[String(key)] as (...given: unknown[]) => void)(...args);
              (Reflect.get(own, key) as (...given: unknown[]) => void)(...args);
            }
          : (Reflect.get(own, key) as unknown),
      set: (_, key, value) => Reflect.set(own, key, value),
    });
    canvas.getContext = () => canvas.context;
    return canvas;
  };
  const fonts = { check: () => true };
  vi.stubGlobal('document', { createElement: () => watched(fakeCanvas()), fonts });
  show(watched(fakeCanvas(f.w, f.h)).context, f);
  return top / f.h;
}

it.each(Object.entries(EDGES))(
  'none of the last ten numbers of “%s” stands or comes in over a label, whatever its font, size and shape',
  { timeout: 300_000 },
  async (name, edge) => {
    const over: string[] = [];
    for (digitsTall of [0.72, 0.8, 0.86]) {
      const show = (await justOpened())[name as keyof typeof EDGES];
      for (const size of [0, -3, 4])
        for (const [w, h] of [
          [1920, 1080],
          [1440, 1080],
          [1080, 1920],
        ] as const)
          for (const n of [10, 9, 5, 4, 1])
            for (const since of [17, 33, 50, 67, 83, 100, 150, 200, 250, 300, 350, 500, 700, 999]) {
              const frame = frameOf(
                { name: '', left: n * 1000 - since, look: { label: 'Placeholder', size } },
                w,
                h,
              );
              const seen = [frame, ...(since === 500 ? [standing(frame)] : [])];
              for (const f of seen) {
                const high = highest(show, f, edge(), SOFT[name as keyof typeof EDGES]);
                // A label of two lines ends at 0.24, and its shade, soft, at 0.26.
                if (!(high > 0.25 && high < 0.85))
                  over.push(
                    `${String(w)} x ${String(h)}, size ${String(size)}, digits ${String(digitsTall)}, ${String(since)} ms after ${String(n)}: ${high.toFixed(3)}`,
                  );
              }
            }
    }
    digitsTall = 0.72;
    expect(over).toEqual([]);
  },
);

it(
  'the cubes’ digits stand whole on their glass, within its gold line, in a font with tall ones too',
  { timeout: 90_000 },
  async () => {
    const { cubes } = await justOpened();
    const cut: string[] = [];
    const make = (Reflect.get(document, 'createElement') as unknown as () => FakeCanvas).bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((() => {
      const canvas = make();
      const own = canvas.context;
      let [size, line] = [1, 0];
      canvas.context = new Proxy(own, {
        get: (_, key) => {
          const way = Reflect.get(own, key) as unknown;
          if (key !== 'translate' && key !== 'scale' && key !== 'fillText') return way;
          return (...args: [never, never, never]) => {
            if (key === 'translate') [size, line] = [1, args[1]];
            if (key === 'scale') size = args[1];
            const tall = Number(/(\d+)px/u.exec(own.font)?.[1]) * digitsTall * size;
            const [high, low] = [(line - tall) / canvas.height, line / canvas.height];
            // The line let in is 0.052 of the glass from its edges.
            if (key === 'fillText' && /\d/u.test(args[0]) && !(high > 0.055 && low < 0.945))
              cut.push(`${String(digitsTall)}, ${String(args[0])}: ${high.toFixed(3)} to ${low.toFixed(3)}`);
            (way as (...given: unknown[]) => void)(...args);
          };
        },
        set: (_, key, value) => Reflect.set(own, key, value),
      });
      canvas.getContext = () => canvas.context;
      return canvas;
    }) as never);
    for (digitsTall of [0.72, 0.76, 0.8, 0.86, 0.95])
      for (const left of [242_400, 9500, 7500, -200, -3500])
        draw(cubes, { ...frameOf({ name: '', left }, 1920, 1080), font: `Tall${String(digitsTall)}` });
    digitsTall = 0.72;
    expect([...new Set(cut)]).toEqual([]);
  },
);

it(
  'the cubes’ time that counts on below zero is back in its row once the end is over',
  { timeout: 90_000 },
  async () => {
    const { cubes } = await justOpened();
    /** The height of the last digit on a block of its own, if it stands on one. */
    const tall = (left: number, digit: string): number => {
      draw(cubes, frameOf({ name: '', left, timer: { allowsOverrun: true } }, 1920, 1080));
      return Math.max(0, ...page.made.filter((c) => [...c.says].join('') === digit).map((c) => c.height));
    };
    expect(tall(-2900, '2')).toBe(0);
    expect(tall(-6300, '6')).toBeGreaterThan(0.2 * 1080);
    expect(tall(-72_300, '2')).toBeGreaterThan(0.2 * 1080);
  },
);

it('the volcano’s sky goes down to the picture’s foot, however high its crater stands: no black strip over the far ridges', async () => {
  await justOpened();
  const { laySky } = await import('./volcano/volcano-fire');
  const { stand } = await import('./volcano/mountain');
  for (const [w, h, lip] of [
    [1920, 1080, 0.55],
    [1920, 1080, 0.661],
    [1920, 1080, 0.8],
    [499, 281, 0.68],
  ] as const) {
    const parts: [number, number][] = [];
    // How far down its picture's own 240 rows it is taken from, by the part that is not its last row alone.
    let taken = 0;
    const drawImage = (...[, , row = 0, , rows = 0, , y = 0, , tall = 0]: number[]) => {
      parts.push([y, y + tall]);
      if (rows > 1) taken = row + rows - 0.5 * (rows / tall);
    };
    const lay = (which: number) => {
      parts.length = 0;
      laySky({ drawImage } as unknown as CanvasRenderingContext2D, stand(w, h, h * lip), w, 1, which);
      return parts.length;
    };
    // The wave of gold is cut out of its picture ('source-in'): all but the last thing laid there would be gone.
    expect(lay(2)).toBe(1);
    lay(0);
    // Past the middle of its last row a browser mixes in the next picture's first one, which is clear: a dark row.
    expect(taken).toBeLessThanOrEqual(239.5);
    // The parts meet and never overlap: the fire's light is added, and would be there twice.
    for (const [i, [from]] of parts.entries()) expect(from).toBe(parts[i - 1]?.[1] ?? 0);
    const down = parts.reduce((to, [from, end]) => (from <= to ? Math.max(to, end) : to), 0);
    expect(
      down,
      `${String(w)} x ${String(h)}, its crater ${String(lip)} of the way down`,
    ).toBeGreaterThanOrEqual(h - 0.001);
  }
});

// Two whose numbers and steps are dear: a video plays behind them, and each second would hold it (alpha.31).
it.each(['rangoli', 'diyas'] as const)(
  'the %s of a coming second finds its pictures made',
  { timeout: 90_000 },
  async (name) => {
    const show = (await justOpened())[name];
    const { drawnBy, makeComing } = await import('./store');
    /** The digits made in the frame with so much left. */
    const made = (left: number): string[] => {
      const before = page.made.length;
      drawnBy(name, () => {
        draw(show, frameOf({ name: '', left }, 1920, 1080));
      });
      return page.made.slice(before).flatMap((one) => ('id' in one ? [String(one.id)] : []));
    };
    const faults: string[] = [];
    // The number alone in each of the last ten seconds, and 0:44 for 0:45, after the frames of the second before.
    for (const second of [45, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) {
      do made(second * 1000 - 500);
      while (!makeComing());
      const late = made((second - 1) * 1000 - 1).filter((id) => /^(strewn|cut)/u.test(id));
      if (late.length > 0) faults.push(`${String(second - 1)}: ${late.join('; ')}`);
    }
    expect(faults).toEqual([]);
  },
);
