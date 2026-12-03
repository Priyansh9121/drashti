import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Contained from '../../media/contained';
import { followLink } from './deck-import';
import { isAutomountPath } from './links';

/*
 * A deck's linked video or sound on another computer (security PATH-3): never looked at (on Windows that signs in
 * to the share with this user's credentials), only a file of its name beside the deck.
 */

const realPlaceAsync = vi.hoisted(() => vi.fn<typeof Contained.realPlaceAsync>());
vi.mock('../../media/contained', async (importOriginal) => {
  const original = await importOriginal<typeof Contained>();
  realPlaceAsync.mockImplementation(original.realPlaceAsync);
  return { ...original, realPlaceAsync };
});

const dir = mkdtempSync(join(tmpdir(), 'drashti-follow-link-'));
const deckDir = join(dir, 'deck folder');
mkdirSync(deckDir, { recursive: true });
writeFileSync(join(deckDir, 'Beside clip.mp4'), 'placeholder clip');
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  realPlaceAsync.mockClear();
});

describe('a deck’s link to a file on another computer', () => {
  it('is never looked at: a file of its name beside the deck is used', async () => {
    for (const link of [
      '\\\\placeholder-host\\share\\clip.mp4',
      '//placeholder-host/share/clip.mp4',
      'file://placeholder-host/share/clip.mp4',
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, deckDir)).toBe(join(deckDir, 'clip.mp4'));
      expect(realPlaceAsync).not.toHaveBeenCalled();
    }
  });

  it('while a link inside the deck’s folder is still followed', async () => {
    const followed = await followLink('Beside%20clip.mp4', deckDir);
    expect(followed.endsWith('Beside clip.mp4')).toBe(true);
    expect(realPlaceAsync).toHaveBeenCalledTimes(1);
  });
});

/*
 * A deck's linked video or sound in a folder macOS mounts from another computer when it is opened (security PATH-4,
 * review2 N05): /net/<host>/… (automount's -hosts map) or /Network/… (its -fstab servers). Never looked at, as a
 * share is not: a file of its name beside the deck is used. Hosts are made of words here.
 */

const HOST = ['placeholder', 'host'].join('-');
const WINDOWS = process.platform === 'win32';

describe('a deck’s link to a folder macOS mounts from another computer (security PATH-4, review2 N05)', () => {
  it('is never looked at: a file of its name beside the deck is used', async () => {
    for (const link of [
      `/net/${HOST}/share/clip.mp4`,
      `/NET/${HOST}/share/clip.mp4`,
      `/Network/Servers/${HOST}/clip.mp4`,
      `/Users/../net/${HOST}/clip.mp4`,
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, deckDir), link).toBe(join(deckDir, 'clip.mp4'));
      expect(realPlaceAsync, link).not.toHaveBeenCalled();
    }
  });

  it('is never looked at on a Mac when the link climbs out to it or is a file URL', async () => {
    // On Windows the climb ends at C:\net, and a file URL with no drive is read inside the deck's folder: folders of
    // this computer's there, looked at like any other (and not found).
    for (const link of [`${'../'.repeat(64)}net/${HOST}/clip.mp4`, `file:///net/${HOST}/share/clip.mp4`]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, deckDir), link).toBe(join(deckDir, 'clip.mp4'));
      expect(realPlaceAsync, link).toHaveBeenCalledTimes(WINDOWS ? 1 : 0);
    }
  });

  it('while a folder of that name anywhere else is looked at as before', async () => {
    expect(await followLink('/Users/placeholder/net/clip.mp4', deckDir)).toBe(join(deckDir, 'clip.mp4'));
    expect(realPlaceAsync).toHaveBeenCalledTimes(1);
  });
});

/*
 * A deck kept in such a folder (security PATH-4, rmaudit SHOULD-1): its own folder is on a mount the person already
 * opened, so a link inside it is followed as any deck's is. A link out of it to such a folder is still never looked
 * at. Nothing here touches a disk: wherever Drashti looks, it is told the file is there.
 */

const OTHER = ['other', 'host'].join('-');
const KEPT = [`/Network/Servers/${HOST}/share/show`, `/net/${HOST}/export/show`];

describe('a deck kept in a folder macOS mounts from another computer (security PATH-4, rmaudit SHOULD-1)', () => {
  const looking = realPlaceAsync.getMockImplementation();
  const there = join(dir, 'found', 'clip.mp4');
  beforeEach(() => {
    realPlaceAsync.mockImplementation(() => Promise.resolve({ path: there, inside: true }));
  });
  afterEach(() => {
    if (looking) realPlaceAsync.mockImplementation(looking);
  });

  it.each(KEPT)('follows a link inside its own folder: %s', async (kept) => {
    for (const link of [
      'clip.mp4',
      './clip.mp4',
      'media/clip.mp4',
      'media/../clip.mp4',
      `${kept}/media/clip.mp4`,
      `file://${kept}/media/clip.mp4`,
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, kept), link).toBe(there);
      expect(realPlaceAsync, link).toHaveBeenCalledTimes(1);
    }
  });

  it.each(KEPT)('never looks at a link out of it to such a folder: %s', async (kept) => {
    for (const link of [
      `/net/${OTHER}/clip.mp4`,
      `/Network/Servers/${OTHER}/clip.mp4`,
      `${kept}/../../../${OTHER}/clip.mp4`,
    ]) {
      realPlaceAsync.mockClear();
      expect(await followLink(link, kept), link).toBe(join(kept, 'clip.mp4'));
      expect(realPlaceAsync, link).not.toHaveBeenCalled();
    }
  });

  it.each(KEPT)('never looks at a relative link out of it to such a folder, on a Mac: %s', async (kept) => {
    // From …/show, ../../../<host> is /Network/Servers/<host> or /net/<host>: another computer's, on a Mac. On Windows
    // it is a folder from the top of the deck's own drive (C:\Network\…), looked at like any other.
    expect(await followLink(`../../../${OTHER}/clip.mp4`, kept)).toBe(
      WINDOWS ? there : join(kept, 'clip.mp4'),
    );
    expect(realPlaceAsync).toHaveBeenCalledTimes(WINDOWS ? 1 : 0);
  });
});

/*
 * Which paths are in those folders (security PATH-4, rmaudit NIT-2, NIT-3). A share's path names a host, never a
 * folder at this computer's top. A path from the top of no drive (\net\…) counts on Windows too, where it is the
 * current drive's folder: a dead end there, by decision. So does a relative path that climbs out to one (../net/…),
 * from a folder of any depth, since a deck's links part cannot know its deck's folder (rmaudit NIT-1, by decision).
 */

const share = (slash: string, ...steps: string[]) => ['', '', ...steps].join(slash);

describe('a path in a folder macOS mounts from another computer (security PATH-4, rmaudit NIT-2, NIT-3)', () => {
  it.each([
    '/net',
    '/net/',
    '/NET/',
    '/Network',
    '/Network/',
    `/network//${HOST}/p.png`,
    `/Net/./${HOST}/p.png`,
    ['', 'net', HOST, 'p.png'].join('\\'),
    `../net/${HOST}/p.png`,
    ['..', 'Network', HOST, 'p.png'].join('\\'),
  ])('is one: %s', (path) => {
    expect(isAutomountPath(path)).toBe(true);
  });

  it.each([
    share('\\', 'net', 'share', 'p.png'),
    share('\\', 'NETWORK', 'share', 'show', 'media', 'clip.mp4'),
    share('/', 'net', 'share', 'p.png'),
    share('/', 'Network', 'share', 'show', 'clip.mp4'),
    '/netflix/p.png',
    '/Network Drive/p.png',
    '/Volumes/Network/p.png',
    '/Users/placeholder/net/',
    'net/p.png',
    '../../media/net/p.png',
    'C:\\net\\p.png',
  ])('is not one: %s', (path) => {
    expect(isAutomountPath(path)).toBe(false);
  });
});

/*
 * A deck on a share macOS mounts from another computer (the owner's O19 A, the lead 17:27): every folder on the share
 * its own folder is on counts as opened, as for a presentation's media, so a link to another folder there is followed
 * and a file there is taken. One on another share of that computer, or on another computer, is still never looked at.
 * Each look is answered as the disk would: the file is there, and inside the folder asked about only when it is.
 */
describe('a deck on a share macOS mounts from another computer (the owner’s O19 A)', () => {
  const looking = realPlaceAsync.getMockImplementation();
  const there = join(dir, 'found', 'clip.mp4');
  beforeEach(() => {
    realPlaceAsync.mockImplementation((folder, path) => {
      const within = relative(folder, path);
      return Promise.resolve({
        path: there,
        inside: within !== '' && !within.startsWith('..') && !isAbsolute(within),
      });
    });
  });
  afterEach(() => {
    if (looking) realPlaceAsync.mockImplementation(looking);
  });
  /** The share each kept deck is on: /Network/Servers/<host>/share and /net/<host>/export. */
  const shareOfKept = (kept: string) =>
    kept
      .split('/')
      .slice(0, kept.startsWith('/net/') ? 4 : 5)
      .join('/');

  it.each(KEPT)(
    'follows a link to another folder on its share, and takes the file there: %s',
    async (kept) => {
      const share = shareOfKept(kept);
      for (const link of [`${share}/Music/clip.mp4`, '../Music/clip.mp4']) {
        realPlaceAsync.mockClear();
        expect(await followLink(link, kept), link).toBe(there);
        expect(realPlaceAsync, link).toHaveBeenCalledTimes(1);
        expect(realPlaceAsync.mock.calls[0]?.[0], link).toBe(share);
      }
    },
  );

  it.each(KEPT)(
    'never looks at a link to another share of that computer, or another computer: %s',
    async (kept) => {
      const share = shareOfKept(kept);
      for (const link of [
        `${share.slice(0, share.lastIndexOf('/'))}/other/clip.mp4`,
        `/net/${OTHER}/export/clip.mp4`,
        `/Network/Servers/${OTHER}/share/clip.mp4`,
      ]) {
        realPlaceAsync.mockClear();
        expect(await followLink(link, kept), link).toBe(join(kept, 'clip.mp4'));
        expect(realPlaceAsync, link).not.toHaveBeenCalled();
      }
    },
  );
});
