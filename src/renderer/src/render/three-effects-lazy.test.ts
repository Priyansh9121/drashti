import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutputEffectBackend } from './output-effect-session';
import type { ThreeBackends } from './three-effects';
import { bindTransitionShader, type ShaderBindingOptions } from './transition-shader-binding';
import { createTransitionReworkSurface, type ReworkSurfaceOptions } from './transition-rework-surface';
import { bindTransitionRework, type ReworkBindingOptions } from './transition-rework-binding';
import type { ReworkSurface } from './transition-rework-surface';
import { transitionReworkFrame } from './transition-reworks';
import type { ReworkGPUFrame } from './transition-rework-types';
import { createMaxVolumeHost29 } from './max-template-volume-29';
import type { MaxOrnamentGPUFrame } from './max-ornament-surface';
import type { MaxOrnamentSpec, OrnamentFrame } from '../../../shared/max-ornament';

// The loader as a page sees it, under the test's hand: not loaded until `arrive` (or `refuse`).
interface Loader {
  now: unknown;
  asked: number;
  promise: Promise<unknown> | null;
  arrive: (backends: unknown) => void;
  refuse: () => void;
}
const loader = vi.hoisted((): Loader => ({
  now: null,
  asked: 0,
  promise: null,
  arrive: () => undefined,
  refuse: () => undefined,
}));
vi.mock('./three-effects', () => ({
  threeBackendsNow: () => loader.now,
  loadThreeBackends: () => {
    loader.asked++;
    loader.promise ??= new Promise((resolve, reject) => {
      loader.arrive = (backends) => {
        loader.now = backends;
        resolve(backends);
      };
      loader.refuse = () => reject(new Error('no chunk'));
    });
    return loader.promise;
  },
}));
// The Big moments' own piece, the same way.
const moments = vi.hoisted(
  (): { now: unknown; asked: number; arrive: (piece: unknown) => void; refuse: () => void } => ({
    now: null,
    asked: 0,
    arrive: () => undefined,
    refuse: () => undefined,
  }),
);
vi.mock('./big-moments-load', () => ({
  bigMoments: {
    now: () => moments.now,
    load: () => {
      moments.asked++;
      return new Promise((resolve, reject) => {
        moments.arrive = (piece) => {
          moments.now = piece;
          resolve(piece);
        };
        moments.refuse = () => reject(new Error('no network'));
      });
    },
  },
}));
const settled = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
const size = { width: 1280, height: 720 };

function backends() {
  const shader: OutputEffectBackend = { draw: vi.fn(() => true), dispose: vi.fn() };
  const rework: OutputEffectBackend<ReworkGPUFrame> = { draw: vi.fn(() => true), dispose: vi.fn() };
  const volume: OutputEffectBackend<MaxOrnamentGPUFrame> = { draw: vi.fn(() => true), dispose: vi.fn() };
  const made = {
    createOutputEffectBackend: vi.fn(() => shader),
    createTransitionReworkBackend: vi.fn(() => rework),
    createMaxOrnamentBackend: vi.fn(() => volume),
  };
  return { made: made as unknown as ThreeBackends & typeof made, shader, rework, volume };
}

beforeEach(() => {
  loader.now = null;
  loader.asked = 0;
  loader.promise = null;
  moments.now = null;
  moments.asked = 0;
});

function shaderFixture(extra: Partial<ShaderBindingOptions> = {}) {
  const doc = {
    hidden: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    fonts: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  } as unknown as Document;
  const canvas = {
    style: { display: 'none' },
    ownerDocument: doc,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLCanvasElement;
  const root = () => ({ style: { opacity: '1' }, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
  const host = {
    ownerDocument: doc,
    getBoundingClientRect: () => size,
    querySelector: () => null,
    querySelectorAll: () => [],
  } as unknown as HTMLDivElement;
  const incoming = [root()],
    outgoing = [root()];
  const capture = vi.fn(() => Promise.resolve({} as HTMLCanvasElement));
  const options: ShaderBindingOptions = {
    canvas,
    host,
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    kind: 'gl-ripple',
    shader: 'ripple',
    size,
    incoming: () => incoming,
    outgoing: () => outgoing,
    onFailure: vi.fn(),
    ...extra,
  };
  return { options, capture, canvas };
}

describe('a WebGL transition with three.js not loaded yet (sc-pstart)', () => {
  it('asks for it once bound, is pending until it arrives, then draws the last frame it was given', async () => {
    const x = shaderFixture();
    const binding = bindTransitionShader(x.options, x.capture);
    expect(loader.asked).toBe(1);
    expect(binding?.paint(0.3, 0.5, size)).toBe('pending');
    await settled();
    expect(binding?.paint(0.32, 0.52, size)).toBe('pending');
    const b = backends();
    loader.arrive(b.made);
    await settled();
    expect(b.made.createOutputEffectBackend).toHaveBeenCalledExactlyOnceWith(x.canvas);
    expect(vi.mocked(b.shader.draw).mock.calls[0]?.[1].progress).toBe(0.52);
    expect(binding?.paint(0.34, 0.54, size)).toBe('painted');
    expect(x.options.onFailure).not.toHaveBeenCalled();
    binding?.dispose();
  });

  it('falls back as on a failed backend when it cannot load', async () => {
    const x = shaderFixture();
    const binding = bindTransitionShader(x.options, x.capture);
    binding?.paint(0.3, 0.5, size);
    loader.refuse();
    await settled();
    expect(x.options.onFailure).toHaveBeenCalledOnce();
    expect(binding?.paint(0.35, 0.6, size)).toBe('fallback');
  });

  it('never asks for it where no GPU effect may draw, nor when given a backend', () => {
    for (const extra of [{ gpu: false }, { scope: 'operator' as const }, { visible: false }]) {
      const x = shaderFixture(extra);
      expect(bindTransitionShader(x.options, x.capture)).toBeNull();
    }
    const x = shaderFixture();
    bindTransitionShader(x.options, x.capture, () => backends().shader)?.dispose();
    expect(loader.asked).toBe(0);
  });
});

describe('a Big moment with its drawing not loaded yet', () => {
  const whirlwind = () =>
    shaderFixture({ kind: 'whirlwind', shader: 'whirlwind', onCaptureFailure: vi.fn<() => void>() });

  it('asks for its own piece alone, is pending until it arrives, then draws the last frame it was given', async () => {
    const x = whirlwind();
    const binding = bindTransitionShader(x.options, x.capture);
    expect([moments.asked, loader.asked]).toEqual([1, 0]);
    expect(binding?.paint(0.05, 0.05, size)).toBe('pending');
    await settled();
    expect(binding?.paint(0.06, 0.06, size)).toBe('pending');
    const { shader } = backends();
    const make = vi.fn(() => shader);
    moments.arrive({ BIG_MOMENT_BACKENDS: { whirlwind: make } });
    await settled();
    expect(make).toHaveBeenCalledExactlyOnceWith(x.canvas);
    expect(vi.mocked(shader.draw).mock.calls[0]?.[1].progress).toBe(0.06);
    expect(binding?.paint(0.07, 0.07, size)).toBe('painted');
    binding?.dispose();
  });

  it('come once the slide is fading in: it fades to its end, never back to the old slide', async () => {
    const x = whirlwind();
    const binding = bindTransitionShader(x.options, x.capture);
    expect(binding?.paint(0.4, 0.4, size)).toBe('pending');
    await settled();
    const make = vi.fn(() => backends().shader);
    moments.arrive({ BIG_MOMENT_BACKENDS: { whirlwind: make } });
    await settled();
    expect(binding?.paint(0.5, 0.5, size)).toBe('pending');
    expect(binding?.paint(1, 1, size)).toBe('settled');
    expect(make).not.toHaveBeenCalled();
    binding?.dispose();
  });

  it('refused by the network: this slide fades, nothing is given up, and the next asks again', async () => {
    const x = whirlwind();
    const binding = bindTransitionShader(x.options, x.capture);
    binding?.paint(0.05, 0.05, size);
    moments.refuse();
    await settled();
    expect(binding?.paint(0.1, 0.1, size)).toBe('pending');
    expect(binding?.paint(1, 1, size)).toBe('settled');
    expect(x.options.onCaptureFailure).not.toHaveBeenCalled();
    expect(x.options.onFailure).not.toHaveBeenCalled();
    binding?.dispose();
    bindTransitionShader(x.options, x.capture)?.dispose();
    expect(moments.asked).toBe(2);
  });
});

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
function reworkFixture(extra: Partial<ReworkSurfaceOptions> = {}) {
  const svg = new Svg();
  const canvas = {
    ownerDocument: svg.ownerDocument,
    style: { display: '', mask: '' },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLCanvasElement;
  const options: ReworkSurfaceOptions = {
    canvas,
    svg: svg as unknown as SVGSVGElement,
    kind: 'barn-doors-v',
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    palette: { accent: '#c2a26c', ground: '#1e2530' },
    idPrefix: 'lazy',
    onFailure: vi.fn(),
    ...extra,
  };
  return { canvas, options };
}
const rework = (kind: ReworkSurfaceOptions['kind'], p: number) => {
  const frame = transitionReworkFrame(kind, p, size)?.rework;
  if (!frame) throw new Error('Missing test pose');
  return frame;
};

describe('a rework scene with three.js not loaded yet (sc-pstart)', () => {
  it('is pending, drawing no scene, until it arrives; then draws with it', async () => {
    const x = reworkFixture();
    const surface = createTransitionReworkSurface(x.options);
    expect(loader.asked).toBe(1);
    expect(surface?.paint(rework('barn-doors-v', 0.3), 0.3, size)).toBe('pending');
    expect(x.canvas.style.display).toBe('none');
    const b = backends();
    loader.arrive(b.made);
    await settled();
    expect(b.made.createTransitionReworkBackend).toHaveBeenCalledExactlyOnceWith(
      x.canvas,
      'depth-shutters',
      x.options.palette,
    );
    expect(surface?.paint(rework('barn-doors-v', 0.4), 0.4, size)).toBe(true);
    expect(x.canvas.style.display).toBe('');
    expect(x.options.onFailure).not.toHaveBeenCalled();
    surface?.dispose();
  });

  it('draws the last frame it was asked for as it arrives, as a WebGL transition does: a held clock asks for no other', async () => {
    const x = reworkFixture();
    const surface = createTransitionReworkSurface(x.options);
    expect(surface?.paint(rework('barn-doors-v', 0.3), 0.3, size)).toBe('pending');
    expect(surface?.paint(rework('barn-doors-v', 0.35), 0.35, size)).toBe('pending');
    const b = backends();
    loader.arrive(b.made);
    await settled();
    expect(vi.mocked(b.rework.draw)).toHaveBeenCalledOnce();
    expect(vi.mocked(b.rework.draw).mock.calls[0]?.[1].progress).toBe(0.35);
    expect(x.canvas.style.display).toBe('');
    expect(x.canvas.style.mask).toContain('-canvas');
    expect(x.options.onFailure).not.toHaveBeenCalled();
    surface?.dispose();
  });

  it('draws nothing as it arrives when it was never asked for a frame, or was let go before', async () => {
    const never = reworkFixture();
    const idle = createTransitionReworkSurface(never.options);
    const gone = reworkFixture();
    const released = createTransitionReworkSurface(gone.options);
    expect(released?.paint(rework('barn-doors-v', 0.3), 0.3, size)).toBe('pending');
    released?.dispose();
    const b = backends();
    loader.arrive(b.made);
    await settled();
    expect(vi.mocked(b.rework.draw)).not.toHaveBeenCalled();
    expect(never.canvas.style.display).toBe('none');
    expect(gone.canvas.style.display).toBe('none');
    idle?.dispose();
  });

  it('fails as before without a chip, and when it cannot load', async () => {
    const without = reworkFixture({ gpu: false });
    createTransitionReworkSurface(without.options);
    expect(without.options.onFailure).toHaveBeenCalledOnce();
    expect(loader.asked).toBe(0);
    const x = reworkFixture();
    const surface = createTransitionReworkSurface(x.options);
    loader.refuse();
    await settled();
    expect(x.options.onFailure).toHaveBeenCalledOnce();
    expect(surface?.paint(rework('barn-doors-v', 0.3), 0.3, size)).toBe(false);
  });

  it('never asks for it for a rework drawn without a scene, nor when given a backend', () => {
    const svgOnly = reworkFixture({ kind: 'dip-white' });
    const surface = createTransitionReworkSurface(svgOnly.options);
    expect(surface?.paint(rework('dip-white', 0.3), 0.3, size)).toBe(true);
    const given = reworkFixture();
    createTransitionReworkSurface(given.options, () => backends().rework)?.dispose();
    expect(loader.asked).toBe(0);
  });

  it('the binding reads a pending surface as not yet drawing: neither painted nor a fallback', () => {
    const doc = {
      hidden: false,
      body: { classList: { contains: (name: string) => name === 'output' } },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      fonts: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
      createRange: () => ({ selectNodeContents: vi.fn(), getClientRects: () => [], detach: vi.fn() }),
      createTreeWalker: () => ({ nextNode: () => null }),
    };
    const host = {
      ownerDocument: doc,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
    } as unknown as HTMLDivElement;
    const surface: ReworkSurface = { paint: vi.fn(() => 'pending' as const), dispose: vi.fn() };
    const options: ReworkBindingOptions = {
      host,
      words: () => [],
      size,
      canvas: {} as HTMLCanvasElement,
      svg: {} as SVGSVGElement,
      kind: 'barn-doors-v',
      scope: 'output',
      active: true,
      visible: true,
      gpu: true,
      idPrefix: 'lazy',
      palette: { accent: '#c2a26c', ground: '#1e2530' },
      onFailure: vi.fn(),
    };
    const binding = bindTransitionRework(options, () => surface);
    expect(binding?.paint(rework('barn-doors-v', 0.3), 0.3, size)).toBe('inactive');
    expect(options.onFailure).not.toHaveBeenCalled();
    vi.mocked(surface.paint).mockReturnValue(true);
    expect(binding?.paint(rework('barn-doors-v', 0.4), 0.4, size)).toBe('painted');
    binding?.dispose();
  });
});

describe("a Max volume host's own backend (sc-pstart)", () => {
  const spec = {} as MaxOrnamentSpec;
  const frame = {} as OrnamentFrame;
  const canvas = () =>
    ({
      ownerDocument: {},
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as HTMLCanvasElement;

  it('is three.js once loaded', () => {
    const b = backends();
    loader.now = b.made;
    const at = canvas();
    const host = createMaxVolumeHost29({ canvas: at, spec, scope: 'output', visible: true, gpu: true });
    expect(b.made.createMaxOrnamentBackend).toHaveBeenCalledExactlyOnceWith(at, spec);
    expect(host.paint(frame, size)).toBe('max');
    host.dispose();
  });

  it('shows the Pro version, as on a failed construction, if asked before it has loaded', () => {
    const onPro = vi.fn();
    const host = createMaxVolumeHost29({
      canvas: canvas(),
      spec,
      scope: 'output',
      visible: true,
      gpu: true,
      onPro,
    });
    expect(host.paint(frame, size)).toBe('pro');
    expect(onPro).toHaveBeenCalledOnce();
  });
});

describe('Through the universes, with its worlds not made yet', () => {
  const held = () => {
    let come: (here: boolean) => void = () => undefined;
    const hold = vi.fn(() => new Promise<boolean>((resolve) => (come = resolve)));
    const { shader } = backends();
    const piece = {
      BIG_MOMENT_BACKENDS: { universes: () => shader },
      holdUniverses: hold,
      letGoUniverses: vi.fn(),
    };
    return { piece, shader, come: (here: boolean) => come(here) };
  };
  const bound = () => {
    const x = shaderFixture({ kind: 'universes', shader: 'universes' });
    return { ...x, binding: bindTransitionShader(x.options, x.capture) };
  };

  it('is pending until they are there, then draws, and lets them go at its end', async () => {
    const { binding } = bound();
    const { piece, shader, come } = held();
    moments.arrive(piece);
    await settled();
    expect(binding?.paint(0.05, 0.05, size, 2800)).toBe('pending');
    await settled();
    expect(shader.draw).not.toHaveBeenCalled();
    come(true);
    await settled();
    expect(vi.mocked(shader.draw).mock.lastCall?.[1]).toMatchObject({ progress: 0.05, durationMs: 2800 });
    expect(binding?.paint(0.2, 0.2, size, 2800)).toBe('painted');
    expect(piece.letGoUniverses).not.toHaveBeenCalled();
    binding?.dispose();
    expect(piece.letGoUniverses).toHaveBeenCalledOnce();
  });

  it('there once the slide is fading in: it fades to its end; but a clock that stands (the warm-up’s) is not late', async () => {
    for (const [after, result] of [
      [0.31, 'pending'],
      [0.3, 'painted'],
    ] as const) {
      const { binding } = bound();
      const { piece, come } = held();
      binding?.paint(0.3, 0.3, size);
      moments.arrive(piece);
      await settled();
      binding?.paint(after, after, size);
      come(true);
      await settled();
      expect(binding?.paint(after, after, size)).toBe(result);
      binding?.dispose();
    }
  });

  it('refused by the chip: a Fade, and its page is told', async () => {
    const { binding, options } = bound();
    const { piece, come } = held();
    moments.arrive(piece);
    binding?.paint(0.05, 0.05, size);
    await settled();
    come(false);
    await settled();
    expect(options.onFailure).toHaveBeenCalledOnce();
    expect(binding?.paint(0.1, 0.1, size)).toBe('fallback');
    binding?.dispose();
    expect(piece.letGoUniverses).toHaveBeenCalledOnce();
  });

  it('over before its code came: none are asked for', async () => {
    const { binding } = bound();
    binding?.dispose();
    const { piece } = held();
    moments.arrive(piece);
    await settled();
    expect(piece.holdUniverses).not.toHaveBeenCalled();
    expect(piece.letGoUniverses).not.toHaveBeenCalled();
  });
});
