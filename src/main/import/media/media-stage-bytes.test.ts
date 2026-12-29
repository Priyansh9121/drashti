import type * as FsModule from 'node:fs';
import type * as FsPromisesModule from 'node:fs/promises';
import {
  constants,
  createReadStream,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  truncateSync,
  writeFileSync,
  appendFileSync,
} from 'node:fs';
import { copyFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { MediaStore, sha256File } from './media-store';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof FsModule>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof FsPromisesModule>();
  return { ...fs, copyFile: vi.fn(fs.copyFile), rename: vi.fn(fs.rename) };
});

const LARGE = 64 * 1024 * 1024;
const worlds: { dir: string; db: ReturnType<typeof openDatabase> }[] = [];
function world() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-stage-bytes-'));
  const mediaDir = join(dir, 'Media');
  mkdirSync(mediaDir);
  const db = openDatabase(':memory:');
  worlds.push({ dir, db });
  const store = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 });
  const source = (name: string, contents = 'Placeholder source bytes', size = LARGE) => {
    const file = join(dir, name);
    writeFileSync(file, contents);
    truncateSync(file, size);
    return file;
  };
  const files = () =>
    readdirSync(mediaDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);
  return { dir, mediaDir, db, store, source, files };
}
beforeEach(async () => {
  const fs = await vi.importActual<typeof FsModule>('node:fs');
  const promises = await vi.importActual<typeof FsPromisesModule>('node:fs/promises');
  vi.mocked(createReadStream).mockReset().mockImplementation(fs.createReadStream);
  vi.mocked(copyFile).mockReset().mockImplementation(promises.copyFile);
  vi.mocked(rename).mockReset().mockImplementation(promises.rename);
});
afterEach(() => {
  for (const w of worlds.splice(0)) {
    w.db.close();
    rmSync(w.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
const stage = (store: MediaStore, file: string, size = LARGE) =>
  store.stage(file, undefined, undefined, undefined, size);
const forceAttempts = () =>
  vi
    .mocked(copyFile)
    .mock.calls.filter(([, , flags]) => ((flags ?? 0) & constants.COPYFILE_FICLONE_FORCE) !== 0);

describe('large direct media bytes', () => {
  it('reads a definitely-new source once when cloning is unavailable, keeping its complete hash and bytes', async () => {
    const w = world();
    const file = w.source('Placeholder fresh.mp4');
    const expected = await sha256File(file);
    vi.mocked(createReadStream).mockClear();
    vi.mocked(copyFile).mockRejectedValueOnce(
      Object.assign(new Error('Clone unavailable'), { code: 'ENOTSUP' }),
    );
    const result = await stage(w.store, file);
    expect(result).toMatchObject({ ok: true, staged: expected });
    expect(forceAttempts()).toHaveLength(1);
    expect(vi.mocked(createReadStream).mock.calls.filter(([path]) => path === file)).toHaveLength(1);
    if (!result.ok) throw new Error('The generated source was not staged.');
    expect(await sha256File(join(w.mediaDir, result.staged.rel))).toEqual(expected);
    expect(w.files()).toHaveLength(1);
    expect(readdirSync(w.mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
  });

  for (const unknownLength of [false, true])
    it(`keeps a known duplicate hash-first in a fresh store${unknownLength ? ' even with an unknown recorded length' : ''}`, async () => {
      const w = world();
      const file = w.source('Placeholder duplicate.mp4');
      const first = await stage(w.store, file);
      if (!first.ok) throw new Error('The generated source was not staged.');
      w.store.addStaged(first.staged, { kind: 'media', path: file });
      if (unknownLength) w.db.prepare('UPDATE media SET bytes = NULL').run();
      const fresh = new MediaStore(w.db, { dir: w.mediaDir, freeBytes: () => 1024 ** 4 });
      vi.mocked(copyFile).mockClear();
      expect(await stage(fresh, file)).toMatchObject({ ok: true, staged: { sha256: first.staged.sha256 } });
      expect(copyFile).not.toHaveBeenCalled();
      expect(w.files()).toHaveLength(1);
    });

  it('fully hashes a same-sized new source and keeps both distinct files', async () => {
    const w = world();
    const firstFile = w.source('Placeholder first.mp4', 'Placeholder first content');
    const secondFile = w.source('Placeholder second.mp4', 'Placeholder other content');
    const first = await stage(w.store, firstFile);
    if (!first.ok) throw new Error('The first generated source was not staged.');
    w.store.addStaged(first.staged, { kind: 'media', path: firstFile });
    const fresh = new MediaStore(w.db, { dir: w.mediaDir, freeBytes: () => 1024 ** 4 });
    const fs = await vi.importActual<typeof FsModule>('node:fs');
    const promises = await vi.importActual<typeof FsPromisesModule>('node:fs/promises');
    let sourceHashFinished = false;
    vi.mocked(createReadStream).mockImplementation((path, options) => {
      const input = fs.createReadStream(path, options);
      if (path === secondFile)
        input.once('end', () => {
          sourceHashFinished = true;
        });
      return input;
    });
    vi.mocked(copyFile).mockClear();
    vi.mocked(copyFile).mockImplementationOnce(async (from, to, flags) => {
      expect(sourceHashFinished, 'a possible duplicate is fully hashed before any clone or copy').toBe(true);
      await promises.copyFile(from, to, flags);
    });
    const second = await stage(fresh, secondFile);
    if (!second.ok) throw new Error('The second generated source was not staged.');
    expect(second.staged.sha256).not.toBe(first.staged.sha256);
    expect(await sha256File(join(w.mediaDir, second.staged.rel))).toEqual(await sha256File(secondFile));
    expect(forceAttempts()).toHaveLength(1);
    expect(copyFile).toHaveBeenCalledWith(
      secondFile,
      expect.any(String),
      constants.COPYFILE_FICLONE_FORCE | constants.COPYFILE_EXCL,
    );
    expect(w.files()).toHaveLength(2);
  });

  it('does not rewrite a duplicate whose stage has not received a library row yet', async () => {
    const w = world();
    const file = w.source('Placeholder pending.mp4');
    const first = await stage(w.store, file);
    if (!first.ok) throw new Error('The generated source was not staged.');
    expect(w.db.prepare('SELECT COUNT(*) AS count FROM media').get()).toEqual({ count: 0 });
    vi.mocked(copyFile).mockClear();
    expect(await stage(w.store, file)).toMatchObject({ ok: true, staged: { sha256: first.staged.sha256 } });
    expect(copyFile).not.toHaveBeenCalled();
    expect(w.files()).toHaveLength(1);
  });

  it('a known-size new source uses exactly two streamed reads when clone support is absent', async () => {
    const w = world();
    const earlier = w.source('Placeholder known length.mp4', 'Placeholder earlier bytes');
    const first = await stage(w.store, earlier);
    if (!first.ok) throw new Error('The earlier generated source was not staged.');
    w.store.addStaged(first.staged, { kind: 'media', path: earlier });
    const file = w.source('Placeholder streamed fallback.mp4', 'Placeholder other bytes');
    const expected = await sha256File(file);
    const fresh = new MediaStore(w.db, { dir: w.mediaDir, freeBytes: () => 1024 ** 4 });
    vi.mocked(createReadStream).mockClear();
    vi.mocked(copyFile).mockClear();
    vi.mocked(copyFile).mockRejectedValueOnce(
      Object.assign(new Error('Clone unavailable'), { code: 'ENOTSUP' }),
    );
    const result = await stage(fresh, file);
    expect(result).toMatchObject({ ok: true, staged: expected });
    expect(vi.mocked(createReadStream).mock.calls.filter(([path]) => path === file)).toHaveLength(2);
    expect(vi.mocked(createReadStream).mock.calls).toHaveLength(2);
    expect(forceAttempts()).toHaveLength(1);
    if (!result.ok) throw new Error('The fallback source was not staged.');
    expect(await sha256File(join(w.mediaDir, result.staged.rel))).toEqual(expected);
    expect(w.files()).toHaveLength(2);
    expect(readdirSync(w.mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
  });

  it('still finds already stored bytes with only the reserved space free, even before a row was committed', async () => {
    const w = world();
    const file = w.source('Placeholder low space.mp4');
    const first = await stage(w.store, file);
    if (!first.ok) throw new Error('The generated source was not staged.');
    const full = new MediaStore(w.db, { dir: w.mediaDir, freeBytes: () => 2 * 1024 ** 3 });
    vi.mocked(copyFile).mockClear();
    expect(await stage(full, file)).toMatchObject({ ok: true, staged: { sha256: first.staged.sha256 } });
    expect(copyFile).not.toHaveBeenCalled();
    expect(w.files()).toHaveLength(1);
  });

  it('never publishes a copied snapshot after the source changes, and cleans its own private temporary directory', async () => {
    const w = world();
    const file = w.source('Placeholder changing.mp4');
    const fs = await vi.importActual<typeof FsPromisesModule>('node:fs/promises');
    vi.mocked(copyFile).mockImplementationOnce(async (from, to) => {
      // Model a completed clone on every platform, then change the original before the snapshot is hashed.
      await fs.copyFile(from, to);
      appendFileSync(file, 'Changed');
    });
    expect(await stage(w.store, file)).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
    expect(w.files()).toEqual([]);
    expect(readdirSync(w.mediaDir)).toEqual([]);
  });

  it('reserves an in-flight size before another concurrent stage can choose copy-first', async () => {
    const w = world();
    const file = w.source('Placeholder concurrent.mp4');
    vi.mocked(createReadStream).mockClear();
    const results = await Promise.all([stage(w.store, file), stage(w.store, file)]);
    expect(results.every((result) => result.ok)).toBe(true);
    const first = results[0];
    const second = results[1];
    if (!first.ok || !second.ok) throw new Error('The concurrent generated source was not staged.');
    expect(second.staged.sha256).toBe(first.staged.sha256);
    // One completed source checksum for the hash-first stage, plus one checksum for every actual copy/clone.
    expect(vi.mocked(createReadStream).mock.calls.length).toBe(forceAttempts().length + 1);
    expect(await sha256File(join(w.mediaDir, first.staged.rel))).toEqual(await sha256File(file));
    expect(w.files()).toHaveLength(1);
    expect(readdirSync(w.mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
  });

  it('concurrent distinct sources of the same size each publish their own full hash and bytes', async () => {
    const w = world();
    const firstFile = w.source('Placeholder concurrent first.mp4', 'Placeholder concurrent content A');
    const secondFile = w.source('Placeholder concurrent second.mp4', 'Placeholder concurrent content B');
    vi.mocked(createReadStream).mockClear();
    const results = await Promise.all([stage(w.store, firstFile), stage(w.store, secondFile)]);
    const checksumReads = vi.mocked(createReadStream).mock.calls.length;
    const first = results[0];
    const second = results[1];
    if (!first.ok || !second.ok) throw new Error('The distinct concurrent sources were not staged.');
    expect(second.staged.sha256).not.toBe(first.staged.sha256);
    expect(await sha256File(join(w.mediaDir, first.staged.rel))).toEqual(await sha256File(firstFile));
    expect(await sha256File(join(w.mediaDir, second.staged.rel))).toEqual(await sha256File(secondFile));
    expect(checksumReads).toBe(3);
    expect(forceAttempts()).toHaveLength(2);
    expect(w.files()).toHaveLength(2);
    expect(readdirSync(w.mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
  });

  for (const size of [1024, LARGE])
    it(`never publishes changed same-length bytes under an earlier hash on the ${size === LARGE ? 'known-size large' : 'small'} fallback path`, async () => {
      const w = world();
      let kept: string[] = [];
      if (size === LARGE) {
        const earlier = w.source('Placeholder earlier.mp4', 'Placeholder kept source', size);
        const first = await stage(w.store, earlier, size);
        if (!first.ok) throw new Error('The earlier generated source was not staged.');
        w.store.addStaged(first.staged, { kind: 'media', path: earlier });
        kept = w.files();
      }
      const file = w.source('Placeholder copy race.mp4', 'Placeholder version A', size);
      const fresh = new MediaStore(w.db, { dir: w.mediaDir, freeBytes: () => 1024 ** 4 });
      const fs = await vi.importActual<typeof FsPromisesModule>('node:fs/promises');
      vi.mocked(copyFile).mockImplementationOnce(async (from, to, flags) => {
        writeFileSync(file, 'Placeholder version B');
        truncateSync(file, size);
        await fs.copyFile(from, to, flags);
      });
      const result = await stage(fresh, file, size);
      if (result.ok) {
        const copied = await sha256File(join(w.mediaDir, result.staged.rel));
        expect(
          copied.sha256,
          'a successful stage must describe the owned bytes, even after a source race',
        ).toBe(result.staged.sha256);
      }
      expect(result).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
      expect(w.files().sort()).toEqual(kept.sort());
    });

  it('an already cancelled large stage publishes nothing and creates no private copy', async () => {
    const w = world();
    const file = w.source('Placeholder cancelled large.mp4');
    const expected = await sha256File(file);
    const controller = new AbortController();
    controller.abort();
    const result = await w.store.stage(file, undefined, controller.signal, undefined, LARGE);
    expect(result).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
    expect(copyFile).not.toHaveBeenCalled();
    expect(w.files()).toEqual([]);
    expect(readdirSync(w.mediaDir)).toEqual([]);
    expect(await sha256File(file)).toEqual(expected);
  });

  it('cancelling after a cloned snapshot closes its hash read and removes this stage’s private directory', async () => {
    const w = world();
    const file = w.source('Placeholder cancelled snapshot.mp4');
    const expected = await sha256File(file);
    const controller = new AbortController();
    const fs = await vi.importActual<typeof FsPromisesModule>('node:fs/promises');
    vi.mocked(copyFile).mockImplementationOnce(async (from, to) => {
      // A completed private snapshot on every platform; cancellation precedes hashing or publication.
      await fs.copyFile(from, to);
      controller.abort();
    });
    const result = await w.store.stage(file, undefined, controller.signal, undefined, LARGE);
    expect(result).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
    expect(w.files()).toEqual([]);
    expect(readdirSync(w.mediaDir)).toEqual([]);
    expect(await sha256File(file)).toEqual(expected);
  });

  it('one stopped as something goes up is read once when its turn comes, not twice', async () => {
    const w = world();
    const file = w.source('Placeholder stopped.mp4');
    const stop = new AbortController();
    vi.mocked(copyFile).mockImplementationOnce(() => {
      stop.abort();
      return Promise.reject(Object.assign(new Error('Clone unavailable'), { code: 'ENOTSUP' }));
    });
    expect(await w.store.stage(file, undefined, stop.signal, undefined, LARGE)).toMatchObject({ ok: false });
    vi.mocked(createReadStream).mockClear();
    vi.mocked(copyFile).mockRejectedValueOnce(
      Object.assign(new Error('Clone unavailable'), { code: 'ENOTSUP' }),
    );
    expect(await stage(w.store, file)).toMatchObject({ ok: true });
    expect(vi.mocked(createReadStream).mock.calls.filter(([path]) => path === file)).toHaveLength(1);
    expect(w.files()).toHaveLength(1);
  });

  it('cancelling the streamed fallback removes its file and private directory after closing the actual read', async () => {
    const w = world();
    const file = w.source(
      'Placeholder cancelled fallback.mp4',
      'Placeholder fallback bytes',
      3 * 1024 * 1024,
    );
    const expected = await sha256File(file);
    const controller = new AbortController();
    const fs = await vi.importActual<typeof FsModule>('node:fs');
    let sourceReads = 0;
    vi.mocked(createReadStream).mockImplementation((path, options) => {
      const input = fs.createReadStream(path, options);
      if (path === file && ++sourceReads === 2) input.once('data', () => controller.abort());
      return input;
    });
    vi.mocked(copyFile).mockRejectedValueOnce(
      Object.assign(new Error('Clone unavailable'), { code: 'ENOTSUP' }),
    );
    const result = await w.store.stage(file, undefined, controller.signal);
    expect(result).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
    expect(sourceReads).toBe(2);
    expect(w.files()).toEqual([]);
    expect(readdirSync(w.mediaDir).filter((name) => name.startsWith('.importing-'))).toEqual([]);
    expect(await sha256File(file)).toEqual(expected);
  });
});

describe('on Windows, a virus scanner reading the copy just written', () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  });
  afterEach(() => {
    if (platform) Object.defineProperty(process, 'platform', platform);
  });
  const held = (code: string) => Object.assign(new Error(`${code}: placeholder`), { code });

  for (const [how, size] of [
    ['large', LARGE],
    ['small', 1024],
  ] as const) {
    it(`for a moment: a ${how} file comes in all the same`, async () => {
      const w = world();
      const file = w.source('Placeholder scanned.mp4', undefined, size);
      vi.mocked(rename).mockRejectedValueOnce(held('EPERM')).mockRejectedValueOnce(held('EBUSY'));
      const { sha256 } = await sha256File(file);
      expect(await stage(w.store, file, size)).toMatchObject({ ok: true, staged: { sha256 } });
      expect(rename).toHaveBeenCalledTimes(3);
      expect(w.files()).toEqual([`${sha256}.mp4`]);
    });

    it(`that never lets go: a ${how} file is refused in words, with nothing left behind`, async () => {
      const w = world();
      const file = w.source('Placeholder held.mp4', undefined, size);
      vi.mocked(rename).mockRejectedValue(held('EBUSY'));
      expect(await stage(w.store, file, size)).toMatchObject({ ok: false, issue: { code: 'copy-failed' } });
      expect(w.files()).toEqual([]);
    });
  }
});
