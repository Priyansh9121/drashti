import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STOPPED_REFUSAL } from '../../shared/access';
import { IPC } from '../../shared/ipc';
import { SIMPLE_MODE_REFUSAL } from '../../shared/mode';
import { PAGE_METHODS, bridgeMethodAllowed, ipcChannelAllowed } from '../../shared/ipc-policy';
import { registerWifiJoinIpc } from './wifi-join';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';
import { simpleModeRefusesWhole } from '../simple-mode';
import { PAGE_GROUPS } from '../../preload/page-groups';

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
/** What the IPC's gates say when a waiting request asks them again, in turn (none left: it may go ahead). */
const later = vi.hoisted(() => [] as ('page' | 'access' | 'simple' | null)[]);
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
  refusedLater: () => later.shift() ?? null,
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
  later.length = 0;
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

/*
 * A Save or Forget let in by the IPC's check waits its turn in the store's queue (behind a read or a slow save), and
 * the mode or the window can change meanwhile (sec27c SHOULD-1). Its turn asks again: what is refused by then is not
 * done. The real store here, its record in a folder of the test's own.
 */
describe('a Wi-Fi Save or Forget asked again when its turn comes (sec27c SHOULD-1)', () => {
  let root = '';
  /** The real store, registered as the operator's IPC uses it. */
  function realStore(): WifiCredentialStore {
    root = mkdtempSync(join(tmpdir(), 'drashti-wifi-turn-'));
    const real = new WifiCredentialStore(root, standInSecureStorage().storage);
    registerWifiJoinIpc({ store: real, fromOperator: () => operator, proMode: () => pro });
    return real;
  }
  /** What a new store finds kept (none: null). */
  const kept = async () =>
    ((await new WifiCredentialStore(root, standInSecureStorage().storage).read()) as { details: unknown })
      .details;

  it('saves, then forgets, as before while the mode and the window hold (a control)', async () => {
    const real = realStore();
    try {
      const reading = real.read();
      const saving = invoke(IPC.wifiJoin.save, details);
      expect(await reading).toEqual({ ok: true, details: null });
      expect(await saving).toEqual({ ok: true, details });
      expect(await kept()).toEqual(details);
      expect(await invoke(IPC.wifiJoin.forget)).toEqual({ ok: true, details: null });
      expect(await kept()).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps nothing when Simple Mode comes before a waiting Save’s turn', async () => {
    const real = realStore();
    try {
      const reading = real.read();
      const saving = invoke(IPC.wifiJoin.save, details);
      pro = false;
      await reading;
      const answer = await saving;
      expect(await kept(), 'nothing kept').toBeNull();
      expect(answer).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('forgets nothing when Simple Mode comes before a waiting Forget’s turn', async () => {
    const real = realStore();
    try {
      expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: true });
      const reading = real.read();
      const forgetting = invoke(IPC.wifiJoin.forget);
      pro = false;
      await reading;
      const answer = await forgetting;
      expect(await kept(), 'the details are still kept').toEqual(details);
      expect(answer).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps nothing when the window is no longer the operator’s by a waiting Save’s turn', async () => {
    const real = realStore();
    try {
      const reading = real.read();
      const saving = invoke(IPC.wifiJoin.save, details);
      operator = false;
      await reading;
      const answer = await saving;
      expect(await kept(), 'nothing kept').toBeNull();
      expect(answer).toEqual({ ok: false, message: 'Only the operator window can read Wi-Fi details.' });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // Lead review SHOULD-B1: the IPC's own gates are asked again too (its page, access, Simple Mode's lock).
  it('keeps nothing when access stops before a waiting Save’s turn', async () => {
    const real = realStore();
    try {
      const reading = real.read();
      const saving = invoke(IPC.wifiJoin.save, details);
      later.push('access');
      await reading;
      const answer = await saving;
      expect(await kept(), 'nothing kept').toBeNull();
      expect(answer).toEqual({ ok: false, message: STOPPED_REFUSAL });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('forgets nothing when access stops before a waiting Forget’s turn', async () => {
    const real = realStore();
    try {
      expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: true });
      const reading = real.read();
      const forgetting = invoke(IPC.wifiJoin.forget);
      later.push('access');
      await reading;
      const answer = await forgetting;
      expect(await kept(), 'the details are still kept').toEqual(details);
      expect(answer).toEqual({ ok: false, message: STOPPED_REFUSAL });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // Lead review NIT-B2.
  it('forgets nothing when the window is no longer the operator’s by a waiting Forget’s turn', async () => {
    const real = realStore();
    try {
      expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: true });
      const reading = real.read();
      const forgetting = invoke(IPC.wifiJoin.forget);
      operator = false;
      await reading;
      const answer = await forgetting;
      expect(await kept(), 'the details are still kept').toEqual(details);
      expect(answer).toEqual({ ok: false, message: 'Only the operator window can read Wi-Fi details.' });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('goes on with the next waiting request after one refused at its turn', async () => {
    const real = realStore();
    try {
      const reading = real.read();
      const refused = invoke(IPC.wifiJoin.save, details);
      const next = invoke(IPC.wifiJoin.save, details);
      later.push('access');
      await reading;
      expect(await refused).toEqual({ ok: false, message: STOPPED_REFUSAL });
      expect(await next, 'the next one goes ahead').toEqual({ ok: true, details });
      expect(await kept()).toEqual(details);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // Lead review NIT-B1: asked again just before the record is put in place or removed (on Windows the folder's and
  // the file's protection take seconds after the turn starts).
  it('keeps nothing when Simple Mode comes while a Save is being written', async () => {
    realStore();
    try {
      later.push(null, 'simple');
      const answer = await invoke(IPC.wifiJoin.save, details);
      expect(await kept(), 'nothing kept').toBeNull();
      expect(answer).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
      expect(
        readdirSync(join(root, WIFI_PRIVATE_DIR)).filter((f) => f.endsWith('.tmp')),
        'no temporary copy left',
      ).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('forgets nothing when Simple Mode comes just before the record would go', async () => {
    realStore();
    try {
      expect(await invoke(IPC.wifiJoin.save, details)).toMatchObject({ ok: true });
      later.push(null, 'simple');
      const answer = await invoke(IPC.wifiJoin.forget);
      expect(await kept(), 'the details are still kept').toEqual(details);
      expect(answer).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
