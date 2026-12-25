import { describe, expect, it, vi } from 'vitest';
import { TRANSITION_REWORKS } from '../../../../../shared/slides/transition-reworks';
import { transitionReworkFrame } from './transition-reworks';
import { createTransitionReworkSurface, type ReworkSurfaceOptions } from './transition-rework-surface';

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
  const svg = new Svg();
  const options: ReworkSurfaceOptions = {
    svg: svg as unknown as SVGSVGElement,
    kind: 'dip-white',
    scope: 'output',
    active: true,
    visible: true,
    accent: '#c2a26c',
    idPrefix: 'owned-r2',
    onFailure: vi.fn(),
    ...extra,
  };
  return { svg, options };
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
    const surface = createTransitionReworkSurface(x.options);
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
    surface.dispose();
  });
  it('reports an invalid target once and draws nothing after it', () => {
    const x = fixture();
    const surface = createTransitionReworkSurface(x.options);
    expect(surface).not.toBeNull();
    if (!surface) return;
    expect(surface.paint(paint('dip-white', 0.3), 0.3, { width: NaN, height: 720 })).toBe(false);
    expect(surface.paint(paint('dip-white', 0.3), 0.3, size)).toBe(false);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    surface.dispose();
    expect(x.svg.children).toHaveLength(0);
  });
  it.each([{ scope: 'operator' as const }, { active: false }, { visible: false }])(
    'constructs nothing for ineligible %j',
    (extra) => {
      const x = fixture(extra);
      expect(createTransitionReworkSurface(x.options)).toBeNull();
      expect(x.svg.children).toHaveLength(0);
    },
  );
  it.each(TRANSITION_REWORKS)(
    'paints the approved %kind architecture as abstract SVG with no text/images',
    ({ kind }) => {
      const x = fixture({ kind });
      const surface = createTransitionReworkSurface(x.options);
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
      surface.dispose();
      expect(x.svg.children).toHaveLength(0);
      expect(surface.paint(frame, 0.3, size)).toBe(false);
    },
  );
  it('cuts a padded hole around actual native reading bounds and keeps paint seekable', () => {
    const x = fixture({ kind: 'lamp-bloom' });
    const surface = createTransitionReworkSurface(x.options);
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
});
