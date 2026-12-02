import type { IpcMainInvokeEvent } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { PHONE_RELAY_CHANNELS, PHONE_RELAY_OFF } from '../../../shared/phone-relay';
import type {
  PhoneRelayResult,
  PhoneRelayStatus,
  PhoneRelayConfigResult,
  PhoneRelayOfferResult,
} from '../../../shared/phone-relay';
import { registerPhoneRelayIpc } from './operator-ipc';
import type { PhoneRelayChannel, PhoneRelayHandler, PhoneRelayOperations } from './operator-ipc';

const event = (): IpcMainInvokeEvent => ({}) as IpcMainInvokeEvent;
const setup = () => {
  const operator = event();
  let isOperator = true;
  let pro = true;
  const handlers = new Map<PhoneRelayChannel, PhoneRelayHandler>();
  const ok = (): PhoneRelayResult => ({ ok: true, status: { ...PHONE_RELAY_OFF } });
  const service: PhoneRelayOperations = {
    read: vi.fn(() => ({ ...PHONE_RELAY_OFF })),
    readConfig: vi.fn((): Promise<PhoneRelayConfigResult> =>
      Promise.resolve({ ok: true, config: { endpoint: 'wss://relay.example/relay/v1' } }),
    ),
    configure: vi.fn(() => Promise.resolve(ok())),
    setOn: vi.fn(() => Promise.resolve(ok())),
    startPairing: vi.fn((): Promise<PhoneRelayOfferResult> =>
      Promise.resolve({
        ok: true,
        offer: {
          url: 'https://phones.example/v/25/pair#placeholder',
          expiresAt: 1000,
          kind: 'remote',
          name: 'Placeholder phone',
        },
      }),
    ),
    cancelPairing: vi.fn(() => Promise.resolve(ok())),
    invalidate: vi.fn(),
    forget: vi.fn(() => Promise.resolve(ok())),
  };
  registerPhoneRelayIpc(
    (channel, run) => {
      handlers.set(channel, run);
    },
    { service, fromOperator: (candidate) => candidate === operator && isOperator, proMode: () => pro },
  );
  const call = (channel: PhoneRelayChannel, ...args: unknown[]) => {
    const run = handlers.get(channel);
    if (!run) throw new Error('Missing registered handler');
    return run(operator, ...args);
  };
  return {
    service,
    handlers,
    operator,
    call,
    setPro: (value: boolean) => {
      pro = value;
    },
    loseOperator: () => {
      isOperator = false;
    },
  };
};

describe('phone relay IPC operator and Pro boundary', () => {
  it('lets only the latest overlapping pairing intent commit and return a private offer', async () => {
    const f = setup();
    const pending = new Map<string, () => void>();
    const committed: string[] = [];
    vi.mocked(f.service.startPairing).mockImplementation(async (kind, name, permission) => {
      const selected = name ?? '';
      await new Promise<void>((resolve) => {
        pending.set(selected, resolve);
      });
      if (!permission()) return { ok: false, message: 'Superseded.' };
      committed.push(selected);
      return {
        ok: true,
        offer: { url: 'https://phones.example/v/25/pair#placeholder', expiresAt: 1000, kind, name: selected },
      };
    });
    const earlier = f.call(PHONE_RELAY_CHANNELS.startPairing, 'stage', 'Earlier');
    const latest = f.call(PHONE_RELAY_CHANNELS.startPairing, 'remote', 'Latest');
    pending.get('Latest')?.();
    expect(await latest).toMatchObject({ ok: true, offer: { name: 'Latest', kind: 'remote' } });
    pending.get('Earlier')?.();
    expect(await earlier).toMatchObject({ ok: false });
    expect(committed).toEqual(['Latest']);
  });
  it('keeps Off and Cancel effective while eight ordinary requests are pending', async () => {
    for (const urgent of [PHONE_RELAY_CHANNELS.setOn, PHONE_RELAY_CHANNELS.cancelPairing]) {
      const f = setup();
      const finish: (() => void)[] = [];
      vi.mocked(f.service.startPairing).mockImplementation(
        () =>
          new Promise((resolve) => {
            finish.push(() => {
              resolve({ ok: false, message: 'Finished.' });
            });
          }),
      );
      const pending = Array.from({ length: 8 }, (_, i) =>
        f.call(PHONE_RELAY_CHANNELS.startPairing, 'remote', `Pending ${i}`),
      );
      try {
        const result = await f.call(urgent, ...(urgent === PHONE_RELAY_CHANNELS.setOn ? [false] : []));
        expect(result).toMatchObject({ ok: true });
        if (urgent === PHONE_RELAY_CHANNELS.setOn) {
          expect(f.service.invalidate).toHaveBeenCalledOnce();
          expect(f.service.setOn).toHaveBeenCalledOnce();
        } else expect(f.service.cancelPairing).toHaveBeenCalledOnce();
      } finally {
        for (const complete of finish) complete();
        await Promise.all(pending);
      }
    }
  });
  it('allows safe status for an actual Simple operator and copies only safe fields', async () => {
    const f = setup();
    f.setPro(false);
    const status = {
      ...PHONE_RELAY_OFF,
      rawHostTicket: 'placeholder-private-ticket',
      endpoint: 'wss://private.example/relay/v1',
    };
    vi.mocked(f.service.read).mockReturnValue(status);
    expect(await f.call(PHONE_RELAY_CHANNELS.read)).toEqual({ ok: true, status: PHONE_RELAY_OFF });
    expect(f.service.read).toHaveBeenCalledOnce();
  });
  it('refuses every handler from non-operator windows before touching service data', async () => {
    const f = setup();
    for (const handler of f.handlers.values())
      expect(await handler(event(), 'wss://relay.example/relay/v1')).toMatchObject({ ok: false });
    for (const method of Object.values(f.service)) expect(method).not.toHaveBeenCalled();
  });
  it('refuses every private read and mutation in Simple Mode', async () => {
    const f = setup();
    f.setPro(false);
    for (const [name, channel] of Object.entries(PHONE_RELAY_CHANNELS))
      if (name !== 'read')
        expect(await f.call(channel, 'wss://relay.example/relay/v1')).toMatchObject({ ok: false });
    for (const method of Object.values(f.service)) expect(method).not.toHaveBeenCalled();
  });
  it('allows valid Pro operator configuration, pairing and cancellation', async () => {
    const f = setup();
    expect(await f.call(PHONE_RELAY_CHANNELS.configure, 'https://relay.example/relay/v1')).toMatchObject({
      ok: true,
    });
    expect(f.service.configure).toHaveBeenCalledWith('wss://relay.example/relay/v1', expect.any(Function));
    expect(await f.call(PHONE_RELAY_CHANNELS.setOn, true)).toMatchObject({ ok: true });
    expect(await f.call(PHONE_RELAY_CHANNELS.readConfig)).toEqual({
      ok: true,
      config: { endpoint: 'wss://relay.example/relay/v1' },
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.startPairing, 'remote', 'Placeholder')).toMatchObject({
      ok: true,
      offer: { kind: 'remote' },
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.cancelPairing)).toMatchObject({ ok: true });
  });
  it('rejects insecure/credential endpoints, malformed booleans/kinds/names and extra arguments before work', async () => {
    const f = setup();
    for (const url of [
      'ws://relay.example/relay/v1',
      'wss://user:pass@relay.example/relay/v1',
      'wss://relay.example/relay/v1?ticket=placeholder',
    ])
      expect(await f.call(PHONE_RELAY_CHANNELS.configure, url)).toMatchObject({ ok: false });
    expect(await f.call(PHONE_RELAY_CHANNELS.setOn, 'yes')).toMatchObject({ ok: false });
    expect(await f.call(PHONE_RELAY_CHANNELS.startPairing, 'announcements', 'Placeholder')).toMatchObject({
      ok: false,
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.startPairing, 'chat', 'Placeholder')).toMatchObject({
      ok: false,
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.startPairing, 'remote', ' '.repeat(100))).toMatchObject({
      ok: false,
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.read, 'extra')).toMatchObject({ ok: false });
    for (const method of Object.values(f.service)) expect(method).not.toHaveBeenCalled();
  });
  it('passes a live permission lease so async work cannot mutate after the operator/mode changes', async () => {
    const f = setup();
    let finish: (() => void) | undefined;
    let changed = false;
    vi.mocked(f.service.configure).mockImplementation(async (_endpoint, permission) => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      if (!permission()) return { ok: false, message: 'Refused.' };
      changed = true;
      return { ok: true, status: { ...PHONE_RELAY_OFF } };
    });
    const pending = f.call(PHONE_RELAY_CHANNELS.configure, 'wss://relay.example/relay/v1');
    f.setPro(false);
    f.loseOperator();
    finish?.();
    expect(await pending).toMatchObject({ ok: false });
    expect(changed).toBe(false);
  });
  it('suppresses private offers and safe reads completed after an operator loses authority', async () => {
    const f = setup();
    let finishOffer: (() => void) | undefined;
    vi.mocked(f.service.startPairing).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishOffer = () => {
            resolve({
              ok: true,
              offer: {
                url: 'https://phones.example/v/25/pair#placeholder-secret',
                expiresAt: 1000,
                kind: 'remote',
                name: 'Placeholder',
              },
            });
          };
        }),
    );
    const pending = f.call(PHONE_RELAY_CHANNELS.startPairing, 'remote');
    f.setPro(false);
    finishOffer?.();
    expect(await pending).toMatchObject({ ok: false });
    expect(JSON.stringify(await pending)).not.toContain('placeholder-secret');
    const read = setup();
    let finishRead: (() => void) | undefined;
    vi.mocked(read.service.read).mockImplementation(
      () =>
        new Promise<PhoneRelayStatus>((resolve) => {
          finishRead = () => {
            resolve({ ...PHONE_RELAY_OFF });
          };
        }),
    );
    const reading = read.call(PHONE_RELAY_CHANNELS.read);
    read.loseOperator();
    finishRead?.();
    expect(await reading).toMatchObject({ ok: false });
  });
  it('invalidates synchronously before Forget deletion and never exposes a raw service error', async () => {
    const f = setup();
    const order: string[] = [];
    vi.mocked(f.service.invalidate).mockImplementation(() => {
      order.push('invalidate');
    });
    vi.mocked(f.service.forget).mockImplementation(() => {
      order.push('delete');
      return Promise.resolve({ ok: true, status: { ...PHONE_RELAY_OFF } });
    });
    expect(await f.call(PHONE_RELAY_CHANNELS.forget)).toMatchObject({ ok: true });
    expect(order).toEqual(['invalidate', 'delete']);
    vi.mocked(f.service.configure).mockRejectedValue(new Error('placeholder-private-ticket /private/path'));
    const failed = await f.call(PHONE_RELAY_CHANNELS.configure, 'wss://relay.example/relay/v1');
    expect(failed).toMatchObject({ ok: false });
    expect(JSON.stringify(failed)).not.toContain('placeholder-private-ticket');
    expect(JSON.stringify(failed)).not.toContain('/private/path');
  });
});
