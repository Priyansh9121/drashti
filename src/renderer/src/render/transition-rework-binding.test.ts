import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bindTransitionRework,
  paintBoundTransitionRework,
  transitionEffectPageScope,
  type ReworkBindingOptions,
} from './transition-rework-binding';
import type { ReworkSurface } from './transition-rework-surface';
import { transitionReworkFrame } from './transition-reworks';
import { paintCatalogueLayers } from './catalogue-paint';

const size = { width: 1280, height: 720 };
const frame = transitionReworkFrame('dip-white', 0.3, size)?.rework;
if (!frame) throw new Error('Missing approved test frame');
function fixture(extra: Partial<ReworkBindingOptions> = {}) {
  const listeners = new Map<string, () => void>();
  const text = { textContent: 'શ્રી Grace' };
  const rects = vi.fn(() => [{ left: 120, top: 90, width: 300, height: 35 }]);
  const doc = {
    hidden: false,
    defaultView: null,
    body: { classList: { contains: (name: string) => name === 'output' } },
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
    fonts: {
      addEventListener: (name: string, fn: () => void) => listeners.set('font-' + name, fn),
      removeEventListener: (name: string) => listeners.delete('font-' + name),
    },
    createRange: () => ({ selectNodeContents: vi.fn(), getClientRects: rects, detach: vi.fn() }),
    createTreeWalker: () => {
      let next = false;
      return { nextNode: () => (next ? null : ((next = true), text)) };
    },
  };
  const root = { textContent: text.textContent } as unknown as HTMLElement;
  const host = {
    ownerDocument: doc,
    getBoundingClientRect: () => ({ left: 20, top: 30, width: 640, height: 360 }),
  } as unknown as HTMLDivElement;
  const surface: ReworkSurface = { paint: vi.fn(() => true), dispose: vi.fn() };
  const factory = vi.fn(() => surface);
  const options: ReworkBindingOptions = {
    host,
    words: () => [root],
    size,
    canvas: {} as HTMLCanvasElement,
    svg: {} as SVGSVGElement,
    kind: 'dip-white',
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    idPrefix: 'test',
    palette: { accent: '#c2a26c', ground: '#1e2530' },
    onFailure: vi.fn(),
    ...extra,
  };
  return { options, factory, surface, listeners, doc, host, rects };
}
describe('native transition binding and visibility lifecycle (no private animation clock)', () => {
  it('keeps native Fade usable when construction throws before a surface is returned', () => {
    const x = fixture();
    x.factory.mockImplementation(() => {
      throw new Error('Browser resources unavailable');
    });
    let binding: ReturnType<typeof bindTransitionRework> = null;
    expect(() => {
      binding = bindTransitionRework(x.options, x.factory);
    }).not.toThrow();
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    const bound = paintBoundTransitionRework(x.host, frame, 0.3, size);
    expect(bound).toBe('fallback');
    // The registered binding owns cleanup even if no rendering resource could be made.
    (binding as ReturnType<typeof bindTransitionRework>)?.dispose();
  });
  it('identifies audience/zoom/stream pages while keeping the operator and stage out', () => {
    const x = fixture();
    expect(transitionEffectPageScope(x.doc as unknown as Document)).toBe('output');
    for (const classes of [[], ['output', 'stage-display']])
      expect(
        transitionEffectPageScope({
          body: { classList: { contains: (name: string) => classes.includes(name) } },
        } as unknown as Document),
      ).toBe('operator');
  });
  it.each([
    { scope: 'operator' as const },
    { active: false },
    { scope: 'preview' as const, reducedPreview: true },
  ])('has zero surfaces/listeners for a guarded mount %j', (extra) => {
    const x = fixture(extra);
    expect(bindTransitionRework(x.options, x.factory)).toBeNull();
    expect(x.factory).not.toHaveBeenCalled();
    expect(x.listeners.size).toBe(0);
  });
  it('uses the caller progress and caches native text rectangles, invalidating on font arrival', () => {
    const x = fixture();
    const binding = bindTransitionRework(x.options, x.factory);
    expect(binding).not.toBeNull();
    if (!binding) return;
    expect(paintBoundTransitionRework(x.host, frame, 0.3, size)).toBe('painted');
    expect(x.surface.paint).toHaveBeenCalledWith(frame, 0.3, size, [
      { x: 200, y: 120, width: 600, height: 70 },
    ]);
    binding.paint(frame, 0.4, size);
    expect(x.rects).toHaveBeenCalledTimes(1);
    x.listeners.get('font-loadingdone')?.();
    binding.paint(frame, 0.45, size);
    expect(x.rects).toHaveBeenCalledTimes(2);
    binding.dispose();
    binding.dispose();
    expect(x.surface.dispose).toHaveBeenCalledTimes(1);
    expect(x.listeners.size).toBe(0);
    expect(paintBoundTransitionRework(x.host, frame, 0.5, size)).toBe('inactive');
  });
  it('constructs nothing in a hidden document, releases on hide, and resumes only while still bound', () => {
    const x = fixture();
    x.doc.hidden = true;
    const binding = bindTransitionRework(x.options, x.factory);
    expect(binding).not.toBeNull();
    if (!binding) return;
    expect(x.factory).not.toHaveBeenCalled();
    x.doc.hidden = false;
    x.listeners.get('visibilitychange')?.();
    expect(x.factory).toHaveBeenCalledTimes(1);
    x.doc.hidden = true;
    x.listeners.get('visibilitychange')?.();
    expect(x.surface.dispose).toHaveBeenCalledTimes(1);
    expect(binding.paint(frame, 0.3, size)).toBe('inactive');
    binding.dispose();
    expect(x.listeners.size).toBe(0);
  });
  it('routes the native catalogue painter into the same seek-only effect and requests Fade once on failure', () => {
    const x = fixture();
    const binding = bindTransitionRework(x.options, x.factory);
    expect(binding).not.toBeNull();
    if (!binding) return;
    const element = () => ({ style: {}, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      effects: x.host,
    };
    Object.assign(x.host, { querySelector: () => null, querySelectorAll: () => [] });
    paintCatalogueLayers(layers, 'dip-white', 0.3, size);
    expect(x.surface.paint).toHaveBeenCalledTimes(1);
    vi.mocked(x.surface.paint).mockReturnValue(false);
    expect(binding.paint(frame, 0.4, size)).toBe('fallback');
    binding.paint(frame, 0.5, size);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    binding.dispose();
  });
});
describe('a rework shown again after the binding gave its own surface back', () => {
  /**
   * One surface per canvas, as the real one: its dispose gives the canvas's GPU context back for good (the rework
   * backend forces it lost), so a surface made again on that canvas fails, as three.js does on a lost context.
   */
  function releasingFactory() {
    const spent = new Set<HTMLCanvasElement>();
    const surfaces: ReworkSurface[] = [];
    const factory = vi.fn((options: { canvas: HTMLCanvasElement }) => {
      if (spent.has(options.canvas)) throw new Error('This canvas lost its context');
      const surface: ReworkSurface = {
        paint: vi.fn(() => true),
        dispose: vi.fn(() => {
          spent.add(options.canvas);
        }),
      };
      surfaces.push(surface);
      return surface;
    });
    return { factory, surfaces };
  }
  it('asks once for a fresh canvas instead of failing, and draws again once bound to it', () => {
    const onCanvasSpent = vi.fn();
    const x = fixture({ onCanvasSpent });
    const made = releasingFactory();
    const binding = bindTransitionRework(x.options, made.factory);
    expect(binding).not.toBeNull();
    if (!binding) return;
    expect(paintBoundTransitionRework(x.host, frame, 0.3, size)).toBe('painted');
    x.doc.hidden = true;
    x.listeners.get('visibilitychange')?.();
    expect(made.surfaces[0]?.dispose).toHaveBeenCalledTimes(1);
    expect(binding.paint(frame, 0.35, size)).toBe('inactive');
    x.doc.hidden = false;
    x.listeners.get('visibilitychange')?.();
    // Never remade on the spent canvas, never marked failed: one request for a fresh canvas, the Fade not asked.
    expect(made.factory).toHaveBeenCalledTimes(1);
    expect(x.options.onFailure).not.toHaveBeenCalled();
    expect(onCanvasSpent).toHaveBeenCalledTimes(1);
    expect(binding.paint(frame, 0.4, size)).toBe('inactive');
    x.doc.hidden = true;
    x.listeners.get('visibilitychange')?.();
    x.doc.hidden = false;
    x.listeners.get('visibilitychange')?.();
    expect(onCanvasSpent).toHaveBeenCalledTimes(1);
    expect(made.factory).toHaveBeenCalledTimes(1);
    // The caller mounts a fresh canvas and binds again on the same host: it draws there, at the caller's progress.
    binding.dispose();
    const fresh = {} as HTMLCanvasElement;
    const again = bindTransitionRework({ ...x.options, canvas: fresh }, made.factory);
    expect(again).not.toBeNull();
    expect(made.factory).toHaveBeenCalledTimes(2);
    expect(made.factory).toHaveBeenLastCalledWith(expect.objectContaining({ canvas: fresh }));
    expect(paintBoundTransitionRework(x.host, frame, 0.45, size)).toBe('painted');
    expect(made.surfaces[1]?.paint).toHaveBeenCalledWith(frame, 0.45, size, expect.any(Array));
    expect(x.options.onFailure).not.toHaveBeenCalled();
    again?.dispose();
  });
  it('still takes the Fade on a real loss or a failed creation, and never asks for a fresh canvas then', () => {
    const onCanvasSpent = vi.fn();
    const x = fixture({ onCanvasSpent });
    const binding = bindTransitionRework(x.options, x.factory);
    expect(binding).not.toBeNull();
    if (!binding) return;
    vi.mocked(x.surface.paint).mockReturnValue(false);
    expect(binding.paint(frame, 0.3, size)).toBe('fallback');
    x.doc.hidden = true;
    x.listeners.get('visibilitychange')?.();
    x.doc.hidden = false;
    x.listeners.get('visibilitychange')?.();
    expect(binding.paint(frame, 0.4, size)).toBe('fallback');
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(x.factory).toHaveBeenCalledTimes(1);
    binding.dispose();
    const y = fixture({ onCanvasSpent });
    y.factory.mockImplementation(() => {
      throw new Error('No GPU context');
    });
    const failed = bindTransitionRework(y.options, y.factory);
    expect(paintBoundTransitionRework(y.host, frame, 0.3, size)).toBe('fallback');
    expect(y.options.onFailure).toHaveBeenCalledTimes(1);
    expect(onCanvasSpent).not.toHaveBeenCalled();
    failed?.dispose();
  });
});

describe('a preview that rolls in and out of sight', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes by the last word of a busy page, which says in one go all that has been', () => {
    let say: (said: { target: unknown; isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal('IntersectionObserver', function (this: object, told: typeof say) {
      say = told;
      Object.assign(this, { observe: vi.fn(), disconnect: vi.fn() });
    });
    const x = fixture({ scope: 'preview' });
    const said = (...inSight: boolean[]) =>
      say(inSight.map((isIntersecting) => ({ target: x.host, isIntersecting })));
    const binding = bindTransitionRework(x.options, x.factory);
    expect(binding?.paint(frame, 0.3, size)).toBe('inactive');
    said(false, true);
    expect(x.factory).toHaveBeenCalledTimes(1);
    expect(binding?.paint(frame, 0.3, size)).toBe('painted');
    said(true, false);
    expect(x.surface.dispose).toHaveBeenCalledTimes(1);
    expect(binding?.paint(frame, 0.4, size)).toBe('inactive');
    binding?.dispose();
  });
});
