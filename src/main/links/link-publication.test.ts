import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LINK_KEEP_FREE_BYTES } from '../../shared/library/links';
import { publishDownload, PublicationFailure } from './link-publication';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
function setup(bytes = 2 * 1024 ** 2) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-link-publication-')));
  roots.push(root);
  const work = join(root, '.drashti-work');
  mkdirSync(work);
  const source = join(work, 'download.mp3'),
    target = join(root, 'Saved.mp3');
  const content = Buffer.alloc(bytes, 0x65);
  writeFileSync(source, content);
  return { root, source, target, content };
}
/**
 * Every byte of the file is the content's, as strict as toEqual: the same length and the same bytes. Buffer.equals
 * takes under a millisecond; toEqual walks a 2 MiB Buffer index by index, about 4.5 s of CPU each (11 here), which
 * passed the 20 s limit beside a whole suite. The 2 MiB stay: two 1 MiB chunks are what the floor and cancel rows test.
 */
function expectBytes(file: string, content: Buffer) {
  const bytes = readFileSync(file);
  expect({ length: bytes.length, same: bytes.equals(content) }).toEqual({
    length: content.length,
    same: true,
  });
}
const enough = () => Promise.resolve(100 * 1024 ** 3);

describe('exclusive link download publication', () => {
  it('atomically publishes a completed file without allocating a second full copy', async () => {
    const t = setup();
    const published = await publishDownload(t.source, t.target, {
      freeBytes: () => {
        throw new Error('No extra copy budget for link');
      },
    });
    expect(published.path).toBe(t.target);
    expect(await published.current()).toBe(true);
    expectBytes(t.target, t.content);
    expect(() => lstatSync(t.source)).toThrow();
  });

  it.each([false, true])('never overwrites an existing destination (independent copy %s)', async (copy) => {
    const t = setup();
    writeFileSync(t.target, 'operator destination');
    await expect(publishDownload(t.source, t.target, { copy, freeBytes: enough })).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect(readFileSync(t.target, 'utf8')).toBe('operator destination');
    expectBytes(t.source, t.content);
  });

  it('makes a bounded independent learning copy with the same bytes and its own mark', async () => {
    const t = setup();
    const marked: string[] = [];
    const published = await publishDownload(t.source, t.target, {
      copy: true,
      keepSource: true,
      freeBytes: enough,
      markCopy: (file) => {
        marked.push(file);
        return Promise.resolve();
      },
    });
    expect(await published.current()).toBe(true);
    expectBytes(t.source, t.content);
    expectBytes(t.target, t.content);
    expect(lstatSync(t.source).ino).not.toBe(lstatSync(t.target).ino);
    expect(marked).toEqual([t.target]);
  });

  it('a move on the portable copy path removes its still-owned private part after full publication', async () => {
    const t = setup();
    const published = await publishDownload(t.source, t.target, { copy: true, freeBytes: enough });
    expect(await published.current()).toBe(true);
    expectBytes(t.target, t.content);
    expect(() => lstatSync(t.source)).toThrow();
  });

  it('does not remove a private source replacement that arrives during the empty-output mark', async () => {
    const t = setup();
    const original = join(t.root, 'owned-source');
    await expect(
      publishDownload(t.source, t.target, {
        copy: true,
        freeBytes: enough,
        markCopy: () => {
          renameSync(t.source, original);
          writeFileSync(t.source, 'replacement source');
          return Promise.resolve();
        },
      }),
    ).rejects.toThrow();
    expect(readFileSync(t.source, 'utf8')).toBe('replacement source');
    expectBytes(original, t.content);
    expect(lstatSync(t.target).size).toBe(0);
  });

  it('checks the full extra-copy budget before creating a public file', async () => {
    const t = setup();
    await expect(
      publishDownload(t.source, t.target, {
        copy: true,
        freeBytes: () => Promise.resolve(LINK_KEEP_FREE_BYTES + t.content.length - 1),
      }),
    ).rejects.toThrow(/less than 2 GB/u);
    expect(() => lstatSync(t.target)).toThrow();
    expectBytes(t.source, t.content);
  });

  it('does not cross the keep-free floor on its next chunk and preserves an uncertain replacement', async () => {
    const t = setup();
    let asked = 0;
    const partial = join(t.root, 'owned-partial');
    await expect(
      publishDownload(t.source, t.target, {
        copy: true,
        freeBytes: () => {
          asked++;
          if (asked === 3) {
            renameSync(t.target, partial);
            writeFileSync(t.target, 'operator replacement');
            return Promise.resolve(LINK_KEEP_FREE_BYTES + 512 * 1024);
          }
          return enough();
        },
      }),
    ).rejects.toBeInstanceOf(PublicationFailure);
    expect(asked).toBe(3);
    expect(readFileSync(t.target, 'utf8')).toBe('operator replacement');
    expect(lstatSync(partial).size).toBe(1024 ** 2);
    expectBytes(t.source, t.content);
  });

  it('preserves an exclusive-copy destination replaced during its empty-file mark', async () => {
    const t = setup();
    const owned = join(t.root, 'owned-complete');
    await expect(
      publishDownload(t.source, t.target, {
        copy: true,
        freeBytes: enough,
        markCopy: () => {
          renameSync(t.target, owned);
          writeFileSync(t.target, 'operator replacement');
          return Promise.resolve();
        },
      }),
    ).rejects.toBeInstanceOf(PublicationFailure);
    expect(readFileSync(t.target, 'utf8')).toBe('operator replacement');
    expect(lstatSync(owned).size).toBe(0);
    expectBytes(t.source, t.content);
  });

  it('rechecks full source identity after an on-air wait before creating a hard link', async () => {
    const t = setup();
    utimesSync(t.source, 10_000, 10_000);
    const before = lstatSync(t.source, { bigint: true });
    let onAir = true,
      release: (() => void) | undefined;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = publishDownload(t.source, t.target, {
      onAir: () => onAir,
      waiting: (on) => {
        if (on) release?.();
      },
    });
    await waiting;
    writeFileSync(t.source, Buffer.alloc(t.content.length, 0x78));
    utimesSync(t.source, 10_000, 10_000);
    const after = lstatSync(t.source, { bigint: true });
    expect(after.ino).toBe(before.ino);
    expect(after.size).toBe(before.size);
    expect(after.mtimeNs).toBe(before.mtimeNs);
    expect(after.ctimeNs).not.toBe(before.ctimeNs);
    onAir = false;
    await expect(pending).rejects.toThrow();
    expect(() => lstatSync(t.target)).toThrow();
  });

  it('cancels a held partial copy without publishing or removing uncertain bytes', async () => {
    const t = setup();
    let onAir = false,
      active = true,
      asked = 0,
      release: (() => void) | undefined;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = publishDownload(t.source, t.target, {
      copy: true,
      active: () => active,
      onAir: () => onAir,
      waiting: (on) => {
        if (on) release?.();
      },
      freeBytes: () => {
        if (++asked === 3) onAir = true;
        return enough();
      },
    });
    await waiting;
    active = false;
    await expect(pending).rejects.toBeInstanceOf(PublicationFailure);
    expect(lstatSync(t.target).size).toBe(1024 ** 2);
    expectBytes(t.source, t.content);
  });

  it('marks only the bound canonical destination before a later alias rebind during copying', async () => {
    const t = setup();
    // The link and both destinations are siblings: never put a junction inside its own target.
    const alias = `${t.root}-alias`,
      other = `${t.root}-other`;
    mkdirSync(other);
    roots.push(other);
    symlinkSync(t.root, alias, process.platform === 'win32' ? 'junction' : 'dir');
    const wrong = join(other, 'Saved.mp3');
    writeFileSync(wrong, 'operator unrelated file');
    let asked = 0,
      rebound = false;
    const marked: string[] = [];
    try {
      await expect(
        publishDownload(t.source, join(alias, 'Saved.mp3'), {
          copy: true,
          freeBytes: () => {
            if (++asked === 3) {
              // Remove only the fixture-owned link, never recursively traverse its target.
              unlinkSync(alias);
              symlinkSync(other, alias, process.platform === 'win32' ? 'junction' : 'dir');
              rebound = true;
            }
            return enough();
          },
          markCopy: (file) => {
            marked.push(file);
            return Promise.resolve();
          },
        }),
      ).rejects.toBeInstanceOf(PublicationFailure);
      expect(rebound).toBe(true);
      expect(marked).toEqual([t.target]);
      expect(readFileSync(wrong, 'utf8')).toBe('operator unrelated file');
      expectBytes(t.source, t.content);
    } finally {
      if (lstatSync(alias, { throwIfNoEntry: false })) unlinkSync(alias);
    }
  });
});
