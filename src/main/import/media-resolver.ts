import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Finding the media file a presentation names (PLAN.md 4.4). In order:
 *   1. its original path, if that file still exists here;
 *   2. a file with the same name next to the imported file, or in a
 *      bundle's or collected folder's media (the `nearby` folders);
 *   3. a file with the same name anywhere under the folders being imported.
 * Anything still missing is kept as a missing media item for the operator
 * to relink from a folder they pick (relinkFromFolder uses the same rules).
 */

export interface MediaLookup {
  /** Folders to try for a file of the same name, nearest first. */
  nearby: readonly string[];
  /** Lower-case file name -> paths, from scanning the imported folders. */
  byName: ReadonlyMap<string, readonly string[]>;
  isFile?: (path: string) => boolean;
  /** False for Find… in a chosen folder: use only nearby/scanned folders, not the old source path. */
  allowOriginal?: boolean;
}

export interface Resolved {
  path: string;
  how: 'original' | 'nearby' | 'found';
  /** Other files with the same name that were not picked. */
  alternatives: number;
}

const defaultIsFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * The local path a reference names: file URLs and percent-encoded paths
 * (as playlists store them) are decoded, and ~ means this computer's home
 * folder. Windows paths stay as they are (they only exist on Windows).
 */
export function pathFromReference(reference: string): string {
  const ref = reference.trim();
  if (/^file:/iu.test(ref)) {
    // A file URL naming another computer (file://host/… or file:////host/…) is a network share, on every
    // system (security PATH-3); file:///C:/… and file://localhost/… are this computer's.
    const rest = ref.slice('file:'.length);
    const host = /^\/\/([^/]*)\//u.exec(rest)?.[1] ?? '';
    if (/^\/{4,}[^/]/u.test(rest)) return safeDecode(`//${rest.replace(/^\/+/u, '')}`);
    if (host !== '' && host.toLowerCase() !== 'localhost' && !/^[a-z]:$/iu.test(host))
      return safeDecode(`//${rest.slice(2)}`);
    // One whose path starts with "?" after its slashes (file:/\\?\UNC\host\…) is a share's long name to a reader
    // that keeps backslashes, and a query to a URL reader (security PATH-4, review2 N4): kept as written, which
    // isNetworkPath refuses, so it is never looked at.
    const read = rest.replace(/[\t\n\r]/gu, '');
    if (/^(?:[\\/]{2}localhost)?[\\/]*\?/iu.test(read)) return safeDecode(read);
    try {
      return fileURLToPath(ref);
    } catch {
      // A Windows file URL on macOS (file:///C:/...): keep its path part.
      return safeDecode(ref.replace(/^file:\/*/iu, ''));
    }
  }
  const decoded = /%[0-9A-Fa-f]{2}/u.test(ref) ? safeDecode(ref) : ref;
  return decoded.startsWith('~/') ? join(homedir(), decoded.slice(2)) : decoded;
}

/**
 * A path to a file on another computer (security PATH-3): \\host\share, //host/share, a Windows \\?\ or \\.\
 * device path, or one starting \??\, which Windows reads as its own name for a file (\??\UNC\host\share; PATH-4
 * review). So is one that starts with "?", \?\ or \.\: such a device name with a separator taken by a file URL
 * (file:/\\?\UNC\host\…; PATH-4 review2 N4), never a file of this computer's. A reference from an imported
 * document is never opened there: on Windows that signs in to the other computer with this user's credentials.
 * Only a file of its name found here is used.
 */
export function isNetworkPath(path: string): boolean {
  return /^(?:[\\/]{2}|[\\/]?\?|[\\/]\.[\\/])/u.test(path);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The file name at the end of a path, whichever separator it uses. */
export function fileNameOf(reference: string): string {
  const path = pathFromReference(reference);
  return path.split(/[\\/]/u).pop() ?? path;
}

/** The folder name just above the file, to break ties between files with the same name. */
function parentNameOf(path: string): string {
  const parts = path.split(/[\\/]/u);
  return (parts[parts.length - 2] ?? '').toLowerCase();
}

export function resolveMedia(reference: string, lookup: MediaLookup): Resolved | null {
  const isFile = lookup.isFile ?? defaultIsFile;
  const original = pathFromReference(reference);
  if (lookup.allowOriginal !== false && original !== '' && !isNetworkPath(original) && isFile(original))
    return { path: original, how: 'original', alternatives: 0 };
  const name = fileNameOf(reference);
  if (name === '') return null;
  for (const dir of lookup.nearby) {
    const candidate = join(dir, name);
    if (isFile(candidate)) return { path: candidate, how: 'nearby', alternatives: 0 };
  }
  const found = lookup.byName.get(name.toLowerCase()) ?? [];
  if (found.length === 0) return null;
  const parent = parentNameOf(original);
  const best = found.find((p) => parentNameOf(p) === parent) ?? found[0];
  return best ? { path: best, how: 'found', alternatives: found.length - 1 } : null;
}
