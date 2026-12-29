import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteShowChange } from '../../engine/show-changed';
import { CONSOLE_MOTION30 } from '../console/console-motion';
import {
  asItWas31,
  clearFrames31,
  endPour31,
  faceOf31,
  nearest31,
  openCard31,
  POUR31,
  pourFrames31,
  pourIn31,
  risingFrames31,
} from './pour';
import { rememberPress31 } from '../answers/press';
import { leave } from '../../ui/movement/motion';
import { holedCut31 } from '../cards/holed-cut';
import { STAGE31 } from '../cards/stage';

// How a computer draws them is brisk.test.ts's.
vi.mock('./brisk', () => ({
  paced31: (ms: number) => ms,
  plain31: () => false,
  watchPictures31: () => undefined,
}));
vi.mock('./showpiece', () => ({ showpiece31: () => true }));
vi.mock('../../ui/movement/motion', async (own) => ({ ...(await own<object>()), leave: vi.fn() }));

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}
const pixels = (words: unknown): number[] =>
  [...String(words).matchAll(/(-?[\d.]+)px/gu)].map((match) => Number(match[1]));

/** Where a frame draws the part of the panel that is seen: its transform, then its cut, as the browser puts them. */
function seen(frame: Keyframe | undefined, to: Place): Place & { size: number } {
  const [x = 0, y = 0] = pixels(frame?.['transform']);
  const size = Number(/scale\(([\d.]+)\)/u.exec(String(frame?.['transform']))?.[1] ?? 1);
  // Its cut is in shares of the panel: in px it would be painted at half (motion/showpieces/cut.test.ts).
  const [down = 0, across = 0] = [...String(frame?.['clipPath']).matchAll(/(-?[\d.]+)%/gu)].map(
    ([, n]) => Number(n) / 100,
  );
  const [top, side] = [down * to.height, across * to.width];
  const width = (to.width - 2 * side) * size;
  const height = (to.height - 2 * top) * size;
  const middle = { x: to.left + to.width / 2 + x, y: to.top + to.height / 2 + y };
  return { left: middle.x - width / 2, top: middle.y - height / 2, width, height, size };
}

describe('what a press opens grows out of what was pressed (the owner’s nine rules, 2)', () => {
  const button: Place = { left: 40, top: 120, width: 120, height: 32 };
  const panel: Place = { left: 400, top: 200, width: 560, height: 420 };

  it('starts as the button itself, its place and its shape, and ends in its own place with its shadow', () => {
    const [first, last] = pourFrames31(button, panel, { from: 8, to: 12 });
    const start = seen(first, panel);
    expect(start.left).toBeCloseTo(button.left, 3);
    expect(start.top).toBeCloseTo(button.top, 3);
    expect(start.width).toBeCloseTo(button.width, 3);
    expect(start.height).toBeCloseTo(button.height, 3);
    const end = seen(last, panel);
    expect(end.size).toBe(1);
    expect(end.left).toBeLessThanOrEqual(panel.left);
    expect(end.width).toBeGreaterThanOrEqual(panel.width + 2 * 48);
  });

  it('is never larger than itself, nor squashed, nor a point', () => {
    const places = [button, { ...button, width: 900, height: 500 }, { ...button, width: 16, height: 16 }];
    for (const from of places) {
      const [first] = pourFrames31(from, panel, { from: 8, to: 12 });
      const { size } = seen(first, panel);
      expect(size).toBeLessThanOrEqual(1);
      expect(size).toBeGreaterThanOrEqual(POUR31.least);
      expect(String(first?.['transform'])).toMatch(/scale\([\d.]+\)$/u);
    }
  });

  it('only clears away what lies over a page that may not move, from the part of it nearest the button', () => {
    expect(nearest31(button, panel)).toEqual({ left: 400, top: 200, width: 120, height: 32 });
    expect(nearest31({ ...button, left: 500, top: 300 }, panel)).toEqual({ ...button, left: 500, top: 300 });
    const frames = clearFrames31(button, panel);
    const MASK = ['maskImage', 'maskRepeat', 'maskComposite', 'maskPosition', 'maskSize'];
    for (const frame of frames) expect(Object.keys(frame)).toEqual([...MASK, 'opacity']);
    const [first, last] = frames.map((frame) => MASK.map((name) => String(frame[name])).join(' | '));
    // The same drawing with other numbers, or the browser would jump from the one to the other.
    const shape = (cut: string | undefined) => cut?.replace(/-?[\d.]+/gu, '#');
    expect(shape(first)).toBe(shape(last));
    expect(first).toContain('exclude');
    expect(first).not.toContain('NaN');
    // It fades as it goes.
    expect(frames.map((frame) => frame['opacity'])).toEqual([1, 0]);
  });

  /** How much of what lies over the page is drawn at a point, in a box as large as the page is by now: 1 all, 0 none. */
  const covered = (
    frame: Keyframe | undefined,
    { width, height }: Omit<Place, 'left' | 'top'>,
    x: number,
    y: number,
  ) => {
    const [left = 0, top = 0] = pixels(frame?.['maskPosition']);
    const [across = 0, down = 0] = [
      ...String(frame?.['maskSize']).matchAll(/calc\((-?[\d.]+)% \+ (-?[\d.]+)px\)/gu),
    ].map(([, share, px], i) => (Number(share) / 100) * (i === 0 ? width : height) + Number(px));
    const solid = Number(/#000 (\d+)%, transparent/u.exec(String(frame?.['maskImage']))?.[1]) / 100;
    const far = Math.hypot((x - left - across / 2) / (across / 2), (y - top - down / 2) / (down / 2));
    return Math.min(1, Math.max(0, (far - solid) / (1 - solid)));
  };

  it('has no edge that runs through a word while it clears: from covered to clear over some way, on every side', () => {
    // Timers under its button: the edge ran upright through its words for its first 60 ms.
    const small: Place = { left: 988, top: 463, width: 340, height: 92 };
    const [first] = clearFrames31({ left: 1364, top: 480, width: 60, height: 60 }, small);
    const steps = Array.from({ length: small.width }, (_, x) => covered(first, small, x, 47));
    expect(steps[0]).toBe(1);
    expect(Math.min(...steps)).toBe(0);
    const most = Math.max(...steps.slice(1).map((now, i) => Math.abs(now - (steps[i] ?? 0))));
    expect(most).toBeLessThan(0.2);
    expect(steps.filter((step) => step > 0 && step < 1).length).toBeGreaterThanOrEqual(8);
  });

  it('covers all of a panel that gets its rows a moment after it opened, but for the place at its button', () => {
    // Timers: its button to the right of the panel, which is one row tall as it comes and two a moment later.
    const small: Place = { left: 988, top: 463, width: 340, height: 48 };
    const tool: Place = { left: 1364, top: 340, width: 60, height: 60 };
    const [first, last] = clearFrames31(tool, small);
    const grown = { width: 340, height: 92 };
    expect(covered(first, grown, 40, 24)).toBe(1);
    expect(covered(first, grown, 40, 80)).toBe(1);
    expect(covered(first, grown, 310, 24)).toBe(0);
    for (const [x, y] of [
      [1, 1],
      [339, 1],
      [339, 91],
      [1, 91],
      [170, 46],
    ] as const)
      expect(covered(last, grown, x, y)).toBe(0);
  });

  it('is short: a dialog in a third of a second, a card’s page in 420 ms, and away more quickly than it came', () => {
    expect(POUR31.open).toBeLessThanOrEqual(360);
    expect(POUR31.page).toBeLessThanOrEqual(420);
    expect(POUR31.fold).toBeLessThan(POUR31.open);
    expect(risingFrames31(true)[0]?.['transform']).toBe('translateX(100%)');
    expect(CONSOLE_MOTION30.page).toBeLessThan(POUR31.page);
  });
});

describe('what grows out of a button is made of the button’s stuff', () => {
  const metal =
    'linear-gradient(100deg, rgb(90, 60, 20) 0%, color(srgb 1 0.9 0.6 / 0.9) 50%, rgb(90, 60, 20) 100%)';
  const light = 'radial-gradient(72% 41% at 50% 0%, rgba(255, 255, 255, 0.24), rgba(0, 0, 0, 0) 100%)';
  const ground = 'rgb(200, 160, 60)';

  it('each part of it as wide and from where it is on the button, and none of the lights that lie on a key', () => {
    // A light is as large as what it lies on: over a page the gloss of a key was a white arc.
    expect(
      faceOf31({
        face: `${light}, ${metal}`,
        fit: '100% 100%, 250% 100%',
        place: '0px 0px, 12px 0px',
        ground,
      }),
    ).toBe(`${metal} 12px 0px / 250% 100% ${ground}`);
    // One size said for all of them, as the browser reads it.
    const enamel = 'linear-gradient(rgb(1, 2, 3), rgb(4, 5, 6))';
    expect(
      faceOf31({
        face: `${light}, ${light}, ${metal}, ${enamel}`,
        fit: '100% 100%',
        place: '0px 0px',
        ground,
      }),
    ).toBe(`${metal} 0px 0px / 100% 100%, ${enamel} 0px 0px / 100% 100% ${ground}`);
  });

  it('its one colour where it has no more than lights on it, and nothing for a button of nothing', () => {
    const plain = { fit: 'auto', place: '0% 0%' };
    expect(faceOf31({ ...plain, face: 'none', ground })).toBe(ground);
    expect(faceOf31({ ...plain, face: light, ground })).toBe(ground);
    expect(faceOf31({ ...plain, face: 'none', ground: 'rgba(0, 0, 0, 0)' })).toBeNull();
    expect(faceOf31({ ...plain, face: light, ground: 'transparent' })).toBeNull();
  });
});

describe('a card on Today that opens into its playlist', () => {
  afterEach(() => {
    rememberPress31(null, 0);
    vi.unstubAllGlobals();
    vi.mocked(leave).mockReset();
  });
  /** Today's place, its part that says its width, a card in it and the button on that. */
  const today = () => {
    const at = (left: number, top: number, width: number, height: number) => ({
      getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }),
    });
    const place = { is: 'place', ...at(280, 60, 860, 700) };
    const part = { is: 'part' };
    const card = {
      is: 'card',
      ...at(340, 260, 740, 170),
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: (of: string) => (of === '[data-today-place]' ? place : of === '[data-today]' ? part : null),
    };
    const button = {
      ...at(700, 380, 120, 32),
      querySelector: () => null,
      closest: (of: string) =>
        of.startsWith('button') ? button : of.startsWith('.today-card') ? card : null,
    };
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('innerHeight', 900);
    vi.stubGlobal('getComputedStyle', (of: unknown) =>
      of === part
        ? { container: 'today / inline-size', width: '736px', padding: '32px' }
        : { backgroundColor: 'rgb(20, 20, 24)', borderTopLeftRadius: '12px', getPropertyValue: () => '' },
    );
    return { card, button };
  };

  it('grows by itself, once: of the rest of Today no picture is left to lie over the playlist', async () => {
    const { card, button } = today();
    rememberPress31(button as unknown as Element, 0);
    const opened = vi.fn(() => Promise.resolve());
    await openCard31(opened);
    expect(opened).toHaveBeenCalledOnce();
    expect(vi.mocked(leave).mock.calls.map(([node]) => node)).toEqual([card]);
  });

  it('keeps the measures it has on Today, whose width they go by, though its copy stands outside it', async () => {
    const { button } = today();
    rememberPress31(button as unknown as Element, 0);
    await openCard31(() => Promise.resolve());
    const set: Record<string, string> = {};
    const frame = { style: { setProperty: (name: string, to: string) => void (set[name] = to) } };
    const closest = vi.fn(() => frame);
    const plays: Keyframe[][] = [];
    const copy = {
      style: {},
      parentElement: { closest },
      querySelectorAll: () => [],
      animate: (frames: Keyframe[]) => {
        plays.push(frames);
        return { addEventListener: () => undefined };
      },
    };
    vi.mocked(leave).mock.calls[0]?.[4]?.(copy as unknown as HTMLElement, () => undefined);
    // The frame that stands for Today round the copy (ui/movement/motion.ts, frameLike): no class is left on it.
    expect(closest).toHaveBeenCalledWith('[data-today]');
    expect(frame.style).toMatchObject({
      container: 'today / inline-size',
      width: '736px',
      padding: '32px',
      boxSizing: 'border-box',
      position: 'fixed',
    });
    // Drawn at all, or it would hold nothing: a copy's frame is `display: contents`.
    expect(set).toEqual({ display: 'block' });
    // From its own place, as large as it is and wholly there.
    expect(plays.map(([first]) => first)).toEqual([
      { transform: 'translate(0px, 0px) scale(1)' },
      { opacity: 1 },
    ]);
  });

  it('loses its words before they stand across the playlist’s, and nothing but them any sooner', async () => {
    const { button } = today();
    rememberPress31(button as unknown as Element, 0);
    await openCard31(() => Promise.resolve());
    const plays: [string, Keyframe[], KeyframeAnimationOptions][] = [];
    const drawn = (is: string) => ({
      animate: (frames: Keyframe[], how: KeyframeAnimationOptions) => {
        plays.push([is, frames, how]);
        return { addEventListener: () => undefined };
      },
    });
    const words = [drawn('name'), drawn('label')];
    const copy = {
      ...drawn('card'),
      style: {},
      parentElement: null,
      querySelectorAll: (of: string) => (of === '*' ? [] : words),
    };
    vi.mocked(leave).mock.calls[0]?.[4]?.(copy as unknown as HTMLElement, () => undefined);
    const fades = plays.filter(([, [first]]) => first?.['opacity'] !== undefined);
    expect(fades.map(([is, frames, { duration }]) => [is, frames.at(-1)?.['opacity'], duration])).toEqual([
      ['card', 0, POUR31.page],
      ['name', 0, POUR31.words],
      ['label', 0, POUR31.words],
    ]);
    expect(POUR31.words).toBeLessThanOrEqual(90);
    // Only that: a word moves with its card, and stays gone.
    for (const [is, frames, how] of fades.slice(1)) {
      expect(frames, is).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(how.fill, is).toBe('forwards');
    }
  });
});

describe('the copy of a card', () => {
  afterEach(() => vi.unstubAllGlobals());
  type Says = Record<string, string>;
  /** A part that the window draws by `says`; what is written on it is kept. */
  const part = (says: Says, inside: object[] = []) => {
    const written: Says = {};
    return {
      says,
      written,
      querySelectorAll: () => inside,
      style: Object.assign(written, { setProperty: (name: string, to: string) => void (written[name] = to) }),
    };
  };
  const wrote = ({ written }: { written: Says }) =>
    Object.fromEntries(Object.entries(written).filter(([, to]) => typeof to === 'string'));
  const copied = (card: object, copy: object) => {
    vi.stubGlobal('getComputedStyle', (of: { says: Says }) => ({
      getPropertyValue: (name: string) => of.says[name] ?? '',
    }));
    asItWas31(copy as HTMLElement, card as Element);
  };
  const key = { 'background-image': 'linear-gradient(gold, brown)', 'box-shadow': '0 0 0 1px gold' };

  it('wears the card’s metal, rim and depth from its first frame, and is not cut at its box', () => {
    const card = part({ ...key, position: 'relative', overflow: 'visible', color: 'white' });
    const copy = part({ 'background-image': 'none', position: 'fixed', overflow: 'hidden', color: 'white' });
    copied(card, copy);
    // Where it stands is its own (ui/movement/motion.ts); it does not ease into what it wears; what is the same is left alone.
    expect(wrote(copy)).toEqual({ ...key, transition: 'none', overflow: 'visible' });
  });

  it('has what lies over the card over it too, and never in the row with its words', () => {
    const laid = { position: 'absolute', inset: '0px', width: '307px', opacity: '0.3', 'z-index': '0' };
    const light = part({ position: 'static', inset: 'auto', width: '0px', opacity: '1', 'z-index': '0' });
    const words = part({ position: 'static', width: '180px' });
    const card = part({}, [part(laid), part({ position: 'static', width: '190px' })]);
    copied(card, part({}, [light, words]));
    expect(wrote(light)).toEqual({
      position: 'absolute',
      inset: '0px',
      width: '307px',
      opacity: '0.3',
      transition: 'none',
    });
    // What stands in the row finds its own place there.
    expect(wrote(words)).toEqual({});
  });
});

describe('a tool whose rows come while it opens (Messages)', () => {
  afterEach(() => {
    rememberPress31(null, 0);
    vi.unstubAllGlobals();
  });
  /** The tool as it opens out of its button, `at` ms on, its movement `done` of the way: 80 px tall, 300 with its rows. */
  const opening = ({ at, done, ground }: { at: number; done: number; ground: string }) => {
    interface Layer {
      dataset: Record<string, string>;
      style: Record<string, string>;
      inert?: boolean;
      frames?: Keyframe[];
      time?: KeyframeAnimationOptions;
      finish?: () => void;
      [does: string]: unknown;
    }
    let over: Layer[] = [];
    let tall = 80;
    let resized: () => void = () => undefined;
    const rect = (left: number, top: number, width: number, height: number) => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    });
    const animation = (stops: () => void = () => undefined) => ({
      currentTime: at,
      effect: { getComputedTiming: () => ({ progress: done }) },
      addEventListener: () => undefined,
      cancel: stops,
    });
    /** What was asked of the page, and changed in it, in its order. */
    const order31: ('asked' | 'changed')[] = [];
    const layer = () => {
      const one: Layer = {
        style: {},
        dataset: {},
        setAttribute: () => undefined,
        addEventListener: () => undefined,
        animate: (frames: Keyframe[], time: KeyframeAnimationOptions) => {
          const ends: (() => void)[] = [];
          Object.assign(one, {
            frames,
            time,
            finish: () => {
              for (const end of ends) end();
            },
          });
          const heard = (name: string, does: () => void) => {
            if (name === 'finish') ends.push(does);
          };
          return { ...animation(), addEventListener: heard };
        },
        remove: () => {
          order31.push('changed');
          over = over.filter((other) => other !== one);
        },
      };
      return one;
    };
    vi.stubGlobal('ResizeObserver', function (this: object, tell: () => void) {
      resized = tell;
      Object.assign(this, { observe: () => undefined, disconnect: () => undefined });
    });
    vi.stubGlobal('document', { createElement: layer, body: { append: () => undefined } });
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('innerHeight', 900);
    const button = {
      getBoundingClientRect: () => rect(1364, 340, 60, 60),
      querySelector: () => null,
      closest: (of: string) => (of.startsWith('button') ? button : null),
    };
    vi.stubGlobal('getComputedStyle', (of: unknown) => {
      order31.push('asked');
      return {
        backgroundColor: of === button ? 'rgb(120, 80, 40)' : (panel.style['backgroundColor'] ?? ground),
        backgroundImage: 'none',
        backgroundSize: 'auto',
        backgroundPosition: '0% 0%',
        borderTopLeftRadius: '0',
        position: 'static',
      };
    });
    const moves: { frames: Keyframe[]; stopped: boolean }[] = [];
    const panel = {
      style: {} as Record<string, string>,
      children: [],
      ownerDocument: document,
      matches: () => false,
      closest: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      offsetWidth: 340,
      get offsetHeight() {
        order31.push('asked');
        return tall;
      },
      getBoundingClientRect: () => {
        order31.push('asked');
        return rect(988, 200, 340, tall);
      },
      prepend: (one: Layer) => {
        order31.push('changed');
        over.unshift(one);
      },
      animate: (frames: Keyframe[]) => {
        const move = { frames, stopped: false };
        moves.push(move);
        return animation(() => {
          order31.push('changed');
          move.stopped = true;
        });
      },
    };
    rememberPress31(button as unknown as Element, performance.now());
    expect(pourIn31(panel as unknown as HTMLElement)).toBe(true);
    const grow = () => {
      tall = 300;
      order31.length = 0;
      resized();
      return order31;
    };
    return { panel, over: () => over, moves, grow };
  };
  const bare = 'rgba(0, 0, 0, 0)';

  it('stands there with them at once, and is uncovered from what was seen of it, in the time it had left', () => {
    const { panel, over, moves, grow } = opening({ at: 120, done: 0.75, ground: bare });
    expect(over()).toHaveLength(1);
    grow();
    // It does not move on: the rows hold the show's own keys. Every press on it is its own.
    expect(moves).toHaveLength(1);
    expect(moves[0]?.stopped).toBe(true);
    expect(panel.style['pointerEvents']).not.toBe('none');
    // The button's face goes as it was going, where it was seen; the rest of the panel comes clear round that.
    expect(over()).toHaveLength(2);
    const [clears, slab] = over();
    expect(over().map(({ dataset }) => dataset['answerLayer'])).toEqual(['pour', 'pour']);
    expect(over().every(({ inert }) => inert === true)).toBe(true);
    expect(slab?.frames?.map((frame) => frame['opacity'])).toEqual([1, 0]);
    expect(slab?.time?.duration).toBeCloseTo(POUR31.open * 0.4, 5);
    // 94 px past the panel's left edge, as it was drawn, and 190 px short of its new foot.
    expect(pixels(slab?.style['inset'])).toEqual([35, -24, 190, 94]);
    expect(clears?.time?.duration).toBe(POUR31.open - 120);
    expect(clears?.frames?.map((frame) => frame['opacity'])).toEqual([1, 0]);
    expect(pixels(clears?.frames?.[0]?.['maskPosition']).slice(0, 2)).toEqual([70, 35]);
  });

  it('asks the page all it asks before it changes anything: else its styles are worked out again at each question', () => {
    const { grow } = opening({ at: 60, done: 0.4, ground: bare });
    const order = grow();
    expect(order).toContain('changed');
    expect(order.lastIndexOf('asked')).toBeLessThan(order.indexOf('changed'));
  });

  it('holds what lies over it until the last of it has gone, and is then as it was', () => {
    const { panel, over, grow } = opening({ at: 60, done: 0.4, ground: bare });
    grow();
    const [clears, slab] = over();
    slab?.finish?.();
    expect(over()).toEqual([clears]);
    expect(panel.style['position']).toBe('relative');
    clears?.finish?.();
    expect(over()).toEqual([]);
    expect(panel.style['position']).toBeUndefined();
  });

  it('is there with all that lies over it gone in the same moment, as something goes live', () => {
    const { panel, over, grow } = opening({ at: 60, done: 0.4, ground: bare });
    grow();
    expect(over()).toHaveLength(2);
    noteShowChange();
    expect(over()).toEqual([]);
    expect(panel.style['position']).toBeUndefined();
  });

  it('has nothing laid over it once it is there, nor where it has a ground of its own', () => {
    for (const [at, ground] of [
      [POUR31.open, bare],
      [120, 'rgb(20, 20, 24)'],
    ] as const) {
      const { panel, over, moves, grow } = opening({ at, done: 1, ground });
      grow();
      expect(moves[0]?.stopped).toBe(true);
      expect(over()).toEqual([]);
      expect(panel.style['pointerEvents']).not.toBe('none');
    }
  });
});

describe('a press while a dialog opens', () => {
  type Heard = Map<string, (event: object) => void>;
  /** As much of an element as the opening asks for. */
  const part = (heard: Heard = new Map()) => ({
    style: {},
    dataset: {},
    children: [],
    ownerDocument: document,
    matches: () => false,
    closest: () => null,
    querySelector: () => null,
    setAttribute: () => undefined,
    setPointerCapture: () => undefined,
    getBoundingClientRect: () => ({ left: 400, top: 200, width: 560, height: 420 }),
    addEventListener: (name: string, does: (event: object) => void) => void heard.set(name, does),
    animate: () => ({ addEventListener: () => undefined, cancel: () => undefined }),
    remove() {
      over = over.filter((one) => one !== this);
    },
  });
  let over: { style: { pointerEvents?: string } }[] = [];
  const standing = {
    contains: (one: unknown) => one === standing,
    closest: () => null,
    dispatchEvent: vi.fn(),
  };
  let stands: object = standing;
  let heard: Heard = new Map();
  /** What the window itself is listened to for. */
  let win = new Map<string, () => void>();
  let resized: () => void = () => undefined;
  beforeEach(() => {
    heard = new Map();
    stands = standing;
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function (this: object, tell: () => void) {
        resized = tell;
        Object.assign(this, { observe: vi.fn(), disconnect: vi.fn() });
      }),
    );
    vi.stubGlobal('document', {
      createElement: () => part(heard),
      // The last one put there that takes a press, else what stands under them all.
      elementFromPoint: () => over.findLast((one) => one.style.pointerEvents === 'auto') ?? stands,
      querySelectorAll: () => over,
      body: { append: (one: (typeof over)[number]) => over.push(one) },
      defaultView: {
        addEventListener: (name: string, does: () => void) => win.set(name, does),
        removeEventListener: (name: string, does: () => void) => win.get(name) === does && win.delete(name),
      },
    });
    win = new Map();
    for (const kind of ['HTMLSelectElement', 'HTMLInputElement', 'MouseEvent']) vi.stubGlobal(kind, vi.fn());
    vi.stubGlobal('window', {});
    vi.stubGlobal('getComputedStyle', () => ({
      backgroundColor: 'rgb(20, 20, 24)',
      borderTopLeftRadius: '0',
    }));
    expect(pourIn31(part() as unknown as HTMLElement)).toBe(true);
    expect(over).toHaveLength(1);
  });
  afterEach(() => {
    over = [];
    vi.unstubAllGlobals();
  });

  it('is caught until its click has come', () => {
    heard.get('pointerdown')?.({ button: 0 });
    expect(over).toHaveLength(1);
    heard.get('click')?.({});
    expect(over).toEqual([]);
  });
  it('is not taken by the panel where that is only drawn on its way, and is again once it is there', () => {
    const panel: { style: { pointerEvents?: string } } = part();
    expect(pourIn31(panel as unknown as HTMLElement)).toBe(true);
    expect(panel.style.pointerEvents).toBe('none');
    heard.get('pointerdown')?.({ button: 0 });
    expect(panel.style.pointerEvents).not.toBe('none');
  });
  it('finds a panel in its place as soon as its rows have come: what grew is not under the cover', () => {
    const panel: { style: { pointerEvents?: string }; offsetHeight: number } = {
      ...part(),
      offsetHeight: 80,
    };
    expect(pourIn31(panel as unknown as HTMLElement)).toBe(true);
    resized();
    expect(panel.style.pointerEvents).toBe('none');
    panel.offsetHeight = 300;
    resized();
    expect(panel.style.pointerEvents).not.toBe('none');
  });
  it('is a row’s own where the row can be dragged: the panel is there as soon as the hand is over its place', () => {
    const [there, drawn] = [
      { left: 400, top: 200, width: 560, height: 420 },
      { left: 100, top: 100, width: 280, height: 210 },
    ];
    // Its row at 40 to 80 px under its top, drawn at half the size just now.
    const row = { getBoundingClientRect: () => ({ left: 100, top: 120, width: 280, height: 20 }) };
    let box = there;
    const panel = { ...part(), getBoundingClientRect: () => box, querySelectorAll: () => [row] };
    expect(pourIn31(panel as unknown as HTMLElement)).toBe(true);
    expect(over).toHaveLength(2);
    box = drawn;
    // Where the row is only drawn, and beside its place: the panel goes on opening.
    heard.get('pointermove')?.({ clientX: 150, clientY: 130 });
    heard.get('pointermove')?.({ clientX: 500, clientY: 290 });
    expect(over).toHaveLength(2);
    heard.get('pointermove')?.({ clientX: 500, clientY: 260 });
    expect(over).toHaveLength(1);
  });
  it('finds what stands there under what a tool closed while it opened, and opened again, left over it too', () => {
    expect(pourIn31(part() as unknown as HTMLElement)).toBe(true);
    expect(over).toHaveLength(2);
    heard.get('pointerdown')?.({ button: 0 });
    heard.get('click')?.({});
    expect(standing.dispatchEvent).toHaveBeenCalledOnce();
  });
  it('is caught where the panel is seen and no farther: a tool longer than its room covers nothing under that', () => {
    const room = {
      parentElement: null,
      getBoundingClientRect: () => ({ left: 390, top: 180, right: 980, bottom: 380 }),
    };
    vi.stubGlobal('getComputedStyle', (of: unknown) => ({
      backgroundColor: 'rgb(20, 20, 24)',
      borderTopLeftRadius: '0',
      overflowY: of === room ? 'auto' : 'visible',
    }));
    expect(pourIn31({ ...part(), parentElement: room } as unknown as HTMLElement)).toBe(true);
    expect(over[1]?.style).toMatchObject({ left: '400px', top: '200px', width: '560px', height: '180px' });
  });
  it('on a level takes it along with the hand, and says so once more as it is let go', () => {
    const said: string[] = [];
    class Level {
      type = 'range';
      disabled = false;
      min = '0';
      max = '100';
      at = '';
      get value() {
        return this.at;
      }
      set value(to: string) {
        this.at = to;
      }
      focus = () => void said.push('focus');
      dispatchEvent = (event: Event) => said.push(`${event.type} ${this.at}`);
      getBoundingClientRect = () => ({ left: 500, width: 200 });
    }
    vi.stubGlobal('HTMLInputElement', Level);
    stands = new Level();
    heard.get('pointerdown')?.({ button: 0, pointerId: 1, clientX: 550 });
    heard.get('pointermove')?.({ buttons: 1, clientX: 650 });
    heard.get('pointermove')?.({ buttons: 1, clientX: 990 });
    // The button let go where nothing heard it: the level does not go on with the hand.
    heard.get('pointermove')?.({ buttons: 0, clientX: 520 });
    expect(over).toEqual([]);
    heard.get('lostpointercapture')?.({});
    expect(said).toEqual(['input 25', 'input 75', 'input 100', 'focus', 'change 100']);
  });
  it.each([1, 2])('with button %i leaves nothing over the dialog, as no click comes of it', (button) => {
    heard.get('pointerdown')?.({ button });
    expect(over).toEqual([]);
  });
  it('whose end nothing heard leaves nothing over the dialog: the next move has no button down', () => {
    heard.get('pointerdown')?.({ button: 0 });
    // Still down, by a hand that is not quite still.
    heard.get('pointermove')?.({ buttons: 1 });
    expect(over).toHaveLength(1);
    heard.get('pointermove')?.({ buttons: 0 });
    expect(over).toEqual([]);
  });
  it('is still caught as another window comes to the front, and nothing is left over the dialog as this one is back', () => {
    heard.get('pointerdown')?.({ button: 0 });
    win.get('blur')?.();
    // It may be let go over this window yet: it counts.
    expect(over).toHaveLength(1);
    win.get('focus')?.();
    expect(over).toEqual([]);
    expect(win.size).toBe(0);
  });
  it('counts where this window was only then brought to the front by it', () => {
    heard.get('pointerdown')?.({ button: 0 });
    win.get('focus')?.();
    heard.get('click')?.({});
    expect(standing.dispatchEvent).toHaveBeenCalledOnce();
    expect(win.size).toBe(0);
  });
  it('finds nothing left where a dialog was closed while it opened', () => {
    const panel: { style: { pointerEvents?: string } } = part();
    expect(pourIn31(panel as unknown as HTMLElement)).toBe(true);
    expect(over).toHaveLength(2);
    endPour31(panel as unknown as HTMLElement);
    expect(over).toHaveLength(1);
    expect(panel.style.pointerEvents).not.toBe('none');
    // Once it is there, or never moved at all, there is nothing to end.
    endPour31(panel as unknown as HTMLElement);
    expect(over).toHaveLength(1);
  });
  it('has the keys that were held with it: with Shift or Cmd it chooses more than one', () => {
    const keys = { shiftKey: true, metaKey: true, ctrlKey: false, altKey: true };
    heard.get('pointerdown')?.({ button: 0 });
    heard.get('click')?.({ clientX: 420, clientY: 230, detail: 1, ...keys });
    expect(MouseEvent).toHaveBeenCalledExactlyOnceWith('click', expect.objectContaining(keys));
  });
  it('that asks for a menu with Control, on a Mac, leaves nothing over it either', () => {
    heard.get('pointerdown')?.({ button: 0 });
    heard.get('contextmenu')?.({});
    expect(over).toEqual([]);
  });
});

describe('the focus staged (the nine rules, 6): LIVE and the warnings stay in the light', () => {
  const holes = (cut: string): number => (cut.match(/z/gu)?.length ?? 1) - 1;
  const live: Place = { left: 1000, top: 60, width: 400, height: 600 };

  it('cuts a hole for LIVE, one for each that stands apart, and none twice', () => {
    expect(holedCut31(1440, 900, [])).toBe('none');
    const next: Place = { left: 1100, top: 500, width: 90, height: 40 };
    const bar: Place = { left: 0, top: 850, width: 900, height: 50 };
    expect(holes(holedCut31(1440, 900, [live]))).toBe(1);
    // Next is in LIVE: a hole in a hole would be dark again.
    expect(holes(holedCut31(1440, 900, [live, next, bar]))).toBe(2);
    expect(holes(holedCut31(1440, 900, [next, live, live]))).toBe(1);
    // One that crosses LIVE's edge, the same.
    expect(holes(holedCut31(1440, 900, [live, { left: 900, top: 600, width: 200, height: 40 }]))).toBe(1);
    expect(holes(holedCut31(1440, 900, [{ ...live, width: 0 }, bar]))).toBe(1);
  });

  it('dims little enough round a menu for every word to be read', () => {
    expect(STAGE31.menu * 1.6).toBeLessThanOrEqual(0.3);
    expect(STAGE31.drag * 1.6).toBeLessThanOrEqual(0.35);
  });
});
