import { type FileHandle, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { constants, inflateRawSync } from 'node:zlib';
import { isAutomountPath, isNetworkPath } from '../media/media-resolver';
import { decodeEntities } from '../files/xml';
import {
  isTooBig,
  iterateZipEntries,
  listZip,
  MAX_READ_TOTAL,
  tooBig,
  withZip,
  writeEntry,
  type ZipEntry,
} from '../files/zip';
import { dropWorkFolder } from './leftovers';
import { copyZipReplacing } from './powerpoint/zip-copy';

/*
 * A deck sent from a phone (Session 54, C review: D4's "may add files"): a .pptx may name files outside it
 * (TargetMode="External": a linked video, sound or picture), and PowerPoint draws or plays what it names, from
 * anywhere on this computer. Its copy for PowerPoint and Drashti has every such link made a dead end, so nothing
 * of this computer's own comes in through it. Links a person clicks (hyperlinks) are dead ends too (hardening's
 * residual RISKS, alpha.27): the copy is only for the apps to draw, and Drashti runs none of a deck's hyperlinks.
 *
 * A links part is read as PowerPoint's XML reader reads it (security PATH-4, review): every element's attributes
 * quote by quote (an apostrophe inside double quotes, a ">" inside a value), comments skipped, character references
 * decoded (&#69;xternal is External), in UTF-8 or UTF-16, by any name ending .rels in any case. A part that cannot
 * be read plainly so (a DTD, which could name a link or add one; another encoding; broken XML; too big; compressed
 * in a way Drashti does not read; stored twice, differently) has no links at all in the copy.
 *
 * What runs code from elsewhere is never reached (hardening's residual RISKS, alpha.27): a web add-in (its code and
 * its catalog are on the web or a share) and an ActiveX control (with what it is told to open) have their links made
 * dead ends, whatever they name. An embedded object keeps its place and picture, its insides made dead ends: an
 * Office document inside the deck has its own links made dead ends the same way, four documents deep; an OLE
 * storage (whose link monikers OLE follows), or anything else Drashti cannot read plainly, is emptied. An object
 * Drashti cannot find as a package reader would (no such part, two that differ only in case, a name written with
 * escapes) has its link made a dead end instead.
 */

/** What a dead link names: no file anywhere. */
export const NO_FILE = 'no file';

/** A links part with no links: what the copy has for a part that cannot be read plainly. */
const NO_LINKS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

/** Links to code that runs from elsewhere: a web add-in, its task pane, an ActiveX control, its storage. */
const RUNS = new Set([
  'http://schemas.microsoft.com/office/2011/relationships/webextension',
  'http://schemas.microsoft.com/office/2011/relationships/webextensiontaskpanes',
  'http://schemas.openxmlformats.org/officedocument/2006/relationships/control',
  'http://purl.oclc.org/ooxml/officedocument/relationships/control',
  'http://schemas.microsoft.com/office/2006/relationships/activexcontrolbinary',
]);

/** Links to an embedded object (Transitional and Strict): an OLE storage, or an Office document inside the deck. */
const OBJECTS = new Set([
  'http://schemas.openxmlformats.org/officedocument/2006/relationships/oleobject',
  'http://purl.oclc.org/ooxml/officedocument/relationships/oleobject',
  'http://schemas.openxmlformats.org/officedocument/2006/relationships/package',
  'http://purl.oclc.org/ooxml/officedocument/relationships/package',
]);

/** How many documents deep Drashti follows one embedded in another (the deck's own are the first). */
const DEEPEST = 4;

/** The biggest embedded document Drashti makes a copy of; a bigger one is emptied. */
const BIGGEST = 64 * 1024 * 1024;

const ZIP_SIGNATURE = Buffer.from('PK\u0003\u0004', 'latin1');

/** The encodings a links part may declare whose reading is the same as Drashti's, byte for byte, where it matters. */
const PLAIN_ENCODING = /^(?:utf-?8|utf-?16(?:le|be)?|unicode|(?:us-)?ascii|iso-?8859-\d+|windows-125\d)$/iu;

interface Attribute {
  name: string;
  /** As written, between its quotes. */
  value: string;
  /** Where its value starts and ends in the part. */
  from: number;
  to: number;
}

/**
 * Every element's start tag in a links part, as an XML reader reads it; null when the part is not plain XML: a DTD
 * or other declaration, an encoding that is not UTF-8, UTF-16 or ASCII's, an xml:base, or broken.
 */
function startTags(xml: string): Attribute[][] | null {
  const tags: Attribute[][] = [];
  const name = /[^\s/>="'<]+/uy;
  const attribute = /\s+([^\s/>="'<]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/uy;
  const close = /\s*\/?>/uy;
  /** Just past the first `end` from `from`, or -1. */
  const past = (end: string, from: number): number => {
    const found = xml.indexOf(end, from);
    return found === -1 ? -1 : found + end.length;
  };
  let at = 0;
  for (;;) {
    const lt = xml.indexOf('<', at);
    if (lt === -1) return tags;
    if (xml.startsWith('<!--', lt)) at = past('-->', lt + 4);
    else if (xml.startsWith('<![CDATA[', lt)) at = past(']]>', lt + 9);
    else if (xml.startsWith('<!', lt)) return null;
    else if (xml.startsWith('</', lt)) at = past('>', lt + 2);
    else if (xml.startsWith('<?', lt)) {
      at = past('?>', lt + 2);
      if (at === -1) return null;
      const declared = /^<\?xml\s[\s\S]*?\bencoding\s*=\s*(?:"([^"]*)"|'([^']*)')/u.exec(xml.slice(lt, at));
      if (declared && !PLAIN_ENCODING.test(declared[1] ?? declared[2] ?? '')) return null;
    } else {
      name.lastIndex = lt + 1;
      if (name.exec(xml) === null) return null;
      const attributes: Attribute[] = [];
      attribute.lastIndex = name.lastIndex;
      let end = name.lastIndex;
      for (;;) {
        const a = attribute.exec(xml);
        if (a === null) break;
        if (a[1] === 'xml:base') return null;
        const value = a[2] ?? a[3] ?? '';
        end = attribute.lastIndex;
        attributes.push({ name: a[1] ?? '', value, from: end - 1 - value.length, to: end - 1 });
      }
      close.lastIndex = end;
      if (close.exec(xml) === null) return null;
      tags.push(attributes);
      at = close.lastIndex;
    }
    if (at === -1) return null;
  }
}

/** An attribute's own name, whatever its prefix or case. */
function own(name: string): string {
  return name.slice(name.lastIndexOf(':') + 1).toLowerCase();
}

/**
 * The links part with its dead links, and how many; null when it cannot be read plainly. `found` says whether an
 * embedded object a link inside the deck names is found, its insides then made dead ends where it is.
 */
function deadIn(
  rels: string,
  which: (target: string) => boolean,
  found: (target: string) => boolean = () => true,
): { xml: string; count: number } | null {
  const tags = startTags(rels);
  if (tags === null) return null;
  const pieces: string[] = [];
  let at = 0;
  let count = 0;
  for (const attributes of tags) {
    const targets = attributes.filter((a) => own(a.name) === 'target');
    if (targets.length === 0) continue;
    const decoded = (key: string): string[] =>
      attributes.filter((a) => own(a.name) === key).map((a) => decodeEntities(a.value));
    // External unless it says Internal exactly (or nothing), whatever its type: a hyperlink is a link like any other.
    const external = decoded('targetmode').some((mode) => mode !== 'Internal');
    const named = targets.map((a) => decodeEntities(a.value));
    // A type as a package reader may compare it: in any case, spaces trimmed.
    const types = decoded('type').map((type) => type.trim().toLowerCase());
    const dead =
      types.some((type) => RUNS.has(type)) ||
      (external
        ? named.some(which)
        : // A link inside the deck names one of its parts: one naming the web or a share is a dead end too, one to an
          // embedded object Drashti cannot find, and in a deck from a phone, one naming a place on this computer
          // instead (security PATH-4, review2 N07).
          named.some((target) => isRemoteTarget(target) || (which(target) && !namesAPart(target))) ||
          (types.some((type) => OBJECTS.has(type)) && !named.every(found)));
    if (!dead) continue;
    count++;
    for (const target of targets) {
      pieces.push(rels.slice(at, target.from), NO_FILE);
      at = target.to;
    }
  }
  pieces.push(rels.slice(at));
  return { xml: pieces.join(''), count };
}

/**
 * A relationships part with every link to a file outside the deck made a dead end (only those whose target `which`
 * picks, when given), and how many there were. A part that cannot be read plainly is one with no links, counted as
 * one.
 */
export function deadLinks(
  rels: string,
  which: (target: string) => boolean = () => true,
): { xml: string; count: number } {
  return deadIn(rels, which) ?? { xml: NO_LINKS, count: 1 };
}

/** A links part's bytes with its dead links, in UTF-8 or UTF-16 as it was written. */
function deadLinksIn(
  bytes: Buffer,
  which: (target: string) => boolean,
  found: (target: string) => boolean,
): { bytes: Buffer; count: number } {
  const le = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0x3c && bytes[1] === 0x00);
  const be = (bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0x00 && bytes[1] === 0x3c);
  const write = (text: string): Buffer => {
    if (!le && !be) return Buffer.from(text, 'utf8');
    const out = Buffer.from(text, 'utf16le');
    return be ? out.swap16() : out;
  };
  const text =
    le || be
      ? bytes.length % 2 === 0
        ? (be ? Buffer.from(bytes).swap16() : bytes).toString('utf16le')
        : ''
      : bytes.toString('utf8');
  // Read back to the same bytes, or it is not UTF-8 or UTF-16 (or is UTF-32, with its NULs).
  const dead = !text.includes('\u0000') && write(text).equals(bytes) ? deadIn(text, which, found) : null;
  if (dead === null) return { bytes: Buffer.from(NO_LINKS, 'utf8'), count: 1 };
  return { bytes: write(dead.xml), count: dead.count };
}

/** Each ASCII character written as a percent escape, unescaped (one escape Drashti cannot read leaves the rest). */
function unescaped(s: string): string {
  return s.replace(/%([0-7][0-9a-f])/giu, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** A target as a URL reader takes it: tabs and newlines dropped, spaces and control characters trimmed. */
function trimmed(target: string): string {
  return target.replace(/[\t\n\r]/gu, '').replace(/^[\s\p{Cc}]+|[\s\p{Cc}]+$/gu, '');
}

// isAutomountPath is media-resolver's, beside isNetworkPath, so that every path a document names is checked with it
// before it is looked at (sec27c SHOULD-2); the deck's own callers keep taking it from here.
export { isAutomountPath };

/**
 * One of the deck's own parts, as OPC names it (security PATH-4, review2 N07): a relative reference
 * (../media/image1.png, or /ppt/media/image1.png from the package's top), never a place on this computer (a drive
 * path, a path from a drive's top, a file URL or another scheme), however it is read: character references and ASCII
 * percent escapes decoded (twice over), compatibility characters folded.
 */
function namesAPart(target: string): boolean {
  const decoded = decodeEntities(target);
  return [target, decoded, decoded.normalize('NFKC')].every((written) => {
    const once = unescaped(written);
    return [written, once, unescaped(once)].every(
      (form) => !/^(?:[a-z][a-z0-9+.-]*:|\\|\/[a-z]:)/iu.test(trimmed(form)),
    );
  });
}

/** A target that is plainly on this computer: a path (no share), a Windows drive path, or a file URL with no host. */
function plainlyLocal(target: string): boolean {
  const t = trimmed(target);
  if (/^[a-z]:/iu.test(t)) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(t);
  if (scheme === null) return !isNetworkPath(t) && !isAutomountPath(t);
  if ((scheme[1] ?? '').toLowerCase() !== 'file') return false;
  const rest = t.slice(scheme[0].length).replace(/\\/gu, '/');
  const authority = /^\/\/([^/]*)(.*)$/su.exec(rest);
  // A file URL's path is from the top, even written without a slash (file:net/… is file:///net/…).
  if (authority === null)
    return !isNetworkPath(rest) && !isAutomountPath(rest.startsWith('/') ? rest : `/${rest}`);
  const host = (authority[1] ?? '').toLowerCase();
  const path = authority[2] ?? '';
  // file://C:/… is a Windows drive's path; macOS's automount folders are only from this computer's own top.
  if (/^[a-z]:$/u.test(host)) return !isNetworkPath(path);
  return (host === '' || host === 'localhost') && !isNetworkPath(path) && !isAutomountPath(path);
}

/**
 * A link's target anywhere but plainly on this computer (security PATH-4): only a path with no scheme, a Windows
 * drive path (C:\…) or a file URL with no host (or localhost) is this computer's, and never one naming a share
 * (\\host\share, //host/share, \??\UNC\…, file://host/…); an address of any other kind (http:, smb:…) is not.
 * Every reading of it counts, as a reader might take it: character references and ASCII percent escapes decoded
 * (twice over), compatibility characters folded (＼ is \).
 */
export function isRemoteTarget(target: string): boolean {
  const decoded = decodeEntities(target);
  for (const written of [target, decoded, decoded.normalize('NFKC')]) {
    const once = unescaped(written);
    if ([written, once, unescaped(once)].some((form) => !plainlyLocal(form))) return true;
  }
  return false;
}

/** An OLE storage with nothing in it (MS-CFB version 3: a header, one FAT sector, one directory sector). */
function emptyStorage(): Buffer {
  const sector = 512;
  const free = 0xffffffff;
  const end = 0xfffffffe;
  const header = Buffer.alloc(sector);
  header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  header.writeUInt16LE(0x3e, 0x18);
  header.writeUInt16LE(3, 0x1a);
  header.writeUInt16LE(0xfffe, 0x1c);
  header.writeUInt16LE(9, 0x1e);
  header.writeUInt16LE(6, 0x20);
  header.writeUInt32LE(1, 0x2c);
  header.writeUInt32LE(1, 0x30);
  header.writeUInt32LE(0x1000, 0x38);
  header.writeUInt32LE(end, 0x3c);
  header.writeUInt32LE(end, 0x44);
  for (let i = 0; i < 109; i++) header.writeUInt32LE(i === 0 ? 0 : free, 0x4c + i * 4);
  // Sector 0, the FAT: itself, then the directory's one sector.
  const fat = Buffer.alloc(sector, 0xff);
  fat.writeUInt32LE(0xfffffffd, 0);
  fat.writeUInt32LE(end, 4);
  // Sector 1, the directory: the root storage, empty, and three unused entries.
  const directory = Buffer.alloc(sector);
  for (let at = 0; at < sector; at += 128)
    for (const field of [68, 72, 76]) directory.writeUInt32LE(free, at + field);
  const root = Buffer.from('Root Entry\u0000', 'utf16le');
  root.copy(directory, 0);
  directory.writeUInt16LE(root.length, 64);
  directory.writeUInt8(5, 66);
  directory.writeUInt8(1, 67);
  directory.writeUInt32LE(end, 116);
  return Buffer.concat([header, fat, directory]);
}

/** What the copy has for an embedded object's insides that Drashti empties. */
const EMPTY_STORAGE = emptyStorage();

/** The folder a links part's links are written from: its part's own (ppt/slides/ for ppt/slides/_rels/slide1.xml.rels). */
function folderOf(rels: string): string {
  const steps = rels.split('/');
  steps.pop();
  if (steps.at(-1)?.toLowerCase() === '_rels') steps.pop();
  return steps.map((step) => `${step}/`).join('');
}

/**
 * The one part a link inside the deck names, as a package reader finds it (part names compared in any case), or null
 * when Drashti cannot tell which: no such part, two, or a name written with escapes, a query, a backslash or a scheme
 * (none of which Office writes for its own parts).
 */
function partOf(
  names: ReadonlyMap<string, readonly string[]>,
  folder: string,
  target: string,
): string | null {
  if (target === '' || /[%?#\\:]/u.test(target)) return null;
  const path: string[] = [];
  for (const step of (target.startsWith('/') ? target.slice(1) : `${folder}${target}`).split('/')) {
    if (step === '..') {
      if (path.pop() === undefined) return null;
    } else if (step === '') return null;
    else if (step !== '.') path.push(step);
  }
  const parts = names.get(path.join('/').toLowerCase()) ?? [];
  return parts.length === 1 ? (parts[0] ?? null) : null;
}

/** An entry's first bytes, as stored or inflated (enough to say what kind of file it is); none when unreadable. */
async function headOf(fh: FileHandle, entry: ZipEntry, length: number): Promise<Buffer> {
  const local = Buffer.alloc(30);
  await fh.read(local, 0, 30, entry.offset);
  if (local.readUInt32LE(0) !== 0x04034b50) return Buffer.alloc(0);
  const start = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  const raw = Buffer.alloc(Math.min(entry.compressedSize, entry.method === 8 ? 4096 : length));
  const { bytesRead } = await fh.read(raw, 0, raw.length, start);
  if (entry.method === 0) return raw.subarray(0, bytesRead);
  try {
    return inflateRawSync(raw.subarray(0, bytesRead), { finishFlush: constants.Z_SYNC_FLUSH }).subarray(
      0,
      length,
    );
  } catch {
    return Buffer.alloc(0);
  }
}

/**
 * Each embedded object's insides made dead ends, into `replace`: an Office document copied with its own links made
 * dead ends (when it has any), four deep; anything else, or one Drashti cannot read plainly, emptied. How many.
 * Each is read within what is left of the deck's `budget` (U21 INFO-1). Each copy kept is held until the
 * deck's is written, so it is counted against what is left before it is read (embedheld). Past it, the
 * deck is refused. One object's files at each level are on disk at a time.
 */
async function insidesDead(
  deck: string,
  copy: string,
  objects: ReadonlySet<string>,
  which: (target: string) => boolean,
  depth: number,
  replace: Map<string, Buffer>,
  budget: number,
): Promise<number> {
  let count = 0;
  let left = budget;
  const work = await mkdtemp(join(dirname(copy), 'embedded-'));
  try {
    await withZip(deck, async (entries, fh) => {
      let n = 0;
      for (const part of objects) {
        n++;
        const stored = entries.filter((entry) => !entry.isDirectory && entry.name === part);
        const [entry] = stored;
        const readable =
          entry !== undefined && stored.length === 1 && (entry.method === 0 || entry.method === 8);
        if (
          readable &&
          depth < DEEPEST &&
          entry.size <= BIGGEST &&
          (await headOf(fh, entry, ZIP_SIGNATURE.length)).equals(ZIP_SIGNATURE)
        ) {
          const inside = join(work, `${String(n)}.zip`);
          const cleaned = join(work, `${String(n)} copy.zip`);
          try {
            await writeEntry(fh, entry, inside);
            const dead = await copyWithDeadLinks(inside, cleaned, which, false, depth + 1, left);
            if (dead > 0) {
              const { size } = await stat(cleaned);
              if (size > left) throw tooBig();
              replace.set(part, await readFile(cleaned));
              left -= size;
            }
            count += dead;
            continue;
          } catch (error) {
            // Past what the deck's reading holds all told: the deck refused, as its reading is (U21 INFO-1).
            if (isTooBig(error)) throw error;
            // Not a document Drashti can read: emptied, below.
          } finally {
            // At once if it can be (a file just written may be held a moment on Windows); the sweep takes it.
            await rm(inside, { force: true }).catch(() => undefined);
            await rm(cleaned, { force: true }).catch(() => undefined);
          }
        }
        replace.set(part, EMPTY_STORAGE);
        count++;
      }
    });
  } finally {
    await dropWorkFolder(work);
  }
  return count;
}

async function copyWithDeadLinks(
  deck: string,
  copy: string,
  which: (target: string) => boolean,
  always: boolean,
  depth = 0,
  budget = MAX_READ_TOTAL,
): Promise<number> {
  const isLinks = (name: string): boolean => name.toLowerCase().endsWith('.rels');
  const stored = new Map<string, number>();
  /** Every part's name in lower case, and the names stored under it. */
  const names = new Map<string, string[]>();
  for (const entry of await listZip(deck)) {
    if (entry.isDirectory) continue;
    if (isLinks(entry.name)) stored.set(entry.name, (stored.get(entry.name) ?? 0) + 1);
    const same = names.get(entry.name.toLowerCase()) ?? [];
    if (!same.includes(entry.name)) names.set(entry.name.toLowerCase(), [...same, entry.name]);
  }
  const read = new Map<string, Buffer[]>();
  let held = 0;
  // Every links part is kept until all are read, and while the documents embedded in this one are: all told,
  // down through them, no more than a deck's reading holds (U21 SHOULD-1 and INFO-1).
  for await (const [name, bytes] of iterateZipEntries(deck, isLinks, undefined, budget)) {
    read.set(name, [...(read.get(name) ?? []), bytes]);
    held += bytes.length;
  }
  const replace = new Map<string, Buffer>();
  const objects = new Set<string>();
  let count = 0;
  for (const [name, times] of stored) {
    const copies = read.get(name) ?? [];
    const [first] = copies;
    const folder = folderOf(name);
    const found = (target: string): boolean => {
      const part = partOf(names, folder, target);
      if (part !== null) objects.add(part);
      return part !== null;
    };
    // One Drashti did not read (too big, compressed another way) or stored twice, differently: no links at all.
    const dead =
      first !== undefined && copies.length === times && copies.every((bytes) => bytes.equals(first))
        ? deadLinksIn(first, which, found)
        : { bytes: Buffer.from(NO_LINKS, 'utf8'), count: 1 };
    if (dead.count === 0) continue;
    count += dead.count;
    replace.set(name, dead.bytes);
  }
  if (objects.size > 0) count += await insidesDead(deck, copy, objects, which, depth, replace, budget - held);
  if (always || count > 0) await copyZipReplacing(deck, copy, replace);
  return count;
}

/**
 * Copy a .pptx with every link to a file outside it made a dead end, its add-ins and controls never reached and its
 * embedded objects' insides dead ends; returns how many there were.
 */
export function withoutOutsideLinks(deck: string, copy: string): Promise<number> {
  return copyWithDeadLinks(deck, copy, () => true, true);
}

/**
 * A deck imported on this computer (security PATH-4): when it links to another computer or the web (a linked
 * picture on a share, a tracking picture), a copy with those links made dead ends, for PowerPoint and Keynote to
 * open (its hyperlinks too; its add-ins and controls never reached, its embedded objects' insides dead ends); its
 * links to this computer's files stay. Returns how many there were; with none, no copy is made and the deck is
 * opened as it is.
 */
export function withoutRemoteLinks(deck: string, copy: string): Promise<number> {
  return copyWithDeadLinks(deck, copy, isRemoteTarget, false);
}
