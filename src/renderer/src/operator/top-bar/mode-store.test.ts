import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as ModeStore from './mode-store';
import type { ModeResult, OperatorMode } from '../../../../shared/controls/mode';

/*
 * The mode as the operator window learns it (Session 38). The window shows nothing until it knows (App), so a
 * request that fails must still leave it knowing: Simple Mode, the safe side (only the show's controls, each
 * of which works in either mode), until the main process says otherwise. The main process stood in for by a
 * fake bridge.
 */

type Store = typeof ModeStore;

/** A fresh store (it connects once per page), connected to a bridge that answers with `getMode`. */
async function connected(
  getMode: () => Promise<OperatorMode>,
  setMode: (mode: OperatorMode) => Promise<ModeResult> = (mode) =>
    Promise.resolve<ModeResult>({ ok: true, mode }),
): Promise<{
  store: Store;
  change: (mode: OperatorMode) => void;
}> {
  vi.resetModules();
  let listener: (mode: OperatorMode) => void = () => undefined;
  (globalThis as { window?: unknown }).window = {
    drashti: {
      app: {
        getMode,
        setMode,
        onModeChanged: (l: (mode: OperatorMode) => void) => {
          listener = l;
          return () => undefined;
        },
      },
    },
  };
  const store = await import('./mode-store');
  store.connectMode();
  return { store, change: (mode) => listener(mode) };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
  vi.restoreAllMocks();
});

describe('preparing disclosure before authoritative mode publication', () => {
  it('prepares while the old mode is still observable, before any mode subscriber removes it', async () => {
    const { store, change } = await connected(() => Promise.resolve('pro'));
    await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('pro'));
    const order: string[] = [];
    const stopPrepare = store.beforeModeChange((next, previous) => {
      expect(previous).toBe('pro');
      expect(next).toBe('simple');
      expect(store.useMode.getState().mode).toBe('pro');
      order.push('prepared with old DOM owner');
    });
    const stopDraw = store.useMode.subscribe((state) => {
      expect(state.mode).toBe('simple');
      order.push('published new mode');
    });
    change('simple');
    expect(order).toEqual(['prepared with old DOM owner', 'published new mode']);
    stopDraw();
    stopPrepare();
  });

  it("isolates each preparation error, runs the next active owner, and publishes Main's mode once", async () => {
    const { store, change } = await connected(() => Promise.resolve('pro'));
    await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('pro'));
    const failure = new Error('Placeholder private local preparation error');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.fn(() => {
      throw failure;
    });
    const healthy = vi.fn((next: OperatorMode, previous: OperatorMode | null) => {
      expect(next).toBe('simple');
      expect(previous).toBe('pro');
      expect(store.useMode.getState().mode).toBe('pro');
    });
    const stopBroken = store.beforeModeChange(broken);
    const stopHealthy = store.beforeModeChange(healthy);
    const published = vi.fn();
    const stopDraw = store.useMode.subscribe(published);
    expect(() => change('simple')).not.toThrow();
    expect(broken).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(store.useMode.getState().mode).toBe('simple');
    expect(published).toHaveBeenCalledTimes(1);
    for (const argument of [...warn.mock.calls, ...error.mock.calls].flat()) {
      expect(argument).not.toBe(failure);
      expect(String(argument)).not.toContain(failure.message);
    }
    stopDraw();
    stopHealthy();
    stopBroken();
  });

  it('unsubscribes each registration independently, including two owners using the same callback', async () => {
    const { store, change } = await connected(() => Promise.resolve('pro'));
    await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('pro'));
    const prepare = vi.fn();
    const first = store.beforeModeChange(prepare);
    const second = store.beforeModeChange(prepare);
    first();
    first();
    change('simple');
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenLastCalledWith('simple', 'pro');
    second();
    change('pro');
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('prepares and publishes once across duplicate events and successful replies even when one owner throws', async () => {
    let announce: (mode: OperatorMode) => void = () => undefined;
    const requests: OperatorMode[] = [];
    const { store, change } = await connected(
      () => Promise.resolve('pro'),
      (mode) => {
        requests.push(mode);
        announce(mode);
        return Promise.resolve<ModeResult>({ ok: true, mode });
      },
    );
    announce = change;
    await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('pro'));
    const broken = vi.fn(() => {
      throw new Error('Placeholder local mode preparation failure');
    });
    const prepare = vi.fn();
    const published = vi.fn();
    const stopBroken = store.beforeModeChange(broken);
    const stopPrepare = store.beforeModeChange(prepare);
    const stopDraw = store.useMode.subscribe(published);
    change('pro');
    await store.enterSimpleMode();
    change('simple');
    expect(broken).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepare).toHaveBeenLastCalledWith('simple', 'pro');
    expect(published).toHaveBeenCalledTimes(1);
    expect(await store.leaveSimpleMode()).toBeNull();
    change('pro');
    expect(broken).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenLastCalledWith('pro', 'simple');
    expect(published).toHaveBeenCalledTimes(2);
    expect(requests).toEqual(['simple', 'pro']);
    stopDraw();
    stopPrepare();
    stopBroken();
  });

  it('keeps the main process refusal and does not prepare or publish a refused request', async () => {
    const { store } = await connected(
      () => Promise.resolve('simple'),
      () => Promise.resolve<ModeResult>({ ok: false, message: 'Placeholder main-process refusal' }),
    );
    await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('simple'));
    const prepare = vi.fn();
    const published = vi.fn();
    const stopPrepare = store.beforeModeChange(prepare);
    const stopDraw = store.useMode.subscribe(published);
    expect(await store.leaveSimpleMode()).toBe('Placeholder main-process refusal');
    await store.enterSimpleMode();
    expect(store.useMode.getState().mode).toBe('simple');
    expect(prepare).not.toHaveBeenCalled();
    expect(published).not.toHaveBeenCalled();
    stopDraw();
    stopPrepare();
  });

  for (const answer of ['mode', 'safe default'] as const) {
    it(`prepares the first ${answer} while the old mode is still unknown`, async () => {
      let resolve: (mode: OperatorMode) => void = () => undefined;
      let reject: (error: Error) => void = () => undefined;
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { store } = await connected(
        () =>
          new Promise<OperatorMode>((yes, no) => {
            resolve = yes;
            reject = no;
          }),
      );
      const observed: (OperatorMode | null)[] = [];
      const stop = store.beforeModeChange((next, previous) => {
        expect(next).toBe('simple');
        expect(previous).toBeNull();
        observed.push(store.useMode.getState().mode);
      });
      if (answer === 'mode') resolve('simple');
      else reject(new Error('Placeholder initial mode read failure'));
      await vi.waitFor(() => expect(store.useMode.getState().mode).toBe('simple'));
      expect(observed).toEqual([null]);
      stop();
    });
  }
});

describe('the mode, as the operator window learns it', () => {
  it('is unknown until the main process answers, then as it says', async () => {
    let answer: (mode: OperatorMode) => void = () => undefined;
    const { store } = await connected(() => new Promise<OperatorMode>((resolve) => (answer = resolve)));
    expect(store.useMode.getState().mode).toBeNull();
    answer('pro');
    await vi.waitFor(() => {
      expect(store.useMode.getState().mode).toBe('pro');
    });
  });

  it('takes Simple Mode when the request fails, so the window still shows (Session 38)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, change } = await connected(() =>
      Promise.reject(new Error("No handler registered for 'app:get-mode'")),
    );
    await vi.waitFor(() => {
      expect(store.useMode.getState().mode).toBe('simple');
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('could not be asked'),
      expect.objectContaining({ message: "No handler registered for 'app:get-mode'" }),
    );
    // The main process's next word on it counts.
    change('pro');
    expect(store.useMode.getState().mode).toBe('pro');
  });

  it('a failed request that comes after the main process said the mode leaves it as it said', async () => {
    let fail: (error: Error) => void = () => undefined;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, change } = await connected(
      () => new Promise<OperatorMode>((_resolve, reject) => (fail = reject)),
    );
    change('pro');
    fail(new Error('A test made this request fail'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.useMode.getState().mode).toBe('pro');
  });
});
