import { describe, expect, it, vi } from 'vitest';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
} from './output-effect-session';

function fixture(extra: Partial<OutputEffectOptions> = {}) {
  const listeners = new Map<string, EventListener>();
  const canvas = {
    ownerDocument: {},
    addEventListener: (name: string, callback: EventListener) => listeners.set(name, callback),
    removeEventListener: (name: string) => listeners.delete(name),
  } as unknown as HTMLCanvasElement;
  const backend: OutputEffectBackend = { draw: vi.fn(() => true), dispose: vi.fn() };
  const factory = vi.fn(() => backend);
  const options: OutputEffectOptions = {
    canvas,
    scope: 'output',
    active: true,
    visible: true,
    gpu: true,
    onFailure: vi.fn(),
    ...extra,
  };
  return { backend, factory, options, listeners };
}
const frame = { progress: 0.35, size: { width: 1920, height: 1080 } };

describe('seeked output-only GPU ownership', () => {
  it('reports a superseded preview so a Max surface can stop its CPU fallback too', () => {
    const stop = vi.fn();
    const first = fixture({ scope: 'preview', onStop: stop });
    const next = fixture({ scope: 'preview' });
    Object.defineProperty(next.options.canvas, 'ownerDocument', {
      value: first.options.canvas.ownerDocument,
    });
    const old = createOutputEffectSession(first.options, first.factory);
    const replacement = createOutputEffectSession(next.options, next.factory);
    expect(stop).toHaveBeenCalledExactlyOnceWith('superseded');
    expect(old?.draw('ripple', frame)).toBe(false);
    replacement?.dispose();
  });

  it('reports actual failure once even when a backend disposal itself fails', () => {
    const stop = vi.fn();
    const x = fixture({ onStop: stop });
    vi.mocked(x.backend.draw).mockReturnValue(false);
    vi.mocked(x.backend.dispose).mockImplementation(() => {
      throw new Error('lost-context disposal');
    });
    const session = createOutputEffectSession(x.options, x.factory);
    expect(() => session?.draw('ripple', frame)).not.toThrow();
    expect(stop).toHaveBeenCalledExactlyOnceWith('failed');
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    session?.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
  });

  it.each([
    { scope: 'operator' as const },
    { gpu: false },
    { active: false },
    { visible: false },
    { scope: 'preview' as const, reducedPreview: true },
  ])('creates no backend for an ineligible use %j', (extra) => {
    const x = fixture(extra);
    expect(createOutputEffectSession(x.options, x.factory)).toBeNull();
    expect(x.factory).not.toHaveBeenCalled();
  });

  it('creates exactly one backend on an eligible output and draws from supplied progress only', () => {
    const x = fixture();
    const session = createOutputEffectSession(x.options, x.factory);
    expect(session).not.toBeNull();
    expect(x.factory).toHaveBeenCalledExactlyOnceWith(x.options.canvas);
    expect(session?.draw('ripple', frame)).toBe(true);
    expect(x.backend.draw).toHaveBeenCalledExactlyOnceWith('ripple', frame);
    session?.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(session?.draw('ripple', frame)).toBe(false);
    session?.dispose();
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.listeners.size).toBe(0);
  });

  it('falls back on construction or draw failure and disposes once', () => {
    const x = fixture();
    expect(
      createOutputEffectSession(x.options, () => {
        throw new Error('no context');
      }),
    ).toBeNull();
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    vi.mocked(x.backend.draw).mockImplementation(() => {
      throw new Error('context lost');
    });
    const session = createOutputEffectSession(x.options, x.factory);
    expect(session?.draw('page', frame)).toBe(false);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.options.onFailure).toHaveBeenCalledTimes(2);
    expect(session?.draw('page', frame)).toBe(false);
  });

  it('releases the context on loss and returns to Fade without creating a replacement behind the caller', () => {
    const x = fixture();
    const session = createOutputEffectSession(x.options, x.factory);
    const loss = x.listeners.get('webglcontextlost');
    expect(loss).toBeTypeOf('function');
    const preventDefault = vi.fn();
    const event = { preventDefault } as unknown as Event;
    loss?.(event);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(session?.draw('noise', frame)).toBe(false);
    expect(x.factory).toHaveBeenCalledTimes(1);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
  });

  it('fades too where a flat canvas is taken from the chip: its pictures are empty, and nothing draws on it again', () => {
    const x = fixture();
    const session = createOutputEffectSession(x.options, x.factory);
    x.listeners.get('contextlost')?.({} as Event);
    expect(x.backend.dispose).toHaveBeenCalledTimes(1);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(session?.draw('gold-dust', frame)).toBe(false);
    expect(x.options.onFailure).toHaveBeenCalledTimes(1);
    expect(x.listeners.has('contextlost')).toBe(false);
  });

  it('allows only one playing preview per document and disposes the interrupted preview', () => {
    const a = fixture({ scope: 'preview' });
    const b = fixture({ scope: 'preview' });
    Object.defineProperty(b.options.canvas, 'ownerDocument', { value: a.options.canvas.ownerDocument });
    const first = createOutputEffectSession(a.options, a.factory);
    const next = createOutputEffectSession(b.options, b.factory);
    expect(a.backend.dispose).toHaveBeenCalledTimes(1);
    expect(first?.draw('pixel', frame)).toBe(false);
    expect(next?.draw('pixel', frame)).toBe(true);
    next?.dispose();
    expect(b.backend.dispose).toHaveBeenCalledTimes(1);
  });
});
