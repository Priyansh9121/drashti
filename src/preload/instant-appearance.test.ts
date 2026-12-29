import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../shared/bridge/ipc';
import type { AppearanceNow } from '../shared/appearance/colours/appearances';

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

  // alpha.28 UI pass: switching the Layout never animates. It is drawn in the change's own IPC call, and its transitions
  // end in that call as a palette's do.
  it('draws a change of Layout alone at once: data-layout set, transitions ended in the same call', async () => {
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
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  // The Layout-write freeze (16 Dec, the lead's ruling): what was written on <html> after the flush restyled the whole
  // operator page a second time (traced: 83–94 ms, then 53–58 ms, on the dev Mac). A new look is written whole before
  // the flush, and nothing after it: the page restyles once.
  it('writes a new look whole before its one flush and nothing after it, so the page restyles once', async () => {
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
    /** All <html> says as each change's one flush runs. */
    const atFlush: Record<string, string>[] = [];
    const getAnimations = vi.fn(() => {
      atFlush.push({ ...root.dataset });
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
    for (const look of [
      { id: 'white', base: 'light' },
      { id: 'black', base: 'dark' },
      { id: 'white', base: 'light' },
    ] as const) {
      changed?.({}, { ...next, ...look });
      expect(atFlush.at(-1)?.['appearance']).toBe(look.id);
      expect(root.dataset, 'nothing is written after the flush').toEqual(atFlush.at(-1));
    }
    expect(getAnimations).toHaveBeenCalledTimes(3);
    expect(palette.cancel).toHaveBeenCalledTimes(3);
  });

  // alpha.33: as it went to the Dock and came back, the window was told its whole look and drew itself anew.
  it('marks a window out of sight or back in it, and draws nothing else anew', async () => {
    vi.resetModules();
    const written: string[] = [];
    const root = {
      dataset: { opened: '' } as Record<string, string>,
      style: { setProperty: (key: string) => written.push(key) },
    };
    const getAnimations = vi.fn(() => []);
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
    const seen = listeners.get(IPC.appearance.seen);
    const before = { ...root.dataset };
    seen?.({}, { windowVisible: false });
    expect(root.dataset).toEqual({ ...before, windowVisible: 'no' });
    seen?.({}, { windowVisible: true });
    expect(root.dataset).toEqual({ ...before, windowVisible: 'yes' });
    expect(written).toEqual([]);
    expect(getAnimations).not.toHaveBeenCalled();
  });
});
