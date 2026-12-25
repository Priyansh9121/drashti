import type * as FsPromises from 'node:fs/promises';
import { constants, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';

/*
 * sec27c NIT-1: read() looked at the record by its name (its type and size), changed its mode by its name, then
 * opened it and read all of it. A file swapped in between (ordinarily by the same OS user) was checked as one file and
 * read as another. The opened file decides now: its own type and size, its mode changed through it, and no more than
 * a record's bytes read from it. Here only what opening the record gives is a stand-in, where a row says; the folder,
 * the first look by name, the record's bytes and the secure storage are real. Windows' own file protection
 * (PowerShell) is not started here: wifi-private-acl.test.ts and the Windows CI job prove it.
 */
const swap = vi.hoisted(() => ({
  /** What opening the record gives next (null: the real file). */
  opened: null as { kind: 'file' | 'other'; size: number; bytes: Buffer } | null,
  /** What was done to that stand-in. */
  reads: 0,
  modes: [] as number[],
  closed: 0,
  /** Every path whose mode was changed by its name. */
  named: [] as string[],
  /** How each open of the record asked to open it. */
  flags: [] as number[],
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    chmod: async (...args: Parameters<typeof FsPromises.chmod>) => {
      swap.named.push(String(args[0]));
      await real.chmod(...args);
    },
    open: async (...args: Parameters<typeof FsPromises.open>) => {
      if (String(args[0]).endsWith('details.json')) swap.flags.push(Number(args[1]));
      const opened = swap.opened;
      if (!opened || !String(args[0]).endsWith('details.json')) return real.open(...args);
      swap.opened = null;
      const handle = {
        stat: () =>
          Promise.resolve({
            isFile: () => opened.kind === 'file',
            isSymbolicLink: () => false,
            size: opened.size,
          }),
        chmod: (mode: number) => {
          swap.modes.push(mode);
          return Promise.resolve();
        },
        read: (buffer: Buffer, offset: number, length: number, position: number) => {
          swap.reads++;
          const end = Math.min(opened.bytes.length, position + length);
          const bytesRead = position < end ? opened.bytes.copy(buffer, offset, position, end) : 0;
          return Promise.resolve({ bytesRead, buffer });
        },
        readFile: () => {
          swap.reads++;
          return Promise.resolve(opened.bytes.toString('utf8'));
        },
        close: () => {
          swap.closed++;
          return Promise.resolve();
        },
      };
      return handle as unknown as FsPromises.FileHandle;
    },
  };
});
vi.mock('./wifi-windows-acl', () => ({ protectWifiWindows: () => Promise.resolve() }));

const value = {
  ssid: 'Placeholder private Wi-Fi',
  password: 'placeholder-private-password',
  authentication: 'WPA' as const,
  hidden: false,
};
const secure = standInSecureStorage().storage;
const noRefusal = (): null => null;
const FAILED =
  'The Wi-Fi details could not be read or saved privately on this computer. You can forget them and try again.';
let root = '';
/** The saved record's real bytes. */
let record = Buffer.alloc(0);
const recordPath = () => join(root, WIFI_PRIVATE_DIR, 'details.json');
/** `size` bytes that still read as the saved record: its JSON, then spaces. */
const padded = (size: number) => Buffer.concat([record, Buffer.alloc(size - record.length, 0x20)]);
const read = () => new WifiCredentialStore(root, secure).read();

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'drashti-wifi-opened-'));
  Object.assign(swap, { opened: null, reads: 0, modes: [], closed: 0 });
  expect(await new WifiCredentialStore(root, secure).save(value, noRefusal)).toEqual({
    ok: true,
    details: value,
  });
  record = readFileSync(recordPath());
  swap.named = [];
  swap.flags = [];
});
afterEach(() => {
  swap.opened = null;
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('the remembered Wi-Fi record is checked, changed and read as the file opened (sec27c NIT-1)', () => {
  it('changes the record’s mode through the opened file, never by its name', async () => {
    swap.opened = { kind: 'file', size: record.length, bytes: record };
    expect(await read()).toEqual({ ok: true, details: value });
    expect(swap.named, 'no mode changed by the record’s name').not.toContain(recordPath());
    expect(swap.modes).toEqual(process.platform === 'win32' ? [] : [0o600]);
    expect(swap.closed).toBe(1);
  });

  it('refuses a record swapped for a bigger file after its first look, reading none of it', async () => {
    expect(record.length).toBeLessThan(4096);
    swap.opened = { kind: 'file', size: 5000, bytes: padded(5000) };
    expect(await read()).toEqual({ ok: false, message: FAILED });
    expect(swap.reads, 'nothing read from it').toBe(0);
    expect(swap.modes, 'its mode left alone').toEqual([]);
    expect(swap.closed).toBe(1);
  });

  it('refuses a record swapped for something that is not a plain file, reading none of it', async () => {
    swap.opened = { kind: 'other', size: record.length, bytes: record };
    expect(await read()).toEqual({ ok: false, message: FAILED });
    expect(swap.reads, 'nothing read from it').toBe(0);
    expect(swap.modes, 'its mode left alone').toEqual([]);
    expect(swap.closed).toBe(1);
  });

  it('reads no more than a record’s bytes from a file that grew after it was opened', async () => {
    swap.opened = { kind: 'file', size: record.length, bytes: padded(5000) };
    expect(await read()).toEqual({ ok: false, message: FAILED });
    expect(swap.closed).toBe(1);
  });

  // reviewer27's n1 NIT-1 (n1nb): a pipe swapped in for the record would hold its open until something wrote to
  // it, and every later Wi-Fi read, save and forget waits behind it. A real pipe would hold the test the same way,
  // so the row asks how the record is opened, as download.test.ts does for the .part.
  it('opens the record without following a link or waiting on a pipe', async () => {
    expect(await read()).toEqual({ ok: true, details: value });
    expect(swap.flags, 'the record opened once').toHaveLength(1);
    const how = swap.flags[0] ?? -1;
    const posix = process.platform !== 'win32';
    const noFollow = posix ? constants.O_NOFOLLOW : 0;
    const noWait = posix ? constants.O_NONBLOCK : 0;
    expect(how & noFollow, 'no link followed').toBe(noFollow);
    expect(how & noWait, 'no wait on a pipe').toBe(noWait);
    expect(how & ~(noFollow | noWait), 'opened to read only').toBe(constants.O_RDONLY);
  });
});
