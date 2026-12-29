import { createWriteStream } from 'node:fs';
import { mkdir, open, type FileHandle } from 'node:fs/promises';
import { dirname, join, parse, resolve, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw, inflateRawSync } from 'node:zlib';
import { formatBytes } from '../../../shared/words/format';
import { safeName } from '../../links/names';
import { readAt } from './read-bytes';

/*
 * Reading ZIP archives: presentation bundles and playlist exports are ZIP
 * files. Entries are streamed from the archive to disk, so a bundle full of
 * videos never has to fit in memory. Stored and deflated entries, ZIP64,
 * UTF-8 names. Entries that would land outside the target folder are refused.
 */

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  /** Where the entry's local header starts. */
  offset: number;
  isDirectory: boolean;
  /** Its Unix file mode, when a Mac or Linux zip recorded one (a symbolic link is 0o120000). */
  unixMode: number | null;
  /** Its CRC-32, as the central directory gives it (Session 54: an entry copied as it is into another zip). */
  crc: number;
}

export class ZipError extends Error {
  constructor(
    message: string,
    /** Its words are for the person reading them, with what to do (otherwise they are for the log). */
    readonly said = false,
  ) {
    super(message);
    this.name = 'ZipError';
  }
}

/** One entry that cannot be read (damaged, or in a compression Drashti does not read): the others may be whole. */
class BrokenEntry extends ZipError {}

/** Whether only the entry being read is at fault: never the disk, a cancel, or an entry bigger than it says. */
export const isBrokenEntry = (error: unknown): boolean =>
  error instanceof BrokenEntry ||
  (error instanceof Error && 'code' in error && String(error.code).startsWith('Z_'));

const EOCD = 0x06054b50;
const EOCD64 = 0x06064b50;
const EOCD64_LOCATOR = 0x07064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX32 = 0xffffffff;
/** The most files an archive may list (Sessions 31–36, SEC-12): more is refused before anything is read. */
export const MAX_ZIP_ENTRIES = 100_000;
/** A central directory entry is at least this long. */
const CENTRAL_MIN = 46;

const u64 = (buf: Buffer, at: number) => Number(buf.readBigUInt64LE(at));

/** The entries in a ZIP file, from its central directory. */
export async function listZip(path: string): Promise<ZipEntry[]> {
  const fh = await open(path, 'r');
  try {
    return await listOpen(fh);
  } finally {
    await fh.close();
  }
}

export interface ZipReadLimits {
  maxEntries?: number;
  maxDirectoryBytes?: number;
  maxArchiveBytes?: number;
}

/** Never with the entry's name: a ZipError's words go to the log. */
const BROKEN_ENTRY = 'An entry is broken.';

/** A ZIP too big to open, or whose parts are too big to read at once (U21): today's words, no new ones. */
const TOO_BIG = 'The ZIP file is too big.';

async function listOpen(fh: FileHandle, limits: ZipReadLimits = {}): Promise<ZipEntry[]> {
  const { size: fileSize } = await fh.stat();
  if (limits.maxArchiveBytes !== undefined && fileSize > limits.maxArchiveBytes) throw new ZipError(TOO_BIG);
  const tailLength = Math.min(fileSize, 65_557);
  const tail = await readAt(fh, fileSize - tailLength, tailLength);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD) {
      at = i;
      break;
    }
  }
  if (at < 0) throw new ZipError('Not a ZIP archive (no end of central directory).');
  let count = tail.readUInt16LE(at + 10);
  let cdSize = tail.readUInt32LE(at + 12);
  let cdOffset = tail.readUInt32LE(at + 16);
  if (count === 0xffff || cdSize === MAX32 || cdOffset === MAX32) {
    const locatorAt = at - 20;
    if (locatorAt < 0 || tail.readUInt32LE(locatorAt) !== EOCD64_LOCATOR)
      throw new ZipError('Broken ZIP64 archive.');
    const eocd64 = await readAt(fh, u64(tail, locatorAt + 8), 56);
    if (eocd64.length < 56 || eocd64.readUInt32LE(0) !== EOCD64) throw new ZipError('Broken ZIP64 archive.');
    count = u64(eocd64, 32);
    cdSize = u64(eocd64, 40);
    cdOffset = u64(eocd64, 48);
  }
  // What the archive says of itself, checked against the file before anything is read or allocated
  // (Sessions 31–36, SEC-12): a central directory said to be bigger than the file was allocated as said.
  if (count > MAX_ZIP_ENTRIES)
    throw new ZipError(
      `This archive lists ${String(count)} files: Drashti opens archives of 100,000 files at most.`,
    );
  if (cdOffset + cdSize > fileSize || cdSize < count * CENTRAL_MIN)
    throw new ZipError('Broken central directory (it does not fit in the file).');
  if (count > (limits.maxEntries ?? MAX_ZIP_ENTRIES) || cdSize > (limits.maxDirectoryBytes ?? Infinity))
    throw new ZipError('The ZIP directory is too big.');
  const cd = await readAt(fh, cdOffset, cdSize);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let e = 0; e < count; e++) {
    if (p + CENTRAL_MIN > cd.length || cd.readUInt32LE(p) !== CENTRAL)
      throw new ZipError('Broken central directory.');
    const madeBy = cd.readUInt16LE(p + 4);
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    const crc = cd.readUInt32LE(p + 16);
    let compressedSize = cd.readUInt32LE(p + 20);
    let size = cd.readUInt32LE(p + 24);
    const nameLength = cd.readUInt16LE(p + 28);
    const extraLength = cd.readUInt16LE(p + 30);
    const commentLength = cd.readUInt16LE(p + 32);
    const external = cd.readUInt32LE(p + 38);
    let offset = cd.readUInt32LE(p + 42);
    const rawName = cd.subarray(p + 46, p + 46 + nameLength);
    // Bit 11: the name is UTF-8; otherwise it is in the DOS code page (read as Latin-1).
    const name = rawName.toString(flags & 0x800 ? 'utf8' : 'latin1');
    const extra = cd.subarray(p + 46 + nameLength, p + 46 + nameLength + extraLength);
    for (let x = 0; x + 4 <= extra.length;) {
      const id = extra.readUInt16LE(x);
      const len = extra.readUInt16LE(x + 2);
      if (id === 0x0001) {
        let y = x + 4;
        if (size === MAX32) {
          size = u64(extra, y);
          y += 8;
        }
        if (compressedSize === MAX32) {
          compressedSize = u64(extra, y);
          y += 8;
        }
        if (offset === MAX32) offset = u64(extra, y);
      }
      x += 4 + len;
    }
    if (flags & 0x1) throw new ZipError('Encrypted ZIP archives are not supported.');
    entries.push({
      name,
      method,
      compressedSize,
      size,
      offset,
      isDirectory: name.endsWith('/'),
      // Made on Unix (3): the mode is in the external attributes' high half.
      unixMode: madeBy >> 8 === 3 ? external >>> 16 : null,
      crc,
    });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** A safe path for an entry inside `root`, or null for names that would leave it. */
export function entryPath(root: string, name: string): string | null {
  const parts = name.replace(/\\/gu, '/').split('/');
  if (parts.some((part) => part === '..') || name.startsWith('/') || /^[A-Za-z]:/u.test(name)) return null;
  const full = resolve(root, ...parts.filter((part) => part !== '' && part !== '.'));
  const base = resolve(root);
  return full === base || full.startsWith(base + sep) ? full : null;
}

/** Stops a stream that produces more bytes than it may (a damaged or hostile archive). */
function limit(max: number): Transform {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      seen += chunk.length;
      if (seen > max) done(new ZipError('An entry is bigger than the archive says.'));
      else done(null, chunk);
    },
  });
}

/** An archive that grows past this and past so many times its own size is no real one: it is never unpacked. */
const BOMB_BYTES = 1024 ** 3;
const BOMB_RATIO = 100;

/**
 * An entry's name as this computer can keep it. One it cannot (too long, a NUL in it; on Windows a device's name, or
 * characters Windows refuses) is written under a safe one: one odd name never costs the rest of the archive.
 */
const keepable = (name: string): string =>
  name
    .split(/[\\/]/u)
    .map((part) => {
      if (part === '' || part === '.') return part;
      const safe = safeName(part, '_');
      const odd =
        Buffer.byteLength(part) > 255 ||
        part.includes('\0') ||
        (process.platform === 'win32' && safe !== part.normalize('NFC'));
      return odd ? safe : part;
    })
    .join('/');

/** A path as a Mac's or Windows' drive takes it: upper and lower case, and an accent's two spellings, for the same. */
const asDriveSees = (path: string) => path.normalize('NFC').toLowerCase();

/** What the system answers where a file's name is a folder's in the same archive ("x" beside "x/song.txt"). */
const NAME_CLASH = new Set(['EEXIST', 'EISDIR', 'ENOTDIR']);

export interface ExtractResult {
  /** Extracted files, full paths. */
  files: string[];
  /** Entries left out, with why. */
  skipped: { name: string; reason: string }[];
  bytes: number;
}

/**
 * Extract every file of a ZIP archive into `dest` (which should be empty).
 * Refuses when the uncompressed total is over `maxBytes`, and an archive made
 * to fill the disk. macOS resource forks (__MACOSX/) and .DS_Store files are
 * left out.
 */
export async function extractZip(
  path: string,
  dest: string,
  options: { maxBytes?: number; signal?: AbortSignal } = {},
): Promise<ExtractResult> {
  const fh = await open(path, 'r');
  try {
    const entries = await listOpen(fh);
    const total = entries.reduce((sum, e) => sum + (e.isDirectory ? 0 : e.size), 0);
    if (total > BOMB_BYTES && total > (await fh.stat()).size * BOMB_RATIO)
      throw new ZipError(
        `It would grow to ${formatBytes(total)} when opened, which no real one does, so it was left closed.`,
        true,
      );
    if (options.maxBytes !== undefined && total > options.maxBytes)
      throw new ZipError(
        `It needs ${formatBytes(total)} while it is opened, and only ${formatBytes(options.maxBytes)} may be used: free some space on this computer’s drive, then import it again.`,
        true,
      );
    const result: ExtractResult = { files: [], skipped: [], bytes: 0 };
    /** The names used so far, as the drive sees them. */
    const taken = new Set<string>();
    /** The next number for a name asked for again: never looked for from 2 each time. */
    const numbered = new Map<string, number>();
    for (const entry of entries) {
      options.signal?.throwIfAborted();
      if (entry.isDirectory) continue;
      if (entry.name.startsWith('__MACOSX/') || entry.name.split('/').pop() === '.DS_Store') continue;
      let target = entryPath(dest, entry.name) && entryPath(dest, keepable(entry.name));
      // Outside the folder, or the folder itself (a file named ".").
      if (!target || target === resolve(dest)) {
        result.skipped.push({ name: entry.name, reason: 'its path would leave the archive folder' });
        continue;
      }
      if (entry.method !== 0 && entry.method !== 8) {
        result.skipped.push({
          name: entry.name,
          reason: `compression method ${entry.method} is not supported`,
        });
        continue;
      }
      // "Song.txt" beside "song.txt", or an accent written in Unicode's two ways: both are kept.
      if (taken.has(asDriveSees(target))) {
        const { dir, base } = parse(target);
        // Room for the number: 255 bytes at most, a Gujarati letter takes three.
        const { name, ext } = parse(Buffer.byteLength(base) > 240 ? safeName(base, '_') : base);
        const asked = asDriveSees(join(dir, `${name}${ext}`));
        let n = numbered.get(asked) ?? 2;
        for (; taken.has(asDriveSees(target)); n++) target = join(dir, `${name} (${String(n)})${ext}`);
        numbered.set(asked, n);
      }
      taken.add(asDriveSees(target));
      try {
        await mkdir(dirname(target), { recursive: true });
        // Never over one that is there, whatever else the drive takes for the same name.
        await writeEntry(fh, entry, target, { ...options, exclusive: true });
      } catch (error) {
        if (!NAME_CLASH.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
        result.skipped.push({ name: entry.name, reason: 'something beside it has the same name' });
        continue;
      }
      result.files.push(target);
      result.bytes += entry.size;
    }
    return result;
  } finally {
    await fh.close();
  }
}

/**
 * Stream one stored or deflated entry to `target`, stopping one that inflates bigger than it says.
 * `exclusive`: never write over a file already there. The file gets no execute bits.
 */
export async function writeEntry(
  fh: FileHandle,
  entry: ZipEntry,
  target: string,
  options: { exclusive?: boolean; signal?: AbortSignal } = {},
): Promise<void> {
  if (entry.method !== 0 && entry.method !== 8)
    throw new BrokenEntry(`Compression method ${String(entry.method)} is not supported.`);
  const local = await readAt(fh, entry.offset, 30);
  if (local.length < 30 || local.readUInt32LE(0) !== LOCAL) throw new BrokenEntry(BROKEN_ENTRY);
  const dataStart = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const raw = Readable.from(chunks(fh, dataStart, entry.compressedSize));
  const out = createWriteStream(target, { flags: options.exclusive ? 'wx' : 'w', mode: 0o644 });
  const { signal } = options;
  if (entry.method === 8) await pipeline(raw, createInflateRaw(), limit(entry.size), out, { signal });
  else await pipeline(raw, limit(entry.size), out, { signal });
}

/** Open a zip, list its entries, and hand both to `use` (the file is closed afterwards). */
export async function withZip<T>(
  path: string,
  use: (entries: ZipEntry[], fh: FileHandle) => Promise<T>,
  limits: ZipReadLimits = {},
): Promise<T> {
  const fh = await open(path, 'r');
  try {
    return await use(await listOpen(fh, limits), fh);
  } finally {
    await fh.close();
  }
}

async function* chunks(fh: FileHandle, start: number, length: number): AsyncGenerator<Buffer> {
  const size = 1024 * 1024;
  for (let done = 0; done < length;) {
    const buf = await readAt(fh, start + done, Math.min(size, length - done));
    if (buf.length === 0) throw new BrokenEntry('The archive ends early.');
    done += buf.length;
    yield buf;
  }
}

/**
 * The most the parts one readZipEntries holds at once may come to, all told (U21, hardening X06b): each part is
 * capped, but a deck of a thousand slide parts, each inflating to its cap from a few bytes, would otherwise hold
 * gigabytes in the main process. Far above any real document's parts (a 1,000-slide deck's XML is tens of MB).
 */
export const MAX_READ_TOTAL = 256 * 1024 * 1024;

/** Whether `error` is a ZIP refused as too big (a reading past its total, U21): the whole document is. */
export function isTooBig(error: unknown): boolean {
  return error instanceof ZipError && error.message === TOO_BIG;
}

/** A ZIP refused as too big, in the damaged file's own words, as a reading past its total is (embedheld). */
export function tooBig(): ZipError {
  return new ZipError(TOO_BIG);
}

/**
 * Read the entries `want` picks into memory (a document's small XML files), each at most `maxBytes`
 * once inflated; bigger ones, and ones in a compression Drashti does not read, are left out. All told they come to
 * `maxTotal` at most (U21): refused before any is inflated when the sizes they say come to more, and as soon as what
 * they inflate to does (a part may say less than it holds). Refused as a ZIP too big, the damaged file's own words.
 * A damaged one refuses the file too, unless `leaveBroken` leaves it out (a deck's pictures).
 */
export async function readZipEntries(
  path: string,
  want: (name: string) => boolean,
  maxBytes = 8 * 1024 * 1024,
  maxTotal = MAX_READ_TOTAL,
  leaveBroken = false,
): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  for await (const [name, bytes] of entriesOf(path, want, maxBytes, maxTotal, leaveBroken))
    out.set(name, bytes);
  return out;
}

/**
 * Read selected parts one at a time, so a caller that only inspects them can discard each as it goes. A caller
 * that keeps them gives a `maxTotal`, refused as readZipEntries refuses (U21 SHOULD-1: the link scrub keeps its
 * links parts).
 */
export function iterateZipEntries(
  path: string,
  want: (name: string) => boolean,
  maxBytes = 8 * 1024 * 1024,
  maxTotal = Infinity,
): AsyncGenerator<[string, Buffer]> {
  return entriesOf(path, want, maxBytes, maxTotal);
}

/**
 * The parts `want` picks, one at a time. All told they come to `maxTotal` at most: refused before any is read when
 * the sizes they say come to more, and as soon as what they inflate to does (a part may say less than it holds).
 */
async function* entriesOf(
  path: string,
  want: (name: string) => boolean,
  maxBytes: number,
  maxTotal: number,
  leaveBroken = false,
): AsyncGenerator<[string, Buffer]> {
  const fh = await open(path, 'r');
  try {
    const picked = (await listOpen(fh)).filter(
      (entry) =>
        !entry.isDirectory &&
        want(entry.name) &&
        entry.size <= maxBytes &&
        entry.compressedSize <= maxBytes &&
        (entry.method === 0 || entry.method === 8),
    );
    if (picked.reduce((sum, entry) => sum + entry.size, 0) > maxTotal) throw new ZipError(TOO_BIG);
    let total = 0;
    for (const entry of picked) {
      let bytes: Buffer;
      try {
        bytes = await entryBytes(fh, entry, maxBytes);
      } catch (error) {
        if (leaveBroken && isBrokenEntry(error)) continue;
        throw error;
      }
      total += bytes.length;
      if (total > maxTotal) throw new ZipError(TOO_BIG);
      yield [entry.name, bytes];
    }
  } finally {
    await fh.close();
  }
}

/** One entry's bytes, inflated to `maxBytes` at most. */
async function entryBytes(fh: FileHandle, entry: ZipEntry, maxBytes: number): Promise<Buffer> {
  const local = await readAt(fh, entry.offset, 30);
  if (local.length < 30 || local.readUInt32LE(0) !== LOCAL) throw new BrokenEntry(BROKEN_ENTRY);
  const dataStart = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const raw = await readAt(fh, dataStart, entry.compressedSize);
  return entry.method === 8 ? inflateRawSync(raw, { maxOutputLength: maxBytes }) : raw;
}
