import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { ramTempBase, unitTempEnv } from '../../../scripts/temp-root.mjs';

/*
 * Where the unit tests' temporary files go (scripts/temp-root.mjs, ramTempBase). On 2 December three unit files
 * that write to disk took 20 to 27 s together on one Ubuntu runner (usually well under 3 s each), and one went
 * past the 20 s limit: the runner's disk had stalled. On Linux the unit project now keeps its temporary files in
 * /dev/shm, a tmpfs held in memory, when it can write there and 2 GB or more is free; anywhere else, and on Linux
 * without that, they stay on disk exactly as before. The speed project always stays on disk.
 */

const TMPFS = 0x01021994;
const EXT4 = 0xef53;
const GB = 1024 ** 3;

/** What statfs says of a filesystem of this type with this many bytes free to the user. */
function statfsOf(type: number, free: number) {
  return () => ({
    type,
    bsize: 4096,
    bavail: Math.floor(free / 4096),
    blocks: 0,
    bfree: 0,
    files: 0,
    ffree: 0,
  });
}

function noShm(): never {
  throw Object.assign(new Error("ENOENT: no such file or directory, statfs '/dev/shm'"), {
    code: 'ENOENT',
  });
}

const canWrite = () => true;
const mounts = () => ['rw', 'nosuid', 'nodev', 'inode64'];

type Choice = NonNullable<Parameters<typeof ramTempBase>[0]>;

/** Linux with a /dev/shm as statfs answers for it, writable and mounted as GitHub's Ubuntu runners mount it. */
const linux = (statfs: Choice['statfs'], more: Choice = {}) =>
  ramTempBase({ platform: 'linux', statfs, canWrite, mounts, ...more });

describe('the unit tests’ temporary root', () => {
  it('is /dev/shm on Linux when it is a tmpfs it can write to, with 2 GB or more free', () => {
    const roomy = linux(statfsOf(TMPFS, 7.8 * GB));
    expect(roomy.base).toBe('/dev/shm');
    expect(roomy.why).toBe('/dev/shm (tmpfs, 7.8 GB free)');
    const justEnough = linux(statfsOf(TMPFS, 2 * GB));
    expect(justEnough.base).toBe('/dev/shm');
  });

  it('stays on disk on Linux with no /dev/shm', () => {
    expect(linux(noShm)).toEqual({ base: null, why: 'on disk: no /dev/shm' });
  });

  it('stays on disk when /dev/shm has under 2 GB free, and says how much in whole MB rounded down', () => {
    // Not "2.0 GB free, under 2 GB" (tmpfs review N1): the figure under the line never rounds up to it.
    expect(linux(statfsOf(TMPFS, 2 * GB - 4096))).toEqual({
      base: null,
      why: 'on disk: /dev/shm has 2047 MB free, under 2 GB',
    });
    expect(linux(statfsOf(TMPFS, 64 * 1024 ** 2))).toEqual({
      base: null,
      why: 'on disk: /dev/shm has 64 MB free, under 2 GB',
    });
  });

  it('stays on disk when /dev/shm is not a tmpfs, cannot be written to, or cannot run programs', () => {
    const roomy = statfsOf(TMPFS, 7.8 * GB);
    expect(linux(statfsOf(EXT4, 50 * GB))).toEqual({ base: null, why: 'on disk: /dev/shm is not a tmpfs' });
    expect(linux(roomy, { canWrite: () => false })).toEqual({
      base: null,
      why: 'on disk: /dev/shm cannot be written to',
    });
    expect(linux(roomy, { mounts: () => ['rw', 'nosuid', 'nodev', 'noexec'] })).toEqual({
      base: null,
      why: 'on disk: /dev/shm is mounted noexec',
    });
    expect(linux(roomy, { mounts: () => null })).toEqual({
      base: null,
      why: "on disk: /dev/shm's mount options unknown",
    });
  });

  it('stays on disk off Linux, without looking for /dev/shm', () => {
    let looked = 0;
    const statfs = () => {
      looked++;
      return statfsOf(TMPFS, 7.8 * GB)();
    };
    for (const platform of ['darwin', 'win32'] as const) {
      expect(ramTempBase({ platform, statfs, canWrite, mounts })).toEqual({
        base: null,
        why: `on disk: ${platform} is not Linux`,
      });
    }
    expect(looked).toBe(0);
  });

  it('reaches the unit project as TMPDIR, TEMP and TMP only when the run chose a root', () => {
    const root = '/dev/shm/drashti-run-123-abc';
    expect(unitTempEnv({ DRASHTI_UNIT_TMPDIR: root })).toEqual({ TMPDIR: root, TEMP: root, TMP: root });
    expect(unitTempEnv({})).toEqual({});
    expect(unitTempEnv({ DRASHTI_UNIT_TMPDIR: '' })).toEqual({});
  });

  it('is the temporary folder this file sees when the run chose one, and is never /dev/shm otherwise', () => {
    const chosen = process.env['DRASHTI_UNIT_TMPDIR'];
    if (chosen) expect(tmpdir()).toBe(chosen);
    else expect(tmpdir().startsWith('/dev/shm')).toBe(false);
  });
});
