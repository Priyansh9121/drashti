// One temporary folder per test run. Unit and end-to-end runs point TMPDIR (TEMP and TMP on
// Windows) into it, so the temporary folders their tests make, and the data folders of the
// apps they start, all go when the run ends. Roots left by a run that crashed are cleared at
// the next start, with any loose drashti-* folders over an hour old from before this existed.
import {
  accessSync,
  constants,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  statfsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PREFIX = 'drashti-run-';
const HOUR = 3_600_000;
/** Linux's tmpfs, as statfs names it (TMPFS_MAGIC), and how much of it the unit tests' root needs free. */
const TMPFS = 0x01021994;
const RAM_BASE = '/dev/shm';
const RAM_FREE_NEEDED = 2 * 1024 ** 3;

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it exists, and belongs to someone else.
    return error?.code === 'EPERM';
  }
}

function remove(path) {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch (error) {
    process.stderr.write(
      `Could not remove ${path}: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return false;
  }
}

/** Remove the roots of runs that are no longer going, and old loose drashti-* folders. Returns how many went. */
export function clearStaleTempRoots(base = tmpdir(), now = Date.now()) {
  let removed = 0;
  let names;
  try {
    names = readdirSync(base);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!name.startsWith('drashti-')) continue;
    const path = join(base, name);
    let info;
    try {
      info = statSync(path);
    } catch {
      continue;
    }
    if (!info.isDirectory()) continue;
    const age = now - info.mtimeMs;
    const stale = name.startsWith(PREFIX)
      ? !alive(Number(name.slice(PREFIX.length).split('-')[0])) || age > 12 * HOUR
      : age > HOUR;
    if (stale && remove(path)) removed++;
  }
  return removed;
}

/** A fresh root for this run (named by this process's id), after clearing stale ones. */
export function makeTempRoot(base = tmpdir()) {
  const cleared = clearStaleTempRoots(base);
  if (cleared > 0)
    process.stderr.write(`Cleared ${cleared} temporary folder(s) left by earlier test runs.\n`);
  const dir = join(base, `${PREFIX}${process.pid}-${Date.now().toString(36)}`);
  mkdirSync(dir);
  return dir;
}

/** The environment that sends os.tmpdir() into the root, on every OS. */
export function tempEnv(dir) {
  return { TMPDIR: dir, TEMP: dir, TMP: dir };
}

export function removeTempRoot(dir) {
  remove(dir);
}

function writable(path) {
  try {
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** The options a mount point is mounted with now (the last mount on it in /proc/self/mounts), or null. */
function mountOptions(path) {
  try {
    let options = null;
    for (const line of readFileSync('/proc/self/mounts', 'utf8').split('\n')) {
      const fields = line.split(' ');
      if (fields[1] === path) options = (fields[3] ?? '').split(',');
    }
    return options;
  } catch {
    return null;
  }
}

const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
/** Under the 2 GB line: whole MB rounded down, so a figure just under it never reads "2.0 GB" (tmpfs review N1). */
const mbDown = (bytes) => `${String(Math.floor(bytes / 1024 ** 2))} MB`;

/**
 * Where the unit project's own root goes (scripts/vitest-electron.mjs). A CI runner's disk can stall for
 * seconds, and the unit tests that only write scratch files waited on it (2 December: three of them 20 to
 * 27 s, one past the 20 s limit). On Linux /dev/shm is a tmpfs, held in memory: base is /dev/shm when it is
 * one, can be written to and has 2 GB or more free (and may run programs: some tests run scripts they write
 * there). Otherwise base is null and the unit tests stay on disk exactly as before. why says which, for the
 * run's log.
 */
export function ramTempBase({
  platform = process.platform,
  statfs = statfsSync,
  canWrite = writable,
  mounts = mountOptions,
} = {}) {
  if (platform !== 'linux') return { base: null, why: `on disk: ${platform} is not Linux` };
  let info;
  try {
    info = statfs(RAM_BASE);
  } catch {
    return { base: null, why: `on disk: no ${RAM_BASE}` };
  }
  if (Number(info.type) !== TMPFS) return { base: null, why: `on disk: ${RAM_BASE} is not a tmpfs` };
  const free = Number(info.bavail) * Number(info.bsize);
  if (free < RAM_FREE_NEEDED)
    return { base: null, why: `on disk: ${RAM_BASE} has ${mbDown(free)} free, under 2 GB` };
  if (!canWrite(RAM_BASE)) return { base: null, why: `on disk: ${RAM_BASE} cannot be written to` };
  const options = mounts(RAM_BASE);
  if (options === null) return { base: null, why: `on disk: ${RAM_BASE}'s mount options unknown` };
  if (options.includes('noexec')) return { base: null, why: `on disk: ${RAM_BASE} is mounted noexec` };
  return { base: RAM_BASE, why: `${RAM_BASE} (tmpfs, ${gb(free)} free)` };
}

/** The unit project's TMPDIR, TEMP and TMP: the root the run chose for it (DRASHTI_UNIT_TMPDIR), or none. */
export function unitTempEnv(env = process.env) {
  const dir = env.DRASHTI_UNIT_TMPDIR;
  return dir ? tempEnv(dir) : {};
}
