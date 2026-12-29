import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cube31, LATE_MS31, poured31, revealColours31, turnWindow31 } from './window-change';

/*
 * The changes of the whole window: what is asked for is done first, once, and whatever happens to its movement. The
 * movement itself is seen in tests/e2e/buttons-and-movement/showpieces.spec.ts.
 */
let may = true;
vi.mock('./showpiece', () => ({ showpiece31: () => may }));

interface Laid {
  kind: string | undefined;
  gone: boolean;
}
let laid: Laid[] = [];
let frames: (() => void)[] = [];
let scheme = 'dark';
let cubes: (Part | undefined)[] = [];

/** Only what the movement asks of a page: parts that can be put together, animated and taken away. */
class Part {
  dataset: Record<string, string> = {};
  style = {};
  offsetWidth = 720;
  children: Part[] = [];
  parentElement: Part | null = null;
  shown: Laid | null = null;
  setAttribute = (): void => undefined;
  append(...parts: Part[]): void {
    this.children.push(...parts);
    for (const part of parts) part.parentElement = this;
  }
  animate(): { finished: Promise<void> } {
    return { finished: new Promise(() => undefined) };
  }
  getBoundingClientRect() {
    return { left: 100, top: 100, width: 200, height: 120, bottom: 220 };
  }
  remove(): void {
    if (this.shown) this.shown.gone = true;
  }
}

beforeEach(() => {
  may = true;
  laid = [];
  frames = [];
  vi.stubGlobal('Element', Part);
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('innerWidth', 1200);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => frames.push(next));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  scheme = 'dark';
  cubes = [];
  vi.stubGlobal('getComputedStyle', () => ({ colorScheme: scheme }));
  vi.stubGlobal('document', {
    documentElement: new Part(),
    createElement: () => new Part(),
    querySelector: () => new Part(),
    body: {
      append: (over: Part) => {
        over.shown = { kind: over.dataset['showpiece'], gone: false };
        cubes.push(over.children[0]);
        laid.push(over.shown);
      },
    },
  });
});
afterEach(() => {
  // Whatever still lies there goes, so the next test starts with a bare window.
  may = false;
  for (const next of frames.splice(0)) next();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a change of the whole window', () => {
  it('is done first and once, and only then shown', async () => {
    let laidBefore = -1;
    const change = vi.fn(() => {
      laidBefore = laid.length;
      return Promise.resolve(true);
    });
    await turnWindow31('simple', change);
    expect(laidBefore).toBe(0);
    expect(change).toHaveBeenCalledOnce();
    expect(laid).toEqual([{ kind: 'turn', gone: false }]);
    await revealColours31('s76', change);
    expect(change).toHaveBeenCalledTimes(2);
    // One at a time: the one before goes at once.
    expect(laid).toEqual([
      { kind: 'turn', gone: true },
      { kind: 'colour', gone: false },
    ]);
  });

  it('is covered as it is drawn, before main has answered, and laid once: never the new window bare first', async () => {
    let answer: (done: boolean) => void = () => undefined;
    const turned = turnWindow31('simple', (drawn) => {
      expect(laid).toEqual([]);
      drawn();
      // In the same turn, so in the frame that draws the new mode first.
      expect(laid).toEqual([{ kind: 'turn', gone: false }]);
      drawn();
      return new Promise((resolve) => (answer = resolve));
    });
    answer(true);
    await turned;
    expect(laid).toEqual([{ kind: 'turn', gone: false }]);
  });

  it('that fails after it was drawn takes its own movement away, and no other', async () => {
    await turnWindow31('simple', (drawn) => {
      drawn();
      return Promise.resolve(false);
    });
    expect(laid).toEqual([{ kind: 'turn', gone: true }]);
    await expect(
      turnWindow31('pro', (drawn) => {
        drawn();
        return Promise.reject(new Error('Placeholder'));
      }),
    ).rejects.toThrow('Placeholder');
    expect(laid.map(({ gone }) => gone)).toEqual([true, true]);
    await turnWindow31('simple', async (drawn) => {
      drawn();
      await revealColours31('s76', () => Promise.resolve(true));
      return false;
    });
    expect(laid.slice(2)).toEqual([
      { kind: 'turn', gone: true },
      { kind: 'colour', gone: false },
    ]);
  });

  it('that was drawn late, or while something is live, is not covered afterwards either', async () => {
    may = false;
    await turnWindow31('simple', (drawn) => {
      drawn();
      may = true;
      return Promise.resolve(true);
    });
    vi.useFakeTimers({ toFake: ['performance'] });
    await turnWindow31('simple', (drawn) => {
      vi.advanceTimersByTime(LATE_MS31 + 1);
      drawn();
      return Promise.resolve(true);
    });
    expect(laid).toEqual([]);
  });

  it('that is refused, or fails, turns nothing', async () => {
    await turnWindow31('simple', () => Promise.resolve(false));
    await expect(turnWindow31('pro', () => Promise.reject(new Error('Placeholder')))).rejects.toThrow(
      'Placeholder',
    );
    expect(laid).toEqual([]);
  });

  it('that comes late is simply there: someone was asked something in another window', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    await turnWindow31('simple', () => {
      vi.advanceTimersByTime(LATE_MS31 + 1);
      return Promise.resolve(true);
    });
    expect(laid).toEqual([]);
  });

  it('is done without its movement while something is live, and the movement is gone a frame after something goes live', async () => {
    may = false;
    const change = vi.fn(() => Promise.resolve(true));
    await turnWindow31('simple', change);
    expect(change).toHaveBeenCalledOnce();
    expect(laid).toEqual([]);
    may = true;
    await turnWindow31('pro', change);
    may = false;
    for (const next of frames.splice(0)) next();
    expect(laid).toEqual([{ kind: 'turn', gone: true }]);
    expect(frames).toEqual([]);
  });

  it('is never undone by a movement that cannot be drawn', async () => {
    Part.prototype.animate = () => {
      throw new Error('Placeholder');
    };
    await expect(turnWindow31('simple', () => Promise.resolve(true))).resolves.toBeUndefined();
    expect(laid).toEqual([{ kind: 'turn', gone: true }]);
    Part.prototype.animate = () => ({ finished: new Promise(() => undefined) });
  });
});

describe('where they begin and end', () => {
  it('the ring’s hole has passed the farthest corner at the end', () => {
    const whole = poured31(300, 200, 1200, 800);
    expect((whole / 2) * 0.42).toBeCloseTo(Math.hypot(900, 600));
  });

  it('the cube turns about its own middle, half a window behind the glass', () => {
    expect(cube31(-90)).toBe('translateZ(-50vw) rotateY(-90deg)');
  });

  it('it leaves the switch pressed in sight: by a hole, and on a slow computer under the whole top bar, with no cut', async () => {
    const cuts = async () => {
      await turnWindow31('simple', () => Promise.resolve(true));
      for (const next of frames.splice(0)) next();
      const cube = cubes.at(-1);
      return { over: cube?.parentElement?.style, cube: cube?.style };
    };
    const { over, cube } = await cuts();
    expect(over).toEqual({ clipPath: expect.stringContaining('path(evenodd') as string });
    expect(cube).toEqual({});
    document.documentElement.dataset['brisk'] = 'true';
    // The eye stays at 44 % of the window's 800, and the cube where it was: 220 above its own window's top.
    expect(await cuts()).toEqual({
      over: { top: '220px', perspectiveOrigin: '50% 132px' },
      cube: { top: '-220px' },
    });
  });

  it('greys no pale window: its cube says so, and a dark one keeps its deep shade', async () => {
    await turnWindow31('simple', () => Promise.resolve(true));
    scheme = 'light';
    await turnWindow31('pro', () => Promise.resolve(true));
    expect(cubes.map((cube) => cube?.dataset['pale'])).toEqual([undefined, '']);
  });
});
