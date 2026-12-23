import { mkdir, mkdtemp, readlink, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OUTSIDE_IMPORT_FOLDER } from './folder-containment';
import { awayFrom, leadsAway, stepTo } from './link-walk';
import { LEADS_NOWHERE, scanPaths } from './scan';

/*
 * A link in a chosen folder is not followed to another computer, even to be refused (sec27c S2b, from the lead's
 * review of secfix27's S2: scan.ts:164-167 asked folderReadPath, whose realpath followed the link first). Every
 * look the scan makes goes through this file's stand-in for node:fs/promises: a look that would follow one of the
 * links made here to the other computer (realpath, stat, readdir on it or through it), or any look at a place on
 * that computer, is recorded and answered "not there", so no test ever reaches one, even at the red.
 */

const seen = vi.hoisted(() => ({
  looks: [] as { how: string; path: string }[],
  /** The links made here that lead to the other computer, directly or through another link. */
  far: new Set<string>(),
  /** The other computer's name, made from words at run time (no host-like literal). */
  host: ['drashti', 'made', 'up', 'host'].join('-'),
  /** Every lstat asked, refused or not. */
  lstats: [] as string[],
  /** One row's link, answered as a link made elsewhere holds it (A17d), and only while that row runs. */
  held: { link: '', target: '' },
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  const follows = new Set(['realpath', 'stat', 'readdir']);
  const refused = (how: string, path: string) =>
    path.split(/[\\/]/u).includes(seen.host) ||
    (follows.has(how) && [...seen.far].some((link) => path === link || path.startsWith(`${link}${sep}`)));
  const watch =
    (how: 'lstat' | 'readlink' | 'realpath' | 'stat' | 'readdir') =>
    (path: unknown, ...rest: unknown[]) => {
      const named = String(path);
      if (how === 'lstat') seen.lstats.push(named);
      if (how === 'readlink' && seen.held.link !== '' && named === seen.held.link) {
        return Promise.resolve(seen.held.target);
      }
      if (!refused(how, named)) return (real[how] as (...args: unknown[]) => Promise<unknown>)(path, ...rest);
      seen.looks.push({ how, path: named });
      return Promise.reject(
        Object.assign(new Error(`ENOENT: no such file or directory, ${how}`), { code: 'ENOENT' }),
      );
    };
  return {
    ...real,
    lstat: watch('lstat'),
    readlink: watch('readlink'),
    realpath: watch('realpath'),
    stat: watch('stat'),
    readdir: watch('readdir'),
  };
});

const roots: string[] = [];
beforeEach(() => {
  seen.looks.length = 0;
  seen.lstats.length = 0;
  seen.far.clear();
});
afterEach(async () => {
  await Promise.all(
    roots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })),
  );
});

async function chosenFolder() {
  const root = await mkdtemp(join(tmpdir(), 'drashti-linkwalk-'));
  roots.push(root);
  const selected = join(root, 'Sunday');
  await mkdir(selected);
  await writeFile(join(selected, 'Song.txt'), 'Placeholder words.');
  return { root, selected };
}

/** A link at `link` to `target`, recorded as leading to the other computer. */
async function farLink(target: string, link: string, type: 'file' | 'dir' = 'file') {
  await symlink(target, link, type);
  seen.far.add(link);
}

const onPosix = process.platform !== 'win32';
const share = (...rest: string[]) => [`${sep}${sep}${seen.host}`, 'share', ...rest].join(sep);

describe('a link in a chosen folder is not followed to another computer, even to be refused (sec27c S2b)', () => {
  it('skips a link to a share as outside the folder, and nothing follows it', async () => {
    const { selected } = await chosenFolder();
    const link = join(selected, 'clip.mov');
    await farLink(share('clip.mov'), link);
    const result = await scanPaths([selected]);
    expect(seen.looks).toEqual([]);
    expect(result.skipped).toEqual([{ path: link, message: OUTSIDE_IMPORT_FOLDER }]);
    expect(result.files.map((file) => relative(selected, file.path))).toEqual(['Song.txt']);
  });

  it.runIf(onPosix)(
    'skips links into folders macOS mounts from another computer, and nothing follows them',
    async () => {
      const { selected } = await chosenFolder();
      const net = join(selected, 'clip.mov');
      const servers = join(selected, 'song.mp3');
      await farLink(`/net/${seen.host}/share/clip.mov`, net);
      await farLink(`/Network/Servers/${seen.host}/share/song.mp3`, servers);
      const result = await scanPaths([selected]);
      expect(seen.looks).toEqual([]);
      expect(result.skipped.map((file) => file.path).sort()).toEqual([net, servers].sort());
      expect(result.files.map((file) => relative(selected, file.path))).toEqual(['Song.txt']);
    },
  );

  it.runIf(onPosix)(
    'walks a chain of links: one inside the folder that leads to another that leaves',
    async () => {
      const { selected } = await chosenFolder();
      const last = join(selected, 'b.mov');
      const first = join(selected, 'a.mov');
      await farLink(`/net/${seen.host}/share/clip.mov`, last);
      await farLink('b.mov', first);
      const result = await scanPaths([selected]);
      expect(seen.looks).toEqual([]);
      expect(result.skipped.map((file) => file.path).sort()).toEqual([first, last].sort());
    },
  );

  it.runIf(onPosix)('walks a link through a linked folder, and a relative climb to the top', async () => {
    const { selected } = await chosenFolder();
    const folder = join(selected, 'Videos');
    const through = join(selected, 'a.mov');
    const climb = join(selected, 'b.mov');
    await farLink(`/net/${seen.host}/share`, folder, 'dir');
    await farLink(join('Videos', 'clip.mov'), through);
    const up = resolve(selected)
      .split(sep)
      .filter((name) => name !== '').length;
    // More climbs than the folder is deep (its real path may be deeper, /private/var): the top stops them.
    await farLink(`${'../'.repeat(up + 4)}net/${seen.host}/share/clip.mov`, climb);
    const result = await scanPaths([selected]);
    expect(seen.looks).toEqual([]);
    expect(result.skipped.map((file) => file.path).sort()).toEqual([through, climb, folder].sort());
  });

  it('keeps what it kept before: a link inside the folder, a local link outside it, a broken one, a loop', async () => {
    const { root, selected } = await chosenFolder();
    const outside = join(root, 'outside.txt');
    await writeFile(outside, 'Placeholder words.');
    await symlink(join(selected, 'Song.txt'), join(selected, 'Alias.txt'), 'file');
    await symlink(outside, join(selected, 'Outside.txt'), 'file');
    await symlink(join(selected, 'gone.txt'), join(selected, 'Broken.txt'), 'file');
    await symlink(join(selected, 'Loop 2.txt'), join(selected, 'Loop 1.txt'), 'file');
    await symlink(join(selected, 'Loop 1.txt'), join(selected, 'Loop 2.txt'), 'file');
    const result = await scanPaths([selected]);
    expect(result.files.map((file) => relative(selected, file.path))).toEqual(['Alias.txt', 'Song.txt']);
    // A link that leads nowhere is said too (alpha.31): it was left out without a word.
    expect(result.skipped).toEqual([
      ...['Broken.txt', 'Loop 1.txt', 'Loop 2.txt'].map((name) => ({
        path: join(selected, name),
        message: LEADS_NOWHERE,
      })),
      { path: join(selected, 'Outside.txt'), message: OUTSIDE_IMPORT_FOLDER },
    ]);
  });

  it('walks only links: a plain file costs no look outside the chosen folder', async () => {
    const { selected } = await chosenFolder();
    await writeFile(join(selected, 'Song 2.txt'), 'Placeholder words.');
    const result = await scanPaths([selected]);
    expect(result.files.map((file) => relative(selected, file.path))).toEqual(['Song 2.txt', 'Song.txt']);
    const outside = seen.lstats.filter((path) => path !== selected && !path.startsWith(`${selected}${sep}`));
    expect(outside).toEqual([]);
  });

  it('says whether a step leaves: a share, an automount folder off Windows, never the chosen folder or its way', () => {
    const chosen = `/net/${seen.host}/share/Sunday`;
    for (const platform of ['darwin', 'linux'] as const) {
      expect(awayFrom(`/net/${seen.host}/other`, '/Users/op/Sunday', platform), platform).toBe(true);
      expect(awayFrom(`/Network/Servers/${seen.host}`, '/Users/op/Sunday', platform), platform).toBe(true);
      expect(awayFrom(`//${seen.host}/share`, '/Users/op/Sunday', platform), platform).toBe(true);
      // Open already: the chosen folder, a place inside it, and each folder on the way to it.
      for (const place of [
        chosen,
        `${chosen}/clip.mov`,
        '/net',
        `/net/${seen.host}`,
        `/net/${seen.host}/share`,
      ])
        expect(awayFrom(place, chosen, platform), `${platform} ${place}`).toBe(false);
      expect(awayFrom(`/net/${seen.host}/share/Other`, chosen, platform), platform).toBe(true);
      expect(awayFrom('/Users/op/Other/clip.mov', '/Users/op/Sunday', platform), platform).toBe(false);
    }
    // On Windows /net is a folder at the drive's top, not a mount (the lead's call in S2).
    expect(awayFrom(`/net/${seen.host}/other`, '/Users/op/Sunday', 'win32')).toBe(false);
    expect(awayFrom(`//${seen.host}/share`, '/Users/op/Sunday', 'win32')).toBe(true);
  });

  it('compares a place with the chosen folder as the disk does: case aside on macOS and Windows', () => {
    const chosen = `/net/${seen.host}/share/Sunday`;
    const shouted = `/NET/${seen.host.toUpperCase()}/SHARE/SUNDAY/clip.mov`;
    expect(awayFrom(shouted, chosen, 'darwin')).toBe(false);
    expect(awayFrom(shouted, chosen, 'linux')).toBe(true);
  });

  it('counts /home as a mount for a Mac only, whichever computer asks (U22(a)); on Linux it is home', () => {
    for (const place of ['/home', `/home/${seen.host}`, `/home/${seen.host}/clip.mov`]) {
      expect(awayFrom(place, '/Users/op/Sunday', 'darwin'), `darwin ${place}`).toBe(true);
      expect(awayFrom(place, '/Users/op/Sunday', 'linux'), `linux ${place}`).toBe(false);
    }
  });
});

describe('a link’s target is walked from where the computer reads it (sec27c S2b, A17 SHOULD-1)', () => {
  const sunday = 'D:\\Sunday';

  it('starts a root-relative target on Windows at the top of the link’s own drive, not the app’s', () => {
    expect(stepTo(sunday, '\\x\\y', 'win32')).toEqual({ top: 'D:\\', names: ['x', 'y'] });
    expect(stepTo(`${sunday}\\clips`, '/x/y', 'win32')).toEqual({ top: 'D:\\', names: ['x', 'y'] });
  });

  it('refuses a drive-relative target on Windows: read from a folder only the app’s process knows', () => {
    for (const target of ['E:clip.mov', 'D:clip.mov', 'E:']) {
      expect(stepTo(sunday, target, 'win32'), target).toBeNull();
    }
  });

  it('reads ".." in a target on Windows as Windows does, by its text, from the link’s folder', () => {
    const clips = `${sunday}\\clips`;
    expect(stepTo(clips, 'sub\\..\\x', 'win32')).toEqual({ top: 'D:\\', names: ['Sunday', 'clips', 'x'] });
    expect(stepTo(clips, '..\\x', 'win32')).toEqual({ top: 'D:\\', names: ['Sunday', 'x'] });
  });

  it('keeps the rest: a whole path from its own top; on a Mac or Linux, each name as written', () => {
    const whole = { top: 'E:\\', names: ['x', 'clip.mov'] };
    expect(stepTo(sunday, 'E:\\x\\clip.mov', 'win32')).toEqual(whole);
    const op = '/Users/op/Sunday';
    const volume = { top: '/', names: ['Volumes', 'x', 'clip.mov'] };
    expect(stepTo(op, '/Volumes/x/clip.mov', 'darwin')).toEqual(volume);
    // A name before ".." may be a link, which realpath follows first there: walked as written.
    expect(stepTo(op, 'sub/../x', 'darwin')).toEqual({ top: op, names: ['sub', '..', 'x'] });
    expect(stepTo('/home/op', 'clip.mov', 'linux')).toEqual({ top: '/home/op', names: ['clip.mov'] });
  });

  it('leads away from a real link to a drive-relative target, read as Windows reads it, on any computer', async () => {
    // The folder's real path: nothing on the way to the link is a link (a Mac's /var is one).
    const folder = await realpath((await chosenFolder()).selected);
    const link = join(folder, 'clip.mov');
    await symlink('E:clip.mov', link, 'file');
    // A Mac or Linux keeps the target as written: the answer below is the link's own there. Windows does not:
    // CreateSymbolicLink stores a drive-relative target as an absolute one (E:\clip.mov; CI run 47251383200).
    if (process.platform !== 'win32') expect(await readlink(link)).toBe('E:clip.mov');
    seen.held = { link, target: 'E:clip.mov' };
    try {
      expect(await leadsAway(link, folder, 'win32')).toBe(true);
      // This computer's own reading by default: a link to a name not there, on a Mac or Linux.
      expect(await leadsAway(link, folder)).toBe(process.platform === 'win32');
      // The platform asked for is the one the target is read by, on any computer: a Mac reads it as a name not there.
      expect(await leadsAway(link, folder, 'darwin')).toBe(false);
    } finally {
      seen.held = { link: '', target: '' };
    }
  });
});
