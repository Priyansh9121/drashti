import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nfc } from '../../../shared/words/nfc';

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
  /** File name (nameKey) -> paths, from scanning the imported folders. */
  byName: ReadonlyMap<string, readonly string[]>;
  isFile?: (path: string) => boolean;
  /** Folders the operator opened besides `nearby` (the folder chosen to import): a mount there is already open. */
  opened?: readonly string[];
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

/**
 * A path in a folder macOS mounts from another computer when it is opened (security PATH-4, review2 N05): /net/<host>/…
 * (automount's -hosts map, when an administrator turns it on) or /Network/… (its -fstab servers). Its first folder is
 * read as a reader resolves it: in any case, with either slash, "." and ".." resolved. A relative path counts when it
 * climbs out of its folder to one, from a folder of any depth: a deck's links part cannot know its deck's folder
 * (rmaudit NIT-1, by decision). A share's path (isNetworkPath) names a host, never a folder at this computer's top
 * (rmaudit NIT-2). On a Mac so is /home, auto_home's mount point (U22); on Linux that is the local home folder.
 */
export function isAutomountPath(path: string, platform: NodeJS.Platform = process.platform): boolean {
  if (isNetworkPath(path)) return false;
  const top = /^[\\/]/u.test(path);
  const steps: string[] = [];
  let climbs = 0;
  for (const step of path.split(/[\\/]/u)) {
    if (step === '' || step === '.') continue;
    if (step !== '..') steps.push(step);
    else if (steps.length > 0) steps.pop();
    else if (!top) climbs++;
  }
  const first = steps[0] ?? '';
  return (
    (top || climbs > 0) &&
    (/^(?:net|network)$/iu.test(first) || (platform === 'darwin' && /^home$/iu.test(first)))
  );
}

/**
 * The share an opened folder is on, when it is in a folder macOS mounts from another computer (isAutomountPath):
 * /net/<host>/<share> (automount's -hosts map) or /Network/Servers/<host>/<share> (its -fstab servers), in the
 * folder's own case. Every folder on that share counts as opened (the owner's O19 A): its mount is already open. Any
 * other folder is only itself: one above a share's, another /Network folder, a relative one, a local one, a share's
 * path (isNetworkPath).
 */
export function shareOf(folder: string): string {
  if (!/^[\\/]/u.test(folder) || !isAutomountPath(folder)) return folder;
  const steps = posix
    .resolve(folder.replaceAll('\\', '/'))
    .split('/')
    .filter((step) => step !== '');
  const depth = /^net$/iu.test(steps[0] ?? '') ? 3 : /^servers$/iu.test(steps[1] ?? '') ? 4 : 0;
  return depth > 0 && steps.length >= depth ? `/${steps.slice(0, depth).join('/')}` : folder;
}

/**
 * What a file a document names is told when it was not looked at, being in a folder macOS mounts from another
 * computer outside the folders opened (mayLookAt): the owner's words (O19 A, in the app's casing of Find missing
 * media…, the lead 17:27), in their one place.
 */
export function notOpenedShare(name: string): string {
  return `${name} is in a folder another computer shares, and Drashti didn’t open it. Use Find missing media… on that folder.`;
}

/**
 * Whether a path a document names may be looked at here, by a stat or a realpath (sec27c SHOULD-2): never another
 * computer's (isNetworkPath), nor, on macOS and Linux, one in a folder mounted from another computer when it is
 * opened (isAutomountPath), which looking at would mount or wait on, unless it is inside one of `opened`: a folder
 * the operator chose, or the document's own, is on a mount already open. A relative path is judged as it would be
 * opened: from this process's folder, and from "/", a Mac app's when the Finder starts it (lead review SHOULD-B1). A
 * Mac's disks name folders in any case (NIT-B2). On Windows /net and /Network are folders on the current drive,
 * looked at as any other (the lead's call).
 */
export function mayLookAt(
  path: string,
  opened: readonly string[],
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (isNetworkPath(path)) return false;
  if (platform === 'win32') return true;
  const same = (p: string) => (platform === 'darwin' ? p.toLowerCase() : p);
  return [path, posix.resolve(path), posix.resolve('/', path)]
    .filter((look) => isAutomountPath(look, platform))
    .every((look) =>
      opened.some((folder) => {
        const within = posix.relative(same(folder), same(look));
        return within !== '' && within.split(/[\\/]/u)[0] !== '..' && !posix.isAbsolute(within);
      }),
    );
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

/**
 * A file's name as it is looked up: in any case and, as a Mac's drive has it, an accent in either of Unicode's two
 * spellings: a file unzipped or copied over may be spelled one way, and the presentation naming it the other.
 */
export const nameKey = (name: string, platform: NodeJS.Platform = process.platform): string =>
  (platform === 'darwin' ? nfc(name) : name).toLowerCase();

/** The folder name just above the file, to break ties between files with the same name. */
function parentNameOf(path: string): string {
  const parts = path.split(/[\\/]/u);
  return nameKey(parts[parts.length - 2] ?? '');
}

export function resolveMedia(reference: string, lookup: MediaLookup): Resolved | null {
  const isFile = lookup.isFile ?? defaultIsFile;
  const original = pathFromReference(reference);
  if (
    lookup.allowOriginal !== false &&
    original !== '' &&
    mayLookAt(original, [...lookup.nearby, ...(lookup.opened ?? [])]) &&
    isFile(original)
  )
    return { path: original, how: 'original', alternatives: 0 };
  const name = fileNameOf(reference);
  if (name === '') return null;
  for (const dir of lookup.nearby) {
    const candidate = join(dir, name);
    if (isFile(candidate)) return { path: candidate, how: 'nearby', alternatives: 0 };
  }
  const found = lookup.byName.get(nameKey(name)) ?? [];
  if (found.length === 0) return null;
  const parent = parentNameOf(original);
  const best = found.find((p) => parentNameOf(p) === parent) ?? found[0];
  return best ? { path: best, how: 'found', alternatives: found.length - 1 } : null;
}
