import { execFileSync } from 'node:child_process';
import {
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
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';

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

  it('sets native permissions before keeping any details, on both Mac and Windows', async () => {
    expect(await new WifiCredentialStore(root).save(value)).toMatchObject({ ok: true });
    const dir = join(root, WIFI_PRIVATE_DIR);
    const file = join(dir, readdirSync(dir)[0] ?? 'missing');
    if (process.platform === 'win32') {
      const acl = join(root, 'placeholder-acl.txt');
      execFileSync('icacls.exe', [dir, '/save', acl, '/q'], { windowsHide: true });
      const text = readFileSync(acl).toString('utf16le');
      const sid = /S-1-\d+(?:-\d+)+/u.exec(
        execFileSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], {
          encoding: 'utf8',
          windowsHide: true,
        }),
      )?.[0];
      expect(sid).toBeTruthy();
      expect(text).toContain(`D:PAI(A;OICI;FA;;;${sid ?? 'missing'})`);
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
});
