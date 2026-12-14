import { describe, expect, it, vi } from 'vitest';
import type { OutputEffectBackend } from './output-effect-session';
import {
  bindTransitionShader,
  paintBoundTransitionShader,
  type ShaderBindingOptions,
} from './transition-shader-binding';
import { PHASE2_TRANSITIONS } from '../../../shared/phase2-transition-registry';
import { catalogueFrame, paintCatalogueLayers } from './catalogue-paint';
import { nativeTextureResourceAllowed } from './native-part-texture';
import captureSource from './native-part-texture.ts?raw';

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
  it.each([
    { scope: 'operator' as const },
    { gpu: false },
    { visible: false },
    { active: false },
    { scope: 'preview' as const, reducedPreview: true },
  ])('allocates no capture/GPU for %j', (extra) => {
    const x = fixture(extra);
    expect(bindTransitionShader(x.options, x.capture, x.factory)).toBeNull();
    expect(x.capture).not.toHaveBeenCalled();
    expect(x.factory).not.toHaveBeenCalled();
  });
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
