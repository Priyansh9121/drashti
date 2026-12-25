import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fileNameOf, isNetworkPath, pathFromReference, resolveMedia } from './media-resolver';

const files = (...paths: string[]) => {
  const set = new Set(paths);
  return (path: string) => set.has(path);
};

describe('media references', () => {
  it('decode file URLs and keep Windows paths', () => {
    const local = resolve('/Users/op/Movies/Loop One.mov');
    expect(pathFromReference(pathToFileURL(local).href)).toBe(local);
    expect(pathFromReference('C:\\Media\\Loop.mov')).toBe('C:\\Media\\Loop.mov');
    expect(fileNameOf('C:\\Media\\Loop.mov')).toBe('Loop.mov');
    expect(fileNameOf('file:///C:/Media/Loop%20Two.mov')).toBe('Loop Two.mov');
    expect(fileNameOf('/Volumes/USB/bg.jpg')).toBe('bg.jpg');
    expect(pathFromReference('/Users/op/Documents/Placeholder%20Hymn.pro6')).toBe(
      '/Users/op/Documents/Placeholder Hymn.pro6',
    );
    expect(pathFromReference('/odd/100%.txt')).toBe('/odd/100%.txt');
    expect(pathFromReference('~/Documents/a.pro6')).toBe(join(homedir(), 'Documents/a.pro6'));
  });
});

describe('resolveMedia', () => {
  const byName = new Map([
    ['loop.mov', ['/drop/Other/Loop.mov', '/drop/Backgrounds/Loop.mov']],
    ['bg.jpg', ['/drop/Media/bg.jpg']],
  ]);

  it('uses the original path when the file is still there', () => {
    const isFile = files('/Users/op/Movies/Loop.mov', '/drop/Loop.mov');
    expect(resolveMedia('/Users/op/Movies/Loop.mov', { nearby: ['/drop'], byName, isFile })).toEqual({
      path: '/Users/op/Movies/Loop.mov',
      how: 'original',
      alternatives: 0,
    });
  });

  it('can search only the supplied folders without taking the old source path', () => {
    const original = '/Users/op/Movies/Loop.mov';
    const nearby = join('/drop', 'Loop.mov');
    const lookup = { nearby: ['/drop'], byName, isFile: files(original, nearby), allowOriginal: false };
    expect(resolveMedia(original, lookup)).toEqual({ path: nearby, how: 'nearby', alternatives: 0 });
  });

  it('then a file of the same name in a nearby folder (next to the presentation, or in its bundle)', () => {
    const isFile = files(join('/bundle/media', 'Loop.mov'));
    expect(
      resolveMedia('C:\\Users\\op\\Videos\\Loop.mov', { nearby: ['/drop', '/bundle/media'], byName, isFile }),
    ).toEqual({ path: join('/bundle/media', 'Loop.mov'), how: 'nearby', alternatives: 0 });
  });

  it('then anywhere in the imported folders, preferring the same parent folder name', () => {
    const isFile = files();
    expect(resolveMedia('/Old Mac/Backgrounds/Loop.mov', { nearby: [], byName, isFile })).toEqual({
      path: '/drop/Backgrounds/Loop.mov',
      how: 'found',
      alternatives: 1,
    });
    expect(resolveMedia('file:///C:/Stuff/bg.jpg', { nearby: [], byName, isFile })).toEqual({
      path: '/drop/Media/bg.jpg',
      how: 'found',
      alternatives: 0,
    });
  });

  it('gives up when nothing matches', () => {
    expect(resolveMedia('/nowhere/gone.mp4', { nearby: ['/drop'], byName, isFile: files() })).toBeNull();
    expect(resolveMedia('', { nearby: [], byName, isFile: files() })).toBeNull();
  });
});

describe('a reference to a file on another computer (security PATH-3)', () => {
  // A ProPresenter file made elsewhere may name a network share: opening it on Windows would sign in to that
  // computer with this user's credentials. Only a file of its name nearby or in the imported folders is used.
  const NETWORK = [
    '\\\\placeholder-host\\share\\Loop.mov',
    '\\\\?\\UNC\\placeholder-host\\share\\Loop.mov',
    // Windows reads a path that starts \??\ as the system's own name for it: here, a share (PATH-4 review).
    '\\??\\UNC\\placeholder-host\\share\\Loop.mov',
    '//placeholder-host/share/Loop.mov',
    'file://placeholder-host/share/Loop.mov',
    'file:////placeholder-host/share/Loop.mov',
  ];

  it('is never opened, and a file of its name nearby is used', () => {
    const nearby = join('/drop', 'Loop.mov');
    for (const reference of NETWORK) {
      const asked: string[] = [];
      const isFile = (path: string) => {
        asked.push(path);
        return path === nearby;
      };
      expect(resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile })).toEqual({
        path: nearby,
        how: 'nearby',
        alternatives: 0,
      });
      expect(asked.filter((path) => path.includes('placeholder-host'))).toEqual([]);
      expect(fileNameOf(reference)).toBe('Loop.mov');
    }
  });

  it('is still found by its name in the imported folders, and is missing when it is nowhere here', () => {
    const byName = new Map([['loop.mov', ['/drop/Backgrounds/Loop.mov']]]);
    for (const reference of NETWORK) {
      const asked: string[] = [];
      const isFile = (path: string) => {
        asked.push(path);
        return false;
      };
      expect(resolveMedia(reference, { nearby: [], byName, isFile })).toMatchObject({
        path: '/drop/Backgrounds/Loop.mov',
        how: 'found',
      });
      expect(resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile })).toBeNull();
      expect(asked.filter((path) => path.includes('placeholder-host'))).toEqual([]);
    }
  });

  it('is told apart from this computer’s own paths and file URLs', () => {
    for (const reference of NETWORK) expect(isNetworkPath(pathFromReference(reference))).toBe(true);
    for (const local of [
      'C:\\Media\\Loop.mov',
      'file:///C:/Media/Loop.mov',
      '/Volumes/USB/bg.jpg',
      pathToFileURL(resolve('/Users/op/Movies/Loop One.mov')).href,
      '~/Movies/Loop.mov',
      'Loop.mov',
    ])
      expect(isNetworkPath(pathFromReference(local))).toBe(false);
  });
});

describe('a file URL whose path starts with "?" (security PATH-4, review2 N4)', () => {
  // file:/\\?\UNC\host\…: a URL reader reads its path as "/" and the rest as a query; one that keeps the backslashes
  // reads \\?\UNC\…, the long name of a share. Neither is a file of this computer's: it is never looked at, on any
  // system, and a file of its name nearby is used, as for a share (PATH-3). Hosts are made of words here.
  const B = '\\';
  const HOST = ['placeholder', 'host'].join('-');
  const longName = (sep: string, ...path: string[]): string => ['', '', '?', ...path].join(sep);
  const STARTS_WITH_QUERY: Record<string, string> = {
    'review2’s own: file:/ then \\\\?\\UNC\\…': `file:/${longName(B, 'UNC', HOST, 'share', 'Loop.mov')}`,
    'with slashes': `file:/${longName('/', 'UNC', HOST, 'share', 'Loop.mov')}`,
    'after one slash': `file:${['', '?', 'UNC', HOST, 'share', 'Loop.mov'].join('/')}`,
    'right after file:': `file:${['?', 'UNC', HOST, 'share', 'Loop.mov'].join(B)}`,
    'slashes and backslashes mixed': `file:${B}/${B}?${B}${['UNC', HOST, 'share', 'Loop.mov'].join('/')}`,
    'after three backslashes': `file:${B}${longName(B, 'UNC', HOST, 'share', 'Loop.mov')}`,
    'unc in lower case': `file:/${longName(B, 'unc', HOST, 'share', 'Loop.mov')}`,
    'escaped as %3F': `file:${['', '', '', '%3F', 'UNC', HOST, 'share', 'Loop.mov'].join('/')}`,
    'escaped throughout': `file:/${['', '', '%3F', 'UNC', HOST, 'share', 'Loop.mov'].join('%5C')}`,
    'with a tab in it': `file:/${B}\t${longName(B, 'UNC', HOST, 'share', 'Loop.mov').slice(1)}`,
    'after localhost': `file://localhost${['', '?', 'UNC', HOST, 'share', 'Loop.mov'].join('/')}`,
    'the long name of a drive path': `file:/${longName(B, 'C:', 'Media', 'Loop.mov')}`,
  };

  it.each(Object.entries(STARTS_WITH_QUERY))(
    'is never looked at, and a file of its name nearby is used: %s',
    (_, reference) => {
      const nearby = join('/drop', 'Loop.mov');
      const asked: string[] = [];
      const isFile = (path: string) => {
        asked.push(path);
        return path === nearby;
      };
      expect(isNetworkPath(pathFromReference(reference))).toBe(true);
      expect(resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile })).toEqual({
        path: nearby,
        how: 'nearby',
        alternatives: 0,
      });
      expect(asked).toEqual([nearby]);
      expect(fileNameOf(reference)).toBe('Loop.mov');
    },
  );

  it('counts a path that starts with "?", or a device name that lost a separator, as no file here', () => {
    for (const path of [
      ['?', 'UNC', HOST, 'share', 'Loop.mov'].join(B),
      ['', '?', 'UNC', HOST, 'share', 'Loop.mov'].join(B),
      ['', '?', 'UNC', HOST, 'share', 'Loop.mov'].join('/'),
      ['?', 'C:', 'Media', 'Loop.mov'].join(B),
      ['', '.', 'UNC', HOST, 'share', 'Loop.mov'].join(B),
      ['', '.', 'UNC', HOST, 'share', 'Loop.mov'].join('/'),
    ])
      expect(isNetworkPath(path), path).toBe(true);
  });

  it('still uses this computer’s own files at their original path: file URLs, drive paths, Mac paths', () => {
    for (const reference of [
      pathToFileURL(resolve('/Users/op/Movies/Loop One.mov')).href,
      pathToFileURL(resolve('/Users/op/Why?/Loop.mov')).href,
      pathToFileURL(resolve('/Users/op/.hidden/Loop.mov')).href,
      'file:///C:/Media/Loop.mov',
      'file://localhost/Users/op/Movies/Loop.mov',
      'C:\\Media\\Loop.mov',
      'C:/Media/Loop.mov',
      '/Volumes/USB/Loop.mov',
      '/Users/op/Documents/Why%3F/Loop.mov',
      '~/Movies/Loop.mov',
      './Media/Loop.mov',
      'Loop.mov',
    ]) {
      const original = pathFromReference(reference);
      expect(isNetworkPath(original), reference).toBe(false);
      expect(
        resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile: files(original) }),
        reference,
      ).toEqual({ path: original, how: 'original', alternatives: 0 });
    }
  });
});
