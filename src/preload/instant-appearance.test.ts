import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../shared/ipc';
import type { AppearanceNow } from '../shared/appearance/appearances';

const listeners = vi.hoisted(() => new Map<string, (...args: unknown[]) => void>());
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  ipcRenderer: {
    on: (channel: string, handler: (...args: unknown[]) => void) => listeners.set(channel, handler),
    sendSync: () => null,
  },
  webUtils: {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
  listeners.clear();
});

describe('the actual own-window preload appearance listener', () => {
  it('draws dark/light palettes in the IPC call and cancels CSS transitions before paint, without capture', async () => {
    vi.resetModules();
    const props = new Map<string, string>();
    const palette = { transitionProperty: 'color', cancel: vi.fn() };
    const help = { cancel: vi.fn() };
    const getAnimations = vi.fn(() => {
      expect(props.get('--color-header')).toBe('#e6e8ea');
      return [palette, help];
    });
    const startViewTransition = vi.fn(() => {
      throw new Error('Document capture is forbidden');
    });
    const root = {
      dataset: { opened: '', chip: 'yes', interfaceMotion: 'calm' } as Record<string, string>,
      style: {
        setProperty: (key: string, value: string) => {
          props.set(key, value);
        },
        getPropertyValue: (key: string) => props.get(key) ?? '',
        getPropertyPriority: () => '',
        removeProperty: (key: string) => {
          props.delete(key);
        },
      },
    };
    vi.stubGlobal('location', { href: 'http://localhost/index.html' });
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: root,
        visibilityState: 'visible',
        querySelectorAll: () => [],
        getAnimations,
        startViewTransition,
      }),
    );
    await import('./index');
    const next: AppearanceNow = {
      id: 'white',
      base: 'light',
      vars: { '--color-header': '#e6e8ea' },
      motion: 'calm',
      chip: 'yes',
      moving: false,
      look: [],
      slow: false,
      depth: false,
      layout: 'saral',
    };
    const changed = listeners.get(IPC.appearance.changed);
    expect(changed).toBeTypeOf('function');
    changed?.({}, next);
    expect(root.dataset['appearance']).toBe('white');
    expect(getAnimations).toHaveBeenCalledTimes(1);
    expect(palette.cancel).toHaveBeenCalledTimes(1);
    expect(help.cancel).not.toHaveBeenCalled();
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  // alpha.27 P1: a natively hidden window may draw no frame, and a CSS pause commits only on one. The hide's own IPC
  // call commits each live surface's pending pause (a seek to its own time), so its clock holds from the hide.
  it('commits each live surface’s pending pause in the hide’s own IPC call, after the draw, and nothing else', async () => {
    vi.resetModules();
    const root = {
      dataset: { opened: '', chip: 'yes', interfaceMotion: 'calm' } as Record<string, string>,
      style: {
        setProperty: () => undefined,
        getPropertyValue: () => '',
        getPropertyPriority: () => '',
        removeProperty: () => undefined,
      },
    };
    /** A CSS animation as the page has it; each seek notes the time and what the root said then. */
    const clock = (animationName: string, playState: string, pending: boolean) => {
      const seeks: [unknown, string | undefined][] = [];
      return {
        seeks,
        animationName,
        playState,
        pending,
        cancel: vi.fn(),
        get currentTime(): unknown {
          return 312.5;
        },
        set currentTime(to: unknown) {
          seeks.push([to, root.dataset['windowVisible']]);
        },
      };
    };
    const surface = clock('live-surface-drift', 'paused', true);
    const committed = clock('live-surface-drift', 'paused', false);
    const starting = clock('live-surface-drift', 'running', true);
    const other = clock('band-sweep', 'paused', true);
    vi.stubGlobal('location', { href: 'http://localhost/index.html' });
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: root,
        visibilityState: 'visible',
        querySelectorAll: () => [],
        getAnimations: () => [surface, committed, starting, other],
      }),
    );
    await import('./index');
    const next: AppearanceNow = {
      id: 'white',
      base: 'light',
      vars: {},
      motion: 'calm',
      chip: 'yes',
      moving: true,
      look: [],
      slow: false,
      depth: false,
      layout: 'saral',
    };
    const changed = listeners.get(IPC.appearance.changed);
    changed?.({}, { ...next, windowVisible: true });
    expect(surface.seeks).toEqual([]);
    changed?.({}, { ...next, windowVisible: false });
    expect(surface.seeks).toEqual([[312.5, 'no']]);
    expect(committed.seeks).toEqual([]);
    expect(starting.seeks).toEqual([]);
    expect(other.seeks).toEqual([]);
    expect([surface, committed, starting, other].some((a) => a.cancel.mock.calls.length > 0)).toBe(false);
  });
  // U16 (hardening note on bbee4a848): Web Animations throws a TypeError on a seek to an unresolved time where one is
  // resolved. Such a throw ends that one seek: every other clock, the palette's transitions and the band sweep go on.
  it('goes on past a pending pause whose seek throws: the other clocks, transitions and the band sweep', async () => {
    vi.resetModules();
    const root = {
      dataset: { opened: '', chip: 'yes', interfaceMotion: 'lively' } as Record<string, string>,
      style: {
        setProperty: () => undefined,
        getPropertyValue: () => '',
        getPropertyPriority: () => '',
        removeProperty: () => undefined,
      },
    };
    const clock = (seek: (to: unknown) => void) => ({
      animationName: 'live-surface-drift',
      playState: 'paused',
      pending: true,
      cancel: vi.fn(),
      get currentTime(): unknown {
        return null;
      },
      set currentTime(to: unknown) {
        seek(to);
      },
    });
    const throws = clock(() => {
      throw new TypeError('An unresolved time where one is resolved');
    });
    const seeks: unknown[] = [];
    const later = clock((to) => seeks.push(to));
    const palette = { transitionProperty: 'color', cancel: vi.fn() };
    vi.stubGlobal('location', { href: 'http://localhost/index.html' });
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: root,
        visibilityState: 'visible',
        querySelectorAll: () => [],
        getAnimations: () => [throws, palette, later],
      }),
    );
    await import('./index');
    const next: AppearanceNow = {
      id: 'white',
      base: 'light',
      vars: {},
      motion: 'lively',
      chip: 'yes',
      moving: true,
      look: [],
      slow: false,
      depth: false,
      layout: 'saral',
    };
    const changed = listeners.get(IPC.appearance.changed);
    changed?.({}, { ...next, windowVisible: true });
    expect(palette.cancel).toHaveBeenCalledTimes(1);
    // Another look while hidden: its band sweeps (quiet, Lively, a graphics chip, no reduced motion).
    expect(() => changed?.({}, { ...next, id: 'black', base: 'dark', windowVisible: false })).not.toThrow();
    expect(palette.cancel).toHaveBeenCalledTimes(2);
    expect(seeks).toEqual([null]);
    expect(root.dataset['bandSweep']).toBe('a');
  });

  // alpha.28 UI pass: switching the Layout never animates. It is drawn in the change's own IPC call, its transitions
  // end in that call as a palette's do, and the band never sweeps for it (only another look sweeps, in Lively).
  it('draws a change of Layout alone at once: data-layout set, transitions ended in the same call, no band sweep', async () => {
    vi.resetModules();
    const root = {
      dataset: { opened: '', chip: 'yes', interfaceMotion: 'lively' } as Record<string, string>,
      style: {
        setProperty: () => undefined,
        getPropertyValue: () => '',
        getPropertyPriority: () => '',
        removeProperty: () => undefined,
      },
    };
    const corners = { transitionProperty: 'border-radius', cancel: vi.fn() };
    /** The Layout <html> says as each change ends its transitions: drawn first. */
    const drawnAs: (string | undefined)[] = [];
    const getAnimations = vi.fn(() => {
      drawnAs.push(root.dataset['layout']);
      return [corners];
    });
    const startViewTransition = vi.fn(() => {
      throw new Error('Document capture is forbidden');
    });
    vi.stubGlobal('location', { href: 'http://localhost/index.html' });
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: root,
        visibilityState: 'visible',
        querySelectorAll: () => [],
        getAnimations,
        startViewTransition,
      }),
    );
    await import('./index');
    const next: AppearanceNow = {
      id: 'white',
      base: 'light',
      vars: {},
      motion: 'lively',
      chip: 'yes',
      moving: true,
      look: [],
      slow: false,
      depth: true,
      layout: 'saral',
    };
    const changed = listeners.get(IPC.appearance.changed);
    changed?.({}, next);
    expect(root.dataset['layout']).toBe('saral');
    getAnimations.mockClear();
    changed?.({}, { ...next, layout: 'rekha' });
    expect(root.dataset['layout']).toBe('rekha');
    expect(getAnimations).toHaveBeenCalledTimes(1);
    expect(drawnAs).toEqual(['saral', 'rekha']);
    expect(corners.cancel).toHaveBeenCalledTimes(2);
    expect(root.dataset['bandSweep']).toBeUndefined();
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  // The D-02 Layout-write freeze (16 Dec, the lead's ruling): the band sweep's turn was written after the flush, so a
  // Bold change of look restyled the whole operator page twice (traced: 83–94 ms, then 53–58 ms, on the dev Mac). Its
  // turn goes with the new look, before the flush: the page restyles once.
  it('turns the band sweep before the flush, so a Bold change of look restyles the page once', async () => {
    vi.resetModules();
    const root = {
      dataset: { opened: '', chip: 'yes', interfaceMotion: 'lively' } as Record<string, string>,
      style: {
        setProperty: () => undefined,
        getPropertyValue: () => '',
        getPropertyPriority: () => '',
        removeProperty: () => undefined,
      },
    };
    const palette = { transitionProperty: 'color', cancel: vi.fn() };
    /** What <html> says as each change's one flush runs: its look, and the band sweep's turn. */
    const atFlush: [string | undefined, string | undefined][] = [];
    const getAnimations = vi.fn(() => {
      atFlush.push([root.dataset['appearance'], root.dataset['bandSweep']]);
      return [palette];
    });
    vi.stubGlobal('location', { href: 'http://localhost/index.html' });
    vi.stubGlobal(
      'document',
      Object.assign(new EventTarget(), {
        documentElement: root,
        visibilityState: 'visible',
        querySelectorAll: () => [],
        getAnimations,
      }),
    );
    await import('./index');
    const next: AppearanceNow = {
      id: 'white',
      base: 'light',
      vars: {},
      motion: 'lively',
      chip: 'yes',
      moving: true,
      look: [],
      slow: false,
      depth: false,
      layout: 'saral',
    };
    const changed = listeners.get(IPC.appearance.changed);
    changed?.({}, next);
    // Another look, quiet, Lively, a graphics chip, no reduced motion: its band sweeps, and twice turns a, then b.
    changed?.({}, { ...next, id: 'black', base: 'dark' });
    changed?.({}, { ...next, id: 'white', base: 'light' });
    expect(getAnimations).toHaveBeenCalledTimes(3);
    expect(atFlush).toEqual([
      ['white', undefined],
      ['black', 'a'],
      ['white', 'b'],
    ]);
    expect(root.dataset['bandSweep']).toBe('b');
    expect(palette.cancel).toHaveBeenCalledTimes(3);
  });
});
