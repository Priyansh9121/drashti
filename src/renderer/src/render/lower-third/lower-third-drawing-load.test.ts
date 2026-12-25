import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Load from './lower-third-drawing-load';

// The drawing's chunk, a stand-in: what it draws does not matter here, only when it is asked for.
vi.mock('./LowerThirdDrawing', () => ({
  LowerThirdView: ({ place }: { place: string }) => createElement('i', { 'data-drawn': place }),
}));

type Run = () => void;
let id = 0;
let frames = new Map<number, Run>();
let idles = new Map<number, { run: Run; timeout: number | undefined }>();
const stepFrame = () => {
  const now = [...frames.values()];
  frames = new Map();
  for (const run of now) run();
};
const runIdle = () => {
  const now = [...idles.values()];
  idles = new Map();
  for (const idle of now) idle.run();
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A fresh page: the module's own state anew, its frames and idle moments in the test's hands. */
async function page() {
  vi.resetModules();
  frames = new Map();
  idles = new Map();
  vi.stubGlobal('requestAnimationFrame', (run: Run) => {
    frames.set(++id, run);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (at: number) => frames.delete(at));
  vi.stubGlobal('requestIdleCallback', (run: Run, options?: { timeout?: number }) => {
    idles.set(++id, { run, timeout: options?.timeout });
    return id;
  });
  vi.stubGlobal('cancelIdleCallback', (at: number) => idles.delete(at));
  return import('./lower-third-drawing-load');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the lower third's drawing, a chunk of its own (sc-pstart)", () => {
  it('is there once loaded, for every page that asks, and tells who listens once', async () => {
    const drawing = await page();
    const heard = vi.fn();
    const stop = drawing.onLowerThirdDrawing(heard);
    expect(drawing.lowerThirdDrawingNow()).toBeNull();
    const loading = drawing.loadLowerThirdDrawing();
    expect(drawing.loadLowerThirdDrawing()).toBe(loading);
    const module = await loading;
    expect(drawing.lowerThirdDrawingNow()).toBe(module);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await drawing.loadLowerThirdDrawing();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('is asked for two frames on, at an idle moment (200 ms at most), once a page', async () => {
    const drawing = await page();
    drawing.preloadLowerThirdDrawingOnceDrawn();
    drawing.preloadLowerThirdDrawingOnceDrawn();
    expect(frames.size).toBe(1);
    stepFrame();
    expect(idles.size).toBe(0);
    stepFrame();
    expect([...idles.values()].map((idle) => idle.timeout)).toEqual([200]);
    await settle();
    expect(drawing.lowerThirdDrawingNow()).toBeNull();
    runIdle();
    await vi.waitFor(() => {
      expect(drawing.lowerThirdDrawingNow()).not.toBeNull();
    });
    drawing.preloadLowerThirdDrawingOnceDrawn();
    expect(frames.size + idles.size).toBe(0);
  });

  it('asks nothing more once it is loading: one asked for at once shares that load', async () => {
    const drawing = await page();
    const loading = drawing.loadLowerThirdDrawing();
    drawing.preloadLowerThirdDrawingOnceDrawn();
    expect(frames.size).toBe(0);
    await drawing.loadLowerThirdDrawingOnceDrawn();
    expect(frames.size + idles.size).toBe(0);
    expect(drawing.loadLowerThirdDrawing()).toBe(loading);
  });

  it("for a warm-up: resolves only once the page has drawn, been idle and has it (the LIVE picture's)", async () => {
    const drawing = await page();
    let resolved = false;
    const loaded = drawing.loadLowerThirdDrawingOnceDrawn().then(() => {
      resolved = true;
    });
    stepFrame();
    stepFrame();
    await settle();
    expect(resolved).toBe(false);
    runIdle();
    await loaded;
    expect(drawing.lowerThirdDrawingNow()).not.toBeNull();
  });
});

describe('the view (LowerThirdView.tsx), drawn by that chunk', () => {
  const props = { layer: null, off: null, canvas: { width: 1920, height: 1080 }, place: 'hall' as const };

  it('draws nothing (never a stand-in) until the chunk is there, then the chunk’s own drawing', async () => {
    vi.resetModules();
    vi.doMock('./lower-third-drawing-now', async () => {
      const real = await vi.importActual<typeof Load>('./lower-third-drawing-load');
      return real;
    });
    const view = await import('./LowerThirdView');
    const load = await import('./lower-third-drawing-now');
    expect(renderToStaticMarkup(createElement(view.LowerThirdView, props))).toBe('');
    await load.loadLowerThirdDrawing();
    expect(renderToStaticMarkup(createElement(view.LowerThirdView, props))).toBe('<i data-drawn="hall"></i>');
    vi.doUnmock('./lower-third-drawing-now');
  });
});
