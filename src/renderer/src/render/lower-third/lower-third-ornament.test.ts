import { describe, expect, it, vi } from 'vitest';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
} from '../transition/big-moments/output-effect-session';
import * as Paint from './lower-third-29-paint';

function canvas() {
  return Object.assign(new EventTarget(), {
    ownerDocument: {},
    style: { opacity: '' },
  }) as unknown as HTMLCanvasElement;
}
function factory() {
  const backend: OutputEffectBackend = { draw: vi.fn(() => true), dispose: vi.fn() };
  return { backend, make: vi.fn(() => backend) };
}
function host(...args: Parameters<typeof Paint.createReviewedOrnamentHost>) {
  expect(Paint.createReviewedOrnamentHost, 'the seeked LT ornament lifecycle API').toBeTypeOf('function');
  return Paint.createReviewedOrnamentHost(...args);
}
const options = () => ({
  canvas: canvas(),
  scope: 'preview' as const,
  active: true,
  visible: true,
  gpu: true,
  reducedPreview: false,
  size: { width: 600, height: 200 },
});

describe('a reviewed LT ornament on the shared output effect session', () => {
  it('uses the latest band size without constructing a second graphics backend', async () => {
    const { make, backend } = factory();
    const player = host(options(), 'lt-ribbon', () => Promise.resolve(make));
    try {
      expect(player).toHaveProperty('resize');
      const resize = (size: { width: number; height: number }) => player?.resize(size);
      resize({ width: 1200, height: 260 });
      player?.draw({ p: 0.6 });
      await Promise.resolve();
      expect(make).toHaveBeenCalledTimes(1);
      expect(backend.draw).toHaveBeenLastCalledWith('lt-ribbon', {
        progress: 0.6,
        size: { width: 1200, height: 260 },
      });
      resize({ width: 900, height: 220 });
      player?.draw({ p: 0.7 });
      expect(make).toHaveBeenCalledTimes(1);
      expect(backend.draw).toHaveBeenLastCalledWith('lt-ribbon', {
        progress: 0.7,
        size: { width: 900, height: 220 },
      });
    } finally {
      player?.dispose();
    }
  });

  it('reserves the shared preview lease before import so a late LT cannot steal a newer transition preview', async () => {
    const first = factory(),
      second = factory();
    const config = options();
    let ready: ((make: typeof first.make) => void) | undefined;
    const old = host(
      config,
      'lt-ribbon',
      () =>
        new Promise<typeof first.make>((resolve) => {
          ready = resolve;
        }),
    );
    const newest = createOutputEffectSession(
      { ...config, canvas: Object.assign(canvas(), { ownerDocument: config.canvas.ownerDocument }) },
      second.make,
    );
    try {
      ready?.(first.make);
      await Promise.resolve();
      expect(first.make).not.toHaveBeenCalled();
      expect(second.backend.dispose).not.toHaveBeenCalled();
      expect(newest?.draw('ripple', { progress: 0.5, size: config.size })).toBe(true);
    } finally {
      old?.dispose();
      newest?.dispose();
    }
  });

  it('does not import graphics for an unmeasured or zero-sized preview', () => {
    const { make } = factory();
    const load = vi.fn(() => Promise.resolve(make));
    for (const size of [
      { width: 0, height: 200 },
      { width: 600, height: 0 },
    ]) {
      const player = host({ ...options(), size }, 'lt-ribbon', load);
      player?.dispose();
      expect(player).toBeNull();
    }
    expect(load).not.toHaveBeenCalled();
  });
  it('does not even load a backend for reduced, hidden, inactive, ordinary operator or no-GPU targets', () => {
    const load = vi.fn();
    for (const changed of [
      { reducedPreview: true },
      { visible: false },
      { active: false },
      { scope: 'operator' as const },
      { gpu: false },
    ])
      expect(host({ ...options(), ...changed }, 'lt-ribbon', load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('never constructs a backend when the import completes after disposal', async () => {
    const { make } = factory();
    let loaded: ((factory: typeof make) => void) | undefined;
    const load = () =>
      new Promise<typeof make>((resolve) => {
        loaded = resolve;
      });
    const player = host(options(), 'lt-ribbon', load);
    player?.dispose();
    loaded?.(make);
    await Promise.resolve();
    expect(make).not.toHaveBeenCalled();
  });

  it('seeks the latest engine sample after loading, then disposes exactly once', async () => {
    const { make, backend } = factory();
    const config = options();
    const player = host(config, 'lt-ribbon', () => Promise.resolve(make));
    player?.draw({ p: 0.1, turn: 0 });
    player?.draw({ p: 0.7, turn: 0.08 });
    await Promise.resolve();
    expect(make).toHaveBeenCalledTimes(1);
    expect(backend.draw).toHaveBeenLastCalledWith('lt-ribbon', {
      progress: 0.7,
      turn: 0.08,
      size: config.size,
    });
    expect(config.canvas.style.opacity).toBe('1');
    player?.dispose();
    player?.dispose();
    expect(backend.dispose).toHaveBeenCalledTimes(1);
    expect(player?.draw({ p: 0.5 })).toBe(false);
  });

  it('keeps the choreography on backend failure and releases only the ornament', async () => {
    const { make, backend } = factory();
    vi.mocked(backend.draw).mockReturnValue(false);
    const config = options();
    const player = host(config, 'lt-beam', () => Promise.resolve(make));
    await Promise.resolve();
    expect(player?.draw({ p: 0.5 })).toBe(false);
    expect(config.canvas.style.opacity).toBe('0');
    expect(backend.dispose).toHaveBeenCalledTimes(1);
  });
});
