import { randomUUID } from 'node:crypto';
import type * as Fs from 'node:fs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../db/database';
import { ImportRepo } from '../db/imports';
import { PlaylistRepo } from '../db/playlists';
import { parseM3u } from '../playlists/m3u';
import { resolveMedia } from './media-resolver';
import { MediaStore } from './media-store';
import { runImport } from './pipeline';
import { pp6Playlist, pp6Presentation } from './testing/pp6-fixtures';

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

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof FsPromises>();
  const noted =
    (fn: (...args: never[]) => unknown) =>
    (...args: unknown[]) => {
      if (String(args[0]).includes(HOST)) {
        probed.push(String(args[0]));
        return Promise.reject(Object.assign(new Error('not looked at here'), { code: 'ENOENT' }));
      }
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  return {
    ...real,
    stat: noted(real.stat),
    lstat: noted(real.lstat),
    realpath: noted(real.realpath),
    open: noted(real.open),
    readFile: noted(real.readFile),
    access: noted(real.access),
  };
});
vi.mock('node:fs', async (original) => {
  const real = await original<typeof Fs>();
  const noted =
    (fn: (...args: never[]) => unknown) =>
    (...args: unknown[]) => {
      if (String(args[0]).includes(HOST)) {
        probed.push(String(args[0]));
        throw Object.assign(new Error('not looked at here'), { code: 'ENOENT' });
      }
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  return {
    ...real,
    statSync: noted(real.statSync),
    lstatSync: noted(real.lstatSync),
    realpathSync: noted(real.realpathSync),
    openSync: noted(real.openSync),
    readFileSync: noted(real.readFileSync),
    existsSync: (path: Fs.PathLike) => {
      if (!String(path).includes(HOST)) return real.existsSync(path);
      probed.push(String(path));
      return false;
    },
  };
});

let dirs: string[] = [];
afterEach(() => {
  probed.length = 0;
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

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
        asked.filter((path) => path.includes(HOST)),
        reference,
      ).toEqual([]);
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
    expect(result.entries.map((i) => i.path)).toEqual(['/tmp/one.wav']);
    expect(result.notTaken.map((i) => i.entry)).toEqual(refused);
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

  /** A ProPresenter 6 playlist naming `document`, imported by itself. */
  async function importPlaylistNaming(document: string) {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-automount-'));
    dirs.push(dir);
    for (const sub of ['source', 'Media', 'temp']) mkdirSync(join(dir, sub));
    const db = openDatabase(join(dir, 'drashti.sqlite'));
    const media = new MediaStore(db, {
      dir: join(dir, 'Media'),
      freeBytes: () => 1024 ** 4,
      reserveBytes: 0,
    });
    const list = join(dir, 'source', 'Default.pro6pl');
    writeFileSync(list, pp6Playlist([{ name: 'Sunday', entries: [{ document, name: 'Placeholder Hymn' }] }]));
    const summary = await runImport({
      db,
      media,
      runId: randomUUID(),
      paths: [list],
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
      expect(probed, document).toEqual([]);
      expect(items, document).toEqual([
        { kind: 'placeholder', label: 'Placeholder Hymn', presentationId: null, mediaId: null },
      ]);
    }
  });
});
