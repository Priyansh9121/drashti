import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { OutputEffectBackend, OutputEffectFrame } from './big-moments/output-effect-session';
import {
  bindTransitionShader,
  paintBoundTransitionShader,
  type ShaderBindingOptions,
} from './transition-shader-binding';
import { BIG_MOMENTS_30 } from '../../../../shared/wallpapers/big-moments';
import { HALL_MOVES } from '../../../../shared/slides/hall-moves';
import { PHASE2_TRANSITIONS } from '../../../../shared/decks/phase2-transition-registry';
import { catalogueFrame, paintCatalogueLayers } from './catalogue-paint';
import {
  nativePartAddress,
  nativeTextureImageAllowed,
  nativeTextureResourceAllowed,
} from '../lower-third/max/native-part-texture';
import captureSource from '../lower-third/max/native-part-texture.ts?raw';

const size = { width: 1280, height: 720 };
function fixture(extra: Partial<ShaderBindingOptions> = {}) {
  const events = new Map<string, EventListener>();
  const doc = {
    hidden: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    fonts: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  } as unknown as Document;
  const canvas = {
    style: { display: 'none' },
    ownerDocument: doc,
    addEventListener: (name: string, callback: EventListener) => events.set(name, callback),
    removeEventListener: (name: string) => events.delete(name),
  } as unknown as HTMLCanvasElement;
  const root = () => ({ style: { opacity: '1' }, querySelectorAll: () => [] }) as unknown as HTMLDivElement;
  const host = {
    ownerDocument: doc,
    getBoundingClientRect: () => ({ ...size }) as DOMRect,
    querySelector: () => null,
    querySelectorAll: () => [],
  } as unknown as HTMLDivElement;
  const incoming = [root(), root()],
    outgoing = [root(), root()];
  const backend: OutputEffectBackend = { draw: vi.fn(() => true), dispose: vi.fn() };
  const factory = vi.fn(() => backend);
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
  return { options, incoming, outgoing, factory, backend, capture, events, canvas, doc };
}
const decoded = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
/** Another canvas in the same page: what the caller mounts when a binding has given its own context back. */
const freshCanvas = (doc: Document) =>
  ({
    style: { display: 'none' },
    ownerDocument: doc,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as HTMLCanvasElement;
/** One backend per canvas, whose release loses that canvas's context for good, as output-effect-three's does. */
function releasingFactory() {
  const lost = new Set<HTMLCanvasElement>();
  const made: { draw: Mock<() => boolean>; dispose: Mock<() => void> }[] = [];
  const factory = vi.fn((canvas: HTMLCanvasElement): OutputEffectBackend => {
    const backend = {
      draw: vi.fn(() => !lost.has(canvas)),
      dispose: vi.fn(() => {
        lost.add(canvas);
      }),
    };
    made.push(backend);
    return backend;
  });
  return { factory, made };
}

describe('production native-part shader binding', () => {
  it.each(PHASE2_TRANSITIONS.filter((item) => 'shader' in item))(
    'draws $kind from its two native sources and supplied shader clock',
    async (item) => {
      if (!('shader' in item)) throw new Error('Shader row required');
      const x = fixture({ kind: item.kind, shader: item.shader });
      const binding = bindTransitionShader(x.options, x.capture, x.factory);
      expect(binding?.paint(0.3, 0.5, size)).toBe('pending');
      expect(x.factory).not.toHaveBeenCalled();
      expect(x.incoming.every((root) => root.style.opacity === '1')).toBe(true);
      await decoded();
      expect(x.capture).toHaveBeenCalledTimes(2);
      expect(x.backend.draw).toHaveBeenCalledWith(
        item.shader,
        expect.objectContaining({
          progress: 0.5,
          size,
        }),
      );
      expect(x.canvas.style.display).toBe('');
      expect([...x.incoming, ...x.outgoing].every((root) => root.style.opacity === '0')).toBe(true);
      expect(binding?.paint(0.3, 0.5, size)).toBe('painted');
      expect(x.capture).toHaveBeenCalledTimes(2);
      expect(binding?.paint(0.6, 1, size)).toBe('settled');
      expect(x.incoming.every((root) => root.style.opacity === '1')).toBe(true);
      expect(x.outgoing.every((root) => root.style.opacity === '0')).toBe(true);
      expect(x.backend.dispose).toHaveBeenCalledTimes(1);
      binding?.dispose();
    },
  );
  it.each([{ scope: 'operator' as const }, { gpu: false }, { visible: false }, { active: false }])(
    'allocates no capture/GPU for %j',
    (extra) => {
      const x = fixture(extra);
      expect(bindTransitionShader(x.options, x.capture, x.factory)).toBeNull();
      expect(x.capture).not.toHaveBeenCalled();
      expect(x.factory).not.toHaveBeenCalled();
    },
  );
  it('keeps native Fade and reports one failure on an unreadable/tainted native source', async () => {
    const x = fixture();
    x.capture.mockRejectedValue(new Error('Native image tainted'));
    const binding = bindTransitionShader(x.options, x.capture, x.factory);
    binding?.paint(0.3, 0.5, size);
    await decoded();
    expect(binding?.paint(0.3, 0.5, size)).toBe('fallback');
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(x.factory).not.toHaveBeenCalled();
    expect(x.canvas.style.display).toBe('none');
    expect(Number(x.incoming[0]?.style.opacity)).toBeCloseTo(0.216, 12);
    binding?.dispose();
  });
  it('restores native words immediately after actual context loss and never spins up a replacement', async () => {
    const x = fixture(),
      binding = bindTransitionShader(x.options, x.capture, x.factory);
    binding?.paint(0.3, 0.5, size);
    await decoded();
    const preventDefault = vi.fn();
    x.events.get('webglcontextlost')?.({ preventDefault } as unknown as Event);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(x.options.onFailure).toHaveBeenCalledOnce();
    expect(binding?.paint(0.35, 0.6, size)).toBe('fallback');
    expect(x.factory).toHaveBeenCalledOnce();
    expect(x.canvas.style.display).toBe('none');
    expect(Number(x.incoming[0]?.style.opacity)).toBeGreaterThan(0);
    binding?.dispose();
  });
  it('gives its canvas the drawing size before what draws, and its graphics context, is made', async () => {
    const x = fixture();
    const sizes: number[][] = [];
    const binding = bindTransitionShader(x.options, x.capture, (canvas) => {
      sizes.push([canvas.width, canvas.height]);
      return x.backend;
    });
    binding?.paint(0.3, 0.5, size);
    await decoded();
    binding?.paint(0.35, 0.6, size);
    expect(sizes).toEqual([[1280, 720]]);
    binding?.dispose();
  });
  it('drops an interrupted asynchronous capture before it can hide words or create a backend', async () => {
    const x = fixture();
    let resolve: (canvas: HTMLCanvasElement) => void = () => undefined;
    x.capture.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const binding = bindTransitionShader(x.options, x.capture, x.factory);
    binding?.paint(0.3, 0.5, size);
    binding?.dispose();
    resolve({} as HTMLCanvasElement);
    await decoded();
    expect(x.factory).not.toHaveBeenCalled();
    expect(x.canvas.style.display).toBe('none');
    expect(paintBoundTransitionShader(x.options.host, 0.3, 0.5, size)).toBe('inactive');
  });
  it('feeds the mounted binding from catalogue paint while leaving picture motion untouched', async () => {
    const x = fixture(),
      binding = bindTransitionShader(x.options, x.capture, x.factory);
    const input = x.incoming[0],
      old = x.outgoing[0];
    if (!input || !old) throw new Error('Both native word roots are required');
    const layers = {
      in: x.incoming[1] ?? null,
      out: x.outgoing[1] ?? null,
      wordsIn: input,
      wordsOut: old,
      effects: x.options.host,
    };
    paintCatalogueLayers(layers, 'gl-ripple', 0.3, size);
    await decoded();
    expect(x.backend.draw).toHaveBeenCalledWith('ripple', expect.objectContaining({ progress: 0.5 }));
    const picture = catalogueFrame('gl-ripple', 0.3, size).pictures;
    expect(picture.in + picture.out).toBe(1);
    expect(picture.in).toBeLessThan(1);
    binding?.dispose();
  });
  it('keeps every default and saved long shader word clock readable by600ms', () => {
    for (const item of PHASE2_TRANSITIONS.filter((item) => 'shader' in item))
      for (const durationMs of [item.durationMs, 1201, 1500]) {
        const frame = catalogueFrame(item.kind, 600 / durationMs, size, durationMs);
        expect(frame.gpuProgress, `${item.kind}/${durationMs}`).toBe(1);
        expect(frame.pictures.in).toBeLessThan(1);
      }
  });
  it('keeps native shaping and existing local assets without a hand-drawn text or privilege bridge', () => {
    expect(captureSource).toContain('foreignObject');
    expect(captureSource).toContain('XMLSerializer');
    expect(captureSource).not.toMatch(
      /\.(?:fillText|strokeText)\(|capturePage|ipcRenderer|requestAnimationFrame|setInterval/u,
    );
    expect(nativeTextureResourceAllowed('data:image/png;base64,AA==', 'file:///app/output.html')).toBe(true);
    expect(nativeTextureResourceAllowed('./font.woff2', 'file:///app/output.html')).toBe(true);
    expect(nativeTextureResourceAllowed('javascript:alert(1)', 'file:///app/output.html')).toBe(false);
    expect(nativeTextureResourceAllowed('https://remote.invalid/image.png', 'file:///app/output.html')).toBe(
      false,
    );
    expect(nativeTextureResourceAllowed('data:text/html,x', 'file:///app/output.html')).toBe(false);
  });
  it('writes a slide’s copy as the same address to the letter, its pictures’ letters never serialized or escaped', () => {
    const letters = 'data:image/png;base64,iVBORw0KGgo+/A==';
    const copy = (src: string) =>
      `<img title="&amp; &lt; &quot; ' # % %41 ]]&gt;" src="${src}"/>\n<p style="background:url(&quot;${src}&quot;)">જય સ્વામિનારાયણ 50 % #1</p>`;
    const address = nativePartAddress(copy('data:,\uFFFF0\uFFFF'), [letters]);
    expect(address).toMatch(/^data:image\/svg\+xml;charset=utf-8,/u);
    expect(address.split(letters)).toHaveLength(3);
    expect(decodeURIComponent(address.slice(address.indexOf(',') + 1))).toBe(copy(letters));
    // Nothing an address cannot carry as it is: no space, line end, quote, # or lone %.
    expect(address).not.toMatch(/[\s"<>#\u0080-\uFFFF]|%(?![\dA-F]{2})/u);
  });
  it('aborts a still-pending native capture at the readable deadline before it can allocate GPU later', async () => {
    const x = fixture();
    const signals: AbortSignal[] = [];
    const capture = vi.fn((_roots: readonly HTMLElement[], _size: typeof size, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<HTMLCanvasElement>(() => undefined);
    });
    const binding = bindTransitionShader(x.options, capture, x.factory);
    binding?.paint(0.3, 0.5, size);
    expect(binding?.paint(0.6, 1, size)).toBe('settled');
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(x.factory).not.toHaveBeenCalled();
    binding?.dispose();
    await decoded();
  });
  it('cancels an obsolete size even if its capture has not yet decoded', () => {
    const x = fixture();
    const signals: AbortSignal[] = [];
    const capture = vi.fn((_roots: readonly HTMLElement[], _size: typeof size, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<HTMLCanvasElement>(() => undefined);
    });
    const binding = bindTransitionShader(x.options, capture, x.factory);
    binding?.paint(0.2, 0.3, size);
    binding?.paint(0.25, 0.4, { width: 1024, height: 645 });
    expect(capture).toHaveBeenCalledTimes(4);
    expect(signals.slice(0, 2).every((signal) => signal.aborted)).toBe(true);
    binding?.dispose();
  });
  it('classifies native capture failure separately so one unsupported part cannot disable healthy GPU scenes', async () => {
    const onCaptureFailure = vi.fn(),
      x = fixture({ onCaptureFailure });
    x.capture.mockRejectedValue(new Error('Unsupported native part'));
    const binding = bindTransitionShader(x.options, x.capture, x.factory);
    binding?.paint(0.3, 0.5, size);
    await decoded();
    expect(onCaptureFailure).toHaveBeenCalledOnce();
    expect(x.options.onFailure).not.toHaveBeenCalled();
    binding?.dispose();
  });
  it('asks for a fresh canvas when sought back after its words settled, and draws there: never a GPU failure', async () => {
    const x = fixture(),
      { factory, made } = releasingFactory(),
      onCanvasSpent = vi.fn();
    const first = bindTransitionShader({ ...x.options, onCanvasSpent }, x.capture, factory);
    first?.paint(0.3, 0.5, size);
    await decoded();
    expect(first?.paint(0.35, 0.55, size)).toBe('painted');
    expect(first?.paint(0.6, 1, size)).toBe('settled');
    expect(made[0]?.dispose).toHaveBeenCalledOnce();
    // Sought back: its words are not settled again. The released context is never drawn on, nor made again.
    expect(first?.paint(0.1, 0.2, size)).toBe('pending');
    expect(first?.paint(0.12, 0.22, size)).toBe('pending');
    await decoded();
    expect(onCanvasSpent).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledOnce();
    expect(made[0]?.draw).toHaveBeenCalledTimes(2);
    expect(x.options.onFailure).not.toHaveBeenCalled();
    expect(x.canvas.style.display).toBe('none');
    // The caller mounts a fresh canvas and binds again: the shader draws there.
    first?.dispose();
    const canvas = freshCanvas(x.doc);
    const second = bindTransitionShader({ ...x.options, canvas, onCanvasSpent }, x.capture, factory);
    expect(second?.paint(0.1, 0.2, size)).toBe('pending');
    await decoded();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(factory).toHaveBeenLastCalledWith(canvas);
    expect(made[1]?.draw).toHaveBeenLastCalledWith(
      'ripple',
      expect.objectContaining({ progress: 0.2, size }),
    );
    expect(paintBoundTransitionShader(x.options.host, 0.15, 0.3, size)).toBe('painted');
    expect(canvas.style.display).toBe('');
    expect([...x.incoming, ...x.outgoing].every((root) => root.style.opacity === '0')).toBe(true);
    expect(x.options.onFailure).not.toHaveBeenCalled();
    expect(onCanvasSpent).toHaveBeenCalledOnce();
    second?.dispose();
  });
  it('asks for a fresh canvas when its page is shown again mid-run after being hidden, and draws there', async () => {
    const x = fixture(),
      { factory, made } = releasingFactory(),
      onCanvasSpent = vi.fn(),
      page = x.doc as { hidden: boolean },
      listen = vi.spyOn(x.doc, 'addEventListener');
    const first = bindTransitionShader({ ...x.options, onCanvasSpent }, x.capture, factory);
    const visibility = listen.mock.calls.find(([name]) => name === 'visibilitychange')?.[1] as
      (() => void) | undefined;
    expect(visibility).toBeTypeOf('function');
    first?.paint(0.3, 0.5, size);
    await decoded();
    expect(first?.paint(0.35, 0.55, size)).toBe('painted');
    page.hidden = true;
    visibility?.();
    expect(made[0]?.dispose).toHaveBeenCalledOnce();
    expect(x.canvas.style.display).toBe('none');
    expect(first?.paint(0.4, 0.6, size)).toBe('inactive');
    page.hidden = false;
    visibility?.();
    expect(first?.paint(0.45, 0.65, size)).toBe('pending');
    await decoded();
    expect(onCanvasSpent).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledOnce();
    expect(x.options.onFailure).not.toHaveBeenCalled();
    first?.dispose();
    const canvas = freshCanvas(x.doc);
    const second = bindTransitionShader({ ...x.options, canvas, onCanvasSpent }, x.capture, factory);
    expect(second?.paint(0.45, 0.65, size)).toBe('pending');
    await decoded();
    expect(factory).toHaveBeenCalledTimes(2);
    expect(factory).toHaveBeenLastCalledWith(canvas);
    expect(made[1]?.draw).toHaveBeenLastCalledWith(
      'ripple',
      expect.objectContaining({ progress: 0.65, size }),
    );
    expect(second?.paint(0.5, 0.7, size)).toBe('painted');
    expect(canvas.style.display).toBe('');
    expect([...x.incoming, ...x.outgoing].every((root) => root.style.opacity === '0')).toBe(true);
    expect(x.options.onFailure).not.toHaveBeenCalled();
    expect(onCanvasSpent).toHaveBeenCalledOnce();
    second?.dispose();
  });
  it('keeps a real context loss or a failed creation a failure: never a fresh canvas, sought back or not', async () => {
    const x = fixture(),
      { factory } = releasingFactory(),
      onCanvasSpent = vi.fn();
    const binding = bindTransitionShader({ ...x.options, onCanvasSpent }, x.capture, factory);
    binding?.paint(0.3, 0.5, size);
    await decoded();
    x.events.get('webglcontextlost')?.({ preventDefault: vi.fn() } as unknown as Event);
    expect(x.options.onFailure).toHaveBeenCalledOnce();
    expect(binding?.paint(0.35, 0.55, size)).toBe('fallback');
    expect(binding?.paint(0.6, 1, size)).toBe('fallback');
    expect(binding?.paint(0.1, 0.2, size)).toBe('fallback');
    await decoded();
    expect(factory).toHaveBeenCalledOnce();
    expect(x.options.onFailure).toHaveBeenCalledOnce();
    binding?.dispose();
    const y = fixture(),
      broken = vi.fn((): OutputEffectBackend => {
        throw new Error('No context');
      });
    const other = bindTransitionShader({ ...y.options, onCanvasSpent }, y.capture, broken);
    other?.paint(0.3, 0.5, size);
    await decoded();
    expect(y.options.onFailure).toHaveBeenCalledOnce();
    expect(other?.paint(0.1, 0.2, size)).toBe('fallback');
    expect(onCanvasSpent).not.toHaveBeenCalled();
    other?.dispose();
  });
  it('does not turn native resource embedding into an arbitrary file or credential-bearing URL reader', () => {
    expect(nativeTextureResourceAllowed('file:///private/secret.txt', 'file:///app/output.html')).toBe(false);
    expect(
      nativeTextureResourceAllowed('file:///app/%2f..%2fprivate/secret.txt', 'file:///app/output.html'),
    ).toBe(false);
    expect(
      nativeTextureResourceAllowed(
        'https://name:password@local.invalid/font.woff2',
        'https://local.invalid/output.html',
      ),
    ).toBe(false);
  });
});

it.each([...BIG_MOMENTS_30, ...HALL_MOVES].map((item) => item.kind))(
  'lets %s own captured content for its full clock, restoring DOM at settlement',
  async (shader) => {
    const x = fixture({ kind: shader, shader });
    const binding = bindTransitionShader(x.options, x.capture, x.factory);
    expect(binding?.paint(0.3, 0.5, size)).toBe('pending');
    await decoded();
    expect(x.backend.draw).toHaveBeenLastCalledWith(shader, expect.objectContaining({ progress: 0.3 }));
    expect([...x.incoming, ...x.outgoing].every((root) => root.style.opacity === '0')).toBe(true);
    expect(binding?.paint(0.6, 1, size)).toBe('painted');
    expect(x.backend.dispose).not.toHaveBeenCalled();
    expect(binding?.paint(1, 1, size)).toBe('settled');
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.incoming.every((root) => root.style.opacity === '1')).toBe(true);
    expect(x.outgoing.every((root) => root.style.opacity === '0')).toBe(true);
    binding?.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
  },
);

describe('decoded library image capture', () => {
  it('admits only contained library image addresses without widening general resources', () => {
    for (const url of [
      'drashti-media://media/photo-id',
      'drashti-media://blur/photo-id?try=1',
      'drashti-media://sharp/photo-id/25',
      'drashti-media://display/photo-id/p1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1920x1080',
    ]) {
      expect(nativeTextureImageAllowed(url)).toBe(true);
      expect(nativeTextureResourceAllowed(url, 'file:///app/output.html')).toBe(false);
    }
    for (const url of [
      'file:///private/secret.txt',
      'https://remote.invalid/photo',
      'drashti-media://media/../private',
      'drashti-media://media/%2fprivate',
      'drashti-media://user:pass@media/photo-id',
      'drashti-media://media/photo-id?path=private',
      'drashti-media://opening-sound/photo-id',
      'drashti-media://display/photo-id/invalid',
      'drashti-media://sharp/photo-id/101',
      'drashti-media://media/photo-id/extra',
    ])
      expect(nativeTextureImageAllowed(url)).toBe(false);
  });
});

it('captures and draws native effects on the actual displayed pixel grid, retaining logical layout', async () => {
  const x = fixture({ kind: 'gold-dust', shader: 'gold-dust' });
  Object.defineProperty(x.doc, 'defaultView', { value: { devicePixelRatio: 2 } });
  x.options.host.getBoundingClientRect = () => ({ width: 451.5, height: 254 }) as DOMRect;
  const binding = bindTransitionShader(x.options, x.capture, x.factory);
  binding?.paint(0.5, 0.5, size);
  await decoded();
  expect(x.capture).toHaveBeenCalledWith(x.incoming, size, expect.any(AbortSignal), false, {
    width: 903,
    height: 508,
  });
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ size: { width: 903, height: 508 } }),
  );
  binding?.dispose();
});

it('retains only identical immutable native snapshots, with every backend lifecycle check still called', async () => {
  const x = fixture({ kind: 'gold-dust', shader: 'gold-dust' });
  let valid = true;
  x.backend.draw = vi.fn((_kind: string, frame: OutputEffectFrame) => {
    x.canvas.width = frame.size.width;
    x.canvas.height = frame.size.height;
    return valid;
  });
  const binding = bindTransitionShader(x.options, x.capture, x.factory);
  binding?.paint(0.3, 0.3, { ...size });
  await decoded();
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: false }),
  );
  binding?.paint(0.3, 0.3, { ...size });
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: true }),
  );
  binding?.paint(0.4, 0.4, { ...size });
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: false }),
  );
  x.canvas.width = 1;
  binding?.paint(0.4, 0.4, { ...size });
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: false }),
  );
  binding?.paint(0.4, 0.4, { ...size });
  x.events.get('contextrestored')?.(new Event('contextrestored'));
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: false }),
  );
  valid = false;
  expect(binding?.paint(0.4, 0.4, { ...size })).toBe('fallback');
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ reuseSnapshot: true }),
  );
  expect(x.options.onFailure).toHaveBeenCalledOnce();
  binding?.dispose();
});

it('does not retain legacy sources, and a new native pixel capture invalidates retained paint', async () => {
  const old = fixture();
  const legacy = bindTransitionShader(old.options, old.capture, old.factory);
  legacy?.paint(0.3, 0.3, size);
  await decoded();
  legacy?.paint(0.3, 0.3, size);
  expect(vi.mocked(old.backend.draw).mock.calls.every(([, frame]) => frame.reuseSnapshot === undefined)).toBe(
    true,
  );
  legacy?.dispose();
  const x = fixture({ kind: 'photo-tunnel', shader: 'photo-tunnel' });
  x.backend.draw = vi.fn((_kind: string, frame: OutputEffectFrame) => {
    x.canvas.width = frame.size.width;
    x.canvas.height = frame.size.height;
    return true;
  });
  const binding = bindTransitionShader(x.options, x.capture, x.factory);
  binding?.paint(0.3, 0.3, size);
  await decoded();
  binding?.paint(0.3, 0.3, size);
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'photo-tunnel',
    expect.objectContaining({ reuseSnapshot: true }),
  );
  x.options.host.getBoundingClientRect = () => ({ width: 640, height: 360 }) as DOMRect;
  binding?.paint(0.3, 0.3, size);
  await decoded();
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'photo-tunnel',
    expect.objectContaining({ reuseSnapshot: false, size: { width: 640, height: 360 } }),
  );
  binding?.dispose();
});

it('recaptures changed document font density even when a monitor change keeps the same physical buffer', async () => {
  const x = fixture({ kind: 'gold-dust', shader: 'gold-dust' });
  const view = { devicePixelRatio: 1 };
  Object.defineProperty(x.doc, 'defaultView', { value: view });
  let visible = size;
  x.options.host.getBoundingClientRect = () => ({ ...visible }) as DOMRect;
  const binding = bindTransitionShader(x.options, x.capture, x.factory);
  binding?.paint(0.3, 0.3, size);
  await decoded();
  expect(x.capture).toHaveBeenCalledTimes(2);
  view.devicePixelRatio = 2;
  visible = { width: 640, height: 360 };
  binding?.paint(0.3, 0.3, size);
  await decoded();
  expect(x.capture).toHaveBeenCalledTimes(4);
  expect(x.backend.draw).toHaveBeenLastCalledWith(
    'gold-dust',
    expect.objectContaining({ size, reuseSnapshot: false }),
  );
  binding?.dispose();
});

describe('the pictures taken of the slides are given back at once, not when the page is next tidied', () => {
  /** Captures that take a canvas of the slide's size, as the real one does, and all that they took. */
  const taking = () => {
    const taken: HTMLCanvasElement[] = [];
    const capture = vi.fn(() => {
      const canvas = { ...size } as HTMLCanvasElement;
      taken.push(canvas);
      return Promise.resolve(canvas);
    });
    const sizes = () => taken.map((canvas) => canvas.width * canvas.height);
    return { capture, sizes };
  };
  const whole = size.width * size.height;
  it.each(['universes', 'whirlwind', 'gold-dust', 'letter-portal', 'photo-tunnel', 'line-drawing'] as const)(
    '%s: whole while it runs, empty once it is over',
    async (kind) => {
      const x = fixture({ kind, shader: kind });
      const { capture, sizes } = taking();
      const binding = bindTransitionShader(x.options, capture, x.factory);
      binding?.paint(0.3, 0.3, size);
      await decoded();
      expect(binding?.paint(0.6, 0.6, size)).toBe('painted');
      expect(sizes()).toEqual([whole, whole]);
      expect(binding?.paint(1, 1, size)).toBe('settled');
      expect(sizes()).toEqual([0, 0]);
      binding?.dispose();
    },
  );
  it('a change cut short, a hall of another size and a screen that fails give theirs back too', async () => {
    const cut = fixture({ kind: 'gold-dust', shader: 'gold-dust' }),
      its = taking();
    const binding = bindTransitionShader(cut.options, its.capture, cut.factory);
    binding?.paint(0.3, 0.3, size);
    await decoded();
    cut.options.host.getBoundingClientRect = () => ({ width: 640, height: 360 }) as DOMRect;
    binding?.paint(0.4, 0.4, size);
    // The first two are gone; the next two are drawn from now on.
    expect(its.sizes().slice(0, 2)).toEqual([0, 0]);
    await decoded();
    expect(its.sizes().slice(2)).toEqual([whole, whole]);
    binding?.dispose();
    expect(its.sizes()).toEqual([0, 0, 0, 0]);

    const fails = fixture({ kind: 'gold-dust', shader: 'gold-dust' }),
      theirs = taking();
    fails.backend.draw = vi.fn(() => false);
    const second = bindTransitionShader(fails.options, theirs.capture, fails.factory);
    second?.paint(0.3, 0.3, size);
    await decoded();
    expect(second?.paint(0.4, 0.4, size)).toBe('fallback');
    expect(theirs.sizes()).toEqual([0, 0]);
    second?.dispose();
  });
  it('one that comes when nobody waits for it any more is given back as it comes', async () => {
    const x = fixture({ kind: 'gold-dust', shader: 'gold-dust' });
    const { capture, sizes } = taking();
    const binding = bindTransitionShader(x.options, capture, x.factory);
    binding?.paint(0.3, 0.3, size);
    binding?.dispose();
    await decoded();
    expect(sizes()).toEqual([0, 0]);
    expect(x.factory).not.toHaveBeenCalled();
  });
});

describe('a slide whose Timer ticks while a change runs', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** The digits change the page, once a second. */
  const ticking = () => {
    const ticks: MutationCallback[] = [];
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback: MutationCallback) {
          ticks.push(callback);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    return () => {
      for (const tick of ticks) tick([{ type: 'characterData' } as MutationRecord], {} as MutationObserver);
    };
  };
  it.each([...BIG_MOMENTS_30, ...HALL_MOVES].map((item) => item.kind))(
    '%s flies on with the two pictures it took',
    async (shader) => {
      const tick = ticking(),
        x = fixture({ kind: shader, shader });
      const binding = bindTransitionShader(x.options, x.capture, x.factory);
      binding?.paint(0, 0, size);
      await decoded();
      const taken = x.capture.mock.calls.length;
      for (const progress of [0.4, 0.6, 0.8]) {
        tick();
        expect(binding?.paint(progress, progress, size)).toBe('painted');
        expect(x.backend.draw).toHaveBeenLastCalledWith(shader, expect.objectContaining({ progress }));
      }
      expect(x.capture).toHaveBeenCalledTimes(taken);
      // The screen's own size is another matter.
      expect(binding?.paint(0.9, 0.9, { width: 960, height: 540 })).toBe('pending');
      binding?.dispose();
    },
  );
  it('and not again for a font that comes meanwhile, as on a screen just plugged in; the older shaders do', async () => {
    const after = async (extra: Partial<ShaderBindingOptions>) => {
      const x = fixture(extra);
      const binding = bindTransitionShader(x.options, x.capture, x.factory);
      binding?.paint(0.3, 0.3, size);
      await decoded();
      const [, come] = (x.doc.fonts.addEventListener as unknown as Mock).mock.calls.find(
        ([name]) => name === 'loadingdone',
      ) as [string, () => void];
      come();
      const result = binding?.paint(0.4, 0.4, size);
      binding?.dispose();
      return result;
    };
    expect(await after({ kind: 'whirlwind', shader: 'whirlwind' })).toBe('painted');
    expect(await after({ kind: 'gold-dust', shader: 'gold-dust' })).toBe('painted');
    expect(await after({})).toBe('pending');
  });
  it('takes them again while they are still being taken, and for the older shaders, as before', async () => {
    const tick = ticking(),
      x = fixture({ kind: 'whirlwind', shader: 'whirlwind' });
    const binding = bindTransitionShader(x.options, x.capture, x.factory);
    binding?.paint(0, 0, size);
    const taken = x.capture.mock.calls.length;
    tick();
    binding?.paint(0.01, 0.01, size);
    expect(x.capture).toHaveBeenCalledTimes(taken * 2);
    binding?.dispose();
    const old = fixture();
    const legacy = bindTransitionShader(old.options, old.capture, old.factory);
    legacy?.paint(0.3, 0.3, size);
    await decoded();
    tick();
    expect(legacy?.paint(0.4, 0.4, size)).toBe('pending');
    legacy?.dispose();
  });
  it.each([
    ['its words laid out anew', undefined],
    ['a hall of another size', { width: 960, height: 540 }],
  ] as const)(
    'never leaves the last picture over the words that fade meanwhile: %s',
    async (_why, resized) => {
      const tick = ticking(),
        x = fixture();
      const binding = bindTransitionShader(x.options, x.capture, x.factory);
      const layers = {
        in: null,
        out: null,
        wordsIn: x.incoming[0] ?? null,
        wordsOut: x.outgoing[0] ?? null,
        effects: x.options.host,
      };
      const words = () => [layers.wordsIn, layers.wordsOut].map((part) => Number(part?.style.opacity));
      const at = (progress: number, to: typeof size = size) => {
        paintCatalogueLayers(layers, 'gl-ripple', progress, to, 1000);
      };
      at(0.2);
      await decoded();
      at(0.25);
      expect(x.canvas.style.display).toBe('');
      expect(words()).toEqual([0, 0]);
      if (!resized) tick();
      at(0.3, resized);
      // The words are drawn by the page itself until the new pictures come: the canvas's would be seen twice.
      expect(words().every((opacity) => opacity > 0)).toBe(true);
      expect(x.canvas.style.display).toBe('none');
      await decoded();
      expect(x.canvas.style.display).toBe('');
      expect(words()).toEqual([0, 0]);
      binding?.dispose();
    },
  );
});

describe.each([
  ['whirlwind', [0, 0.1, 0.2], 0.6],
  ['universes', [0, 0.06, 0.12], 0.56],
] as const)('%s, its pictures not ready at once', (kind, whole, middle) => {
  it('leaves the old slide whole meanwhile, then fades: the next never ghosts in and goes back', () => {
    const x = fixture({ kind, shader: kind });
    const [next, wordsIn] = x.incoming,
      [old, wordsOut] = x.outgoing;
    const binding = bindTransitionShader(x.options, () => new Promise<never>(() => undefined), x.factory);
    const at = (progress: number) => {
      paintCatalogueLayers(
        {
          in: next ?? null,
          out: old ?? null,
          wordsIn: wordsIn ?? null,
          wordsOut: wordsOut ?? null,
          effects: x.options.host,
        },
        kind,
        progress,
        size,
      );
      return [next, wordsIn, old, wordsOut].map((part) => Number(part?.style.opacity));
    };
    for (const progress of whole) expect(at(progress)).toEqual([0, 0, 1, 1]);
    const [half = 0] = at(middle);
    expect(half).toBeCloseTo(0.5, 1);
    expect(at(1)).toEqual([1, 1, 0, 0]);
    binding?.dispose();
  });
});

describe('"Water, glass and light", its pictures not ready at once', () => {
  const late = (come: Promise<HTMLCanvasElement>, unseen = false) => {
    const x = fixture({ kind: 'liquid', shader: 'liquid', unseen });
    const binding = bindTransitionShader(x.options, () => come, x.factory);
    const layers = {
      in: x.incoming[0] ?? null,
      out: x.outgoing[0] ?? null,
      wordsIn: x.incoming[1] ?? null,
      wordsOut: x.outgoing[1] ?? null,
      effects: x.options.host,
    };
    // 1200 ms: 0.1 is 120 ms.
    const at = (progress: number) => {
      paintCatalogueLayers(layers, 'liquid', progress, size, 1200);
      return [layers.in, layers.wordsIn, layers.out, layers.wordsOut].map((part) =>
        Number(part?.style.opacity),
      );
    };
    return { ...x, binding, at };
  };

  it('leaves the old slide whole for 240 ms, then fades, words and picture alike, to be read by 600 ms', () => {
    const { at, binding } = late(new Promise<never>(() => undefined));
    for (const progress of [0, 0.1, 0.2]) expect(at(progress)).toEqual([0, 0, 1, 1]);
    const [picture = 0, words = 0] = at(0.35);
    expect(picture).toBeCloseTo(0.5, 1);
    expect(words).toBeCloseTo(0.5, 1);
    expect(at(0.5)).toEqual([1, 1, 0, 0]);
    binding?.dispose();
  });

  it('plays when they come just after, but never takes back a fade that is seen; the warm-up’s nobody sees', async () => {
    for (const [seen, unseen, plays] of [
      [0.24, false, true],
      [0.34, false, false],
      [0.34, true, true],
    ] as const) {
      let come: (canvas: HTMLCanvasElement) => void = () => undefined;
      const x = late(
        new Promise((done) => {
          come = done;
        }),
        unseen,
      );
      for (const progress of [0.1, 0.21, seen]) x.at(progress);
      come({} as HTMLCanvasElement);
      await decoded();
      await decoded();
      const [picture = 0] = x.at(seen + 0.01);
      expect(x.backend.draw).toHaveBeenCalledTimes(plays ? 2 : 0);
      if (!plays) expect(picture).toBeGreaterThan(0.3);
      // Sought back to the press, as only a test does, it is itself again.
      x.at(0.1);
      expect(x.backend.draw).toHaveBeenLastCalledWith('liquid', expect.objectContaining({ progress: 0.1 }));
      x.binding?.dispose();
    }
  });
});
