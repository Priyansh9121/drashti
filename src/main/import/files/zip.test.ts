import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { makeZip } from '../testing/zip-writer';
import {
  entryPath,
  extractZip,
  iterateZipEntries,
  listZip,
  MAX_READ_TOTAL,
  MAX_ZIP_ENTRIES,
  readZipEntries,
  ZipError,
} from './zip';

const tmp = () => mkdtempSync(join(tmpdir(), 'drashti-zip-'));

describe('ZIP archives', () => {
  it('lists and extracts stored and deflated entries, with UTF-8 names', async () => {
    const dir = tmp();
    const zip = join(dir, 'bundle.zip');
    writeFileSync(
      zip,
      makeZip([
        { name: 'Song.pro6', data: '<RVPresentationDocument/>' },
        { name: 'Media/loop one.mov', data: 'x'.repeat(5000), deflate: true },
        { name: 'Media/નમૂનો.png', data: 'png' },
        { name: 'Media/', data: '' },
        { name: '__MACOSX/._Song.pro6', data: 'fork' },
        { name: 'Media/.DS_Store', data: 'x' },
      ]),
    );
    const entries = await listZip(zip);
    expect(entries.map((e) => [e.name, e.method, e.size])).toEqual([
      ['Song.pro6', 0, 25],
      ['Media/loop one.mov', 8, 5000],
      ['Media/નમૂનો.png', 0, 3],
      ['Media/', 0, 0],
      ['__MACOSX/._Song.pro6', 0, 4],
      ['Media/.DS_Store', 0, 1],
    ]);
    const out = join(dir, 'out');
    const result = await extractZip(zip, out);
    expect(
      result.files.map((f) =>
        f
          .slice(out.length + 1)
          .split(/[\\/]/u)
          .join('/'),
      ),
    ).toEqual(['Song.pro6', 'Media/loop one.mov', 'Media/નમૂનો.png']);
    expect(readFileSync(join(out, 'Media', 'loop one.mov'), 'utf8')).toBe('x'.repeat(5000));
    expect(readdirSync(out).sort()).toEqual(['Media', 'Song.pro6']);
  });

  it('numbers entries of one name on from the last, never from 2 each time (alpha.31)', async () => {
    const dir = tmp();
    const zip = join(dir, 'same.zip');
    const names = Array.from({ length: 200 }, (_, i) => (i % 2 ? 'Song.txt' : 'song.txt'));
    writeFileSync(zip, makeZip(names.map((name) => ({ name, data: 'x' }))));
    const looked = vi.spyOn(Set.prototype, 'has');
    const result = await extractZip(zip, join(dir, 'out'));
    const looks = looked.mock.calls.length;
    looked.mockRestore();
    expect(result.files.map((f) => basename(f).toLowerCase())).toEqual(
      names.map((_, i) => (i === 0 ? 'song.txt' : `song (${String(i + 1)}).txt`)),
    );
    expect(looks).toBeLessThan(2000);
  });

  it('refuses entries that would land outside the folder', async () => {
    const dir = tmp();
    const zip = join(dir, 'evil.zip');
    writeFileSync(
      zip,
      makeZip([
        { name: '../escape.txt', data: 'x' },
        { name: 'ok.txt', data: 'fine' },
      ]),
    );
    const result = await extractZip(zip, join(dir, 'out'));
    expect(result.skipped).toEqual([
      { name: '../escape.txt', reason: 'its path would leave the archive folder' },
    ]);
    expect(result.files).toHaveLength(1);
    expect(entryPath('/root', 'a/../../b')).toBeNull();
    expect(entryPath('/root', '/etc/passwd')).toBeNull();
    expect(entryPath('/root', 'C:\\x')).toBeNull();
    expect(entryPath('/root', 'a\\b.txt')).toBe(resolve('/root', 'a', 'b.txt'));
  });

  it('refuses archives too big to extract, and files that are not archives', async () => {
    const dir = tmp();
    const zip = join(dir, 'big.zip');
    writeFileSync(zip, makeZip([{ name: 'a.bin', data: Buffer.alloc(1000) }]));
    await expect(extractZip(zip, join(dir, 'out'), { maxBytes: 999 })).rejects.toThrow(ZipError);
    const notZip = join(dir, 'not.zip');
    writeFileSync(notZip, 'plain text');
    await expect(listZip(notZip)).rejects.toThrow('Not a ZIP archive');
  });

  it('stops an entry that inflates to more than it says', async () => {
    const dir = tmp();
    const zip = makeZip([{ name: 'bomb.txt', data: 'y'.repeat(100_000), deflate: true }]);
    // Claim the entry is only 10 bytes (both headers).
    zip.writeUInt32LE(10, 22);
    const cdAt = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    zip.writeUInt32LE(10, cdAt + 24);
    const path = join(dir, 'bomb.zip');
    writeFileSync(path, zip);
    await expect(extractZip(path, join(dir, 'out'))).rejects.toThrow('bigger than the archive says');
  });
});

/**
 * A ZIP64 archive's end, written by hand: its ZIP64 end record (at the file's start), the locator, and the
 * classic end record pointing at them. What it claims for its central directory is the test's to say.
 */
function zip64End(claims: { count: number; cdSize: bigint; cdOffset: bigint; recordAt?: bigint }): Buffer {
  const record = Buffer.alloc(56);
  record.writeUInt32LE(0x06064b50, 0);
  record.writeBigUInt64LE(44n, 4);
  record.writeBigUInt64LE(BigInt(claims.count), 24);
  record.writeBigUInt64LE(BigInt(claims.count), 32);
  record.writeBigUInt64LE(claims.cdSize, 40);
  record.writeBigUInt64LE(claims.cdOffset, 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(claims.recordAt ?? 0n, 8);
  locator.writeUInt32LE(1, 16);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0xffff, 8);
  end.writeUInt16LE(0xffff, 10);
  end.writeUInt32LE(0xffffffff, 12);
  end.writeUInt32LE(0xffffffff, 16);
  return Buffer.concat([record, locator, end]);
}

describe('what a ZIP says of itself, checked before anything is read or allocated (Sessions 31–36, SEC-12)', () => {
  it('refuses a central directory bigger than the file, as the classic end record or ZIP64 says it', async () => {
    const dir = tmp();
    const zip = makeZip([{ name: 'a.txt', data: 'placeholder' }]);
    // The classic end record's size of the central directory, made bigger than the whole file.
    zip.writeUInt32LE(zip.length + 1000, zip.length - 22 + 12);
    writeFileSync(join(dir, 'big-cd.zip'), zip);
    await expect(listZip(join(dir, 'big-cd.zip'))).rejects.toThrow(
      'Broken central directory (it does not fit in the file).',
    );
    // ZIP64 saying 2^53 bytes: never allocated.
    writeFileSync(join(dir, 'huge-cd.zip'), zip64End({ count: 1, cdSize: 2n ** 53n - 1n, cdOffset: 0n }));
    const started = Date.now();
    await expect(listZip(join(dir, 'huge-cd.zip'))).rejects.toThrow(
      'Broken central directory (it does not fit in the file).',
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('refuses more than 100,000 entries, and a ZIP64 end record past the end of the file', async () => {
    const dir = tmp();
    expect(MAX_ZIP_ENTRIES).toBe(100_000);
    writeFileSync(join(dir, 'many.zip'), zip64End({ count: 200_000, cdSize: 46n, cdOffset: 0n }));
    await expect(listZip(join(dir, 'many.zip'))).rejects.toThrow(
      'This archive lists 200000 files: Drashti opens archives of 100,000 files at most.',
    );
    writeFileSync(
      join(dir, 'past.zip'),
      zip64End({ count: 1, cdSize: 46n, cdOffset: 0n, recordAt: 1_000_000n }),
    );
    await expect(listZip(join(dir, 'past.zip'))).rejects.toThrow('Broken ZIP64 archive.');
  });
});

describe('what a document’s parts read at once may hold all told (U21, hardening X06b)', () => {
  /** Where the `n`th (from 0) record with this signature (PK, then `low`, `low + 1`) starts. */
  const nth = (zip: Buffer, low: number, n: number) => {
    let at = -1;
    for (let k = 0; k <= n; k++) at = zip.indexOf(Buffer.from([0x50, 0x4b, low, low + 1]), at + 1);
    return at;
  };
  /** Each entry's central record says it inflates to `size` bytes, whatever it holds. */
  const declaring = (zip: Buffer, count: number, size: number) => {
    for (let n = 0; n < count; n++) zip.writeUInt32LE(size, nth(zip, 0x01, n) + 24);
    return zip;
  };
  const slides = (count: number, data: string, deflate = true) =>
    Array.from({ length: count }, (_, n) => ({
      name: `ppt/slides/slide${String(n + 1)}.xml`,
      data,
      deflate,
    }));
  const write = (zip: Buffer) => {
    const file = join(tmp(), 'Placeholder deck.pptx');
    writeFileSync(file, zip);
    return file;
  };

  it('refuses parts whose sizes add up past the total before it inflates any of them', async () => {
    const zip = makeZip(slides(3, 'a'.repeat(400)));
    // Each part's packed bytes broken (a block type deflate has not got): inflating any would fail on its own.
    for (let n = 0; n < 3; n++) zip[nth(zip, 0x03, n) + 30 + zip.readUInt16LE(nth(zip, 0x03, n) + 26)] = 0xff;
    const file = write(zip);
    await expect(readZipEntries(file, () => true, undefined, 1000)).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
    // With room for them, it inflates them, and fails on the first: so the refusal above came before any inflating.
    await expect(readZipEntries(file, () => true, undefined, 1200)).rejects.toMatchObject({
      code: 'Z_DATA_ERROR',
    });
  });

  it('refuses parts that inflate past the total, whatever sizes they say they have', async () => {
    const file = write(declaring(makeZip(slides(3, 'b'.repeat(400))), 3, 10));
    await expect(readZipEntries(file, () => true, undefined, 1000)).rejects.toThrow(
      new ZipError('The ZIP file is too big.'),
    );
    const parts = readZipEntries(file, () => true, undefined, 1200).then((read) => [...read.values()]);
    await expect(parts.then((bytes) => bytes.map((part) => part.length))).resolves.toEqual([400, 400, 400]);
  });

  it('reads every part when they come to the total exactly, as they say and as they inflate', async () => {
    const read = readZipEntries(write(makeZip(slides(2, 'c'.repeat(500)))), () => true, undefined, 1000);
    await expect(read.then((parts) => [...parts.keys()])).resolves.toEqual([
      'ppt/slides/slide1.xml',
      'ppt/slides/slide2.xml',
    ]);
    const texts = read.then((parts) => [...parts.values()].map((bytes) => bytes.toString('utf8')));
    await expect(texts).resolves.toEqual(['c'.repeat(500), 'c'.repeat(500)]);
  });

  it('keeps the same total for a reader of one part at a time given one (U21 SHOULD-1), none by default', async () => {
    const file = write(declaring(makeZip(slides(3, 'e'.repeat(400))), 3, 10));
    const all = async (maxTotal?: number) => {
      const sizes: number[] = [];
      for await (const [, bytes] of iterateZipEntries(file, () => true, undefined, maxTotal))
        sizes.push(bytes.length);
      return sizes;
    };
    await expect(all(1000)).rejects.toThrow(new ZipError('The ZIP file is too big.'));
    await expect(all(1200)).resolves.toEqual([400, 400, 400]);
    await expect(all()).resolves.toEqual([400, 400, 400]);
  });

  it('holds 256 MB at most by default: parts that say more are refused unread, 256 MB of them are read', async () => {
    expect(MAX_READ_TOTAL).toBe(256 * 1024 ** 2);
    const part = 8 * 1024 ** 2;
    const over = write(declaring(makeZip(slides(33, 'd', false)), 33, part));
    await expect(readZipEntries(over, () => true)).rejects.toThrow(new ZipError('The ZIP file is too big.'));
    const at = write(declaring(makeZip(slides(32, 'd', false)), 32, part));
    expect((await readZipEntries(at, () => true)).size).toBe(32);
  });
});
