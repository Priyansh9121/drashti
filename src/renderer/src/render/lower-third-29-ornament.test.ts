import { describe, expect, it, vi } from 'vitest';
import type { OutputEffectBackend } from './output-effect-session';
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
