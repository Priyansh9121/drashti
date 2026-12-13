import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMotionController, motionColour, readMotionMode, systemPrefersReducedMotion } from './index';

afterEach(() => vi.unstubAllGlobals());

async function preference() {
  const modules = import.meta.glob('./preference.ts');
  expect('./preference.ts' in modules, 'system preference changes can be subscribed to').toBe(true);
  return import('./preference');
}

describe('live motion preferences and ownership', () => {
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
    const root = { dataset: { interfaceMotion: 'lively' } };
    expect(readMotionMode(root)).toBe('reduced');
    expect(root.dataset.interfaceMotion).toBe('lively');
    query.matches = false;
    expect(readMotionMode(root)).toBe('bold');
    stop();
    expect(removed).toHaveBeenCalledExactlyOnceWith('change', changed);
  });

  it('has an inert subscription and no motion preference without a browser media API', async () => {
    const { subscribeReducedMotion } = await preference();
    vi.stubGlobal('window', {});
    expect(systemPrefersReducedMotion()).toBe(false);
    expect(() => subscribeReducedMotion(vi.fn())()).not.toThrow();
  });

  it('reads colours from the exact zone and semantic token, with no palette fallback', () => {
    const getPropertyValue = vi.fn((key: string) =>
      key === '--tool-audio-live' ? '  rgb(30, 50, 90)  ' : '',
    );
    const computed = vi.fn(() => ({ getPropertyValue }));
    vi.stubGlobal('getComputedStyle', computed);
    const element = {} as Element;
    expect(motionColour(element, '--tool-audio-live')).toBe('rgb(30, 50, 90)');
    expect(computed).toHaveBeenCalledWith(element);
    expect(motionColour(element, '--not-supplied')).toBe('');
  });

  it('lets a newer request inside a commit supersede the interrupted outer request', () => {
    const controller = createMotionController();
    const events: string[] = [];
    controller.replace(() => ({
      commit() {
        events.push('commit old');
        controller.replace(() => ({
          commit: () => events.push('commit newest'),
          cancel: () => events.push('cancel newest'),
        }));
      },
      cancel: () => events.push('cancel old'),
    }));
    controller.replace(() => {
      events.push('start superseded');
      return {
        commit: () => events.push('commit superseded'),
        cancel: () => events.push('cancel superseded'),
      };
    });
    controller.commit();
    expect(events).toEqual(['commit old', 'commit newest']);
  });

  it('cancels a stale effect created during a reentrant start while keeping the newest one', () => {
    const controller = createMotionController();
    const events: string[] = [];
    controller.replace(() => {
      controller.replace(() => ({
        commit: () => events.push('commit newest'),
        cancel: () => events.push('cancel newest'),
      }));
      return { commit: () => events.push('commit stale'), cancel: () => events.push('cancel stale') };
    });
    controller.commit();
    expect(events).toEqual(['cancel stale', 'commit newest']);
  });
});
