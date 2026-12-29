import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { SecureStorage } from './key-store';
import { NO_SECURE_STORAGE, StreamKeyStore } from './key-store';

/* A made-up key: never a real one. */
const KEY = 'test-made-up-key-0000-aaaa';

/** A stand-in for safeStorage: reversible, and never the plain text on disk. */
const fakeStorage = (available = true, backend?: string): SecureStorage => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from([...Buffer.from(s, 'utf8')].map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString('utf8'),
  ...(backend ? { getSelectedStorageBackend: () => backend } : {}),
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-keys-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('asked with the main thread never waiting (alpha.33)', () => {
  /** The same seal, asked the new way only: the old way throws. */
  const asyncOnly = (more: Partial<SecureStorage> = {}): SecureStorage => {
    const seal = fakeStorage();
    const never = () => {
      throw new Error('asked at once');
    };
    return {
      isEncryptionAvailable: never,
      encryptString: never,
      decryptString: never,
      isAsyncEncryptionAvailable: () => Promise.resolve(true),
      encryptStringAsync: (s) => Promise.resolve(seal.encryptString(s)),
      decryptStringAsync: (b) => Promise.resolve({ result: seal.decryptString(b) }),
      ...more,
    };
  };

  it('keys are never written as they are, and those an older Drashti kept still open', async () => {
    const file = join(dir, 'stream-keys.json');
    new StreamKeyStore(file, fakeStorage()).set('old', KEY);
    const store = new StreamKeyStore(file, asyncOnly());
    expect(await store.getLater('old')).toBe(KEY);
    expect(await store.setLater('new', KEY)).toEqual({ ok: true });
    expect(await store.getLater('new')).toBe(KEY);
    expect(await store.getLater('old'), 'the other keys stay').toBe(KEY);
    const written = readFileSync(file, 'utf8');
    for (const plain of [KEY, Buffer.from(KEY).toString('base64')]) expect(written).not.toContain(plain);
  });

  it('refused, or with no keyring, nothing is written and the words say why', async () => {
    const file = join(dir, 'stream-keys.json');
    const no = { ok: false, message: NO_SECURE_STORAGE };
    const denied = () => Promise.reject(new Error('denied'));
    for (const refusal of [
      { isAsyncEncryptionAvailable: () => Promise.resolve(false) },
      { isAsyncEncryptionAvailable: denied },
      { encryptStringAsync: denied },
      { getSelectedStorageBackend: () => 'basic_text' },
    ]) {
      expect(await new StreamKeyStore(file, asyncOnly(refusal)).setLater('p1', KEY)).toEqual(no);
      expect(existsSync(file)).toBe(false);
    }
  });
});

describe('stream keys', () => {
  it('are kept encrypted, read back in the main process only, and removed', () => {
    const file = join(dir, 'stream-keys.json');
    const store = new StreamKeyStore(file, fakeStorage());
    expect(store.status()).toEqual({ available: true, message: null });
    expect(store.set('p1', KEY)).toEqual({ ok: true });
    expect(store.has('p1')).toBe(true);
    expect(readFileSync(file, 'utf8')).not.toContain(KEY);
    expect(store.get('p1')).toBe(KEY);
    store.remove('p1');
    expect(store.has('p1')).toBe(false);
    expect(store.get('p1')).toBeNull();
  });

  it('are never kept without secure storage, and say why', () => {
    for (const store of [
      new StreamKeyStore(join(dir, 'a.json'), fakeStorage(false)),
      // Linux without a keyring: safeStorage would only obscure the key.
      new StreamKeyStore(join(dir, 'b.json'), fakeStorage(true, 'basic_text')),
      // Tests: as if it were missing.
      new StreamKeyStore(join(dir, 'c.json'), fakeStorage(), true),
    ]) {
      expect(store.status()).toEqual({ available: false, message: NO_SECURE_STORAGE });
      expect(store.set('p1', KEY)).toEqual({ ok: false, message: NO_SECURE_STORAGE });
      expect(store.has('p1')).toBe(false);
    }
  });

  it('read a damaged file as no keys', () => {
    const file = join(dir, 'stream-keys.json');
    const store = new StreamKeyStore(file, fakeStorage());
    store.set('p1', KEY);
    rmSync(file);
    expect(store.get('p1')).toBeNull();
  });

  it('removed: a write cut short beside the file, which may still hold the key, goes too (F6)', () => {
    const file = join(dir, 'stream-keys.json');
    const store = new StreamKeyStore(file, fakeStorage());
    store.set('p1', KEY);
    // Keeping p2's key was cut short between its two steps: the key is beside the file, never moved into it.
    new StreamKeyStore(`${file}.tmp`, fakeStorage()).set('p2', KEY);
    expect(store.has('p2')).toBe(false);
    store.remove('p2');
    expect(() => readFileSync(`${file}.tmp`)).toThrow(/ENOENT/u);
    expect(store.get('p1')).toBe(KEY);
    // And when the key is in the file, as before.
    new StreamKeyStore(`${file}.tmp`, fakeStorage()).set('p1', KEY);
    store.remove('p1');
    expect(() => readFileSync(`${file}.tmp`)).toThrow(/ENOENT/u);
    expect(store.ids()).toEqual([]);
  });
});

// Q58-37 (the owner, 14 Nov 2026: opening Stream asked for the laptop's password, twice): asking the system's secure
// storage whether it works opens the Mac's keychain, which asks for the computer's password. What a window is told
// never asks it; saving a key and going live still do.
describe('what a window is told of secure storage (Q58-37)', () => {
  const counted = (available = true) => {
    const storage = fakeStorage(available);
    const asked = { count: 0 };
    const count =
      <T extends unknown[], R>(fn: (...a: T) => R) =>
      (...a: T): R => {
        asked.count++;
        return fn(...a);
      };
    return {
      asked,
      storage: {
        isEncryptionAvailable: count(() => storage.isEncryptionAvailable()),
        encryptString: count((plain: string) => storage.encryptString(plain)),
        decryptString: count((encrypted: Buffer) => storage.decryptString(encrypted)),
      } satisfies SecureStorage,
    };
  };

  it('never asks the storage: a key is offered until saving one has said otherwise', () => {
    const { asked, storage } = counted();
    const store = new StreamKeyStore(join(dir, 'k.json'), storage);
    expect(store.known()).toEqual({ available: true, message: null });
    expect(asked.count).toBe(0);
    expect(store.set('p', KEY)).toEqual({ ok: true });
    expect(asked.count).toBeGreaterThan(0);
    // A key saved is known from its file alone.
    const before = asked.count;
    expect(store.has('p')).toBe(true);
    expect(store.known()).toEqual({ available: true, message: null });
    expect(asked.count).toBe(before);
  });

  it('a storage that cannot keep keys is said once saving one was refused, as the refusal says', () => {
    const { asked, storage } = counted(false);
    const store = new StreamKeyStore(join(dir, 'k.json'), storage);
    expect(store.known()).toEqual({ available: true, message: null });
    expect(asked.count).toBe(0);
    expect(store.set('p', KEY)).toEqual({ ok: false, message: NO_SECURE_STORAGE });
    expect(store.known()).toEqual({ available: false, message: NO_SECURE_STORAGE });
  });

  it('the tests’ switch for no secure storage is said at once, as before', () => {
    const { asked, storage } = counted();
    expect(new StreamKeyStore(join(dir, 'k.json'), storage, true).known()).toEqual({
      available: false,
      message: NO_SECURE_STORAGE,
    });
    expect(asked.count).toBe(0);
  });
});

describe('keys kept and removed in one write (pairsafe27 PS1)', () => {
  const words = (word: string) => `placeholder-${word}-made-up-words`;

  it('keeps these and removes those together, every other key as it was', () => {
    const store = new StreamKeyStore(join(dir, 'k.json'), fakeStorage());
    expect(store.set('a', words('first'))).toEqual({ ok: true });
    expect(store.set('b', words('second'))).toEqual({ ok: true });
    expect(store.set('d', words('fourth'))).toEqual({ ok: true });
    expect(store.replace({ a: words('again'), c: words('third') }, ['b'])).toEqual({ ok: true });
    expect(Object.fromEntries(store.ids().map((id) => [id, store.get(id)]))).toEqual({
      a: words('again'),
      c: words('third'),
      d: words('fourth'),
    });
  });

  it('refused at any key, or without secure storage: nothing written, the file as it was', () => {
    const file = join(dir, 'k.json');
    for (const refused of ['second', 'third']) {
      const fake = fakeStorage();
      const storage: SecureStorage = {
        ...fake,
        encryptString: (plain) => {
          if (plain === words(refused)) throw new Error('Placeholder: the keychain said no.');
          return fake.encryptString(plain);
        },
      };
      const store = new StreamKeyStore(file, storage);
      expect(store.set('a', words('first'))).toEqual({ ok: true });
      const before = readFileSync(file);
      expect(store.replace({ b: words('second'), c: words('third') }, ['a'])).toEqual({
        ok: false,
        message: NO_SECURE_STORAGE,
      });
      expect(readFileSync(file), `refused at the ${refused}`).toEqual(before);
    }
    const none = new StreamKeyStore(join(dir, 'none.json'), fakeStorage(false));
    expect(none.replace({ a: words('first') })).toEqual({ ok: false, message: NO_SECURE_STORAGE });
    expect(existsSync(join(dir, 'none.json'))).toBe(false);
  });
});

describe('keys written in a library transaction (ytsafe27: its COMMIT failing, or Drashti stopping before it)', () => {
  const words = (word: string) => `placeholder-${word}-made-up-words`;
  const stored = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as { keys: object; next?: unknown };

  it('count only once the library kept the transaction, the keys before left as they are until then', () => {
    const file = join(dir, 'k.json');
    let mark: string | undefined;
    const store = new StreamKeyStore(
      file,
      fakeStorage(),
      false,
      NO_SECURE_STORAGE,
      (token) => token === mark,
    );
    expect(store.set('a', words('first'))).toEqual({ ok: true });
    store.within('one', () => {
      mark = 'one';
      expect(store.set('a', words('second'))).toEqual({ ok: true });
      expect(store.set('b', words('third'))).toEqual({ ok: true });
      // As the transaction sees it.
      expect(store.get('a')).toBe(words('second'));
    });
    // Kept for the transaction as every key is: encrypted, never as plain text.
    expect(stored(file).next).toBeDefined();
    for (const word of ['first', 'second', 'third'])
      expect(readFileSync(file, 'utf8')).not.toContain(words(word));
    // The file's own keys untouched: what older Drashti reads.
    expect(new StreamKeyStore(file, fakeStorage()).get('a')).toBe(words('first'));
    // The library took it back: as before.
    mark = undefined;
    expect([store.get('a'), store.has('b'), store.ids()]).toEqual([words('first'), false, ['a']]);
    // The library kept it: the new keys, and kept for good once settled.
    mark = 'one';
    expect([store.get('a'), store.get('b')]).toEqual([words('second'), words('third')]);
    store.settle();
    expect(stored(file).next).toBeUndefined();
    mark = 'later';
    expect([store.get('a'), store.get('b')]).toEqual([words('second'), words('third')]);
    // A key removed in a transaction the library took back: kept, and the removal let go once settled.
    store.within('two', () => {
      store.remove('a');
    });
    expect(store.get('a')).toBe(words('second'));
    store.settle();
    expect(stored(file).next).toBeUndefined();
    expect(store.get('a')).toBe(words('second'));
  });

  it('a transaction the library never kept, its keys not yet let go, never joins a later one', () => {
    const file = join(dir, 'k.json');
    let mark = 'none yet';
    const store = new StreamKeyStore(
      file,
      fakeStorage(),
      false,
      NO_SECURE_STORAGE,
      (token) => token === mark,
    );
    expect(store.set('a', words('first'))).toEqual({ ok: true });
    store.within('one', () => store.set('a', words('second')));
    // Not settled (Drashti stopped): the next transaction's keys alone count for it.
    store.within('two', () => store.set('b', words('third')));
    mark = 'two';
    expect([store.get('a'), store.get('b')]).toEqual([words('first'), words('third')]);
  });

  it('older Drashti (alpha.26 reads version 1 and its keys) takes a file with a transaction’s keys, its keys alone', () => {
    const older = z.object({ version: z.literal(1), keys: z.record(z.string(), z.string()) });
    const file = join(dir, 'k.json');
    const store = new StreamKeyStore(file, fakeStorage(), false, NO_SECURE_STORAGE, () => false);
    expect(store.set('a', words('first'))).toEqual({ ok: true });
    store.within('one', () => store.set('b', words('second')));
    const read = older.safeParse(stored(file));
    expect(read.success).toBe(true);
    expect(Object.keys(read.data?.keys ?? {})).toEqual(['a']);
  });

  it('a store that cannot ask the library writes them as they are', () => {
    const file = join(dir, 'k.json');
    const store = new StreamKeyStore(file, fakeStorage());
    store.within('one', () => store.set('a', words('first')));
    expect(stored(file).next).toBeUndefined();
    expect(store.get('a')).toBe(words('first'));
  });

  it('Drashti’s stream keys ask the library (index.ts gives the store its mark)', () => {
    const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    expect(main).toMatch(
      /new StreamKeyStore\(\s*join\(app\.getPath\('userData'\), 'stream-keys\.json'\),[^;]*keptBy\(settings\),?\s*\);/u,
    );
  });
});
