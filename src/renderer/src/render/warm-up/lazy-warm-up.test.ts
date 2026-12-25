import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Stand-ins: the lower third's drawing and the designs (and the warm-up's chunk, in page()). Only when each is asked
// for matters here.
const asked: string[] = [];
let warmUpFails = false;
vi.mock('../lower-third/lower-third-drawing-load', () => ({
  loadLowerThirdDrawing: () => {
    asked.push('drawing');
    return Promise.reject(new Error('no drawing'));
  },
}));
vi.mock('../lower-third/template/template-designs', () => ({
  loadTemplateDesigns29: () => {
    asked.push('designs');
    return Promise.resolve(() => undefined);
  },
}));

type Run = () => void;
let id = 0;
let frames = new Map<number, Run>();
let idles = new Map<number, Run>();
const stepFrame = () => {
  const now = [...frames.values()];
  frames = new Map();
  for (const run of now) run();
};
const runIdle = () => {
  const now = [...idles.values()];
  idles = new Map();
  for (const run of now) run();
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A fresh page: the modules' own state anew (the warm-up's chunk asked for again), its frames in the test's hands. */
async function page() {
  vi.resetModules();
  asked.length = 0;
  vi.doMock('./WarmUp', () => {
    asked.push('warm-up');
    if (warmUpFails) throw new Error('chunk not there');
    return { WarmUp: ({ page }: { page: string }) => createElement('i', { 'data-warm-up': page }) };
  });
  frames = new Map();
  idles = new Map();
  vi.stubGlobal('requestAnimationFrame', (run: Run) => {
    frames.set(++id, run);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (at: number) => frames.delete(at));
  vi.stubGlobal('requestIdleCallback', (run: Run) => {
    idles.set(++id, run);
    return id;
  });
  vi.stubGlobal('cancelIdleCallback', (at: number) => idles.delete(at));
  return import('./LazyWarmUp');
}

const props = (page: 'output' | 'stream' | 'live') => ({
  page,
  canvas: { width: 1920, height: 1080 },
  scaling: 'fit' as const,
  onDone: vi.fn(),
  onEnded: vi.fn(),
  onStopped: vi.fn(),
});

afterEach(() => {
  warmUpFails = false;
  vi.unstubAllGlobals();
});

describe('the GPU warm-up, a chunk of its own (sc-pstart)', () => {
  it('draws nothing until its chunk is there, then the warm-up itself with the same props', async () => {
    const lazy = await page();
    expect(renderToStaticMarkup(createElement(lazy.WarmUp, props('output')))).toBe('');
    await lazy.loadWarmUpFor('output');
    expect(renderToStaticMarkup(createElement(lazy.WarmUp, props('output')))).toBe(
      '<i data-warm-up="output"></i>',
    );
  });

  it("an output's and the stream's: its chunk, the drawing and the designs, asked for at once", async () => {
    for (const where of ['output', 'stream'] as const) {
      const lazy = await page();
      const loaded = lazy.loadWarmUpFor(where);
      expect(frames.size + idles.size).toBe(0);
      // The drawing could not load: the warm-up still comes (its lower thirds then empty, as with no designs).
      expect((await loaded).WarmUp).toBeTypeOf('function');
      expect(asked.sort()).toEqual(['designs', 'drawing', 'warm-up']);
    }
  });

  it("the LIVE picture's: nothing asked for until the operator window has drawn and is idle", async () => {
    const lazy = await page();
    let resolved = false;
    const loaded = lazy.loadWarmUpFor('live').then(() => {
      resolved = true;
    });
    stepFrame();
    await settle();
    expect(asked).toEqual([]);
    stepFrame();
    await settle();
    expect(asked).toEqual([]);
    runIdle();
    await loaded;
    expect(resolved).toBe(true);
    expect([...new Set(asked)].sort()).toEqual(['designs', 'drawing', 'warm-up']);
  });

  it("the LIVE picture's: marked as warming from its first render, never drawn, while its chunk comes", async () => {
    // As when it was part of the page (alpha.28): the opening holds while the LIVE picture warms up, read from this mark
    // (OpeningAtStart.tsx). With none there before its chunk, it let go before the warm-up began (sc-warm-2: a computer
    // without a graphics chip, opening-timing.spec.ts:549 on CI's Windows, "held 668 ms (all ready)").
    const lazy = await page();
    expect(renderToStaticMarkup(createElement(lazy.WarmUp, props('live')))).toBe(
      '<div hidden="" data-warm-up="coming"></div>',
    );
    // An output's and the stream's: nothing until then, as before.
    expect(renderToStaticMarkup(createElement(lazy.WarmUp, props('stream')))).toBe('');
    const loaded = lazy.loadWarmUpFor('live');
    stepFrame();
    await settle();
    stepFrame();
    await settle();
    runIdle();
    await loaded;
    expect(renderToStaticMarkup(createElement(lazy.WarmUp, props('live')))).toBe(
      '<i data-warm-up="live"></i>',
    );
  });

  it('its chunk not there: the warm-up is over (an error); the window draws the show, or hears it stop', async () => {
    warmUpFails = true;
    const lazy = await page();
    await expect(lazy.loadWarmUpFor('output')).rejects.toThrow();
    const drawn = props('output');
    lazy.endWithoutWarmUp(drawn);
    expect(drawn.onEnded).toHaveBeenCalledWith('error', 0);
    expect(drawn.onDone).toHaveBeenCalledTimes(1);
    expect(drawn.onStopped).not.toHaveBeenCalled();
    const stopped = { ...props('output'), stop: true };
    lazy.endWithoutWarmUp(stopped);
    expect(stopped.onStopped).toHaveBeenCalledTimes(1);
    expect(stopped.onDone).not.toHaveBeenCalled();
  });
});
