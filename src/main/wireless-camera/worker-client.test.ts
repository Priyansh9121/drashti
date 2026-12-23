import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraWorkerClient } from './worker-client';
import { TestCameraWorker } from './testing/worker-process';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected the generated test value');
  return value;
}

vi.mock('./worker-process', () => ({ spawnCameraWorker: vi.fn() }));
afterEach(() => vi.useRealTimers());
const options = {
  origin: 'https://camera.example:8443',
  port: 8443,
  bind: '127.0.0.1',
  webDir: '/placeholder-public',
  // A client transport test never interprets this placeholder as a certificate or opens a TLS listener.
  tls: { cert: 'placeholder certificate', key: 'placeholder private key' },
};
function fixture() {
  const children: TestCameraWorker[] = [];
  const events = { view: vi.fn(), signal: vi.fn(), closed: vi.fn(), trouble: vi.fn(), failed: vi.fn() };
  const client = new CameraWorkerClient(events, () => {
    const child = new TestCameraWorker();
    children.push(child);
    return child;
  });
  return { client, children, events };
}
async function running() {
  const f = fixture();
  const start = f.client.start(options, [], () => true);
  required(f.children[0]).answer('start', { ok: true });
  expect(await start).toBe(true);
  return { ...f, child: required(f.children[0]) };
}

describe('Main camera worker request ownership and cancellation', () => {
  it('never posts work or starts a child for a caller already denied', async () => {
    const f = fixture();
    expect(await f.client.start(options, [], () => false)).toBe(false);
    expect(f.children).toHaveLength(0);
    const ready = await running();
    expect(await ready.client.attach(randomUUID(), 'owner', () => false)).toBeNull();
    expect(await ready.client.invite(randomUUID(), () => false)).toBeNull();
    expect(ready.child.sent.map((message) => message.type)).toEqual(['restore', 'start']);
  });

  it('cancels a late invitation or receiver when its exact caller lost permission', async () => {
    const f = await running();
    const cameraId = randomUUID();
    let allowed = true;
    const invite = f.client.invite(cameraId, () => allowed);
    const attach = f.client.attach(cameraId, 'owner', () => allowed);
    allowed = false;
    const invitationId = f.child.answer('invite', {
      ok: true,
      invitation: { cameraId, secret: 'a'.repeat(43), expiresAt: Date.now() + 1000 },
    });
    const receiverId = f.child.answer('attach', { ok: true, sessionId: randomUUID() });
    expect(await invite).toBeNull();
    expect(await attach).toBeNull();
    expect(f.child.sent).toContainEqual({ type: 'cancel', requestId: invitationId });
    expect(f.child.sent).toContainEqual({ type: 'cancel', requestId: receiverId });
  });

  it('times out all three pending request types and sends cancellation before ignoring late replies', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const task = f.client.start(options, [], () => true);
    const child = required(f.children[0]);
    const startRequest = required(child.sent.find((message) => message.type === 'start'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await task).toBe(false);
    expect(child.sent).toContainEqual({ type: 'cancel', requestId: startRequest.requestId });
    child.answer('start', { ok: true });
    const invite = f.client.invite(randomUUID(), () => true);
    const attach = f.client.attach(randomUUID(), 'owner', () => true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await invite).toBeNull();
    expect(await attach).toBeNull();
    expect(child.sent.filter((message) => message.type === 'cancel')).toHaveLength(3);
  });

  it('stop revokes pending work immediately and old replies, events and exits cannot replace a new generation', async () => {
    const f = await running();
    const invite = f.client.invite(randomUUID(), () => true);
    const attach = f.client.attach(randomUUID(), 'owner', () => true);
    const stopped = f.client.stop();
    expect(await invite).toBeNull();
    expect(await attach).toBeNull();
    const restart = f.client.start(options, [], () => true);
    const replacement = required(f.children[1]);
    replacement.answer('start', { ok: true });
    expect(await restart).toBe(true);
    f.child.post({ type: 'view', view: [] });
    f.child.post({ type: 'closed', owner: 'owner', sessionId: randomUUID() });
    for (const exit of f.child.exits) exit();
    expect(f.events.view).not.toHaveBeenCalled();
    expect(f.events.closed).not.toHaveBeenCalled();
    expect(f.events.failed).not.toHaveBeenCalled();
    f.child.answer('stop', { ok: true });
    await stopped;
    expect(f.child.killed).toBe(1);
    expect(replacement.killed).toBe(0);
    expect(await f.client.start(options, [], () => true)).toBe(false);
  });

  it('bounds the pending attachment queue before posting to the utility', async () => {
    const f = await running();
    const pending = Array.from({ length: 16 }, () => f.client.attach(randomUUID(), 'owner', () => true));
    expect(await f.client.attach(randomUUID(), 'owner', () => true)).toBeNull();
    expect(f.child.sent.filter((message) => message.type === 'attach')).toHaveLength(16);
    const stopped = f.client.stop();
    f.child.answer('stop', { ok: true });
    await stopped;
    expect(await Promise.all(pending)).toEqual(Array.from({ length: 16 }, () => null));
  });
});
