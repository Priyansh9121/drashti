import { lstat, readlink } from 'node:fs/promises';
import { join, posix, resolve, win32 } from 'node:path';
import { isAutomountPath, isNetworkPath } from '../media/media-resolver';

/*
 * A link is not followed to another computer, even to be refused (sec27c S2b; rmaudit path4 residual-3). realpath
 * follows every link on its way, wherever it points, so asking where a link in a chosen folder leads, only to refuse
 * it as outside, has already opened what it names: a share (\\host\share) signs in to that computer with this user's
 * credentials on Windows, and a folder macOS mounts from another computer when it is opened (/net/<host>,
 * /Network/Servers) mounts it. So a link is walked here the way realpath walks it, a name at a time with lstat and
 * readlink, and a step into such a place is refused before anything there is looked at.
 */

/** realpath's own limits are 32 links (macOS), 40 (Linux) and 63 (Windows): a longer chain fails there first. */
const MOST_LINKS = 64;

/** Whether `place` is `folder`, inside it, or one of the folders on the way to it, compared as the disk does. */
function onTheWay(place: string, folder: string, platform: NodeJS.Platform): boolean {
  const path = platform === 'win32' ? win32 : posix;
  // Windows' and macOS's disks ignore case.
  const fold = (text: string) => (platform === 'win32' || platform === 'darwin' ? text.toLowerCase() : text);
  const [at, chosen] = [path.resolve(fold(place)), path.resolve(fold(folder))];
  const within = (outer: string, inner: string) => {
    const rel = path.relative(outer, inner);
    return rel === '' || (!path.isAbsolute(rel) && rel.split(path.sep)[0] !== '..');
  };
  return within(chosen, at) || within(at, chosen);
}

/**
 * Whether stepping into `place` would reach another computer: a share, or (off Windows, where /net is only a folder
 * at a drive's top: the lead's call in S2) a folder macOS mounts from another computer when it is opened. Never the
 * folder the person chose (`folder`), a place inside it or a folder on the way to it: those are open already.
 */
export function awayFrom(
  place: string,
  folder: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (onTheWay(place, folder, platform)) return false;
  return isNetworkPath(place) || (platform !== 'win32' && isAutomountPath(place, platform));
}

/** A path's top ('/', 'C:\', '\\host\share\', '' for a relative one) and the names after it. */
interface Parts {
  top: string;
  names: string[];
}

/** `path`'s Parts, as `platform` reads it. */
function partsOf(path: string, platform: NodeJS.Platform = process.platform): Parts {
  const top = (platform === 'win32' ? win32 : posix).parse(path).root;
  const names = path
    .slice(top.length)
    .split(platform === 'win32' ? /[\\/]/u : /\//u)
    .filter((name) => name !== '');
  return { top, names };
}

/**
 * Where a link's `target` is walked from, the link being in the folder `at`: its top and the names after, as
 * the computer reads it (A17 SHOULD-1). Null for one Drashti cannot place: refused as leading away.
 */
export function stepTo(
  at: string,
  target: string,
  platform: NodeJS.Platform = process.platform,
): Parts | null {
  if (platform !== 'win32') {
    // Each name as written: one before ".." may be a link, which realpath follows before it reads the "..".
    const rest = partsOf(target, platform);
    return { top: rest.top !== '' ? rest.top : at, names: rest.names };
  }
  // A drive-relative target (E:foo) is read from its drive's current folder, which only the process knows.
  if (/^[a-z]:(?![\\/])/iu.test(target)) return null;
  // As Windows reads it: from the link's folder, a root-relative one (\x) on the link's drive, ".." as text.
  return partsOf(win32.resolve(at, target), platform);
}

/**
 * Whether following `path` would step into another computer's place (awayFrom) anywhere on its way: walked a name at
 * a time from its top, each link read and its target walked in its turn, nothing in such a place looked at. `folder`
 * is the chosen folder's real path. False when the way stays on this computer, or ends at a name that is not there
 * (realpath fails there too, having opened nothing further). A link's target is read as `platform` reads it.
 */
export async function leadsAway(
  path: string,
  folder: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  const start = partsOf(resolve(path));
  let at = start.top;
  const names = start.names;
  let links = 0;
  for (let name = names.shift(); name !== undefined; name = names.shift()) {
    // `at` holds no link, so ".." read by join (the folder above `at`) is ".." as realpath reads it after a link.
    const next = join(at, name);
    if (awayFrom(next, folder)) return true;
    let target: string;
    try {
      if (!(await lstat(next)).isSymbolicLink()) {
        at = next;
        continue;
      }
      if (++links > MOST_LINKS) return false;
      target = await readlink(next);
    } catch {
      return false;
    }
    // A share named outright: never looked at, even where this system would read the name as a local one (//x).
    if (isNetworkPath(target) && awayFrom(target, folder)) return true;
    // The target is walked in its turn, as the computer reads it (stepTo); one it cannot place leads away.
    const step = stepTo(at, target, platform);
    if (step === null) return true;
    at = step.top;
    names.unshift(...step.names);
  }
  return false;
}
