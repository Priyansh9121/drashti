import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VideoInput } from '../../shared/video-and-sound/video-inputs';
import { wirelessCameraDevice } from '../../shared/phones/wireless-camera';
import { makeAuthority } from '../stream/testing/made-up-ca';
import { WirelessCamerasService, type CameraServiceDeps } from './camera-service';
import { CameraTlsStore, validateCameraTls } from './tls-config';
import { TestCameraWorker } from './testing/worker-process';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected the generated test value');
  return value;
}

vi.mock('./worker-process', () => ({ spawnCameraWorker: vi.fn() }));
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'drashti-camera-service-'));
  directories.push(directory);
  const made = makeAuthority();
  const checked = validateCameraTls({
    origin: 'https://127.0.0.1:8443',
    cert: `${made.certPem}\n${made.caPem}`,
    key: made.keyPem,
  });
  if (!checked.ok) throw new Error('Expected a valid generated TLS identity');
  const store = new CameraTlsStore(join(directory, 'camera-tls.json'), {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from([...Buffer.from(text)].map((byte) => byte ^ 0x5a)),
    decryptString: (bytes) => Buffer.from([...bytes].map((byte) => byte ^ 0x5a)).toString('utf8'),
  });
  expect(store.save(checked.config, () => true)).toEqual({ ok: true });
  const cameraId = randomUUID();
  const inputs: VideoInput[] = [
    { id: randomUUID(), name: 'Generated phone', device: wirelessCameraDevice(cameraId), fit: 'fit' },
  ];
  const children: TestCameraWorker[] = [];
  const pick: CameraServiceDeps['pick'] = vi.fn(() => Promise.resolve(checked));
  const service = new WirelessCamerasService({
    store,
    pick,
    webDir: '/placeholder-public',
    inputs: {
      view: () => ({ inputs: inputs.map((input) => ({ ...input })) }),
      add: (fields) => {
        inputs.push({ ...fields, id: randomUUID() });
        return { ok: true, view: { inputs } };
      },
    },
    spawn: () => {
      const child = new TestCameraWorker();
      children.push(child);
      return child;
    },
  });
  const start = async () => {
    const before = children.length;
    const task = service.setOn(true, () => true);
    // A worker of its own: the one before may still be stopping.
    await vi.waitFor(() =>
      expect(children.slice(before).some((child) => child.sent.some(({ type }) => type === 'start'))).toBe(
        true,
      ),
    );
    const child = required(children.at(-1));
    child.answer('start', { ok: true });
    expect((await task).ok).toBe(true);
    return child;
  };
  return { service, store, checked, inputs, cameraId, children, pick, start };
}

describe('actual camera service generations and input lifecycle', () => {
  it('revokes an invitation when permission changes after its worker reply but before the service continuation', async () => {
    const f = fixture();
    const child = await f.start();
    let allowed = true;
    const pending = f.service.pair(required(f.inputs[0]).id, () => allowed);
    child.answer('invite', {
      ok: true,
      invitation: { cameraId: f.cameraId, secret: 'a'.repeat(43), expiresAt: Date.now() + 1000 },
    });
    allowed = false;
    expect((await pending).ok).toBe(false);
    expect(child.sent).toContainEqual({ type: 'cancel-invitation', cameraId: f.cameraId });
    f.service.close();
  });
  it('keeps safe status and the reserved capture key free of origin, certificate, key and invitation secrets', async () => {
    const f = fixture();
    const child = await f.start();
    const task = f.service.pair(required(f.inputs[0]).id, () => true);
    child.answer('invite', {
      ok: true,
      invitation: { cameraId: f.cameraId, secret: 'a'.repeat(43), expiresAt: Date.now() + 1000 },
    });
    const result = await task;
    expect(result.ok).toBe(true);
    const status = JSON.stringify(f.service.status());
    for (const secret of [
      f.checked.config.origin,
      f.checked.config.cert,
      f.checked.config.key,
      'a'.repeat(43),
    ])
      expect(status).not.toContain(secret);
    expect(required(f.inputs[0]).device).toBe(`drashti-camera:${f.cameraId}`);
    expect(f.service.configView().origin).toBe(f.checked.config.origin);
    f.service.close();
    expect(child.killed).toBe(1);
    expect(f.service.configView()).toEqual({ origin: null, expiresAt: null });
  });

  it('a removed input revokes a pending invitation and receiver, and cannot reappear through a late reply', async () => {
    const f = fixture();
    const child = await f.start();
    const inputId = required(f.inputs[0]).id;
    const pair = f.service.pair(inputId, () => true);
    const attach = f.service.attach(f.cameraId, 'owner', () => true);
    f.inputs.splice(0);
    f.service.syncInputs();
    child.answer('invite', {
      ok: true,
      invitation: { cameraId: f.cameraId, secret: 'a'.repeat(43), expiresAt: Date.now() + 1000 },
    });
    child.answer('attach', { ok: true, sessionId: randomUUID() });
    expect((await pair).ok).toBe(false);
    expect(await attach).toBeNull();
    expect(child.sent).toContainEqual({ type: 'restore', inputs: [] });
    expect(child.sent.filter((message) => message.type === 'cancel')).toHaveLength(2);
    expect(f.service.status().cameras).toEqual([]);
    f.service.close();
  });

  it('Stop cancels pending native setup, and a late picker result cannot save or start it', async () => {
    const f = fixture();
    let finish: ((value: typeof f.checked) => void) | undefined;
    vi.mocked(f.pick).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const saved = vi.spyOn(f.store, 'save');
    const setup = f.service.configure(f.checked.config.origin, () => true);
    await f.service.stop();
    finish?.(f.checked);
    expect((await setup).ok).toBe(false);
    expect(saved).not.toHaveBeenCalled();
    expect(f.children).toHaveLength(0);
    expect(f.service.status().state).toBe('off');
  });

  it('Stop cancels a pending start and its late reply cannot revive the service or kill a replacement', async () => {
    const f = fixture();
    const starting = f.service.setOn(true, () => true);
    await vi.waitFor(() => expect(f.children).toHaveLength(1));
    const old = required(f.children[0]);
    const stopping = f.service.stop();
    old.answer('start', { ok: true });
    expect((await starting).ok).toBe(false);
    expect(f.service.status().state).toBe('off');
    const replacement = await f.start();
    old.answer('stop', { ok: true });
    await stopping;
    expect(f.service.status().state).toBe('connected');
    expect(replacement.killed).toBe(0);
    f.service.close();
  });

  it('an old Forget cannot erase a new configuration while its stop is still pending', async () => {
    const f = fixture();
    const old = await f.start();
    const forgotten = f.service.forget(() => true);
    const next = await f.start();
    old.answer('stop', { ok: true });
    expect((await forgotten).ok).toBe(false);
    expect(f.store.configured()).toBe(true);
    expect(f.service.status().on).toBe(true);
    expect(next.killed).toBe(0);
    f.service.close();
  });
});
