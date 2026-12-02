import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  PhoneRelayApi,
  PhoneRelayConfigResult,
  PhoneRelayOffer,
  PhoneRelayOfferResult,
  PhoneRelayResult,
  PhoneRelayStatus,
} from '../../../shared/phone-relay';
import { useMode } from '../operator/mode-store';
import { PhoneRelayCard } from './PhoneRelayCard';
import { RelayCardController } from './relay-controller';

const ENDPOINT = 'wss://relay-placeholder.example/relay/v1';
const PRIVATE_FAILURE = 'Placeholder private endpoint and credential failure';
const FAILED = 'The relay settings could not be changed. Try again.';
const CONNECTED: PhoneRelayStatus = {
  on: true,
  configured: true,
  canEnable: true,
  state: 'connected',
  peers: 0,
  reason: null,
};
const OFF: PhoneRelayStatus = { ...CONNECTED, on: false, state: 'off' };
const FORGOTTEN: PhoneRelayStatus = {
  on: false,
  configured: false,
  canEnable: false,
  state: 'not-configured',
  peers: 0,
  reason: 'not-configured',
};
const OFFER: PhoneRelayOffer = {
  url: 'https://publisher-placeholder.example/v/alpha.25/pair#r=placeholder-room&s=synthetic-only-pair-secret',
  expiresAt: Date.UTC(2099, 0, 1),
  kind: 'remote',
  name: 'Placeholder private relay phone',
};
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
/** Drain only the bounded Promise continuations used by the IPC mocks; no wall-clock waits or retries. */
const settled = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
const controllers: RelayCardController[] = [];
const fixture = (initialPro = true) => {
  const api = {
    read: vi.fn<PhoneRelayApi['read']>().mockResolvedValue({ ok: true, status: { ...CONNECTED } }),
    readConfig: vi
      .fn<PhoneRelayApi['readConfig']>()
      .mockResolvedValue({ ok: true, config: { endpoint: ENDPOINT } }),
    configure: vi.fn<PhoneRelayApi['configure']>().mockResolvedValue({ ok: true, status: { ...CONNECTED } }),
    setOn: vi
      .fn<PhoneRelayApi['setOn']>()
      .mockImplementation((on) =>
        Promise.resolve({ ok: true, status: { ...CONNECTED, on, state: on ? 'connected' : 'off' } }),
      ),
    startPairing: vi.fn<PhoneRelayApi['startPairing']>().mockResolvedValue({ ok: true, offer: { ...OFFER } }),
    cancelPairing: vi
      .fn<PhoneRelayApi['cancelPairing']>()
      .mockResolvedValue({ ok: true, status: { ...CONNECTED } }),
    forget: vi.fn<PhoneRelayApi['forget']>().mockResolvedValue({ ok: true, status: { ...FORGOTTEN } }),
  };
  let pro = initialPro;
  const modeListeners = new Set<() => void>();
  let poll: (() => void) | null = null;
  const cancelPoll = vi.fn(() => {
    poll = null;
  });
  const repeat = vi.fn((callback: () => void, _milliseconds: number) => {
    poll = callback;
    return cancelPoll;
  });
  const controller = new RelayCardController({
    api,
    isPro: () => pro,
    subscribeMode: (listener) => {
      modeListeners.add(listener);
      return () => {
        modeListeners.delete(listener);
      };
    },
    repeat,
  });
  controllers.push(controller);
  return {
    controller,
    api,
    repeat,
    cancelPoll,
    tick: () => {
      poll?.();
    },
    mode: (next: boolean) => {
      pro = next;
      for (const listener of modeListeners) listener();
    },
    silentMode: (next: boolean) => {
      pro = next;
    },
  };
};
const ready = async (pro = true) => {
  const data = fixture(pro);
  data.controller.start();
  await settled();
  return data;
};

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  useMode.setState({ mode: null });
});

describe('mounted Phones relay controller privacy and request races', () => {
  it('starts safely off without IPC, private data, or timers before mounting', () => {
    const data = fixture();
    expect(data.controller.getSnapshot()).toMatchObject({
      status: FORGOTTEN,
      config: null,
      offer: null,
      error: null,
      busy: false,
    });
    for (const method of Object.values(data.api)) expect(method).not.toHaveBeenCalled();
    expect(data.repeat).not.toHaveBeenCalled();
  });

  it('polls safe status at one second with at most one read pending', async () => {
    const data = fixture();
    const first = deferred<PhoneRelayResult>();
    data.api.read.mockReturnValueOnce(first.promise);
    data.controller.start();
    expect(data.repeat).toHaveBeenCalledTimes(1);
    expect(data.repeat.mock.calls[0]?.[1]).toBe(1000);
    for (let index = 0; index < 5; index++) data.tick();
    expect(data.api.read).toHaveBeenCalledTimes(1);
    first.resolve({ ok: true, status: { ...CONNECTED, peers: 2 } });
    await settled();
    expect(data.controller.getSnapshot().status.peers).toBe(2);
    data.tick();
    await settled();
    expect(data.api.read).toHaveBeenCalledTimes(2);
  });

  it('reads private configuration once per Pro entry rather than on safe polls', async () => {
    const data = await ready();
    expect(data.controller.getSnapshot().config?.endpoint).toBe(ENDPOINT);
    for (let index = 0; index < 3; index++) {
      data.tick();
      await settled();
    }
    expect(data.api.readConfig).toHaveBeenCalledTimes(1);
    data.mode(false);
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
    data.mode(true);
    await settled();
    expect(data.api.readConfig).toHaveBeenCalledTimes(2);
    expect(data.controller.getSnapshot().config?.endpoint).toBe(ENDPOINT);
  });

  it('keeps Simple to safe status and admits no private reads or mutations', async () => {
    const data = await ready(false);
    expect(data.api.read).toHaveBeenCalledTimes(1);
    expect(data.api.readConfig).not.toHaveBeenCalled();
    expect(data.controller.getSnapshot().status.state).toBe('connected');
    await data.controller.configure(ENDPOINT);
    await data.controller.setOn(true);
    await data.controller.setOn(false);
    await data.controller.startPairing('remote', 'Placeholder');
    await data.controller.cancelPairing();
    await data.controller.forget();
    for (const method of [
      data.api.configure,
      data.api.setOn,
      data.api.startPairing,
      data.api.cancelPairing,
      data.api.forget,
    ])
      expect(method).not.toHaveBeenCalled();
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
  });

  it('drops a private reply from an earlier mode generation even after Pro returns', async () => {
    const data = fixture();
    const old = deferred<PhoneRelayConfigResult>();
    const current = deferred<PhoneRelayConfigResult>();
    data.api.readConfig.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    data.controller.start();
    data.mode(false);
    data.mode(true);
    old.resolve({ ok: true, config: { endpoint: ENDPOINT } });
    await settled();
    expect(data.controller.getSnapshot().config).toBeNull();
    current.resolve({ ok: true, config: { endpoint: 'wss://current-placeholder.example/relay/v1' } });
    await settled();
    expect(data.controller.getSnapshot().config?.endpoint).toBe('wss://current-placeholder.example/relay/v1');
  });

  it('uses a live mode check after awaits even before a mode subscription is delivered', async () => {
    const data = fixture();
    const pending = deferred<PhoneRelayConfigResult>();
    data.api.readConfig.mockReturnValueOnce(pending.promise);
    data.controller.start();
    data.silentMode(false);
    pending.resolve({ ok: true, config: { endpoint: ENDPOINT } });
    await settled();
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
    await data.controller.startPairing('remote');
    expect(data.api.startPairing).not.toHaveBeenCalled();
  });

  it('disposes timers and ignores pending private and safe replies after unmount', async () => {
    const data = fixture();
    const status = deferred<PhoneRelayResult>();
    const config = deferred<PhoneRelayConfigResult>();
    data.api.read.mockReturnValueOnce(status.promise);
    data.api.readConfig.mockReturnValueOnce(config.promise);
    const listener = vi.fn();
    data.controller.subscribe(listener);
    data.controller.start();
    data.controller.dispose();
    const notifications = listener.mock.calls.length;
    status.resolve({ ok: true, status: { ...CONNECTED } });
    config.resolve({ ok: true, config: { endpoint: ENDPOINT } });
    await settled();
    data.tick();
    expect(data.cancelPoll).toHaveBeenCalledTimes(1);
    expect(data.api.read).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(notifications);
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
  });

  it('survives effect cleanup and restart without accepting the old private generation', async () => {
    const data = fixture();
    const old = deferred<PhoneRelayConfigResult>();
    data.api.readConfig.mockReturnValueOnce(old.promise);
    data.controller.start();
    data.controller.dispose();
    data.controller.start();
    await settled();
    expect(data.controller.getSnapshot().config?.endpoint).toBe(ENDPOINT);
    old.resolve({ ok: true, config: { endpoint: 'wss://stale-placeholder.example/relay/v1' } });
    await settled();
    expect(data.controller.getSnapshot().config?.endpoint).toBe(ENDPOINT);
    expect(data.repeat).toHaveBeenCalledTimes(2);
  });

  it('drops private configuration immediately on Off and ignores the old keychain reply', async () => {
    const data = fixture();
    const config = deferred<PhoneRelayConfigResult>();
    const off = deferred<PhoneRelayResult>();
    data.api.readConfig.mockReturnValueOnce(config.promise);
    data.api.setOn.mockReturnValueOnce(off.promise);
    data.controller.start();
    await settled();
    const request = data.controller.setOn(false);
    expect(data.api.setOn).toHaveBeenCalledWith(false);
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
    config.resolve({ ok: true, config: { endpoint: ENDPOINT } });
    await settled();
    expect(data.controller.getSnapshot().config).toBeNull();
    off.resolve({ ok: true, status: { ...OFF } });
    await request;
    expect(data.controller.getSnapshot().status.on).toBe(false);
  });

  it('does not let an older status poll undo Off', async () => {
    const data = fixture();
    const oldStatus = deferred<PhoneRelayResult>();
    data.api.read.mockReturnValueOnce(oldStatus.promise);
    data.controller.start();
    await data.controller.setOn(false);
    oldStatus.resolve({ ok: true, status: { ...CONNECTED } });
    await settled();
    expect(data.controller.getSnapshot().status.on).toBe(false);
    expect(data.controller.getSnapshot().offer).toBeNull();
  });

  it('clears the old offer, configuration and error before a new pairing awaits', async () => {
    const data = await ready();
    await data.controller.startPairing('remote', OFFER.name);
    expect(data.controller.getSnapshot().offer?.name).toBe(OFFER.name);
    const next = deferred<PhoneRelayOfferResult>();
    data.api.startPairing.mockReturnValueOnce(next.promise);
    const pending = data.controller.startPairing('stage', 'Placeholder new stage phone');
    expect(data.controller.getSnapshot()).toMatchObject({
      config: null,
      offer: null,
      error: null,
      busy: true,
    });
    next.resolve({ ok: true, offer: { ...OFFER, kind: 'stage', name: 'Placeholder new stage phone' } });
    await pending;
    expect(data.controller.getSnapshot().offer?.kind).toBe('stage');
  });

  it('keeps emergency Cancel available during pending pairing and discards its late offer', async () => {
    const data = await ready();
    const pairing = deferred<PhoneRelayOfferResult>();
    data.api.startPairing.mockReturnValueOnce(pairing.promise);
    const pending = data.controller.startPairing('remote');
    expect(data.controller.getSnapshot().pairingPending).toBe(true);
    await data.controller.cancelPairing();
    expect(data.api.cancelPairing).toHaveBeenCalledTimes(1);
    pairing.resolve({ ok: true, offer: { ...OFFER } });
    await pending;
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
  });

  it('keeps emergency Forget available during configuration and ignores its late successful status', async () => {
    const data = await ready();
    const configuring = deferred<PhoneRelayResult>();
    data.api.configure.mockReturnValueOnce(configuring.promise);
    const pending = data.controller.configure(ENDPOINT);
    await data.controller.forget();
    expect(data.api.forget).toHaveBeenCalledTimes(1);
    expect(data.controller.getSnapshot()).toMatchObject({
      status: FORGOTTEN,
      config: null,
      offer: null,
      error: null,
    });
    configuring.resolve({ ok: true, status: { ...CONNECTED } });
    await pending;
    expect(data.controller.getSnapshot().status.configured).toBe(false);
  });

  it('keeps emergency Off available during pending enable and ignores its late success', async () => {
    const data = await ready();
    const enabling = deferred<PhoneRelayResult>();
    data.api.setOn.mockReturnValueOnce(enabling.promise);
    const pending = data.controller.setOn(true);
    await data.controller.setOn(false);
    expect(data.api.setOn.mock.calls.map((call) => call[0])).toEqual([true, false]);
    enabling.resolve({ ok: true, status: { ...CONNECTED } });
    await pending;
    expect(data.controller.getSnapshot().status.on).toBe(false);
  });

  it('bounds urgent requests separately and keeps normal mutations blocked until pending work settles', async () => {
    const data = await ready();
    const pairing = deferred<PhoneRelayOfferResult>();
    const off = deferred<PhoneRelayResult>();
    const cancel = deferred<PhoneRelayResult>();
    const forget = deferred<PhoneRelayResult>();
    data.api.startPairing.mockReturnValueOnce(pairing.promise);
    data.api.setOn.mockReturnValueOnce(off.promise);
    data.api.cancelPairing.mockReturnValueOnce(cancel.promise);
    data.api.forget.mockReturnValueOnce(forget.promise);
    const normal = data.controller.startPairing('remote');
    const requests = [
      data.controller.setOn(false),
      data.controller.cancelPairing(),
      data.controller.forget(),
    ];
    const duplicates = [
      data.controller.setOn(false),
      data.controller.cancelPairing(),
      data.controller.forget(),
      data.controller.configure(ENDPOINT),
      data.controller.setOn(true),
    ];
    expect(data.api.setOn).toHaveBeenCalledTimes(1);
    expect(data.api.cancelPairing).toHaveBeenCalledTimes(1);
    expect(data.api.forget).toHaveBeenCalledTimes(1);
    expect(data.api.configure).not.toHaveBeenCalled();
    expect(data.controller.getSnapshot()).toMatchObject({
      busy: true,
      urgentBusy: { off: true, cancel: true, forget: true },
    });
    off.resolve({ ok: true, status: { ...OFF } });
    cancel.resolve({ ok: true, status: { ...CONNECTED } });
    forget.resolve({ ok: true, status: { ...FORGOTTEN } });
    pairing.resolve({ ok: true, offer: { ...OFFER } });
    await Promise.all([normal, ...requests, ...duplicates]);
    expect(data.controller.getSnapshot()).toMatchObject({
      status: FORGOTTEN,
      config: null,
      offer: null,
      busy: false,
      urgentBusy: { off: false, cancel: false, forget: false },
    });
  });

  it('drops an offer and error when a safe poll reports that the relay went off', async () => {
    const data = await ready();
    await data.controller.startPairing('remote');
    expect(data.controller.getSnapshot().offer).not.toBeNull();
    data.api.read.mockResolvedValueOnce({ ok: true, status: { ...OFF } });
    data.tick();
    await settled();
    expect(data.controller.getSnapshot()).toMatchObject({
      status: OFF,
      config: null,
      offer: null,
      error: null,
    });
  });

  it('never uses private API failure messages as rendered copy and allows a normal retry', async () => {
    const data = await ready();
    data.api.configure.mockResolvedValueOnce({ ok: false, message: PRIVATE_FAILURE });
    await data.controller.configure(ENDPOINT);
    expect(data.controller.getSnapshot()).toMatchObject({ error: FAILED, busy: false });
    expect(JSON.stringify(data.controller.getSnapshot())).not.toContain(PRIVATE_FAILURE);
    await data.controller.configure(ENDPOINT);
    expect(data.api.configure).toHaveBeenCalledTimes(2);
    expect(data.controller.getSnapshot().error).toBeNull();
  });

  it('clears an existing controlled error synchronously before emergency Off awaits', async () => {
    const data = await ready();
    data.api.configure.mockResolvedValueOnce({ ok: false, message: PRIVATE_FAILURE });
    await data.controller.configure(ENDPOINT);
    expect(data.controller.getSnapshot().error).toBe(FAILED);
    const off = deferred<PhoneRelayResult>();
    data.api.setOn.mockReturnValueOnce(off.promise);
    const pending = data.controller.setOn(false);
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
    off.resolve({ ok: true, status: { ...OFF } });
    await pending;
  });

  it('contains rejected private requests and does not publish their error after Simple', async () => {
    const data = await ready();
    const pairing = deferred<PhoneRelayOfferResult>();
    data.api.startPairing.mockReturnValueOnce(pairing.promise);
    const pending = data.controller.startPairing('remote');
    expect(data.api.startPairing).toHaveBeenCalledTimes(1);
    data.mode(false);
    pairing.reject(new Error(PRIVATE_FAILURE));
    await pending;
    expect(data.controller.getSnapshot()).toMatchObject({ config: null, offer: null, error: null });
  });

  it('owns published API data so later mutable replies cannot change the view', async () => {
    const data = fixture();
    const status = { ...CONNECTED };
    const config = { endpoint: ENDPOINT };
    data.api.read.mockResolvedValueOnce({ ok: true, status });
    data.api.readConfig.mockResolvedValueOnce({ ok: true, config });
    data.controller.start();
    await settled();
    status.peers = 99;
    config.endpoint = 'wss://mutated-placeholder.example/relay/v1';
    expect(data.controller.getSnapshot().status.peers).toBe(0);
    expect(data.controller.getSnapshot().config?.endpoint).toBe(ENDPOINT);
    const offer = { ...OFFER };
    data.api.startPairing.mockResolvedValueOnce({ ok: true, offer });
    await data.controller.startPairing('remote');
    offer.name = 'Changed private name';
    expect(data.controller.getSnapshot().offer?.name).toBe(OFFER.name);
    expect(Object.isFrozen(data.controller.getSnapshot())).toBe(true);
  });

  it('renders current Pro data and hides stale private props in Simple before effects run', async () => {
    const data = await ready();
    useMode.setState({ mode: 'pro' });
    const pro = renderToStaticMarkup(
      createElement(PhoneRelayCard, { editable: true, controller: data.controller }),
    );
    expect(pro).toContain(ENDPOINT);
    expect(pro).toContain('Relay connected; waiting for a phone.');
    await data.controller.startPairing('remote');
    const pairing = renderToStaticMarkup(
      createElement(PhoneRelayCard, { editable: true, controller: data.controller }),
    );
    expect(pairing).toContain(OFFER.name);
    useMode.setState({ mode: 'simple' });
    const simple = renderToStaticMarkup(
      createElement(PhoneRelayCard, { editable: false, controller: data.controller }),
    );
    for (const privateValue of [ENDPOINT, OFFER.name, OFFER.url, 'synthetic-only-pair-secret'])
      expect(simple).not.toContain(privateValue);
    expect(simple).not.toMatch(/<(?:input|select|button)\b/u);
    expect(simple).toContain('Relay connected; waiting for a phone.');
    expect(data.api.readConfig).toHaveBeenCalledTimes(1);
  });
});
