import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { IpcMainInvokeEvent, WebContents } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  WirelessCameraReceiverEvent,
  WirelessCamerasStatus,
} from '../../shared/phones/wireless-camera-api';
import { CameraReceiverOwners, type CameraOwnersDeps } from './receiver-owners';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected the generated test value');
  return value;
}

afterEach(() => vi.useRealTimers());
const empty: WirelessCamerasStatus = { configured: true, on: true, state: 'connected', cameras: [] };
function page() {
  const emitter = new EventEmitter();
  const contents = emitter as unknown as WebContents;
  const frame = {};
  const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent;
  return { emitter, contents, frame, event, allowed: true };
}
function fixture() {
  const pages = [page(), page()];
  let notify: ((owner: string, event: WirelessCameraReceiverEvent) => void) | undefined;
  let reset: (() => void) | undefined;
  const service: CameraOwnersDeps['service'] = {
    status: () => empty,
    onStatus: () => () => undefined,
    onReceiver: (listener) => {
      notify = listener;
      return () => undefined;
    },
    onReset: (listener) => {
      reset = listener;
      return () => undefined;
    },
    attach: vi.fn(() => Promise.resolve(randomUUID())),
    signal: vi.fn(() => true),
    release: vi.fn(),
    playing: vi.fn(),
    ownerGone: vi.fn(),
  };
  const receiver = vi.fn();
  const status = vi.fn();
  const owners = new CameraReceiverOwners({
    service,
    status,
    receiver,
    allowed: (event) =>
      pages.some(
        (page) => page.allowed && event.sender === page.contents && event.senderFrame === page.frame,
      ),
  });
  const attach = async (index = 0) => {
    const result = await owners.attach(required(pages[index]).event, randomUUID());
    if (!result.ok) throw new Error('Expected receiver attachment');
    const call = required(vi.mocked(service.attach).mock.calls.at(-1));
    return { sessionId: result.sessionId, owner: call[1] };
  };
  return {
    pages,
    service,
    receiver,
    status,
    owners,
    attach,
    notify: (owner: string, event: WirelessCameraReceiverEvent) => notify?.(owner, event),
    reset: () => reset?.(),
  };
}

describe('Main-owned browser camera receiver leases', () => {
  it('keeps a document capability across receiver reset and retires it on same-frame same-URL navigation', () => {
    const f = fixture();
    const page = required(f.pages[0]);
    const old = f.owners.document(page.event);
    expect(old()).toBe(true);
    f.reset();
    expect(old()).toBe(true);
    page.emitter.emit('did-navigate');
    expect(old()).toBe(false);
    // Both event and frame objects are deliberately reused; only Main's retired document record distinguishes them.
    const next = f.owners.document(page.event);
    expect(next()).toBe(true);
    expect(old()).toBe(false);
    expect(f.service.attach).not.toHaveBeenCalled();
  });
  it('pins leases to the exact owner and main frame; another page or subframe cannot signal or release them', async () => {
    const f = fixture();
    const lease = await f.attach();
    const other = await f.attach(1);
    const signal = JSON.stringify({ type: 'offer', sessionId: lease.sessionId, sdp: 'generated offer' });
    expect(f.owners.signal(required(f.pages[1]).event, lease.sessionId, signal)).toBe(false);
    const subframe = { ...required(f.pages[0]).event, senderFrame: {} } as unknown as IpcMainInvokeEvent;
    expect(f.owners.signal(subframe, lease.sessionId, signal)).toBe(false);
    f.owners.release(required(f.pages[1]).event, lease.sessionId);
    expect(f.service.signal).not.toHaveBeenCalled();
    expect(f.service.release).not.toHaveBeenCalled();
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, signal)).toBe(true);
    expect(f.service.signal).toHaveBeenLastCalledWith(lease.owner, lease.sessionId, signal);
    f.notify(other.owner, { type: 'closed', sessionId: lease.sessionId });
    expect(f.receiver).not.toHaveBeenCalled();
    f.notify(lease.owner, { type: 'closed', sessionId: lease.sessionId });
    expect(f.receiver).toHaveBeenCalledWith(required(f.pages[0]).contents, {
      type: 'closed',
      sessionId: lease.sessionId,
    });
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, signal)).toBe(false);
  });

  it.each(['did-navigate', 'destroyed', 'render-process-gone'])(
    '%s revokes every lease and a pending attachment cannot cross the document boundary',
    async (event) => {
      const f = fixture();
      const lease = await f.attach();
      let finish: ((sessionId: string) => void) | undefined;
      vi.mocked(f.service.attach).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const pending = f.owners.attach(required(f.pages[0]).event, randomUUID());
      required(f.pages[0]).emitter.emit(event);
      expect(f.service.ownerGone).toHaveBeenCalledWith(lease.owner);
      const late = randomUUID();
      finish?.(late);
      expect((await pending).ok).toBe(false);
      expect(f.service.release).toHaveBeenCalledWith(lease.owner, late);
      expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, 'placeholder')).toBe(false);
      expect(required(f.pages[0]).emitter.listenerCount('did-navigate')).toBe(0);
    },
  );

  it('refuses Stage preview/access loss before work, and closes an attachment cancelled before its reply', async () => {
    const f = fixture();
    required(f.pages[0]).allowed = false;
    expect((await f.owners.attach(required(f.pages[0]).event, randomUUID())).ok).toBe(false);
    expect(f.service.attach).not.toHaveBeenCalled();
    required(f.pages[0]).allowed = true;
    let finish: ((sessionId: string) => void) | undefined;
    vi.mocked(f.service.attach).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.owners.attach(required(f.pages[0]).event, randomUUID());
    const owner = required(vi.mocked(f.service.attach).mock.calls[0])[1];
    const sessionId = randomUUID();
    f.notify(owner, { type: 'closed', sessionId });
    finish?.(sessionId);
    expect((await pending).ok).toBe(false);
    expect(f.service.release).toHaveBeenCalledWith(owner, sessionId);
    const lease = await f.attach();
    required(f.pages[0]).allowed = false;
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, 'placeholder')).toBe(false);
    expect(f.service.ownerGone).toHaveBeenCalledWith(lease.owner);
  });

  it('bounds pending requests, message count and byte count before utility forwarding', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const lease = await f.attach();
    const finish: ((sessionId: string) => void)[] = [];
    vi.mocked(f.service.attach).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish.push(resolve);
        }),
    );
    const pending = Array.from({ length: 8 }, () =>
      f.owners.attach(required(f.pages[0]).event, randomUUID()),
    );
    expect((await f.owners.attach(required(f.pages[0]).event, randomUUID())).ok).toBe(false);
    expect(f.service.attach).toHaveBeenCalledTimes(9);
    const wire = JSON.stringify({ type: 'ice', sessionId: lease.sessionId, candidate: null });
    for (let index = 0; index < 128; index++)
      expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, wire)).toBe(true);
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, wire)).toBe(false);
    expect(f.service.signal).toHaveBeenCalledTimes(128);
    await vi.advanceTimersByTimeAsync(2000);
    vi.mocked(f.service.signal).mockClear();
    for (let index = 0; index < 14; index++)
      expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, 'x'.repeat(72 * 1024))).toBe(true);
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, 'x'.repeat(72 * 1024))).toBe(false);
    expect(f.owners.signal(required(f.pages[0]).event, lease.sessionId, 'x'.repeat(72 * 1024 + 1))).toBe(
      false,
    );
    expect(f.service.signal).toHaveBeenCalledTimes(14);
    // No pending promise can confer a lease: reset revokes its Main owner before any later result.
    f.reset();
    expect(f.service.ownerGone).toHaveBeenCalledWith(lease.owner);
    for (const resolve of finish) resolve(randomUUID());
    expect((await Promise.all(pending)).every((result) => !result.ok)).toBe(true);
  });
});
