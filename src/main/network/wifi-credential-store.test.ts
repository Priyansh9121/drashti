import { ChildProcess, execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
import { collectWifiPrivateAcl } from './wifi-private-acl.test-helper';

const value = {
  ssid: 'Placeholder private Wi-Fi',
  password: 'placeholder-private-password',
  authentication: 'WPA' as const,
  hidden: false,
};
let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-wifi-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('remembered Wi-Fi on this OS user’s computer', () => {
  it('reads nothing on a fresh computer, survives a new store, and forgets the file and any temporary copy', async () => {
    const store = new WifiCredentialStore(root);
    expect(await store.read()).toEqual({ ok: true, details: null });
    expect(await store.save(value)).toEqual({ ok: true, details: value });
    expect(await new WifiCredentialStore(root).read()).toEqual({ ok: true, details: value });
    const leftover = join(root, WIFI_PRIVATE_DIR, 'details.00000000-0000-4000-8000-000000000001.tmp');
    writeFileSync(leftover, JSON.stringify({ version: 1, details: value }), { mode: 0o600 });
    expect(existsSync(leftover)).toBe(true);
    expect(await store.forget()).toEqual({ ok: true, details: null });
    expect(await new WifiCredentialStore(root).read()).toEqual({ ok: true, details: null });
    expect(readdirSync(join(root, WIFI_PRIVATE_DIR))).toEqual([]);
  });

  it('serializes concurrent save, read and forget in request order', async () => {
    const store = new WifiCredentialStore(root);
    const saved = store.save(value);
    const read = store.read();
    const cleared = store.forget();
    expect(await saved).toMatchObject({ ok: true });
    expect(await read).toEqual({ ok: true, details: value });
    expect(await cleared).toEqual({ ok: true, details: null });
    expect(await store.read()).toEqual({ ok: true, details: null });
  });

  it('uses the native Windows identity and permission tools when PATH contains different tools with those names', async () => {
    const actualPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
    const shadow = join(root, 'placeholder-shadow-tools');
    mkdirSync(shadow);
    try {
      if (process.platform === 'win32') {
        const windows = process.env['SystemRoot'];
        if (!windows || !isAbsolute(windows)) throw new Error('Native command fixture unavailable.');
        for (const name of ['whoami.exe', 'icacls.exe'])
          copyFileSync(join(windows, 'System32', 'where.exe'), join(shadow, name));
      } else {
        const windows = join(root, 'placeholder-windows');
        const system = join(windows, 'System32');
        mkdirSync(system, { recursive: true });
        // Executable fixtures run through the original child-process API; no successful result is mocked.
        writeFileSync(
          join(system, 'whoami.exe'),
          '#!/bin/sh\nprintf \'%s\\n\' \'"Placeholder","S-1-5-21-1-2-3-1001"\'\n',
          { mode: 0o700 },
        );
        writeFileSync(join(system, 'icacls.exe'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
        for (const name of ['whoami.exe', 'icacls.exe'])
          writeFileSync(join(shadow, name), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
        vi.stubEnv('SystemRoot', windows);
        Object.defineProperty(process, 'platform', { ...actualPlatform, value: 'win32' });
      }
      vi.stubEnv('PATH', `${shadow}${delimiter}${process.env['PATH'] ?? ''}`);
      const store = new WifiCredentialStore(root);
      expect((await store.save(value)).ok).toBe(true);
      expect((await new WifiCredentialStore(root).read()).ok).toBe(true);
      expect((await store.forget()).ok).toBe(true);
      expect(readdirSync(join(root, WIFI_PRIVATE_DIR))).toEqual([]);
    } finally {
      if (actualPlatform) Object.defineProperty(process, 'platform', actualPlatform);
      vi.unstubAllEnvs();
    }
  });

  it('sets native permissions before keeping any details, on both Mac and Windows', async () => {
    expect(await new WifiCredentialStore(root).save(value)).toMatchObject({ ok: true });
    const dir = join(root, WIFI_PRIVATE_DIR);
    const file = join(dir, readdirSync(dir)[0] ?? 'missing');
    if (process.platform === 'win32') {
      const acl = join(root, 'placeholder-acl.txt');
      let text: string;
      let sid: string | undefined;
      try {
        const windows = process.env['SystemRoot'];
        if (!windows || !isAbsolute(windows)) throw new Error('Native command fixture unavailable.');
        execFileSync(join(windows, 'System32', 'icacls.exe'), [dir, '/save', acl, '/q'], {
          windowsHide: true,
          stdio: 'pipe',
        });
        text = readFileSync(acl).toString('utf16le');
        sid = /S-1-\d+(?:-\d+)+/u.exec(
          execFileSync(join(windows, 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {
            encoding: 'utf8',
            windowsHide: true,
            stdio: 'pipe',
          }),
        )?.[0];
      } catch {
        throw new Error('Native private-permissions check failed.');
      }
      // Observe both objects before the original assertion. No descriptor, identity, path or error text is logged.
      let directoryBytes: Buffer = Buffer.alloc(0);
      let fileBytes: Buffer = Buffer.alloc(0);
      let directoryRead = 0;
      let fileRead = 0;
      try {
        directoryBytes = readFileSync(acl);
        directoryRead = 1;
      } catch {
        // Only the numeric collection status may enter the evidence.
      }
      try {
        const windows = process.env['SystemRoot'];
        if (!windows || !isAbsolute(windows)) throw new Error('Native command fixture unavailable.');
        const fileAcl = join(root, 'placeholder-file-acl.txt');
        execFileSync(join(windows, 'System32', 'icacls.exe'), [file, '/save', fileAcl, '/q'], {
          windowsHide: true,
          stdio: 'pipe',
          timeout: 5000,
          maxBuffer: 8192,
        });
        fileBytes = readFileSync(fileAcl);
        fileRead = 1;
      } catch {
        // The diagnostic subprocess's error properties and captured output are private.
      }
      const evidence = {
        schema: 1,
        directory: { read: directoryRead, ...collectWifiPrivateAcl(directoryBytes, sid) },
        file: { read: fileRead, ...collectWifiPrivateAcl(fileBytes, sid) },
        node: process.versions.node.split('.').slice(0, 3).map(Number),
        electron: process.versions.electron.split('.').slice(0, 3).map(Number),
      };
      console.info('wifi-private-native-acl', JSON.stringify(evidence));
      expect(sid).toBeTruthy();
      expect(text.includes(`D:PAI(A;OICI;FA;;;${sid ?? 'missing'})`)).toBe(true);
      for (const observation of [evidence.directory, evidence.file])
        expect(observation, 'Native numeric private-permissions collection failed.').toMatchObject({
          read: 1,
          collectorStatus: 1,
          parseOk: 1,
          records: 1,
          daclPresent: 1,
          unknownAceCount: 0,
          unknownRightsCount: 0,
          malformedCount: 0,
          truncated: 0,
        });
    } else {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it('refuses invalid input without replacing the previous saved details', async () => {
    const store = new WifiCredentialStore(root);
    await store.save(value);
    expect(await store.save({ ...value, authentication: 'enterprise' })).toMatchObject({ ok: false });
    expect(await store.read()).toEqual({ ok: true, details: value });
  });

  it('refuses damaged records without returning their contents and can forget them', async () => {
    const store = new WifiCredentialStore(root);
    await store.save(value);
    const dir = join(root, WIFI_PRIVATE_DIR);
    writeFileSync(join(dir, readdirSync(dir)[0] ?? 'missing'), `not JSON ${value.password}`);
    const read = await store.read();
    expect(read).toMatchObject({ ok: false });
    expect(JSON.stringify(read)).not.toContain(value.password);
    expect(await store.forget()).toEqual({ ok: true, details: null });
  });

  it('does not follow a substituted private directory or overwrite anything outside it', async () => {
    const outside = join(root, 'placeholder-outside');
    mkdirSync(outside);
    const link = join(root, WIFI_PRIVATE_DIR);
    symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    expect(await new WifiCredentialStore(root).save(value)).toMatchObject({ ok: false });
    expect(readdirSync(outside)).toEqual([]);
    expect(existsSync(link)).toBe(true);
  });

  it('completes the original native private-persistence calls with numeric-only failure evidence', async () => {
    const trace = await traceWifiPrivate(async () => {
      const store = new WifiCredentialStore(root);
      if (!(await store.save(value)).ok) return 1;
      const read = await new WifiCredentialStore(root).read();
      if (!read.ok || JSON.stringify(read.details) !== JSON.stringify(value)) return 2;
      if (!(await store.forget()).ok) return 3;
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
        trace.events.some(([stage]) => stage === 20),
        evidence,
      ).toBe(true);
      expect(
        trace.events.some(([stage]) => stage === 21),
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
      const store = new WifiCredentialStore(root);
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
