import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemPrefersReducedMotion } from './policy';

afterEach(() => vi.unstubAllGlobals());

async function preference() {
  const modules = import.meta.glob('./policy.ts');
  expect('./policy.ts' in modules, 'system preference changes can be subscribed to').toBe(true);
  return import('./policy');
}

describe('live motion preferences', () => {
  it('subscribes to system preference changes and removes the same listener on disposal', async () => {
    const { subscribeReducedMotion } = await preference();
    const added = vi.fn();
    const removed = vi.fn();
    const query = { matches: false, addEventListener: added, removeEventListener: removed };
    vi.stubGlobal('window', { matchMedia: vi.fn(() => query) });
    const changed = vi.fn();
    const stop = subscribeReducedMotion(changed);
    expect(added).toHaveBeenCalledWith('change', changed);
    expect(systemPrefersReducedMotion()).toBe(false);
    query.matches = true;
    changed();
    expect(systemPrefersReducedMotion()).toBe(true);
    stop();
    expect(removed).toHaveBeenCalledExactlyOnceWith('change', changed);
  });

  it('has an inert subscription and no motion preference without a browser media API', async () => {
    const { subscribeReducedMotion } = await preference();
    vi.stubGlobal('window', {});
    expect(systemPrefersReducedMotion()).toBe(false);
    expect(() => subscribeReducedMotion(vi.fn())()).not.toThrow();
  });
});
