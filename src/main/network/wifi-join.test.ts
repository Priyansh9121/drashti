import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/ipc';
import { PAGE_METHODS, bridgeMethodAllowed, ipcChannelAllowed } from '../../shared/ipc-policy';
import { registerWifiJoinIpc } from './wifi-join';
import { simpleModeRefusesWhole } from '../simple-mode';
import { PAGE_GROUPS } from '../../preload/page-groups';

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));
const details = {
  ssid: 'Placeholder network',
  password: 'placeholder-password',
  authentication: 'WPA' as const,
  hidden: false,
};
const store = {
  read: vi.fn(() => Promise.resolve({ ok: true as const, details })),
  save: vi.fn(() => Promise.resolve({ ok: true as const, details })),
  forget: vi.fn(() => Promise.resolve({ ok: true as const, details: null })),
};
let operator = true;
let pro = true;
const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)?.({}, ...args);
beforeEach(() => {
  vi.clearAllMocks();
  handlers.clear();
  operator = true;
  pro = true;
  registerWifiJoinIpc({ store, fromOperator: () => operator, proMode: () => pro });
});

describe('Wi-Fi details only for the authenticated operator page', () => {
  it('keeps writes in the central Simple Mode lock while allowing display reads', () => {
    expect(simpleModeRefusesWhole(IPC.wifiJoin.save)).toBe(true);
    expect(simpleModeRefusesWhole(IPC.wifiJoin.forget)).toBe(true);
    expect(simpleModeRefusesWhole(IPC.wifiJoin.read)).toBe(false);
  });
  it('allows operator reads in either mode, but Simple never saves or forgets', async () => {
    expect(await invoke(IPC.wifiJoin.read)).toEqual({ ok: true, details });
    expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: true });
    expect(await invoke(IPC.wifiJoin.forget)).toMatchObject({ ok: true });
    pro = false;
    expect(await invoke(IPC.wifiJoin.read)).toEqual({ ok: true, details });
    expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: false });
    expect(await invoke(IPC.wifiJoin.forget)).toMatchObject({ ok: false });
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.forget).toHaveBeenCalledTimes(1);
  });

  it('never reads or changes the store for another window', async () => {
    operator = false;
    for (const channel of Object.values(IPC.wifiJoin))
      expect(await invoke(channel, details)).toMatchObject({ ok: false });
    expect(store.read).not.toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
    expect(store.forget).not.toHaveBeenCalled();
  });

  it('validates IPC arguments before they reach the store', async () => {
    expect(await invoke(IPC.wifiJoin.save, { ...details, hidden: 'false' })).toMatchObject({ ok: false });
    expect(store.save).not.toHaveBeenCalled();
  });

  it('grants no Wi-Fi bridge or channel to lock, hall, stage, stream, worker or node pages', () => {
    for (const page of Object.keys(PAGE_METHODS) as (keyof typeof PAGE_METHODS)[]) {
      expect(PAGE_GROUPS[page].includes('wifiJoin'), page).toBe(page === 'index');
      for (const [name, channel] of Object.entries(IPC.wifiJoin)) {
        expect(bridgeMethodAllowed(page, `wifiJoin.${name}`), page).toBe(page === 'index');
        expect(ipcChannelAllowed(page, channel), page).toBe(page === 'index');
      }
    }
  });
});
