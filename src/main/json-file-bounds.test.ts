import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CAPTION_TIMING } from '../shared/captions';
import { MediaCache } from './node-mode/media-cache';
import { readCaptionsSwitch, readCaptionsTuning } from './speech/captions-switch';
import { readState } from './state-file';
import { StreamKeyStore } from './stream/key-store';

/*
 * The small JSON files Drashti keeps are read to a bound, and their top level is checked before it is used (sec27c
 * SHOULD-6). A file far bigger than Drashti ever writes (a copied data folder, another writer) is not read whole into
 * memory and parsed before its form is checked, and a record of the wrong form (null) is not a crash at the start.
 * The bound is 16 MiB (state-file.ts's JSON_FILE_MAX_BYTES), far past any of these files: kilobytes to a few
 * megabytes. Each row's file is made at run time; nothing in it looks like a key.
 */

const BOUND = 16 * 1024 * 1024;

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});
const folder = () => (dir = mkdtempSync(join(tmpdir(), 'drashti-json-bounds-')));

/** JSON text of exactly `bytes` bytes: `value` and a field of padding long enough. */
function sized(value: Record<string, unknown>, bytes: number): string {
  const bare = JSON.stringify({ ...value, pad: '' });
  const text = JSON.stringify({ ...value, pad: 'x'.repeat(bytes - Buffer.byteLength(bare)) });
  expect(Buffer.byteLength(text)).toBe(bytes);
  return text;
}

describe('a state file, read to its bound (sec27c SHOULD-6)', () => {
  it('reads one exactly at the bound as before (a control)', () => {
    const file = join(folder(), 'state.json');
    writeFileSync(file, sized({ kept: true }, BOUND));
    const parse = vi.fn((raw: unknown) => raw);
    expect(readState(file, parse)).toMatchObject({ status: 'ok', value: { kept: true } });
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('never parses one a byte past the bound: it is not what Drashti writes', () => {
    const file = join(folder(), 'state.json');
    writeFileSync(file, sized({ kept: true }, BOUND + 1));
    const parse = vi.fn((raw: unknown) => raw);
    const read = readState(file, parse);
    expect(parse, 'never parsed').not.toHaveBeenCalled();
    expect(read.status).toBe('invalid');
  });
});

describe('a stream key file past the bound (sec27c SHOULD-6)', () => {
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(text, 'utf8'),
    decryptString: (sealed: Buffer) => sealed.toString('utf8'),
  };

  it('holds a profile’s key within the bound (a control)', () => {
    const file = join(folder(), 'keys.json');
    writeFileSync(file, sized({ version: 1, keys: { profile: 'c2VhbGVk' } }, 4096));
    expect(new StreamKeyStore(file, storage).has('profile')).toBe(true);
  });

  it('is not read: no key is taken from it', () => {
    const file = join(folder(), 'keys.json');
    writeFileSync(file, sized({ version: 1, keys: { profile: 'c2VhbGVk' } }, BOUND + 1));
    expect(new StreamKeyStore(file, storage).has('profile'), 'no key taken').toBe(false);
  });
});

describe('a node’s media index (sec27c SHOULD-6)', () => {
  const hash = 'a'.repeat(64);
  const other = 'b'.repeat(64);
  /** A cache over `index`, with each copy it names there (10 bytes each). */
  function cache(index: string): () => MediaCache {
    const at = folder();
    writeFileSync(join(at, `${hash}.png`), Buffer.alloc(10, 1));
    writeFileSync(join(at, `${other}.png`), Buffer.alloc(10, 2));
    writeFileSync(join(at, 'index.json'), index);
    return () =>
      new MediaCache({
        dir: at,
        open: () => Promise.reject(new Error('no Main here')),
        online: () => false,
        inUse: () => [],
        changed: () => undefined,
        log: () => undefined,
      });
  }
  const entry = { ext: 'png', bytes: 10, wantedAt: 0 };
  const index = {
    files: { [hash]: entry, [other]: entry },
    ids: { first: { sha256: hash, ext: 'png', bytes: 10 }, second: { sha256: other, ext: 'png', bytes: 10 } },
  };

  it('holds its copies within the bound (a control)', async () => {
    const made = cache(sized(index, 4096))();
    expect(made.has('first')).toBe(true);
    await made.close();
  });

  it('past the bound is not read: no copy is taken from it', async () => {
    const made = cache(sized(index, BOUND + 1))();
    expect(made.has('first'), 'no copy taken').toBe(false);
    await made.close();
  });

  it('with a null entry starts all the same, without that entry', async () => {
    const start = cache(JSON.stringify({ ...index, files: { [hash]: null, [other]: entry } }));
    let made: MediaCache | undefined;
    expect(() => (made = start()), 'no crash at the start').not.toThrow();
    expect(made?.has('first')).toBe(false);
    expect(made?.has('second')).toBe(true);
    await made?.close();
  });
});

describe('the captions files (sec27c SHOULD-6)', () => {
  it('keep captions off when the switch file is past the bound', () => {
    const at = folder();
    writeFileSync(join(at, 'drashti-captions.json'), sized({ on: true, model: 'turbo' }, BOUND + 1));
    expect(readCaptionsSwitch(at, 'win32', 'x64'), 'not read').toEqual({ on: false, model: 'small' });
  });

  it('take no model choices from a tuning file past the bound', () => {
    const at = folder();
    const tuning = { languageModels: { gu: 'placeholder-gu' } };
    writeFileSync(join(at, 'drashti-captions-tuning.json'), sized(tuning, BOUND + 1));
    expect(readCaptionsTuning(at), 'not read').toEqual({
      languageModels: {},
      timing: DEFAULT_CAPTION_TIMING,
    });
  });

  it('read a tuning file that holds null as none chosen, not a crash', () => {
    const at = folder();
    writeFileSync(join(at, 'drashti-captions-tuning.json'), 'null');
    let read: unknown;
    expect(() => (read = readCaptionsTuning(at)), 'no crash').not.toThrow();
    expect(read).toEqual({ languageModels: {}, timing: DEFAULT_CAPTION_TIMING });
  });
});
