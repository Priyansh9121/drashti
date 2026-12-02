import { isNetworkPath, pathFromReference } from '../media-resolver';
import { readZipEntries } from '../zip';
import { copyZipReplacing } from './zip-copy';

/*
 * A deck sent from a phone (Session 54, C review: D4's "may add files"): a .pptx may name files outside it
 * (TargetMode="External": a linked video, sound or picture), and PowerPoint draws or plays what it names, from
 * anywhere on this computer. Its copy for PowerPoint and Drashti has every such link made a dead end, so nothing
 * of this computer's own comes in through it; links a person clicks (hyperlinks) stay as they are.
 */

/** What a dead link names: no file anywhere. */
export const NO_FILE = 'no file';

/**
 * A relationships part with every link to a file outside the deck made a dead end (only those whose target `which`
 * picks, when given), and how many there were.
 */
export function deadLinks(
  rels: string,
  which: (target: string) => boolean = () => true,
): { xml: string; count: number } {
  let count = 0;
  const xml = rels.replace(/<Relationship\b[^>]*>/gu, (tag) => {
    if (!/\bTargetMode\s*=\s*(["'])External\1/u.test(tag)) return tag;
    if (/\bType\s*=\s*(["'])[^"']*\/hyperlink\1/u.test(tag)) return tag;
    if (!which(/\bTarget\s*=\s*(["'])([^"']*)\1/u.exec(tag)?.[2] ?? '')) return tag;
    count++;
    return tag.replace(/\bTarget\s*=\s*(["'])[^"']*\1/u, `Target="${NO_FILE}"`);
  });
  return { xml, count };
}

/**
 * A link's target on another computer or the web (security PATH-4): a network share (\\host\share, //host/share,
 * file://host/), or an address of any other kind than a file (http:, https:, ftp:, smb:…). A path or file URL on
 * this computer, and a Windows drive path (C:\…), are not.
 */
export function isRemoteTarget(target: string): boolean {
  const t = target.replace(/&amp;/gu, '&').trim();
  if (/^file:/iu.test(t) || !/^[a-z][a-z0-9+.-]+:/iu.test(t)) return isNetworkPath(pathFromReference(t));
  return true;
}

async function copyWithDeadLinks(
  deck: string,
  copy: string,
  which: (target: string) => boolean,
  always: boolean,
): Promise<number> {
  const parts = await readZipEntries(deck, (name) => name.endsWith('.rels'));
  const replace = new Map<string, Buffer>();
  let count = 0;
  for (const [name, bytes] of parts) {
    const dead = deadLinks(bytes.toString('utf8'), which);
    if (dead.count === 0) continue;
    count += dead.count;
    replace.set(name, Buffer.from(dead.xml, 'utf8'));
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
