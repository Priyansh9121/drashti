import { describe, expect, it, vi } from 'vitest';
import { TRANSITION_REWORKS } from '../../../shared/transition-reworks-29';
import { transitionReworkFrame } from './transition-reworks';
import { createTransitionReworkSurface, type ReworkSurfaceOptions } from './transition-rework-surface';
import { createOutputEffectSession, type OutputEffectBackend } from './output-effect-session';
import type { ReworkGPUFrame } from './transition-rework-types';

class Svg {
  children: Svg[] = [];
  attrs: Record<string, string> = {};
  style = { display: '', opacity: '', mask: '' };
  parent: Svg | null = null;
  ownerDocument: { createElementNS: (_ns: string, tag: string) => Svg };
  constructor(
    readonly tagName = 'svg',
    doc?: Svg['ownerDocument'],
  ) {
    this.ownerDocument = doc ?? { createElementNS: (_ns, name) => new Svg(name, this.ownerDocument) };
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  appendChild(child: Svg) {
    this.children.push(child);
    child.parent = this;
    return child;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this);
  }
}
const all = (root: Svg): Svg[] => [root, ...root.children.flatMap(all)];
function fixture(extra: Partial<ReworkSurfaceOptions> = {}) {
  const svg = new Svg(),
    listeners = new Map<string, EventListener>();
  const canvas = {
    ownerDocument: svg.ownerDocument,
    style: { display: '', mask: '' },
    addEventListener: (name: string, fn: EventListener) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  } as unknown as HTMLCanvasElement;
  const backend: OutputEffectBackend<ReworkGPUFrame> = { draw: vi.fn(() => true), dispose: vi.fn() };
  const factory = vi.fn(() => backend);
  const options: ReworkSurfaceOptions = {
    canvas,
    svg: svg as unknown as SVGSVGElement,
    kind: 'dip-white',
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    palette: { accent: '#c2a26c', ground: '#1e2530' },
    idPrefix: 'owned-r2',
    onFailure: vi.fn(),
    ...extra,
  };
  return { svg, canvas, listeners, backend, factory, options };
}
const size = { width: 1280, height: 720 };
function paint(kind: ReworkSurfaceOptions['kind'], p: number) {
  const frame = transitionReworkFrame(kind, p, size);
  if (!frame) throw new Error('Missing test pose');
  return frame.rework;
}
describe('r2 output-only abstract surface (DOM doubles; no app/render/perf claim)', () => {
  it('uses stage coordinates for the SVG reading mask independently of each moving shape bounds', () => {
    const x = fixture();
    const surface = createTransitionReworkSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    if (!surface) return;
    surface.paint(paint('dip-white', 0.3), 0.3, size, [{ x: 300, y: 290, width: 600, height: 90 }]);
    const mask = all(x.svg).find((node) => node.attrs['id'] === 'owned-r2-reading');
    expect(mask?.attrs).toMatchObject({
      maskUnits: 'userSpaceOnUse',
      maskContentUnits: 'userSpaceOnUse',
      width: '1280',
      height: '720',
    });
    const max = fixture({ kind: 'barn-doors-v' });
    const maxSurface = createTransitionReworkSurface(max.options, max.factory);
    const canvasMask = all(max.svg).find((node) => node.attrs['id'] === 'owned-r2-reading-canvas');
    expect(canvasMask?.attrs).toMatchObject({
      maskContentUnits: 'objectBoundingBox',
      width: '1',
      height: '1',
    });
    maxSurface?.dispose();
    surface.dispose();
  });
  it('reports an invalid Max target once before closing its renderer', () => {
    const x = fixture({ kind: 'barn-doors-v' });
    const surface = createTransitionReworkSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    if (!surface) return;
    expect(surface.paint(paint('barn-doors-v', 0.3), 0.3, { width: NaN, height: 720 })).toBe(false);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    surface.dispose();
  });
  it.each([
    { scope: 'operator' as const },
    { active: false },
    { visible: false },
    { scope: 'preview' as const, reducedPreview: true },
  ])('constructs nothing for ineligible %j', (extra) => {
    const x = fixture(extra);
    expect(createTransitionReworkSurface(x.options, x.factory)).toBeNull();
    expect(x.svg.children).toHaveLength(0);
    expect(x.factory).not.toHaveBeenCalled();
  });
  it.each(TRANSITION_REWORKS.filter((item) => item.tier === 'pro'))(
    'paints the approved %kind architecture as abstract SVG with no GPU/text/images',
    ({ kind }) => {
      const x = fixture({ kind });
      const surface = createTransitionReworkSurface(x.options, x.factory);
      expect(surface).not.toBeNull();
      if (!surface) return;
      const frame = paint(kind, 0.3);
      expect(surface.paint(frame, 0.3, size)).toBe(true);
      const nodes = all(x.svg).filter((node) => node.attrs['data-rework-command']);
      expect(nodes.map((node) => node.attrs['data-rework-command'])).toEqual(
        frame.commands.map((command) => command.id),
      );
      expect(nodes.map((node) => Number(node.attrs['opacity']))).toEqual(
        frame.commands.map((command) => command.opacity),
      );
      expect(all(x.svg).some((node) => ['text', 'image', 'foreignObject'].includes(node.tagName))).toBe(
        false,
      );
      expect(x.factory).not.toHaveBeenCalled();
      surface.dispose();
      expect(x.svg.children).toHaveLength(0);
      expect(surface.paint(frame, 0.3, size)).toBe(false);
    },
  );
  it('cuts a padded hole around actual native reading bounds and keeps paint seekable', () => {
    const x = fixture({ kind: 'lamp-bloom' });
    const surface = createTransitionReworkSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    if (!surface) return;
    const words = [{ x: 280, y: 300, width: 500, height: 70 }];
    surface.paint(paint('lamp-bloom', 0.3), 0.3, size, words);
    const guard = all(x.svg).find((node) => node.attrs['data-rework-reading-hole'] === '0');
    expect(guard?.attrs).toMatchObject({ x: '272', y: '292', width: '516', height: '86', fill: '#000000' });
    const first = JSON.stringify(all(x.svg).map((node) => node.attrs));
    surface.paint(paint('lamp-bloom', 0.85), 0.85, size, words);
    surface.paint(paint('lamp-bloom', 0.3), 0.3, size, words);
    expect(JSON.stringify(all(x.svg).map((node) => node.attrs))).toBe(first);
    expect(all(x.svg).find((node) => node.tagName === 'radialGradient')).toBeDefined();
    surface.dispose();
  });
  it('gates real Max through the shared context lease and falls back once on context loss', () => {
    const x = fixture({ kind: 'barn-doors-v' });
    const surface = createTransitionReworkSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    if (!surface) return;
    const frame = paint('barn-doors-v', 0.3);
    expect(surface.paint(frame, 0.3, size)).toBe(true);
    expect(x.factory).toHaveBeenCalledExactlyOnceWith(x.canvas, 'depth-shutters', x.options.palette);
    expect(vi.mocked(x.backend.draw).mock.calls[0]?.[1].commands).toEqual(frame.commands);
    x.listeners.get('webglcontextlost')?.({ preventDefault: vi.fn() } as unknown as Event);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.canvas.style.display).toBe('none');
    expect(surface.paint(frame, 0.5, size)).toBe(false);
    surface.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
  });
  it('returns immediate Fade on no-GPU/construction/draw failure, without a flat counterfeit Max', () => {
    for (const failure of ['no-gpu', 'construction', 'draw'] as const) {
      const x = fixture({ kind: 'zoom-through', gpu: failure !== 'no-gpu' });
      if (failure === 'construction')
        x.factory.mockImplementation(() => {
          throw new Error('No GPU');
        });
      if (failure === 'draw') vi.mocked(x.backend.draw).mockReturnValue(false);
      const surface = createTransitionReworkSurface(x.options, x.factory);
      expect(surface).not.toBeNull();
      if (!surface) continue;
      expect(surface.paint(paint('zoom-through', 0.3), 0.3, size)).toBe(false);
      expect(x.options.onFailure).toHaveBeenCalledTimes(1);
      expect(all(x.svg).some((node) => node.attrs['data-rework-command'])).toBe(false);
      expect(x.canvas.style.display).toBe('none');
      surface.dispose();
    }
  });
  it('stops both drawing and fallback when another output effect takes the preview lease', () => {
    const x = fixture({ kind: 'barn-doors-v', scope: 'preview' });
    const surface = createTransitionReworkSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    const next = createOutputEffectSession(x.options, () => ({ draw: () => true, dispose: () => undefined }));
    expect(surface?.paint(paint('barn-doors-v', 0.3), 0.3, size)).toBe(false);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.options.onFailure).not.toHaveBeenCalled();
    next?.dispose();
    surface?.dispose();
    expect(x.svg.children).toHaveLength(0);
  });
});
