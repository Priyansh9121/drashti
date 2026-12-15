import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TemplateDesign29 } from '../../../shared/lower-third-template-types-29';

// The designs' chunk, a stand-in: what it holds does not matter here, only when it is asked for.
vi.mock('../../../shared/lower-third-template-data-29', () => {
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
  return import('./template-designs-29');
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
