import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it('clears a failed snapshot notice when a background refresh recovers', async () => {
  let changed: (() => void) | undefined;
  const view = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ choice: 'follow' });
  vi.stubGlobal('window', {
    drashti: {
      appearance: {
        view,
        onOpen: vi.fn(),
        onChanged: (callback: () => void) => {
          changed = callback;
        },
      },
    },
  });
  const store = await import('./appearance-store');
  store.connectAppearance();
  await Promise.resolve();
  expect(store.useAppearance.getState().problem).toBeTruthy();
  changed?.();
  await Promise.resolve();
  expect(store.useAppearance.getState().view).toEqual({ choice: 'follow' });
  expect(store.useAppearance.getState().problem).toBeNull();
});

it('preserves a refused choice notice when its snapshot refresh succeeds', async () => {
  vi.stubGlobal('window', {
    drashti: {
      appearance: {
        choose: vi.fn().mockResolvedValue({ ok: false, message: 'Choice refused' }),
        view: vi.fn().mockResolvedValue({ choice: 'follow' }),
      },
    },
  });
  const store = await import('./appearance-store');
  await store.chooseAppearance('missing');
  expect(store.useAppearance.getState().problem).toBe('Choice refused');
});
