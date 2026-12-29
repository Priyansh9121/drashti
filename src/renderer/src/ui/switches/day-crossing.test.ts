import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWITCH_STOPS } from '../../../../shared/appearance/switches/switch-stops';
import { MORPH31 } from '../../motion/answers/answers';
import { crossDay, glideDay, knobWay } from './day-crossing';
import { beadStand, paintDay, standAt, standing } from './day-look';

/*
 * The sun switch's crossing: the window as it was lies over the new look from the first frame it is drawn in, and is cut
 * away by the light; the colours are chosen once; a second press turns it round; and what goes live finds everything done.
 * How it looks is seen in tests/e2e/appearance/sun-switch.spec.ts.
 */
let may = true;
vi.mock('../../motion/showpieces/showpiece', () => ({ showpiece31: () => may }));
/** The window as it was (day-was.ts has its own tests): the colours the window had as it was laid, and whether it is there. */
interface Laid {
  was: Part;
  colours: string | undefined;
  edge: unknown;
}
let laid: Laid[] = [];
let copied = true;
const near = vi.fn();
vi.mock('./day-was', () => ({
  MOST: 6000,
  frame: () => new Promise((next) => requestAnimationFrame(next)),
  near: (hand: unknown) => {
    near(hand);
  },
  layWas: (edge: unknown) => {
    if (!copied) throw new Error('no copy');
    const was = new Part();
    laid.push({ was, colours: html.dataset['appearance'], edge });
    return {
      was,
      turned: (change: () => Promise<boolean>) => change(),
    };
  },
}));

let frames: ((at: number) => void)[] = [];
let moves: Move[] = [];
let looksUp: (() => void)[] = [];
let over: Part[] = [];
let clock = 0;

class Move {
  constructor(private readonly took = 1) {}
  private readonly born = clock;
  /** As the browser says how far it is, but in even steps. */
  effect = {
    getComputedTiming: () => ({ progress: Math.min(1, (clock - this.born) / this.took) }),
  };
  ends: () => void = () => undefined;
  finished = new Promise<void>((ends) => {
    this.ends = ends;
  });
  cancel = (): void => undefined;
  /** When it was turned round: then it goes back for as long as it had gone. */
  private turned: number | null = null;
  reverse = (): void => {
    this.turned = clock;
  };
  get playState(): string {
    const over = this.turned === null ? this.born + this.took : this.turned * 2 - this.born;
    return clock < over ? 'running' : 'finished';
  }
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
  setAttribute = (): void => undefined;
  append(...parts: Part[]): void {
    this.children.push(...parts);
  }
  moved: { transform: string }[][] = [];
  took: [ms: number, how: string][] = [];
  animate(frames: { transform: string }[], { duration, easing }: { duration: number; easing: string }): Move {
    this.moved.push(frames);
    this.took.push([duration, easing]);
    const move = new Move(duration);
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
  laid = [];
  copied = true;
  near.mockClear();
  clock = 0;
  elements = 100;
  choose.mockClear();
  html.dataset = { appearance: 's82' };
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
    getElementsByTagName: () => ({ length: elements }),
    createElement: () => new Part(),
    querySelector: (what: string) => (what.includes('showpiece') ? over.at(-1) : null),
    querySelectorAll: (what: string) => (what.includes('[data-day-switch]') ? [pill] : []),
    body: { append: (part: Part) => over.push(part) },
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

describe('the crossing', () => {
  it('answers in the first frame: the light goes out from the knob by itself, before the window is copied', async () => {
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
    expect(laid).toHaveLength(0);
    await pass(16);
    expect(laid).toHaveLength(1);
    // The window as it was lies under its edge, in the colours it had.
    expect(laid[0]?.edge).toBe(over[0]);
    expect(laid[0]?.colours).toBe('s82');
  });

  it('lays the window as it was there first, then chooses, once; the light cuts it away and is gone at its end', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    await pass(16);
    // Nobody sees the new look bare.
    expect(laid).toHaveLength(1);
    expect(choose).not.toHaveBeenCalled();
    await pass(16);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    const was = laid[0]?.was;
    const before = was?.style['clipPath'];
    expect(before).toMatch(/^path\(evenodd/u);
    await pass(200);
    expect(was?.style['clipPath']).not.toBe(before);
    await pass(500);
    expect(lit()).toHaveLength(0);
    expect(crossed).not.toHaveBeenCalled();
    expect(near).not.toHaveBeenCalled();
    for (const move of moves) move.ends();
    await turn();
    expect(crossed).toHaveBeenCalledOnce();
    // The hand may still rest there: the next press finds the window's copy ready too.
    expect(near).toHaveBeenCalledExactlyOnceWith(pill);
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

  it('is over at once when something goes live: the light gone, the look the new one; the knob goes on to its stop', async () => {
    const crossed = vi.fn();
    void press(3).then(crossed);
    await pass(100);
    may = false;
    await pass(48);
    expect(lit()).toHaveLength(0);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    // It never jumps: no movement of it is ended or begun anew.
    expect(crossed).not.toHaveBeenCalled();
    expect(pill.children[0]?.moved).toHaveLength(1);
    for (const move of moves) move.ends();
    await turn();
    expect(crossed).toHaveBeenCalledOnce();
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
    copied = false;
    void press(3);
    await pass(32);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    expect(lit()).toHaveLength(0);
  });
});

describe('on a slow computer (alpha.33)', () => {
  beforeEach(() => {
    html.dataset['brisk'] = 'true';
  });

  it('fades the window as it was as one picture: nothing of it is painted again on its way', async () => {
    void press(3);
    await pass(32);
    const was = laid[0]?.was;
    // A picture of its own from the frame it is laid in, before the colours are chosen under it.
    expect(was?.style).toEqual({ willChange: 'opacity' });
    expect(was?.moved).toEqual([{ opacity: [1, 0] }]);
    expect(was?.took).toEqual([[180, 'linear']]);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
    await pass(100);
    expect(lit()).toHaveLength(1);
    expect(was?.style).toEqual({ willChange: 'opacity' });
    await pass(120);
    expect(lit()).toHaveLength(0);
    expect(choose).toHaveBeenCalledOnce();
  });

  it('turns round on a second press, and then the look it came from is chosen', async () => {
    void press(3);
    await pass(112);
    void press(1);
    await pass(32);
    expect(choose).toHaveBeenCalledOnce();
    expect(lit()).toHaveLength(1);
    await pass(150);
    expect(choose.mock.calls).toEqual([['s83'], ['s82']]);
    expect(lit()).toHaveLength(0);
  });

  it('is over at once when something goes live', async () => {
    void press(3);
    await pass(64);
    may = false;
    await pass(32);
    expect(lit()).toHaveLength(0);
    expect(choose).toHaveBeenCalledExactlyOnceWith('s83');
  });
});

describe('the knob by itself, while something is live', () => {
  const knob = () => pill.children[0];
  /** How far along it is in each step, in hundredths of its own width. */
  const places = (way = 0) =>
    (knob()?.moved[way] ?? []).map(({ transform }) => Number(/translateX\((.*?)%\)/u.exec(transform)?.[1]));

  it('is a quarter of a second from where it is to its stop, in one go, with nothing laid over the window', async () => {
    // One stop on, one back, and from the day to the night.
    for (const stop of [2, 0, 3]) {
      paintDay(pill as unknown as Element, standAt(1));
      const way = knob()?.moved.length ?? 0;
      const glided = glideDay(pill as unknown as Element, stop);
      // Out of the hand at once and softly to rest, as every answer to it (motion/answers/answers.ts).
      expect(knob()?.took.at(-1)).toEqual([260, MORPH31]);
      const at = places(way);
      const steps = at.slice(1).map((x, i) => (x - (at[i] ?? 0)) * Math.sign(stop - 1));
      // Never still and never back.
      expect(Math.min(...steps)).toBeGreaterThan(0);
      expect(standing(pill as unknown as Element)).toEqual(standAt(stop));
      for (const move of moves) move.ends();
      await glided;
    }
    expect(over).toHaveLength(0);
    expect(choose).not.toHaveBeenCalled();
  });

  it('turns round from where it is at a second press', async () => {
    void glideDay(pill as unknown as Element, 3);
    clock += 80;
    void glideDay(pill as unknown as Element, 0);
    const [there, back] = [places(0), places(1)];
    expect(back[0]).toBeGreaterThan(there[0] ?? Infinity);
    expect(back[0]).toBeLessThan(there.at(-1) ?? 0);
    expect(back.at(-1)).toBe(0);
    await turn();
  });
});
