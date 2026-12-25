import type * as FsPromises from 'node:fs/promises';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';

/*
 * The remembered Wi-Fi details are written beside their record, then moved into place; Forget removes the record,
 * and a save first clears any temporary copy a crash left (wifi-credential-store.ts). On a Windows PC something else
 * can hold a file for a moment (its antivirus or search indexer reading one just written, a backup tool): moving or
 * removing it answers EBUSY, EPERM or EACCES once, and a moment later it works. One such answer failed the whole save
 * or Forget (codex win27 WIN27-G5, privfiles27 F4). Now each move and removal is tried again after each of the private
 * saves' waits (state-file.ts throughLockLater: 25, 50, 100 ms, off Main's thread), and then the error stands; any
 * other error stands at once, and on any other system nothing is tried again. The disk here is a real folder; only
 * these answers are made up, where a row says, and the waits are counted, never waited. Windows' own file protection
 * (PowerShell) is not started here: wifi-private-acl.test.ts and the Windows CI job prove it.
 */
type Step = 'rename' | 'unlink';
const trouble = vi.hoisted(() => ({
  /** The answers each step gives next, one a call, before it works. */
  next: { rename: [] as string[], unlink: [] as string[] },
  /** An answer a step gives every time (a lock that does not clear). */
  always: { rename: null as string | null, unlink: null as string | null },
  calls: { rename: 0, unlink: 0 },
  /** The waits asked for (ms), in order. */
  waits: [] as number[],
  answer(step: 'rename' | 'unlink'): Error | null {
    this.calls[step]++;
    const code = this.always[step] ?? this.next[step].shift();
    return code ? Object.assign(new Error(`${code}: placeholder answer`), { code }) : null;
  },
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    rename: async (...args: Parameters<typeof FsPromises.rename>) => {
      const error = trouble.answer('rename');
      if (error) throw error;
      await real.rename(...args);
    },
    unlink: async (...args: Parameters<typeof FsPromises.unlink>) => {
      const error = trouble.answer('unlink');
      if (error) throw error;
      await real.unlink(...args);
    },
  };
});
vi.mock('node:timers/promises', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setTimeout: (ms: number) => {
    trouble.waits.push(ms);
    return Promise.resolve();
  },
}));
vi.mock('./wifi-windows-acl', () => ({ protectWifiWindows: () => Promise.resolve() }));

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
const onSystem = (name: NodeJS.Platform) => {
  Object.defineProperty(process, 'platform', { ...platform, value: name });
};
const value = {
  ssid: 'Placeholder private Wi-Fi',
  password: 'placeholder-private-password',
  authentication: 'WPA' as const,
  hidden: false,
};
const secure = standInSecureStorage().storage;
/** Every write is given its refusal check (D6): here nothing refuses. */
const noRefusal = (): null => null;
const FAILED =
  'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.';
const HELD = ['EBUSY', 'EPERM', 'EACCES'];
let root = '';
const folder = () => join(root, WIFI_PRIVATE_DIR);
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'drashti-wifi-locks-'));
  trouble.next = { rename: [], unlink: [] };
  trouble.always = { rename: null, unlink: null };
  trouble.calls = { rename: 0, unlink: 0 };
  trouble.waits = [];
  onSystem('win32');
});
afterEach(() => {
  if (platform) Object.defineProperty(process, 'platform', platform);
  trouble.next = { rename: [], unlink: [] };
  trouble.always = { rename: null, unlink: null };
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const steps = (): Record<Step, number> => ({ ...trouble.calls });

describe('on Windows, a moment’s lock does not lose the Wi-Fi details’ save or Forget (WIN27-G5, privfiles27 F4)', () => {
  it.each(HELD)('%s once as the details go in place: tried again, and saved whole', async (code) => {
    const store = new WifiCredentialStore(root, secure);
    trouble.next.rename = [code];
    expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
    expect(trouble.waits).toEqual([25]);
    expect(steps().rename).toBe(2);
    expect(readdirSync(folder()), 'the record alone: no temporary copy left').toEqual(['details.json']);
    expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: value });
  });

  it.each(HELD)(
    '%s once as a crash’s temporary copy is cleared before a save: tried again, saved',
    async (code) => {
      const store = new WifiCredentialStore(root, secure);
      expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
      const leftover = join(folder(), 'details.00000000-0000-4000-8000-000000000001.tmp');
      writeFileSync(leftover, 'placeholder leftover', { mode: 0o600 });
      trouble.calls = { rename: 0, unlink: 0 };
      trouble.next.unlink = [code];
      const changed = { ...value, ssid: 'Placeholder other Wi-Fi' };
      expect(await store.save(changed, noRefusal)).toEqual({ ok: true, details: changed });
      expect(trouble.waits).toEqual([25]);
      expect(readdirSync(folder())).toEqual(['details.json']);
      expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: changed });
    },
  );

  it.each(HELD)('%s once as Forget removes the details: tried again, and they are gone', async (code) => {
    const store = new WifiCredentialStore(root, secure);
    expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
    trouble.calls = { rename: 0, unlink: 0 };
    trouble.next.unlink = [code];
    expect(await store.forget(noRefusal)).toEqual({ ok: true, details: null });
    expect(trouble.waits).toEqual([25]);
    expect(readdirSync(folder())).toEqual([]);
    expect(await new WifiCredentialStore(root, secure).read()).toEqual({ ok: true, details: null });
  });

  it('a lock that does not clear: the save fails as before, after the three waits, and no copy is left', async () => {
    const store = new WifiCredentialStore(root, secure);
    trouble.always.rename = 'EBUSY';
    expect(await store.save(value, noRefusal)).toEqual({ ok: false, message: FAILED });
    expect(trouble.waits).toEqual([25, 50, 100]);
    expect(steps().rename).toBe(4);
    expect(readdirSync(folder()), 'its temporary copy removed: nothing half kept').toEqual([]);
    trouble.always.rename = null;
    expect(await store.save(value, noRefusal)).toEqual({ ok: true, details: value });
    trouble.waits = [];
    trouble.always.unlink = 'EPERM';
    expect(await store.forget(noRefusal)).toEqual({ ok: false, message: FAILED });
    expect(trouble.waits).toEqual([25, 50, 100]);
    trouble.always.unlink = null;
    expect(await new WifiCredentialStore(root, secure).read(), 'kept: Forget failed whole').toEqual({
      ok: true,
      details: value,
    });
  });

  it('any other error stands at once, and on any other system nothing is tried again', async () => {
    const store = new WifiCredentialStore(root, secure);
    trouble.next.rename = ['EIO'];
    expect(await store.save(value, noRefusal)).toEqual({ ok: false, message: FAILED });
    expect(trouble.waits).toEqual([]);
    onSystem('darwin');
    trouble.next.rename = ['EBUSY'];
    expect(await store.save(value, noRefusal)).toEqual({ ok: false, message: FAILED });
    trouble.next.unlink = ['EPERM'];
    expect(await store.forget(noRefusal)).toEqual({ ok: false, message: FAILED });
    expect(trouble.waits).toEqual([]);
  });
});
