import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TemplateDesign29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';

// The designs' chunk, a stand-in: what it holds does not matter here, only when it is asked for.
vi.mock('../../../../../shared/lower-thirds/templates/lower-third-template-data', () => {
  const design = { id: 'stand-in' } as unknown as TemplateDesign29;
  return { templateDesign29: (style: unknown) => (style === 'lt29-stand-in' ? design : undefined) };
});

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
async function page(protocol: string) {
  vi.resetModules();
  frames = new Map();
  idles = new Map();
  vi.stubGlobal('location', { protocol });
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
  return import('./template-designs');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the template designs, loaded once a window has drawn (sc-pstart)', () => {
  it('asks for them two frames on, at an idle moment (200 ms at most), and not before', async () => {
    const designs = await page('file:');
    designs.preloadTemplateDesignsOnceDrawn29();
    stepFrame();
    expect(idles.size).toBe(0);
    stepFrame();
    expect([...idles.values()].map((idle) => idle.timeout)).toEqual([200]);
    await settle();
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toBeUndefined();
    runIdle();
    await vi.waitFor(() => {
      expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
    });
  });

  it('asks nothing once they are loading: a template that asked first shares that one load', async () => {
    const designs = await page('file:');
    const loading = designs.loadTemplateDesigns29();
    designs.preloadTemplateDesignsOnceDrawn29();
    expect(frames.size).toBe(0);
    await loading;
    expect(designs.loadTemplateDesigns29()).toBe(loading);
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
  });

  it('asks nothing when the page goes first (its cancel), at any step', async () => {
    for (const steps of [0, 1, 2]) {
      const designs = await page('file:');
      const cancel = designs.preloadTemplateDesignsOnceDrawn29();
      for (let i = 0; i < steps; i++) stepFrame();
      cancel();
      expect(frames.size + idles.size, `cancelled after ${String(steps)} frames`).toBe(0);
      await settle();
      expect(designs.loadedTemplateDesign29('lt29-stand-in')).toBeUndefined();
    }
  });

  it('never in a page served to a phone or a browser: there a template loads them when it needs them', async () => {
    const designs = await page('http:');
    designs.preloadTemplateDesignsOnceDrawn29();
    expect(frames.size + idles.size).toBe(0);
    await settle();
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toBeUndefined();
  });
});

describe("the LIVE picture's warm-up: the designs asked for once the operator window has drawn (sc-pstart)", () => {
  it('asks two frames on, at an idle moment, and resolves only once they are loaded', async () => {
    const designs = await page('file:');
    let resolved = false;
    const loaded = designs.loadTemplateDesignsOnceDrawn29().then(() => {
      resolved = true;
    });
    stepFrame();
    expect(idles.size).toBe(0);
    stepFrame();
    expect([...idles.values()].map((idle) => idle.timeout)).toEqual([200]);
    await settle();
    expect(resolved).toBe(false);
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toBeUndefined();
    runIdle();
    await loaded;
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
  });

  it('shares a load already begun, at once, without waiting for frames', async () => {
    const designs = await page('file:');
    const loading = designs.loadTemplateDesigns29();
    await designs.loadTemplateDesignsOnceDrawn29();
    expect(frames.size + idles.size).toBe(0);
    expect(designs.loadTemplateDesigns29()).toBe(loading);
    expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
  });

  it('asks a second on at most in a window that draws no frames, and leaves nothing waiting', async () => {
    const designs = await page('file:');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const loaded = designs.loadTemplateDesignsOnceDrawn29();
      vi.advanceTimersByTime(999);
      expect(frames.size).toBe(1);
      vi.advanceTimersByTime(1);
      expect(frames.size + idles.size + vi.getTimerCount()).toBe(0);
      vi.useRealTimers();
      await loaded;
      expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears that second once the window has drawn and is idle', async () => {
    const designs = await page('file:');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const loaded = designs.loadTemplateDesignsOnceDrawn29();
      expect(vi.getTimerCount()).toBe(1);
      stepFrame();
      stepFrame();
      runIdle();
      expect(vi.getTimerCount()).toBe(0);
      vi.useRealTimers();
      await loaded;
      expect(designs.loadedTemplateDesign29('lt29-stand-in')).toEqual({ id: 'stand-in' });
    } finally {
      vi.useRealTimers();
    }
  });
});
