import { ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { traceWifiPrivate } from './wifi-private-trace.test-helper';
import { inspectNativeWifiAccess } from './wifi-windows-acl.test-helper';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';
import type { WifiJoinResult } from '../../../shared/phones/wifi-qr';

const value = {
  ssid: 'Placeholder private Wi-Fi',
  password: 'placeholder-private-password',
  authentication: 'WPA' as const,
  hidden: false,
};
/** The system's secure storage, as for stream keys (review S1). */
const secure = standInSecureStorage().storage;
/** Every write is given its refusal check (D6): here nothing refuses. */
const noRefusal = (): null => null;
let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-wifi-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

describe('remembered Wi-Fi on this OS user’s computer', () => {
  it('reads nothing on a fresh computer, survives a new store, and forgets the file and any temporary copy', async () => {
    const store = new WifiCredentialStore(root, secure);
    expect(await store.read()).toEqual({ ok: true, details: null });
    expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
    expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: value });
    const leftover = join(root, WIFI_PRIVATE_DIR, 'details.00000000-0000-4000-8000-000000000001.tmp');
    writeFileSync(leftover, JSON.stringify({ version: 1, details: value }), { mode: 0o600 });
    expect(existsSync(leftover)).toBe(true);
    expect(await store.forget(noRefusal)).toEqual({ ok: true, details: null });
    expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: null });
    expect(readdirSync(join(root, WIFI_PRIVATE_DIR))).toEqual([]);
  });

  it('serializes concurrent save, read and forget in request order', async () => {
    const store = new WifiCredentialStore(root, secure);
    const saved = store.save(value, noRefusal);
    const read = store.read();
    const cleared = store.forget(noRefusal);
    expect(await saved).toMatchObject({ ok: true });
    expect(await read).toEqual({ ok: true, details: value });
    expect(await cleared).toEqual({ ok: true, details: null });
    expect(await store.read()).toEqual({ ok: true, details: null });
  });

  it('uses the absolute native permission tool when PATH contains an impostor', async () => {
    const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
    const shadow = join(root, 'placeholder-shadow-tools');
    mkdirSync(shadow);
    try {
      if (process.platform === 'win32') {
        const windows = process.env['SystemRoot'];
        if (!windows || !isAbsolute(windows)) throw new Error('Native fixture unavailable.');
        copyFileSync(join(windows, 'System32', 'where.exe'), join(shadow, 'powershell.exe'));
      } else {
        const windows = join(root, 'placeholder-windows');
        const system = join(windows, 'System32', 'WindowsPowerShell', 'v1.0');
        mkdirSync(system, { recursive: true });
        writeFileSync(join(system, 'powershell.exe'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
        writeFileSync(join(shadow, 'powershell.exe'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
        vi.stubEnv('SystemRoot', windows);
        Object.defineProperty(process, 'platform', { ...actualPlatform, value: 'win32' });
      }
      vi.stubEnv('PATH', `${shadow}${delimiter}${process.env['PATH'] ?? ''}`);
      const store = new WifiCredentialStore(root, secure);
      expect((await store.save(value, noRefusal)).ok).toBe(true);
      expect((await store.read()).ok).toBe(true);
      expect((await store.forget(noRefusal)).ok).toBe(true);
    } finally {
      if (actualPlatform) Object.defineProperty(process, 'platform', actualPlatform);
      vi.unstubAllEnvs();
    }
  });

  it('sets native current-user-only permissions before keeping details', async () => {
    expect((await new WifiCredentialStore(root, secure).save(value, noRefusal)).ok).toBe(true);
    const dir = join(root, WIFI_PRIVATE_DIR);
    const file = join(dir, 'details.json');
    if (process.platform === 'win32') {
      const evidence = inspectNativeWifiAccess(dir, file);
      console.info('wifi-private-native-access', JSON.stringify(evidence));
      expect(evidence, 'Native numeric private-access policy failed.').toEqual({
        schema: 2,
        directory: { owner: 1, protected: 1, rules: 1, currentFull: 1, otherRules: 0, inherit: 1 },
        file: { owner: 1, protected: 1, rules: 1, currentFull: 1, otherRules: 0, inherit: 0 },
      });
    } else {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it('fails closed with generic evidence when the native permission process fails', async () => {
    const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
    const windows = join(root, 'placeholder-unavailable-os');
    try {
      vi.stubEnv('SystemRoot', windows);
      Object.defineProperty(process, 'platform', { ...actualPlatform, value: 'win32' });
      const reply = await new WifiCredentialStore(root, secure).save(value, noRefusal);
      expect(reply.ok).toBe(false);
      expect(JSON.stringify(reply).includes(windows)).toBe(false);
      expect(JSON.stringify(reply).includes(value.password)).toBe(false);
      expect(readdirSync(join(root, WIFI_PRIVATE_DIR)).length).toBe(0);
    } finally {
      if (actualPlatform) Object.defineProperty(process, 'platform', actualPlatform);
      vi.unstubAllEnvs();
    }
  });

  it('refuses invalid input without replacing the previous saved details', async () => {
    const store = new WifiCredentialStore(root, secure);
    await store.save(value, noRefusal);
    expect(await store.save({ ...value, authentication: 'enterprise' }, noRefusal)).toMatchObject({
      ok: false,
    });
    expect(await store.read()).toEqual({ ok: true, details: value });
  });

  it('refuses damaged records without returning their contents and can forget them', async () => {
    const store = new WifiCredentialStore(root, secure);
    await store.save(value, noRefusal);
    const dir = join(root, WIFI_PRIVATE_DIR);
    writeFileSync(join(dir, readdirSync(dir)[0] ?? 'missing'), `not JSON ${value.password}`);
    const read = await store.read();
    expect(read).toMatchObject({ ok: false });
    expect(JSON.stringify(read)).not.toContain(value.password);
    expect(await store.forget(noRefusal)).toEqual({ ok: true, details: null });
  });

  it('does not follow a substituted private directory or overwrite anything outside it', async () => {
    const outside = join(root, 'placeholder-outside');
    mkdirSync(outside);
    const link = join(root, WIFI_PRIVATE_DIR);
    symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    expect(await new WifiCredentialStore(root, secure).save(value, noRefusal)).toMatchObject({ ok: false });
    expect(readdirSync(outside)).toEqual([]);
    expect(existsSync(link)).toBe(true);
  });

  it('completes the original native private-persistence calls with numeric-only failure evidence', async () => {
    const trace = await traceWifiPrivate(async () => {
      const store = new WifiCredentialStore(root, secure);
      if (!(await store.save(value, noRefusal)).ok) return 1;
      const read = await new WifiCredentialStore(root, secure).read();
      if (!read.ok || JSON.stringify(read.details) !== JSON.stringify(value)) return 2;
      if (!(await store.forget(noRefusal)).ok) return 3;
      return 0;
    });
    // Only the bounded numeric trace can enter an assertion message, including on a native failure.
    const evidence = JSON.stringify(trace);
    expect(trace.result, evidence).toBe(0);
    expect(trace.dropped, evidence).toBe(0);
    expect(
      trace.events.some(([stage]) => stage === 6),
      evidence,
    ).toBe(true);
    if (process.platform === 'win32') {
      expect(
        trace.events.some(([stage]) => stage === 22),
        evidence,
      ).toBe(true);
    }
  });

  it('discards private error properties and keeps only bounded numeric native codes', async () => {
    const error = new Error('Placeholder failure.');
    Object.defineProperties(error, { errno: { value: -13 }, code: { value: 5 } });
    for (const name of ['message', 'path', 'stdout', 'stderr', 'spawnargs', 'sid', 'cause'])
      Object.defineProperty(error, name, {
        get: () => {
          throw new Error('Private error fields must never be inspected.');
        },
      });
    const trace = await traceWifiPrivate(() => Promise.reject(error));
    expect(trace).toEqual({ result: 255, events: [[99, 2, -13, 5]], dropped: 0 });
  });

  it('observes a child created before its executable name is assigned', async () => {
    const trace = await traceWifiPrivate(() => {
      const child = new ChildProcess();
      Object.defineProperty(child, 'spawnfile', { value: 'whoami.exe', configurable: true });
      child.emit('spawn');
      child.emit('error', Object.assign(new Error('Placeholder failure.'), { errno: -13, code: 5 }));
      child.emit('close', 5, null);
      return Promise.resolve(0);
    });
    expect(trace).toEqual({
      result: 0,
      events: [
        [20, 0, 0, 0],
        [20, 2, -13, 5],
        [20, 2, 0, 5],
      ],
      dropped: 0,
    });
  });

  it('observes an absolute native utility name without retaining its path', async () => {
    const trace = await traceWifiPrivate(() => {
      const child = new ChildProcess();
      Object.defineProperty(child, 'spawnfile', {
        value: join(root, 'System32', 'whoami.exe'),
        configurable: true,
      });
      child.emit('spawn');
      child.emit('close', 0, null);
      return Promise.resolve(0);
    });
    expect(trace).toEqual({
      result: 0,
      events: [
        [20, 0, 0, 0],
        [20, 1, 0, 0],
      ],
      dropped: 0,
    });
  });

  it('bounds event retention while leaving the original missing-record behavior intact', async () => {
    const trace = await traceWifiPrivate(async () => {
      const store = new WifiCredentialStore(root, secure);
      for (let index = 0; index < 35; index++) {
        const result = await store.read();
        if (!result.ok || result.details !== null) return 1;
      }
      return 0;
    });
    expect(trace.result).toBe(0);
    expect(trace.events).toHaveLength(64);
    expect(trace.dropped).toBe(6);
  });
});

describe('every save and forget is given its refusal check (D6)', () => {
  const FAILED =
    'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.';

  it('has no default check that would let a caller leave it out', () => {
    expect(WifiCredentialStore.prototype.save.length).toBe(2);
    expect(WifiCredentialStore.prototype.forget.length).toBe(1);
  });

  it('a save or a forget given no check fails closed and changes nothing', async () => {
    const store = new WifiCredentialStore(root, secure);
    expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
    const unchecked = store as unknown as {
      save(raw: unknown): Promise<WifiJoinResult>;
      forget(): Promise<WifiJoinResult>;
    };
    expect(await unchecked.save({ ...value, ssid: 'Placeholder other Wi-Fi' })).toEqual({
      ok: false,
      message: FAILED,
    });
    expect(await unchecked.forget()).toEqual({ ok: false, message: FAILED });
    expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: value });
  });
});
