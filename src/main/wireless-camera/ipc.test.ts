import { EventEmitter } from 'node:events';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC, type InvokeChannel } from '../../shared/bridge/ipc';
import type { WirelessCamerasStatus } from '../../shared/phones/wireless-camera-api';
import { registerCameraIpc, type CameraIpcDeps } from './ipc';
import { CameraReceiverOwners, type CameraOwnersDeps } from './receiver-owners';

const hooks = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>(),
  refusal: null as string | null,
}));
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => {
    hooks.handlers.set(channel, handler);
  },
  refusedLater: () => hooks.refusal,
}));
beforeEach(() => {
  hooks.handlers.clear();
  hooks.refusal = null;
});

const status: WirelessCamerasStatus = { configured: false, on: false, state: 'off', cameras: [] };
const refusal = { ok: false as const, message: 'Generated component-test refusal' };

/** Actual IPC registration and document registry, with deferred service work; no app, native picker or media is simulated. */
function fixture() {
  const contents = new EventEmitter();
  const frame = { url: 'file:///generated/index.html' };
  const event = {
    sender: contents as unknown as WebContents,
    senderFrame: frame,
  } as unknown as IpcMainInvokeEvent;
  let pro = true;
  let reset: () => void = () => undefined;
  const permissions: (() => boolean)[] = [];
  const replies: (() => void)[] = [];
  const work = (allowed: () => boolean) =>
    new Promise<typeof refusal>((resolve) => {
      permissions.push(allowed);
      replies.push(() => resolve(refusal));
    });
  const service: CameraIpcDeps['service'] & CameraOwnersDeps['service'] = {
    status: () => status,
    onStatus: () => () => undefined,
    onReceiver: () => () => undefined,
    onReset: (listener) => {
      reset = listener;
      return () => undefined;
    },
    attach: vi.fn(() => Promise.resolve(null)),
    signal: vi.fn(() => false),
    playing: vi.fn(),
    release: vi.fn(),
    ownerGone: vi.fn(),
    configView: () => ({ origin: null, expiresAt: null }),
    configure: (_origin, allowed) => work(allowed),
    setOn: (_on, allowed) => work(allowed),
    forget: (allowed) => work(allowed),
    create: (_name, _fit, allowed) => work(allowed),
    pair: (_id, allowed) => work(allowed),
    cancelPairing: () => refusal,
    disconnect: () => refusal,
  };
  const owners = new CameraReceiverOwners({
    service,
    allowed: (request) =>
      request.sender === event.sender && request.senderFrame === event.senderFrame && hooks.refusal === null,
    status: vi.fn(),
    receiver: vi.fn(),
  });
  const revoke = registerCameraIpc({ service, owners, operator: () => pro });
  const invoke = (channel: InvokeChannel, args: unknown[] = []): Promise<unknown> => {
    const handler = hooks.handlers.get(channel);
    if (!handler) throw new Error('Expected the actual registered camera handler');
    return Promise.resolve(handler(event, ...args));
  };
  const issue = () => [
    invoke(IPC.wirelessCameras.configure, ['https://camera.example:8443']),
    invoke(IPC.wirelessCameras.setOn, [true]),
    invoke(IPC.wirelessCameras.forget),
    invoke(IPC.wirelessCameras.create, ['Generated camera', 'fit']),
    invoke(IPC.wirelessCameras.pair, ['generated-input']),
  ];
  const finish = () => {
    for (const reply of replies.splice(0)) reply();
  };
  return {
    contents,
    event,
    service,
    owners,
    permissions,
    invoke,
    issue,
    finish,
    revoke,
    mode: (next: boolean) => {
      pro = next;
    },
    reset: () => reset(),
  };
}

describe('document- and mode-bound Pro camera setup authority', () => {
  it.each(['did-navigate', 'destroyed', 'render-process-gone'])(
    '%s retires pending picker/start/forget/create/pair callbacks even when frame and URL have not changed',
    async (eventName) => {
      const f = fixture();
      const pending = f.issue();
      expect(f.permissions).toHaveLength(5);
      for (const allowed of f.permissions) expect(allowed()).toBe(true);
      f.contents.emit(eventName);
      for (const allowed of f.permissions) expect(allowed()).toBe(false);
      if (eventName === 'did-navigate') {
        const next = f.invoke(IPC.wirelessCameras.configure, ['https://camera.example:8443']);
        const fresh = f.permissions.at(-1);
        if (!fresh) throw new Error('Expected a new document request');
        expect(fresh()).toBe(true);
        for (const allowed of f.permissions.slice(0, 5)) expect(allowed()).toBe(false);
        f.finish();
        await next;
      } else f.finish();
      expect(await Promise.all(pending)).toEqual(Array.from({ length: 5 }, () => refusal));
      expect(f.service.attach).not.toHaveBeenCalled();
    },
  );

  it('receiver reset preserves its own setup document, while Pro→Simple→Pro never revives an issued callback', async () => {
    const f = fixture();
    const pending = f.issue();
    f.reset();
    for (const allowed of f.permissions) expect(allowed()).toBe(true);
    f.mode(false);
    f.revoke();
    f.mode(true);
    for (const allowed of f.permissions) expect(allowed()).toBe(false);
    const next = f.invoke(IPC.wirelessCameras.setOn, [true]);
    const fresh = f.permissions.at(-1);
    if (!fresh) throw new Error('Expected fresh Pro authority');
    expect(fresh()).toBe(true);
    f.finish();
    await next;
    await Promise.all(pending);
  });

  it('rechecks access and Pro authority before handing native work to the service', async () => {
    const f = fixture();
    f.mode(false);
    expect(await f.invoke(IPC.wirelessCameras.configure, ['https://camera.example:8443'])).toMatchObject({
      ok: false,
    });
    expect(f.permissions).toHaveLength(0);
    f.mode(true);
    hooks.refusal = 'access';
    expect(await f.invoke(IPC.wirelessCameras.create, ['Generated camera', 'fit'])).toMatchObject({
      ok: false,
    });
    expect(f.permissions).toHaveLength(0);
  });
});
