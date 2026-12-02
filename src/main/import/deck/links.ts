import { isNetworkPath } from '../media-resolver';
import { decodeEntities } from '../xml';
import { iterateZipEntries, listZip } from '../zip';
import { copyZipReplacing } from './zip-copy';

/*
 * A deck sent from a phone (Session 54, C review: D4's "may add files"): a .pptx may name files outside it
 * (TargetMode="External": a linked video, sound or picture), and PowerPoint draws or plays what it names, from
 * anywhere on this computer. Its copy for PowerPoint and Drashti has every such link made a dead end, so nothing
 * of this computer's own comes in through it; links a person clicks (hyperlinks) stay as they are.
 *
 * A links part is read as PowerPoint's XML reader reads it (security PATH-4, review): every element's attributes
 * quote by quote (an apostrophe inside double quotes, a ">" inside a value), comments skipped, character references
 * decoded (&#69;xternal is External), in UTF-8 or UTF-16, by any name ending .rels in any case. A part that cannot
 * be read plainly so (a DTD, which could name a link or add one; another encoding; broken XML; too big; compressed
 * in a way Drashti does not read; stored twice, differently) has no links at all in the copy.
 */

/** What a dead link names: no file anywhere. */
export const NO_FILE = 'no file';

/** A links part with no links: what the copy has for a part that cannot be read plainly. */
const NO_LINKS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

/** A link a person clicks (Transitional and Strict): it stays. */
const HYPERLINKS = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/hyperlink',
]);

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

/** The links part with its dead links, and how many; null when it cannot be read plainly. */
function deadIn(rels: string, which: (target: string) => boolean): { xml: string; count: number } | null {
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
    // External unless it says Internal (or nothing); a hyperlink only when every type it gives is one.
    const external = decoded('targetmode').some((mode) => mode.trim().toLowerCase() !== 'internal');
    const types = decoded('type');
    const hyperlink = types.length > 0 && types.every((type) => HYPERLINKS.has(type));
    const named = targets.map((a) => decodeEntities(a.value));
    // A link inside the deck names one of its parts: one naming the web or a share is made a dead end too.
    if (external ? hyperlink || !named.some(which) : !named.some(isRemoteTarget)) continue;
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
function deadLinksIn(bytes: Buffer, which: (target: string) => boolean): { bytes: Buffer; count: number } {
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
  const dead = !text.includes('\u0000') && write(text).equals(bytes) ? deadIn(text, which) : null;
  if (dead === null) return { bytes: Buffer.from(NO_LINKS, 'utf8'), count: 1 };
  return { bytes: write(dead.xml), count: dead.count };
}

/** Each ASCII character written as a percent escape, unescaped (one escape Drashti cannot read leaves the rest). */
function unescaped(s: string): string {
  return s.replace(/%([0-7][0-9a-f])/giu, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** A target that is plainly on this computer: a path (no share), a Windows drive path, or a file URL with no host. */
function plainlyLocal(target: string): boolean {
  // As a URL reader takes it: tabs and newlines dropped, spaces and control characters trimmed.
  const t = target.replace(/[\t\n\r]/gu, '').replace(/^[\s\p{Cc}]+|[\s\p{Cc}]+$/gu, '');
  if (/^[a-z]:/iu.test(t)) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(t);
  if (scheme === null) return !isNetworkPath(t);
  if ((scheme[1] ?? '').toLowerCase() !== 'file') return false;
  const rest = t.slice(scheme[0].length).replace(/\\/gu, '/');
  const authority = /^\/\/([^/?#]*)(.*)$/su.exec(rest);
  if (authority === null) return !isNetworkPath(rest);
  const host = (authority[1] ?? '').toLowerCase();
  return (
    (host === '' || host === 'localhost' || /^[a-z]:$/u.test(host)) && !isNetworkPath(authority[2] ?? '')
  );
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

async function copyWithDeadLinks(
  deck: string,
  copy: string,
  which: (target: string) => boolean,
  always: boolean,
): Promise<number> {
  const isLinks = (name: string): boolean => name.toLowerCase().endsWith('.rels');
  const stored = new Map<string, number>();
  for (const entry of await listZip(deck))
    if (!entry.isDirectory && isLinks(entry.name)) stored.set(entry.name, (stored.get(entry.name) ?? 0) + 1);
  const read = new Map<string, Buffer[]>();
  for await (const [name, bytes] of iterateZipEntries(deck, isLinks))
    read.set(name, [...(read.get(name) ?? []), bytes]);
  const replace = new Map<string, Buffer>();
  let count = 0;
  for (const [name, times] of stored) {
    const copies = read.get(name) ?? [];
    const [first] = copies;
    // One Drashti did not read (too big, compressed another way) or stored twice, differently: no links at all.
    const dead =
      first !== undefined && copies.length === times && copies.every((bytes) => bytes.equals(first))
        ? deadLinksIn(first, which)
        : { bytes: Buffer.from(NO_LINKS, 'utf8'), count: 1 };
    if (dead.count === 0) continue;
    count += dead.count;
    replace.set(name, dead.bytes);
  }
  if (always || count > 0) await copyZipReplacing(deck, copy, replace);
  return count;
}

/** Copy a .pptx with every link to a file outside it made a dead end; returns how many links there were. */
export function withoutOutsideLinks(deck: string, copy: string): Promise<number> {
  return copyWithDeadLinks(deck, copy, () => true, true);
}

/**
 * A deck imported on this computer (security PATH-4): when it links to another computer or the web (a linked
 * picture on a share, a tracking picture), a copy with those links made dead ends, for PowerPoint and Keynote to
 * open; its links to this computer's files and its hyperlinks stay. Returns how many there were; with none, no
 * copy is made and the deck is opened as it is.
 */
export function withoutRemoteLinks(deck: string, copy: string): Promise<number> {
  return copyWithDeadLinks(deck, copy, isRemoteTarget, false);
}
