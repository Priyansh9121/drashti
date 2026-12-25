import { randomUUID } from 'node:crypto';
import type * as Fs from 'node:fs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { parseM3u } from '../../playlists/m3u';
import { isAutomountPath, mayLookAt, resolveMedia, shareOf } from '../media/media-resolver';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { pp6Playlist, pp6Presentation } from '../testing/pp6-fixtures';

/*
 * A path a document names in a folder macOS mounts from another computer when it is opened (/net/<host>/…, with an
 * administrator's automount map, or /Network/…) is never looked at before any other check (sec27c SHOULD-2): not as
 * a presentation's media (its original path), not as a presentation a playlist names, not as an M3U's entry. Looking
 * (a stat, a realpath) would mount it, or wait on the other computer. A file of its name found here is still used,
 * and one inside a folder the operator opened (the document's own, or the one chosen) is still looked at: that mount
 * is already open. The other computer's name is made of words; every look at a path naming it is noted here and
 * answered "no such file", so no row ever reaches the network.
 */

const HOST = vi.hoisted(() => ['placeholder', 'host'].join('-'));
const probed = vi.hoisted(() => [] as string[]);
/**
 * A mount already open, stood in by folders here (lead review NIT-B1, NIT-B2): a path at or under one of its paths is
 * still noted, then answered from the folder here (the longest such path), and a realpath leaves it as it is.
 */
const served = vi.hoisted(() => new Map<string, string>());
const servedAs = vi.hoisted(() => (path: string): string | undefined => {
  const at = path.replaceAll('\\', '/');
  let best: [string, string] | undefined;
  for (const [mount, here] of served)
    if ((at === mount || at.startsWith(`${mount}/`)) && mount.length > (best?.[0].length ?? -1))
      best = [mount, here];
  return best && best[1] + at.slice(best[0].length);
});

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof FsPromises>();
  const noted =
    (fn: (...args: never[]) => unknown, same = false) =>
    (...args: unknown[]) => {
      if (String(args[0]).includes(HOST)) {
        probed.push(String(args[0]));
        const here = servedAs(String(args[0]));
        if (here !== undefined)
          return same
            ? Promise.resolve(args[0])
            : (fn as (...a: unknown[]) => unknown)(here, ...args.slice(1));
        return Promise.reject(Object.assign(new Error('not looked at here'), { code: 'ENOENT' }));
      }
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  return {
    ...real,
    stat: noted(real.stat),
    lstat: noted(real.lstat),
    realpath: noted(real.realpath, true),
    open: noted(real.open),
    readFile: noted(real.readFile),
    readdir: noted(real.readdir),
    access: noted(real.access),
  };
});
vi.mock('node:fs', async (original) => {
  const real = await original<typeof Fs>();
  const noted =
    (fn: (...args: never[]) => unknown, same = false) =>
    (...args: unknown[]) => {
      if (String(args[0]).includes(HOST)) {
        probed.push(String(args[0]));
        const here = servedAs(String(args[0]));
        if (here !== undefined)
          return same ? args[0] : (fn as (...a: unknown[]) => unknown)(here, ...args.slice(1));
        throw Object.assign(new Error('not looked at here'), { code: 'ENOENT' });
      }
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  return {
    ...real,
    statSync: noted(real.statSync),
    lstatSync: noted(real.lstatSync),
    realpathSync: noted(real.realpathSync, true),
    openSync: noted(real.openSync),
    readFileSync: noted(real.readFileSync),
    existsSync: (path: Fs.PathLike) => {
      if (!String(path).includes(HOST)) return real.existsSync(path);
      probed.push(String(path));
      const here = servedAs(String(path));
      return here !== undefined && real.existsSync(here);
    },
  };
});

let dirs: string[] = [];
afterEach(() => {
  probed.length = 0;
  served.clear();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dirs = [];
});

/**
 * macOS and Linux mount these folders from another computer when they are opened; on Windows /net and /Network are
 * folders on the current drive, looked at as any other (the lead's call on sec27c SHOULD-2).
 */
const MOUNTS_HERE = process.platform !== 'win32';

/** A path on the other computer, in an automounted folder, as a document from elsewhere may name it. */
const AUTOMOUNTED = (file: string) => [
  `/net/${HOST}/share/${file}`,
  `/NET/${HOST}/share/${file}`,
  `/Network/Servers/${HOST}/share/${file}`,
  `/Users/op/../../net/${HOST}/share/${file}`,
];

describe('a presentation’s media named in an automounted folder (sec27c SHOULD-2)', () => {
  /** isFile, noting each path it is asked about. */
  const asking =
    (asked: string[], ...here: string[]) =>
    (path: string) => {
      asked.push(path);
      return here.includes(path);
    };

  it('looks at its original path elsewhere on this computer, as before (a control)', () => {
    const asked: string[] = [];
    const isFile = asking(asked, '/Users/op/Movies/Loop.mov');
    expect(
      resolveMedia('/Users/op/Movies/Loop.mov', { nearby: ['/drop'], byName: new Map(), isFile }),
    ).toEqual({
      path: '/Users/op/Movies/Loop.mov',
      how: 'original',
      alternatives: 0,
    });
  });

  it('never looks at it there; a file of its name nearby is used', () => {
    const nearby = join('/drop', 'Loop.mov');
    for (const reference of AUTOMOUNTED('Loop.mov')) {
      const asked: string[] = [];
      const isFile = asking(asked, nearby);
      expect(resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile }), reference).toEqual({
        path: nearby,
        how: 'nearby',
        alternatives: 0,
      });
      expect(
        asked.some((path) => path.includes(HOST)),
        reference,
      ).toBe(!MOUNTS_HERE);
    }
  });

  it('still looks at it inside a folder the operator opened there: that mount is already open', () => {
    const opened = `/net/${HOST}/share`;
    const original = `${opened}/Media/Loop.mov`;
    const asked: string[] = [];
    const isFile = asking(asked, original);
    expect(resolveMedia(original, { nearby: [opened], byName: new Map(), isFile })).toEqual({
      path: original,
      how: 'original',
      alternatives: 0,
    });
  });
});

describe('an M3U entry in an automounted folder (sec27c SHOULD-2)', () => {
  it('is not taken, however the path is written', () => {
    const refused = [...AUTOMOUNTED('four.wav'), `../../../../net/${HOST}/share/four.wav`];
    const result = parseM3u(['one.wav', ...refused].join('\n'), '/tmp/list.m3u');
    expect(result.entries.map((i) => i.path)).toHaveLength(MOUNTS_HERE ? 1 : 1 + refused.length);
    expect(result.entries[0]?.path).toBe('/tmp/one.wav');
    expect(result.notTaken.map((i) => i.entry)).toEqual(MOUNTS_HERE ? refused : []);
  });

  it('is taken inside the playlist’s own folder there: that mount is already open', () => {
    const list = `/net/${HOST}/share/list.m3u`;
    const result = parseM3u(['four.wav', `/net/${HOST}/share/Music/five.wav`].join('\n'), list);
    expect(result.entries.map((i) => i.path)).toEqual([
      `/net/${HOST}/share/four.wav`,
      `/net/${HOST}/share/Music/five.wav`,
    ]);
    expect(result.notTaken).toEqual([]);
  });
});

describe('a presentation a playlist names in an automounted folder (sec27c SHOULD-2)', () => {
  const hymn = () =>
    pp6Presentation({ uuid: 'HYMN-1', groups: [{ name: 'Verse 1', uuid: 'G-V', slides: [{}] }] });

  /**
   * A ProPresenter 6 playlist naming `document`, imported by itself, or from `at` when that is given: a path of an open
   * mount (served by source/) to import, the playlist itself or a folder chosen there, holding it under `inside`.
   */
  async function importPlaylistNaming(document: string, at?: { path: string; inside?: string }) {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-automount-'));
    dirs.push(dir);
    for (const sub of ['source', 'Media', 'temp']) mkdirSync(join(dir, sub));
    if (at?.inside !== undefined) mkdirSync(join(dir, 'source', at.inside));
    const db = openDatabase(join(dir, 'drashti.sqlite'));
    const media = new MediaStore(db, {
      dir: join(dir, 'Media'),
      freeBytes: () => 1024 ** 4,
      reserveBytes: 0,
    });
    const list = join(dir, 'source', at?.inside ?? '', 'Default.pro6pl');
    writeFileSync(list, pp6Playlist([{ name: 'Sunday', entries: [{ document, name: 'Placeholder Hymn' }] }]));
    if (at) served.set(at.path, at.inside === undefined ? list : join(dir, 'source'));
    const summary = await runImport({
      db,
      media,
      runId: randomUUID(),
      paths: [at?.path ?? list],
      options: {},
      tempDir: join(dir, 'temp'),
      progressEveryMs: 0,
    });
    const report = new ImportRepo(db).report(summary.id);
    const items = new PlaylistRepo(db).list().flatMap((p) => new PlaylistRepo(db).items(p.id));
    db.close();
    return { dir, report, items };
  }

  it('imports one elsewhere on this computer, as before (a control)', async () => {
    const library = mkdtempSync(join(tmpdir(), 'drashti-automount-library-'));
    dirs.push(library);
    writeFileSync(join(library, 'Placeholder Hymn.pro6'), hymn());
    const { report } = await importPlaylistNaming(join(library, 'Placeholder Hymn.pro6'));
    expect(report?.items.map((i) => [i.format, i.outcome, i.name])).toEqual([
      ['pp6', 'imported', 'Placeholder Hymn'],
      ['pp6', 'imported', 'Default'],
    ]);
  });

  it('never looks at it there; the playlist keeps a placeholder for it', async () => {
    for (const document of AUTOMOUNTED('Placeholder Hymn.pro6')) {
      const { items } = await importPlaylistNaming(document);
      expect(probed.length > 0, document).toBe(!MOUNTS_HERE);
      expect(items, document).toEqual([
        { kind: 'placeholder', label: 'Placeholder Hymn', presentationId: null, mediaId: null },
      ]);
    }
  });
  /*
   * The lead's review of sec27c SHOULD-2 (6d02c48a0): a relative path is judged as it is opened (SHOULD-B1); the
   * playlist's own folder and the folder chosen to import count as opened (NIT-B1, NIT-B2), and a Mac compares them in
   * any case (NIT-B2); on Windows /net is a folder on the current drive (the lead's call).
   */
  describe('an automounted path as it is opened, and the folders opened there (sec27c SHOULD-2, lead review)', () => {
    /** Relative paths a document may name, opened from the working folder: "/" for a Mac app started from the Finder. */
    const RELATIVE = (file: string) => [
      `net/${HOST}/share/${file}`,
      `./net/${HOST}/share/${file}`,
      `Network/Servers/${HOST}/share/${file}`,
    ];

    it('never looks at a presentation’s media named by a relative path there (lead review SHOULD-B1)', () => {
      const nearby = join('/drop', 'Loop.mov');
      for (const reference of RELATIVE('Loop.mov')) {
        const asked: string[] = [];
        const isFile = (path: string) => {
          asked.push(path);
          return path === nearby;
        };
        expect(resolveMedia(reference, { nearby: ['/drop'], byName: new Map(), isFile }), reference).toEqual({
          path: nearby,
          how: 'nearby',
          alternatives: 0,
        });
        expect(
          asked.some((path) => path.includes(HOST)),
          reference,
        ).toBe(!MOUNTS_HERE);
      }
    });

    it('never looks at a presentation a playlist names by a relative path there (lead review SHOULD-B1)', async () => {
      for (const document of RELATIVE('Placeholder Hymn.pro6')) {
        const { items } = await importPlaylistNaming(document);
        expect(probed.length > 0, document).toBe(!MOUNTS_HERE);
        expect(items, document).toEqual([
          { kind: 'placeholder', label: 'Placeholder Hymn', presentationId: null, mediaId: null },
        ]);
        probed.length = 0;
      }
    });

    it('judges a relative path from this process’s folder too (lead review SHOULD-B1)', () => {
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(`/Network/Servers/${HOST}/share`);
      try {
        expect(mayLookAt('Media/Loop.mov', [], 'darwin'), 'a Mac').toBe(false);
        expect(mayLookAt('Media/Loop.mov', [], 'linux'), 'Linux').toBe(false);
        expect(
          mayLookAt('Media/Loop.mov', [`/Network/Servers/${HOST}/share`], 'darwin'),
          'opened there',
        ).toBe(true);
      } finally {
        cwd.mockRestore();
      }
    });

    it('imports a presentation beside a playlist opened there: the playlist’s folder is open (lead review NIT-B1)', async () => {
      const share = `/net/${HOST}/share`;
      const elsewhere = mkdtempSync(join(tmpdir(), 'drashti-automount-share-'));
      dirs.push(elsewhere);
      writeFileSync(join(elsewhere, 'Placeholder Hymn.pro6'), hymn());
      served.set(`${share}/Placeholder Hymn.pro6`, join(elsewhere, 'Placeholder Hymn.pro6'));
      const { report } = await importPlaylistNaming(`${share}/Placeholder Hymn.pro6`, {
        path: `${share}/Default.pro6pl`,
      });
      expect(report?.items.map((i) => [i.format, i.outcome, i.name])).toEqual([
        ['pp6', 'imported', 'Placeholder Hymn'],
        ['pp6', 'imported', 'Default'],
      ]);
    });

    it.runIf(MOUNTS_HERE)(
      'imports a presentation a playlist names inside the folder chosen there, outside the playlist’s own (lead review NIT-B2)',
      async () => {
        const chosen = `/net/${HOST}/share/Sunday`;
        const document = `${chosen}/Old/Placeholder Hymn.pro6`;
        const elsewhere = mkdtempSync(join(tmpdir(), 'drashti-automount-share-'));
        dirs.push(elsewhere);
        writeFileSync(join(elsewhere, 'Placeholder Hymn.pro6'), hymn());
        served.set(document, join(elsewhere, 'Placeholder Hymn.pro6'));
        const { report } = await importPlaylistNaming(document, { path: chosen, inside: 'Lists' });
        expect(report?.items.map((i) => [i.format, i.outcome, i.name])).toEqual([
          ['pp6', 'imported', 'Placeholder Hymn'],
          ['pp6', 'imported', 'Default'],
        ]);
      },
    );

    it.runIf(MOUNTS_HERE)(
      'looks at a presentation’s media inside the folder chosen to import there, outside its own (lead review NIT-B2)',
      async () => {
        const dir = mkdtempSync(join(tmpdir(), 'drashti-automount-'));
        dirs.push(dir);
        for (const sub of ['source/Songs', 'Media', 'temp']) mkdirSync(join(dir, sub), { recursive: true });
        const chosen = `/net/${HOST}/share/Sunday`;
        const picture = `${chosen}/Pictures/Placeholder.png`;
        const slides = [{ background: { path: picture, kind: 'image' as const } }];
        writeFileSync(
          join(dir, 'source', 'Songs', 'Placeholder Hymn.pro6'),
          pp6Presentation({ uuid: 'HYMN-1', groups: [{ name: 'Verse 1', uuid: 'G-V', slides }] }),
        );
        served.set(chosen, join(dir, 'source'));
        const db = openDatabase(join(dir, 'drashti.sqlite'));
        const media = new MediaStore(db, {
          dir: join(dir, 'Media'),
          freeBytes: () => 1024 ** 4,
          reserveBytes: 0,
        });
        try {
          await runImport({
            db,
            media,
            runId: randomUUID(),
            paths: [chosen],
            options: {},
            tempDir: join(dir, 'temp'),
            progressEveryMs: 0,
          });
        } finally {
          db.close();
        }
        expect(probed).toContain(picture);
      },
    );

    it('looks at media named inside the folder chosen to import there (lead review NIT-B2)', () => {
      const original = `/net/${HOST}/share/Sunday/Media/Loop.mov`;
      const asked: string[] = [];
      const isFile = (path: string) => {
        asked.push(path);
        return path === original;
      };
      expect(
        resolveMedia(original, {
          nearby: [`/net/${HOST}/share/Sunday/Songs`],
          opened: [`/net/${HOST}/share/Sunday`],
          byName: new Map(),
          isFile,
        }),
      ).toEqual({ path: original, how: 'original', alternatives: 0 });
    });

    it('compares the folders opened there in any case on a Mac, as its disks name them (lead review NIT-B2)', () => {
      const path = `/Network/Servers/${HOST}/Share/Media/Loop.mov`;
      const opened = [`/network/servers/${HOST}/share`];
      expect(mayLookAt(path, opened, 'darwin'), 'a Mac').toBe(true);
      expect(mayLookAt(path, opened, 'linux'), 'Linux: another folder').toBe(false);
    });

    it('looks at /net and /Network on Windows, where they are folders on the current drive (the lead’s call)', () => {
      for (const path of [`/net/${HOST}/share/Loop.mov`, `/Network/Servers/${HOST}/share/Loop.mov`]) {
        expect(mayLookAt(path, [], 'win32'), path).toBe(true);
        expect(mayLookAt(path, [], 'darwin'), path).toBe(false);
        expect(mayLookAt(path, [], 'linux'), path).toBe(false);
      }
      expect(mayLookAt(`//${HOST}/share/Loop.mov`, [], 'win32'), 'a share is still never looked at').toBe(
        false,
      );
    });
  });

  /*
   * The owner's O19 A (3 Dec, 17:10): every folder on a share opened there counts as opened, since its mount is
   * already open. Another share, on that computer or another, is still never looked at.
   */
  describe('every folder on a share opened there counts as opened (the owner’s O19 A)', () => {
    /** Another computer, and another share of the same one: every path naming them is noted, and never served. */
    const OTHER = `${HOST}-other`;

    it('reads the share of an opened folder there, and takes every other folder as only itself', () => {
      expect(shareOf(`/net/${HOST}/share/Sunday/Lists`)).toBe(`/net/${HOST}/share`);
      expect(shareOf(`/NET/${HOST}/Share/Sunday`)).toBe(`/NET/${HOST}/Share`);
      expect(shareOf(`/Network/Servers/${HOST}/share/Sunday`)).toBe(`/Network/Servers/${HOST}/share`);
      expect(shareOf(`/Users/op/../../net/${HOST}/share/Sunday`)).toBe(`/net/${HOST}/share`);
      expect(shareOf(`/net/${HOST}/share`)).toBe(`/net/${HOST}/share`);
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/');
      try {
        for (const folder of [
          `/net/${HOST}`,
          `/Network/Servers/${HOST}`,
          '/Network/Library/Sunday/Lists/Old',
          `net/${HOST}/share/Sunday`,
          `../../net/${HOST}/share/Sunday`,
          '/Users/op/Sunday',
          `//${HOST}/share/Sunday`,
        ])
          expect(shareOf(folder), folder).toBe(folder);
      } finally {
        cwd.mockRestore();
      }
    });

    it('takes an M3U’s entries in another folder on the playlist’s share, never on another share', () => {
      const list = `/net/${HOST}/share/Lists/list.m3u`;
      const refused = [
        `/net/${HOST}/other/seven.wav`,
        `/net/${OTHER}/share/eight.wav`,
        `../../../${OTHER}/share/nine.wav`,
      ];
      const result = parseM3u(
        ['../Music/five.wav', `/net/${HOST}/share/Music/six.wav`, ...refused].join('\n'),
        list,
      );
      expect(result.entries.map((i) => i.path)).toEqual([
        `/net/${HOST}/share/Music/five.wav`,
        `/net/${HOST}/share/Music/six.wav`,
        ...(MOUNTS_HERE
          ? []
          : [
              `/net/${HOST}/other/seven.wav`,
              `/net/${OTHER}/share/eight.wav`,
              `/net/${OTHER}/share/nine.wav`,
            ]),
      ]);
      expect(result.notTaken.map((i) => i.entry)).toEqual(MOUNTS_HERE ? refused : []);
    });

    it.runIf(MOUNTS_HERE)(
      'looks at a presentation’s media in another folder on the share chosen there, never on another share',
      async () => {
        const dir = mkdtempSync(join(tmpdir(), 'drashti-automount-'));
        dirs.push(dir);
        for (const sub of ['source/Songs', 'Media', 'temp']) mkdirSync(join(dir, sub), { recursive: true });
        const chosen = `/net/${HOST}/share/Sunday`;
        const sibling = `/net/${HOST}/share/Pictures/Placeholder.png`;
        const another = [
          `/net/${HOST}/other/Pictures/Placeholder.png`,
          `/net/${OTHER}/share/Pictures/Placeholder.png`,
        ];
        const slides = [sibling, ...another].map((path) => ({
          background: { path, kind: 'image' as const },
        }));
        writeFileSync(
          join(dir, 'source', 'Songs', 'Placeholder Hymn.pro6'),
          pp6Presentation({ uuid: 'HYMN-1', groups: [{ name: 'Verse 1', uuid: 'G-V', slides }] }),
        );
        served.set(chosen, join(dir, 'source'));
        const db = openDatabase(join(dir, 'drashti.sqlite'));
        const media = new MediaStore(db, {
          dir: join(dir, 'Media'),
          freeBytes: () => 1024 ** 4,
          reserveBytes: 0,
        });
        try {
          await runImport({
            db,
            media,
            runId: randomUUID(),
            paths: [chosen],
            options: {},
            tempDir: join(dir, 'temp'),
            progressEveryMs: 0,
          });
        } finally {
          db.close();
        }
        expect(probed).toContain(sibling);
        expect(probed.filter((path) => another.includes(path))).toEqual([]);
      },
    );

    it('imports a presentation a playlist there names in another folder on its share; never one on another share', async () => {
      const share = `/net/${HOST}/share`;
      const elsewhere = mkdtempSync(join(tmpdir(), 'drashti-automount-share-'));
      dirs.push(elsewhere);
      writeFileSync(join(elsewhere, 'Placeholder Hymn.pro6'), hymn());
      served.set(`${share}/Songs/Placeholder Hymn.pro6`, join(elsewhere, 'Placeholder Hymn.pro6'));
      const { report } = await importPlaylistNaming(`${share}/Songs/Placeholder Hymn.pro6`, {
        path: `${share}/Lists/Default.pro6pl`,
      });
      expect(report?.items.map((i) => [i.format, i.outcome, i.name])).toEqual([
        ['pp6', 'imported', 'Placeholder Hymn'],
        ['pp6', 'imported', 'Default'],
      ]);
      for (const document of [
        `/net/${HOST}/other/Placeholder Hymn.pro6`,
        `/net/${OTHER}/share/Placeholder Hymn.pro6`,
      ]) {
        probed.length = 0;
        const { items } = await importPlaylistNaming(document, { path: `${share}/Lists/Default.pro6pl` });
        expect(items, document).toEqual([
          { kind: 'placeholder', label: 'Placeholder Hymn', presentationId: null, mediaId: null },
        ]);
        const looked = probed.some((path) => path.replaceAll('\\', '/').endsWith(document));
        expect(looked, document).toBe(!MOUNTS_HERE);
      }
    });
  });

  /*
   * The owner's O19 A (3 Dec, 17:10), the words, as the lead ruled them at 17:27: a presentation's media or an M3U
   * entry not looked at, in a folder macOS mounts from another computer outside the folders opened, is told so, in the
   * owner's words (the app's casing of Find missing media…), where today's line was. One elsewhere, one looked at and
   * not there, a share's path (\\server\share, //host/share) and a playlist's presentation keep today's line.
   */
  describe('the line for a file not looked at on a share (the owner’s O19 A)', () => {
    const NOT_OPENED = (name: string) =>
      `${name} is in a folder another computer shares, and Drashti didn’t open it. Use Find missing media… on that folder.`;
    const NOT_THERE = (name: string) =>
      `Missing media: ${name} was not at its original path, next to the file or in the imported folders.`;
    const NOT_FOUND = (name: string, file: string) =>
      `“${name}” is in the playlist, but its file was not found (${file}). Import it, then import the playlist again.`;

    /** The missing-media lines of a presentation naming `pictures`, imported from `at` (a folder here, or one served). */
    async function missingLines(pictures: readonly string[], at?: string) {
      const dir = mkdtempSync(join(tmpdir(), 'drashti-automount-'));
      dirs.push(dir);
      for (const sub of ['source/Songs', 'Media', 'temp']) mkdirSync(join(dir, sub), { recursive: true });
      const slides = pictures.map((path) => ({ background: { path, kind: 'image' as const } }));
      writeFileSync(
        join(dir, 'source', 'Songs', 'Placeholder Hymn.pro6'),
        pp6Presentation({ uuid: 'HYMN-1', groups: [{ name: 'Verse 1', uuid: 'G-V', slides }] }),
      );
      if (at !== undefined) served.set(at, join(dir, 'source'));
      const db = openDatabase(join(dir, 'drashti.sqlite'));
      const media = new MediaStore(db, {
        dir: join(dir, 'Media'),
        freeBytes: () => 1024 ** 4,
        reserveBytes: 0,
      });
      try {
        const summary = await runImport({
          db,
          media,
          runId: randomUUID(),
          paths: [at ?? join(dir, 'source')],
          options: {},
          tempDir: join(dir, 'temp'),
          progressEveryMs: 0,
        });
        return (new ImportRepo(db).report(summary.id)?.items ?? [])
          .flatMap((i) => i.issues)
          .filter((i) => i.code === 'missing-media')
          .map((i) => i.message);
      } finally {
        db.close();
      }
    }

    it('tells an M3U’s entry there so; a web address or a share’s path keeps today’s reason', () => {
      // A share's long name written as a relative entry (\??\UNC\…) is found inside the playlist's folder on a Mac,
      // and refused as a share's path: today's reason too (reviewer27 SHOULD-2).
      const result = parseM3u(
        [
          `/net/${HOST}/share/four.wav`,
          'https://placeholder.invalid/five.wav',
          `//${HOST}/share/six.wav`,
          `\\\\${HOST}\\share\\seven.wav`,
          `\\??\\UNC\\${HOST}\\share\\eight.wav`,
        ].join('\n'),
        '/tmp/list.m3u',
      );
      const today = 'Not taken: only local files are imported; web addresses are never fetched.';
      expect(result.notTaken.map((i) => i.reason)).toEqual([
        ...(MOUNTS_HERE ? [NOT_OPENED('four.wav')] : []),
        today,
        today,
        today,
        today,
      ]);
    });

    it.runIf(MOUNTS_HERE)(
      'names an M3U’s entry there by its file’s name as written (reviewer27 NIT-1)',
      () => {
        // The entry is a path, not a web address: its %25 stays as it is, never read as a % a second time.
        const result = parseM3u(`/net/${HOST}/share/Placeholder%2541.wav`, '/tmp/list.m3u');
        expect(result.notTaken.map((i) => i.reason)).toEqual([NOT_OPENED('Placeholder%2541.wav')]);
      },
    );

    it('tells a presentation’s media there so; one on a share’s path or elsewhere keeps today’s line', async () => {
      const lines = await missingLines([
        `/net/${HOST}/share/Loop.png`,
        `file://${HOST}/share/Still.png`,
        join(tmpdir(), `drashti-gone-${HOST}`, 'Gone.png'),
      ]);
      expect(lines).toEqual([
        MOUNTS_HERE ? NOT_OPENED('Loop.png') : NOT_THERE('Loop.png'),
        NOT_THERE('Still.png'),
        NOT_THERE('Gone.png'),
      ]);
    });

    it.runIf(MOUNTS_HERE)(
      'keeps today’s line for media looked at on the share chosen there, and not there',
      async () => {
        expect(
          await missingLines([`/net/${HOST}/share/Pictures/Gone.png`], `/net/${HOST}/share/Sunday`),
        ).toEqual([NOT_THERE('Gone.png')]);
      },
    );

    it('keeps today’s line for a presentation a playlist names there, or on the playlist’s share and not there', async () => {
      const lines = async (document: string, at?: { path: string }) =>
        ((await importPlaylistNaming(document, at)).report?.items ?? [])
          .flatMap((i) => i.issues)
          .filter((i) => i.code === 'missing-presentation')
          .map((i) => i.message);
      expect(await lines(`/net/${HOST}/share/Placeholder Hymn.pro6`)).toEqual([
        NOT_FOUND('Placeholder Hymn', 'Placeholder Hymn.pro6'),
      ]);
      expect(
        await lines(`/net/${HOST}/share/Songs/Gone.pro6`, {
          path: `/net/${HOST}/share/Lists/Default.pro6pl`,
        }),
      ).toEqual([NOT_FOUND('Placeholder Hymn', 'Gone.pro6')]);
    });
  });
});

/*
 * U22(a): a Mac's /home is auto_home's mount point, a folder macOS mounts when it is opened, as /net is. On Linux it
 * is the local home folder, and on Windows a folder on the current drive: neither counts there.
 */
describe('a Mac’s /home, mounted when it is opened (U22, sec27c)', () => {
  it('counts on a Mac in any case, and climbed out to, but never on Linux or Windows', () => {
    for (const path of [`/home/${HOST}/x`, `/HOME/${HOST}/x`, `../home/${HOST}/x`]) {
      expect(isAutomountPath(path, 'darwin'), path).toBe(true);
      expect(isAutomountPath(path, 'linux'), path).toBe(false);
      expect(isAutomountPath(path, 'win32'), path).toBe(false);
    }
  });

  it('is not a folder of another name that starts so, nor one of that name lower down, on a Mac', () => {
    for (const path of ['/homework/x', '/Users/placeholder/home/x'])
      expect(isAutomountPath(path, 'darwin'), path).toBe(false);
  });

  it('is never looked at on a Mac unless it is inside a folder opened there', () => {
    const path = `/home/${HOST}/show/clip.mp4`;
    expect(mayLookAt(path, [], 'darwin'), 'a Mac').toBe(false);
    expect(mayLookAt(path, [`/home/${HOST}/show`], 'darwin'), 'a Mac, opened').toBe(true);
    expect(mayLookAt(path, [], 'linux'), 'Linux').toBe(true);
    expect(mayLookAt(path, [], 'win32'), 'Windows').toBe(true);
  });
});
