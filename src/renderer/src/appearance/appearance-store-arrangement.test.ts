import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/colours/appearances';

const view = (arrangement = 'console'): AppearanceView =>
  ({
    choice: 'follow',
    shown: 'white',
    list: [],
    own: [],
    motion: 'off',
    layout: 'rekha',
    moving: false,
    favourites: [],
    arrangement,
  }) as AppearanceView;
beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('global arrangement snapshot on the existing appearance store', () => {
  it('refreshes on connect and on background changes while the Appearance dialog is closed, with one listener', async () => {
    let changed: (() => void) | undefined;
    const get = vi.fn().mockResolvedValue(view('night'));
    const onChanged = vi.fn((callback: () => void) => {
      changed = callback;
    });
    vi.stubGlobal('window', { drashti: { appearance: { view: get, onChanged, onOpen: vi.fn() } } });
    const store = await import('./appearance-store');
    store.connectAppearance();
    store.connectAppearance();
    await Promise.resolve();
    await Promise.resolve();
    expect(get).toHaveBeenCalledOnce();
    expect(onChanged).toHaveBeenCalledOnce();
    expect(store.useAppearance.getState()).toMatchObject({
      open: false,
      view: { arrangement: 'night', layout: 'rekha' },
    });
    get.mockResolvedValue(view('mirror'));
    changed?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.useAppearance.getState()).toMatchObject({
      open: false,
      view: { arrangement: 'mirror', layout: 'rekha' },
    });
  });
  it('carries arrangement choice through the same choose-string path and reads the returned snapshot', async () => {
    const choose = vi.fn().mockResolvedValue({ ok: true });
    const get = vi.fn().mockResolvedValue(view('studio'));
    vi.stubGlobal('window', { drashti: { appearance: { choose, view: get } } });
    const store = await import('./appearance-store');
    await store.chooseArrangement('studio');
    expect(choose).toHaveBeenCalledExactlyOnceWith('arrangement:studio');
    expect(store.useAppearance.getState().view?.arrangement).toBe('studio');
  });
  it('shows loading while a colour request is pending and clears it on failure', async () => {
    let rejectChoice: ((error: Error) => void) | undefined;
    const pending = new Promise<never>((_resolve, reject) => {
      rejectChoice = reject;
    });
    vi.stubGlobal('window', { drashti: { appearance: { choose: () => pending } } });
    const store = await import('./appearance-store');
    const choosing = store.chooseAppearance('s55');
    expect(store.useAppearance.getState().pending).toBe(true);
    rejectChoice?.(new Error('unavailable'));
    await expect(choosing).rejects.toThrow('unavailable');
    expect(store.useAppearance.getState().pending).toBe(false);
  });
  it('keeps the newest snapshot when an older initial read completes later', async () => {
    let resolveOld: ((value: AppearanceView) => void) | undefined;
    let changed: (() => void) | undefined;
    const old = new Promise<AppearanceView>((resolve) => {
      resolveOld = resolve;
    });
    const get = vi.fn().mockReturnValueOnce(old).mockResolvedValue(view('mirror'));
    vi.stubGlobal('window', {
      drashti: {
        appearance: {
          view: get,
          onChanged: (callback: () => void) => {
            changed = callback;
          },
          onOpen: vi.fn(),
        },
      },
    });
    const store = await import('./appearance-store');
    store.connectAppearance();
    changed?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.useAppearance.getState().view?.arrangement).toBe('mirror');
    resolveOld?.(view('night'));
    await old;
    await Promise.resolve();
    expect(store.useAppearance.getState().view?.arrangement).toBe('mirror');
  });
});
