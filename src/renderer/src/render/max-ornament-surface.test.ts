import { describe, expect, it, vi } from 'vitest';
import { ornamentFrame, type MaxOrnamentSpec, type OrnamentClock } from '../../../shared/max-ornament';
import {
  createMaxOrnamentSurface,
  type MaxOrnamentGPUFrame,
  type MaxOrnamentSurfaceOptions,
} from './max-ornament-surface';
import { createOutputEffectSession, type OutputEffectBackend } from './output-effect-session';

class Svg {
  children: Svg[] = [];
  attrs: Record<string, string> = {};
  style = { display: '', opacity: '' };
  ownerDocument: { createElementNS: (_ns: string, tag: string) => Svg };
  tagName: string;
  parent: Svg | null = null;
  constructor(tag = 'svg', doc?: Svg['ownerDocument']) {
    this.tagName = tag;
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
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
  }
}
const spec: MaxOrnamentSpec = {
  id: 'lt29-brass-sculpture',
  seed: 2970,
  motion: 'ribbon-wave',
  material: 'metal',
  bounds: { x: 96, y: 512, width: 128, height: 128 },
  nodes: [
    {
      id: 'stair',
      kind: 'polygon',
      points: [
        [104, 628],
        [104, 572],
        [136, 572],
        [136, 540],
        [216, 628],
      ],
      fill: '#c3cfe5',
      stroke: '#1e2530',
      strokeWidth: 2,
      opacity: 1,
    },
  ],
};
const frame: OrnamentClock = { phase: 'hold', elapsedMs: 731, lengthMs: 900, movement: 'bold' };
const size = { width: 128, height: 128 };
function fixture(extra: Partial<MaxOrnamentSurfaceOptions> = {}) {
  const listeners = new Map<string, EventListener>();
  const svg = new Svg();
  const canvas = {
    ownerDocument: svg.ownerDocument,
    style: { display: '' },
    addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  } as unknown as HTMLCanvasElement;
  const backend: OutputEffectBackend<MaxOrnamentGPUFrame> = { draw: vi.fn(() => true), dispose: vi.fn() };
  const factory = vi.fn(() => backend);
  const options: MaxOrnamentSurfaceOptions = {
    canvas,
    fallback: svg as unknown as SVGSVGElement,
    current: spec,
    tier: 'max',
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    onMode: vi.fn(),
    ...extra,
  };
  return { options, canvas, svg, backend, factory, listeners };
}
const all = (root: Svg): Svg[] => [root, ...root.children.flatMap(all)];

describe('the output Max surface and actual no-GPU Pro path (DOM/resource contract)', () => {
  it('rejects an invalid authored pose and keeps Standard/Reduced on their guarded still paths', () => {
    const base = ornamentFrame(spec, frame);
    const moving = { ...base, nodes: base.nodes.map((node) => ({ ...node, x: 0.8 })) };
    const authored = { max: { current: moving }, pro: { current: moving } };
    const x = fixture();
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    expect(
      surface?.paint(frame, size, {
        ...authored,
        max: { current: { ...moving, nodes: moving.nodes.map((node) => ({ ...node, scale: NaN })) } },
      }),
    ).toBe('pro');
    expect(x.backend.draw).not.toHaveBeenCalled();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    surface?.dispose();
    for (const tier of ['standard', 'pro'] as const) {
      const y = fixture({ tier });
      const still = createMaxOrnamentSurface(y.options, y.factory);
      still?.paint({ ...frame, movement: 'reduced' }, size, authored);
      const first = JSON.stringify(all(y.svg).map((node) => node.attrs));
      still?.paint({ ...frame, movement: 'reduced', elapsedMs: 7000 }, size, authored);
      expect(JSON.stringify(all(y.svg).map((node) => node.attrs))).toBe(first);
      expect(all(y.svg).find((node) => node.attrs['transform'])?.attrs['transform']).not.toContain('224');
      still?.dispose();
    }
  });

  it('accepts independently authored Max/Pro poses without forcing every template into six shared signatures', () => {
    const current = ornamentFrame(spec, frame);
    const max = { ...current, nodes: current.nodes.map((node) => ({ ...node, z: 0.35, x: 0.2 })) };
    const pro = { ...current, nodes: current.nodes.map((node) => ({ ...node, z: 0, x: -0.1 })) };
    const x = fixture();
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    surface?.paint(frame, size, { max: { current: max }, pro: { current: pro } });
    expect(vi.mocked(x.backend.draw).mock.calls[0]?.[1].current).toEqual(max);
    vi.mocked(x.backend.draw).mockReturnValue(false);
    expect(surface?.paint(frame, size, { max: { current: max }, pro: { current: pro } })).toBe('pro');
    const face = all(x.svg).find((node) => node.attrs['transform']);
    expect(face?.attrs['transform']).toContain('translate(152');
    surface?.dispose();
  });

  it.each([
    { scope: 'operator' as const },
    { active: false },
    { visible: false },
    { scope: 'preview' as const, reducedPreview: true },
  ])('creates nothing for an ineligible surface %j', (extra) => {
    const x = fixture(extra);
    expect(createMaxOrnamentSurface(x.options, x.factory)).toBeNull();
    expect(x.factory).not.toHaveBeenCalled();
    expect(x.svg.children).toHaveLength(0);
  });

  it('renders real supplied Max frames through the shared gated session', () => {
    const x = fixture();
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    expect(surface?.paint(frame, size)).toBe('max');
    expect(x.factory).toHaveBeenCalledExactlyOnceWith(x.canvas);
    expect(x.backend.draw).toHaveBeenCalledTimes(1);
    expect(x.svg.style.display).toBe('none');
    surface?.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(surface?.paint(frame, size)).toBe('stopped');
    expect(x.svg.children).toHaveLength(0);
  });

  it('automatically paints an animated Pro silhouette when no GPU is available', () => {
    const x = fixture({ gpu: false });
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    expect(surface?.paint(frame, size)).toBe('pro');
    expect(x.factory).not.toHaveBeenCalled();
    const polygon = all(x.svg).find((node) => node.tagName === 'polygon');
    expect(polygon?.attrs['points']).toContain('104,628');
    const first = JSON.stringify(all(x.svg).map((node) => node.attrs));
    surface?.paint({ ...frame, elapsedMs: 1400 }, size);
    expect(JSON.stringify(all(x.svg).map((node) => node.attrs))).not.toBe(first);
    expect(all(x.svg).some((node) => node.tagName === 'text' || node.tagName === 'image')).toBe(false);
    expect(x.canvas.style.display).toBe('none');
    expect(x.svg.style.display).not.toBe('none');
    surface?.dispose();
  });

  it('switches immediately to the Pro version on construction, draw and context loss', () => {
    for (const reason of ['construction', 'draw', 'context'] as const) {
      const x = fixture();
      if (reason === 'construction')
        x.factory.mockImplementation(() => {
          throw new Error('no GPU');
        });
      if (reason === 'draw') vi.mocked(x.backend.draw).mockReturnValue(false);
      const surface = createMaxOrnamentSurface(x.options, x.factory);
      if (reason === 'context')
        x.listeners.get('webglcontextlost')?.({ preventDefault: vi.fn() } as unknown as Event);
      expect(surface?.paint(frame, size)).toBe('pro');
      expect(x.factory).toHaveBeenCalledTimes(1);
      expect(x.canvas.style.display).toBe('none');
      expect(all(x.svg).some((node) => node.tagName === 'polygon')).toBe(true);
      surface?.dispose();
      if (reason !== 'construction') expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    }
  });

  it('overlaps a takeover without an out-then-in gap and cuts it immediately in Reduced', () => {
    const previous = { ...spec, id: 'lt29-earlier', seed: 2971 };
    const x = fixture({ previous, gpu: false });
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    surface?.paint({ ...frame, phase: 'takeover', elapsedMs: 450 }, size);
    const versions = x.svg.children[0]?.children ?? [];
    expect(versions).toHaveLength(2);
    const opacity = versions.map((node) => Number(node.attrs['opacity']));
    expect(opacity.every((alpha) => alpha > 0)).toBe(true);
    expect(opacity.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    surface?.paint({ ...frame, phase: 'takeover', elapsedMs: 0, movement: 'reduced' }, size);
    expect(versions.map((node) => Number(node.attrs['opacity']))).toEqual([0, 1]);
    const reduced = JSON.stringify(all(x.svg).map((node) => node.attrs));
    surface?.paint({ ...frame, phase: 'hold', elapsedMs: 19000, movement: 'reduced' }, size);
    expect(JSON.stringify(all(x.svg).map((node) => node.attrs))).toBe(reduced);
    surface?.dispose();
  });

  it('enforces Standard still/fade-only and Pro animation with zero GPU factories', () => {
    for (const tier of ['standard', 'pro'] as const) {
      const x = fixture({ tier });
      const surface = createMaxOrnamentSurface(x.options, x.factory);
      expect(surface?.paint(frame, size)).toBe(tier);
      const first = JSON.stringify(all(x.svg).map((node) => node.attrs));
      surface?.paint({ ...frame, elapsedMs: 2111 }, size);
      expect(JSON.stringify(all(x.svg).map((node) => node.attrs)) === first).toBe(tier === 'standard');
      if (tier === 'standard') {
        surface?.paint({ ...frame, phase: 'in', elapsedMs: 125, lengthMs: 5000 }, size);
        const version = x.svg.children[0]?.children[0];
        expect(Number(version?.attrs['opacity'])).toBeCloseTo(0.5, 12);
      }
      expect(x.factory).not.toHaveBeenCalled();
      surface?.dispose();
    }
  });

  it('stops the Max and CPU fallback when a different effect takes the single preview lease', () => {
    const x = fixture({ scope: 'preview' });
    const surface = createMaxOrnamentSurface(x.options, x.factory);
    expect(surface).not.toBeNull();
    const next = createOutputEffectSession(x.options, () => ({ draw: () => true, dispose: () => undefined }));
    expect(surface?.paint(frame, size)).toBe('stopped');
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.svg.children).toHaveLength(0);
    next?.dispose();
    surface?.dispose();
  });
});
