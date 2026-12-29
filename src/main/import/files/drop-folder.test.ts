import { createHash, randomUUID } from 'node:crypto';
import type * as FsPromises from 'node:fs/promises';
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cloudOf, droppedName, type DropFolderView } from '../../../shared/playlists/drop-folder';
import { NO_COUNTS, type ImportItemReport, type ImportOptions } from '../../../shared/library/import';
import { SOUND_EXTENSIONS } from '../../../shared/video-and-sound/media';
import { openDatabase, type Db } from '../../db/base/database';
import { MediaRemoval } from '../../library/media/media-removal';
import { DropFolder } from './drop-folder';
import { mediaKindOf } from './scan';

/*
 * The drop folder (Session 28, decision 21): a temporary folder of made-up files, a stand-in for the import
 * (one media item per content, as Drashti's media is), and a clock the test moves. Each look is asked for by
 * the test; nothing looks again by itself.
 */

/** On Windows, readdir calls every file that OneDrive keeps a link (files/folder-entries.ts). */
const oneDrive = vi.hoisted(() => ({ on: false }));
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof FsPromises>();
  return {
    ...actual,
    readdir: async (path: string, options: { withFileTypes: true }) => {
      const entries = await actual.readdir(path, options);
      if (oneDrive.on)
        for (const entry of entries)
          Object.assign(entry, { isFile: () => false, isSymbolicLink: () => true });
      return entries;
    },
  };
});

let root: string;
let folder: string;
const services: DropFolder[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'drashti-drop-'));
  folder = join(root, 'Drop here');
  await mkdir(folder);
});

afterEach(async () => {
  oneDrive.on = false;
  for (const s of services.splice(0)) s.stop();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const put = (name: string, content: string) => writeFile(join(folder, name), content);

function setup(options: { db?: Db; maxBytes?: number; air?: { on: boolean }; simple?: boolean } = {}) {
  const db = options.db ?? openDatabase(':memory:');
  const settings = new Map<string, unknown>();
  const reports = new Map<string, ImportItemReport[]>();
  const imports: { names: string[]; bytes: number[] }[] = [];
  const importOptions: ImportOptions[] = [];
  const notices: string[] = [];
  const importNotice = vi.fn();
  const views: DropFolderView[] = [];
  const clock = { now: 1_000_000 };
  const busy = new Set<string>();
  /** Files the import's process stops at, everything after them in the same import never read. */
  const stopsAt = new Set<string>();
  /** The operator cancels the next import before it begins. */
  const cancels = { next: false };
  const watching = { failed: null as (() => void) | null, count: 0 };
  const scheduled: { ms: number; run: () => void }[] = [];
  let mediaChanged = 0;
  const importFiles = async (paths: string[], options: ImportOptions) => {
    importOptions.push(options);
    if (cancels.next) {
      cancels.next = false;
      return { ok: false as const, message: 'Placeholder: cancelled.', ended: 'cancelled' as const };
    }
    const items: ImportItemReport[] = [];
    const bytes: number[] = [];
    for (const path of paths) {
      const content = await readFile(path).catch(() => null);
      const name = basename(path);
      if (stopsAt.has(name)) {
        imports.push({ names: paths.map((p) => basename(p)), bytes });
        return { ok: false as const, message: 'Placeholder: the import stopped.', ended: 'stopped' as const };
      }
      const base = { id: randomUUID(), sourcePath: path, counts: NO_COUNTS, message: null, issues: [] };
      bytes.push(content?.length ?? -1);
      if (!content || content.toString() === 'broken') {
        items.push({
          ...base,
          format: 'media',
          outcome: 'failed',
          name,
          target: null,
          message: 'Not a picture.',
        });
        continue;
      }
      const sha = createHash('sha256').update(content).digest('hex').slice(0, 16);
      // As the import stores it: by its type, or (a made-up file saying so) a sound in a video's file.
      const kind = content.toString() === 'only sound' ? 'audio' : (mediaKindOf(path) ?? 'image');
      const had = db.prepare('SELECT 1 FROM media WHERE id = ?').get(sha);
      db.prepare('INSERT OR IGNORE INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)').run(
        sha,
        kind,
        name,
        `${sha}.x`,
      );
      items.push({
        ...base,
        format: 'media',
        outcome: had ? 'skipped' : 'imported',
        name,
        target: { kind: 'media', id: sha },
      });
    }
    imports.push({ names: paths.map((p) => basename(p)), bytes });
    const runId = randomUUID();
    reports.set(runId, items);
    return { ok: true as const, runId };
  };
  const air = options.air ?? { on: false };
  const service = new DropFolder({
    db,
    settings: { get: (k) => settings.get(k), set: (k, v) => settings.set(k, v) },
    dataDir: join(root, 'Drashti data'),
    importFiles,
    report: (runId) => ({ status: 'done', items: reports.get(runId) ?? [] }),
    importNotice,
    onAir: () => air.on,
    simpleMode: () => options.simple ?? false,
    notice: (t) => notices.push(t),
    mediaChanged: () => {
      mediaChanged += 1;
    },
    changed: (v) => views.push(v),
    log: () => undefined,
    now: () => clock.now,
    scanMs: 3_600_000,
    settleMs: 5000,
    watch: (_dir, _changed, failed) => {
      watching.count += 1;
      watching.failed = failed;
      return () => undefined;
    },
    busy: (path) => Promise.resolve(busy.has(basename(path))),
    schedule: (ms, run) => {
      const s = { ms, run };
      scheduled.push(s);
      return () => {
        scheduled.splice(scheduled.indexOf(s), 1);
      };
    },
    ...(options.maxBytes === undefined ? {} : { maxBytes: options.maxBytes }),
  });
  services.push(service);
  /** One look now, and one once what it found has held still. */
  const settle = async () => {
    await service.scan();
    clock.now += 5000;
    await service.scan();
  };
  const dropped = () =>
    (
      db.prepare('SELECT name FROM media WHERE dropped_at IS NOT NULL ORDER BY name').all() as {
        name: string;
      }[]
    ).map((r) => r.name);
  return {
    db,
    service,
    settings,
    imports,
    importOptions,
    notices,
    reports,
    importNotice,
    views,
    clock,
    busy,
    stopsAt,
    cancels,
    air,
    watching,
    scheduled,
    settle,
    dropped,
    mediaChanged: () => mediaChanged,
  };
}

describe('the drop folder', () => {
  it('takes pictures, videos and sounds once each has held still for 5 s; lists the rest; passes over what is being written', async () => {
    await put('Darshan.png', 'picture one');
    await put('Clip.webm', 'video one');
    await put('Talk.mp3', 'a sound');
    await put('Notes.pdf', 'a deck');
    await put('Photo.jpg.crdownload', 'half a download');
    await put('Movie.mp4.part', 'half a copy');
    await put('~$Slides.png', 'an editor’s lock file');
    await put('.hidden.png', 'never');
    await put('desktop.ini', 'placeholder');
    await put('Thumbs.db', 'placeholder');
    if (process.platform !== 'win32') await put('Icon\r', 'placeholder');
    const h = setup();
    expect(await h.service.setFolder(folder)).toMatchObject({ ok: true });
    // Seen once: nothing is taken before it has held still.
    expect(h.imports).toEqual([]);
    expect(h.service.view()).toMatchObject({ state: 'watching', waiting: 3 });
    h.clock.now += 4999;
    await h.service.scan();
    expect(h.imports).toEqual([]);
    h.clock.now += 1;
    await h.service.scan();
    expect(h.imports.map((i) => i.names.sort())).toEqual([['Clip.webm', 'Darshan.png', 'Talk.mp3']]);
    expect(h.dropped()).toEqual(['Clip.webm', 'Darshan.png', 'Talk.mp3']);
    expect(h.importOptions).toEqual([{ automatic: true }]);
    expect(h.service.view().notTaken).toEqual([
      {
        name: 'Notes.pdf',
        reason: 'Only pictures, videos and sounds are taken from the drop folder.',
        tooLarge: false,
      },
    ]);
    // One quiet notice for the batch.
    expect(h.notices).toEqual(['3 files from the drop folder are in Media.']);
    expect(h.mediaChanged()).toBe(1);
  });

  it('takes what is dropped in a folder that OneDrive keeps, as in any other (alpha.31)', async () => {
    await put('Darshan.png', 'picture one');
    await put('Clip.webm', 'video one');
    oneDrive.on = true;
    const h = setup();
    expect(await h.service.setFolder(folder)).toMatchObject({ ok: true });
    await h.settle();
    expect(h.dropped()).toEqual(['Clip.webm', 'Darshan.png']);
  });

  it('passes over a system file whatever its case; a picture named like one is taken, and a plain icon listed (Session 57, IM-8)', async () => {
    await put('DESKTOP.INI', 'placeholder');
    await put('Icon.png', 'a picture named like the Mac’s folder icon');
    await put('icon', 'placeholder with no extension');
    const h = setup();
    expect(await h.service.setFolder(folder)).toMatchObject({ ok: true });
    await h.settle();
    expect(h.imports.map((i) => i.names)).toEqual([['Icon.png']]);
    expect(h.dropped()).toEqual(['Icon.png']);
    expect(h.service.view().notTaken).toEqual([
      {
        name: 'icon',
        reason: 'Only pictures, videos and sounds are taken from the drop folder.',
        tooLarge: false,
      },
    ]);
    expect(h.importNotice).toHaveBeenCalledWith({
      refused: [
        {
          name: 'icon',
          reason:
            'Only pictures, videos and sounds are taken from the drop folder. Use Import… for other supported files.',
        },
      ],
    });
    // Never listed, never named in a notice.
    expect(JSON.stringify(h.importNotice.mock.calls).toLowerCase()).not.toContain('desktop.ini');
  });

  it('lists a folder of a thousand documents in one write, and writes nothing at a look that finds nothing new (alpha.33)', async () => {
    const db = openDatabase(join(root, 'drashti.sqlite'));
    const { service, settings } = setup({ db });
    for (let i = 0; i < 1000; i++) await put(`Placeholder ${String(i)}.doc`, 'text');
    settings.set('dropFolder', { folder, on: true });
    const written = async () => (await stat(join(root, 'drashti.sqlite-wal'))).size;
    db.pragma('wal_checkpoint(TRUNCATE)');
    await service.scan();
    expect(service.view().notTaken).toHaveLength(1000);
    // Each in a write of its own came to over 4 MB, with Next waiting behind them all.
    expect(await written()).toBeLessThan(1024 ** 2);
    // An import may hold the library: a look with nothing to write never waits for it.
    const writes = vi.spyOn(db, 'transaction');
    await service.scan();
    expect(writes).not.toHaveBeenCalled();
    await rm(join(folder, 'Placeholder 7.doc'));
    await service.scan();
    expect(service.view().notTaken).toHaveLength(999);
    db.close();
  });

  it('takes the videos and sounds Session 50 adds (MKV, MXF, TS, VOB, FLV…; MKA, AC-3…) as it takes any', async () => {
    for (const name of ['Arti.mkv', 'Katha.mxf', 'Sabha.ts', 'Old DVD.vob', 'Clip.flv', 'Phone.3gp'])
      await put(name, `placeholder ${name}`);
    await put('Dhun.mka', 'a sound');
    await put('Bhajan.ac3', 'another sound');
    const h = setup();
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports.map((i) => i.names.sort())).toEqual([
      ['Arti.mkv', 'Bhajan.ac3', 'Clip.flv', 'Dhun.mka', 'Katha.mxf', 'Old DVD.vob', 'Phone.3gp', 'Sabha.ts'],
    ]);
    expect(h.service.view().notTaken).toEqual([]);
  });

  it('takes every picture Drashti takes (Session 55, Part 5), and says why it does not take a JPEG XL, an SVG or a raw picture', async () => {
    for (const name of ['Download.jfif', 'Moving.apng', 'Logo.ico', 'Flyer.psd', 'Banner.tga', 'Scan.jp2'])
      await put(name, `placeholder ${name}`);
    for (const name of ['New phone.jxl', 'Drawing.svg', 'Camera.CR2']) await put(name, `placeholder ${name}`);
    const h = setup();
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports.map((i) => i.names.sort())).toEqual([
      ['Banner.tga', 'Download.jfif', 'Flyer.psd', 'Logo.ico', 'Moving.apng', 'Scan.jp2'],
    ]);
    const notTaken = () =>
      Object.fromEntries(h.service.view().notTaken.map((n) => [n.name, n.reason] as const));
    const said = {
      'Camera.CR2': 'Drashti does not read a camera’s raw pictures (.cr2): save it as a JPEG, then add that.',
      'Drawing.svg': 'Drashti does not read SVG drawings: save it as a PNG, then add that.',
      'New phone.jxl':
        'Drashti does not read JPEG XL pictures (.jxl): save it as a JPEG or a PNG, then add that.',
    };
    expect(notTaken()).toEqual(said);
    // Looked at again, each still says why.
    h.clock.now += 60_000;
    await h.service.scan();
    expect(notTaken()).toEqual(said);
  });

  it.each([false, true])('shows each drop-folder refusal once (Simple Mode %s)', async (simple) => {
    await put('Placeholder drawing.svg', '<svg/>');
    await put('Placeholder broken.png', 'broken');
    const h = setup({ simple });
    await h.service.setFolder(folder);
    await h.settle();
    await h.settle();
    expect(h.importNotice).toHaveBeenCalledTimes(2);
    expect(h.importNotice).toHaveBeenNthCalledWith(1, {
      refused: [
        {
          name: 'Placeholder drawing.svg',
          reason: 'Drashti does not read SVG drawings: save it as a PNG, then add that.',
        },
      ],
    });
    const [runId] = h.reports.keys();
    expect(runId).toBeDefined();
    expect(h.importNotice).toHaveBeenNthCalledWith(2, { runId });
    expect(h.notices).toEqual([]);
  });

  it('takes every sound Drashti takes (Session 51), into Media with the drop folder’s mark; the notice says sounds', async () => {
    const names = SOUND_EXTENSIONS.map((ext) => `Placeholder ${ext}.${ext}`);
    for (const name of names) await put(name, `placeholder ${name}`);
    const h = setup();
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports.map((i) => i.names.sort())).toEqual([[...names].sort()]);
    expect(h.dropped()).toEqual([...names].sort());
    expect(h.service.view().notTaken).toEqual([]);
    expect(h.notices).toEqual([`${String(names.length)} sounds from the drop folder are in Media.`]);
    // One more, on its own: one sound.
    await put('Placeholder bell.wav', 'placeholder bell');
    await h.settle();
    expect(h.notices.at(-1)).toBe('1 sound from the drop folder is in Media.');
  });

  it('judges again what alpha.10 listed as not taken for its type (Session 51 review): a sound and an FLV are taken', async () => {
    const OLD = 'Only pictures and videos are taken from the drop folder.';
    await put('Talk.mp3', 'a sound');
    await put('Arti.flv', 'a video');
    await put('Notes.pdf', 'a deck');
    await put('Big.mp4', 'a much larger video');
    const db = openDatabase(':memory:');
    const listed = db.prepare(
      `INSERT INTO drop_files (folder, name, size, mtime_ms, state, media_id, reason, seen_at)
       VALUES (?, ?, ?, ?, 'not-taken', NULL, ?, '2026-10-20T10:00:00.000Z')`,
    );
    for (const [name, reason] of [
      ['Talk.mp3', OLD],
      ['Arti.flv', OLD],
      ['Notes.pdf', OLD],
      ['Big.mp4', 'Larger than 12 B: it can be imported anyway.'],
    ] as const) {
      const s = await stat(join(folder, name));
      listed.run(folder, name, s.size, Math.round(s.mtimeMs), reason);
    }
    const h = setup({ db, maxBytes: 12 });
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports.map((i) => i.names.sort())).toEqual([['Arti.flv', 'Talk.mp3']]);
    expect(h.dropped()).toEqual(['Arti.flv', 'Talk.mp3']);
    // Still not taken: the deck, in today's words, and the file over the limit, as it was.
    expect(h.service.view().notTaken).toEqual([
      { name: 'Big.mp4', reason: 'Larger than 12 B: it can be imported anyway.', tooLarge: true },
      {
        name: 'Notes.pdf',
        reason: 'Only pictures, videos and sounds are taken from the drop folder.',
        tooLarge: false,
      },
    ]);
  });

  it('shows the failed run once and names a successful batch by what was stored', async () => {
    await put('broken.png', 'broken');
    const h = setup();
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.notices).toEqual([]);
    const [runId] = h.reports.keys();
    expect(runId).toBeDefined();
    expect(h.importNotice).toHaveBeenCalledWith({ runId });
    // A video's file holding only sound, stored as a sound: one sound.
    await put('Recording.mp4', 'only sound');
    await h.settle();
    expect(h.notices.at(-1)).toBe('1 sound from the drop folder is in Media.');
  });

  it('a file still being written is taken only once whole', async () => {
    const h = setup();
    await h.service.setFolder(folder);
    await put('Big.mp4', 'first part ');
    await h.service.scan();
    for (let i = 0; i < 3; i++) {
      h.clock.now += 2000;
      await appendFile(join(folder, 'Big.mp4'), `part ${String(i)} `);
      await h.service.scan();
    }
    expect(h.imports).toEqual([]);
    h.clock.now += 5000;
    await h.service.scan();
    const whole = (await stat(join(folder, 'Big.mp4'))).size;
    expect(h.imports).toEqual([{ names: ['Big.mp4'], bytes: [whole] }]);
  });

  it('a video whose copy stalled (its own boxes say it is longer than its bytes) waits however long, then is taken once whole (Q60-31)', async () => {
    const box = (type: string, bytes: number) => {
      const b = Buffer.alloc(8 + bytes, 1);
      b.writeUInt32BE(8 + bytes, 0);
      b.write(type, 4, 'latin1');
      return b;
    };
    const ftyp = Buffer.concat([Buffer.alloc(8), Buffer.from('isom\0\0\x02\0isomavc1', 'latin1')]);
    ftyp.writeUInt32BE(ftyp.length, 0);
    ftyp.write('ftyp', 4, 'latin1');
    const exported = Buffer.concat([ftyp, box('free', 0), box('mdat', 6000), box('moov', 400)]);
    const h = setup();
    await h.service.setFolder(folder);
    await writeFile(join(folder, 'Stalled.mp4'), exported.subarray(0, 3000));
    await h.settle();
    h.clock.now += 60_000;
    await h.service.scan();
    expect(h.imports).toEqual([]);
    await writeFile(join(folder, 'Stalled.mp4'), exported);
    await h.settle();
    expect(h.imports).toEqual([{ names: ['Stalled.mp4'], bytes: [exported.length] }]);
  });

  it('a video that stays not whole, unchanged for 2 minutes (its copy stopped, or it is damaged): listed as not taken and said once, never taken by itself; whole later, it is taken (Q60-31)', async () => {
    const box = (type: string, bytes: number) => {
      const b = Buffer.alloc(8 + bytes, 1);
      b.writeUInt32BE(8 + bytes, 0);
      b.write(type, 4, 'latin1');
      return b;
    };
    const ftyp = Buffer.concat([Buffer.alloc(8), Buffer.from('isom\0\0\x02\0isomavc1', 'latin1')]);
    ftyp.writeUInt32BE(ftyp.length, 0);
    ftyp.write('ftyp', 4, 'latin1');
    const exported = Buffer.concat([ftyp, box('free', 0), box('mdat', 6000), box('moov', 400)]);
    const h = setup();
    await h.service.setFolder(folder);
    await writeFile(join(folder, 'Stopped.mp4'), exported.subarray(0, 3000));
    await h.settle();
    expect(h.service.view().notTaken).toEqual([]);
    h.clock.now += 2 * 60_000;
    await h.service.scan();
    expect(h.imports).toEqual([]);
    expect(h.service.view().notTaken).toEqual([
      {
        name: 'Stopped.mp4',
        reason:
          'Not whole, and unchanged for 2 minutes: its copy may have stopped, or it is damaged. It is taken once whole.',
        tooLarge: false,
      },
    ]);
    expect(h.importNotice).toHaveBeenCalledTimes(1);
    expect(h.importNotice).toHaveBeenLastCalledWith({
      refused: [
        {
          name: 'Stopped.mp4',
          reason:
            'Not whole, and unchanged for 2 minutes: its copy may have stopped, or it is damaged. Use Import… to bring it in as it is.',
        },
      ],
    });
    // Looked at again, unchanged: said once, and not waited on (nothing scheduled for it).
    h.clock.now += 60_000;
    await h.service.scan();
    expect(h.importNotice).toHaveBeenCalledTimes(1);
    expect(h.service.view().waiting).toBe(0);
    // Its copy carries on: whole now, it is taken.
    await writeFile(join(folder, 'Stopped.mp4'), exported);
    await h.settle();
    expect(h.imports).toEqual([{ names: ['Stopped.mp4'], bytes: [exported.length] }]);
    expect(h.service.view().notTaken).toEqual([]);
  });

  it('a file the import’s process stops at each time holds up none of the others: left alone after three, said once, and tried again once it changes or Drashti starts again (alpha.31)', async () => {
    const h = setup();
    h.stopsAt.add('B.png');
    await h.service.setFolder(folder);
    for (const name of ['A.png', 'B.png', 'C.png']) await put(name, `placeholder ${name}`);
    for (let i = 0; i < 4; i++) await h.settle();
    expect(h.dropped()).toEqual(['A.png', 'C.png']);
    expect(h.imports.map((i) => i.names)).toEqual([
      ['A.png', 'B.png', 'C.png'],
      ['A.png', 'B.png'],
      ['A.png'],
      ['B.png'],
      ['C.png'],
    ]);
    const reason =
      'Drashti could not read it: the import stopped at it each time. It is left where it is; a new copy of it may work.';
    const said = h.importNotice.mock.calls.filter(([notice]) => 'refused' in (notice as object));
    expect(said).toEqual([[{ refused: [{ name: 'B.png', reason }] }]]);
    expect(h.service.view()).toMatchObject({ waiting: 0, notTaken: [{ name: 'B.png', reason }] });
    expect(await readFile(join(folder, 'B.png'), 'utf8'), 'the file as it lay').toBe('placeholder B.png');
    // Others still come in; and Drashti started again tries it afresh, by itself now: three times.
    await put('D.png', 'placeholder D');
    await h.settle();
    expect(h.dropped()).toEqual(['A.png', 'C.png', 'D.png']);
    const again = setup({ db: h.db });
    again.stopsAt.add('B.png');
    await again.service.setFolder(folder);
    for (let i = 0; i < 6; i++) await again.settle();
    expect(again.imports.map((i) => i.names)).toEqual([['B.png'], ['B.png'], ['B.png']]);
    // Changed, here too.
    h.stopsAt.clear();
    await put('B.png', 'placeholder B, a new copy');
    await h.settle();
    expect(h.dropped()).toEqual(['A.png', 'B.png', 'C.png', 'D.png']);
    expect(h.service.view().notTaken).toEqual([]);
  });

  it('nothing but files the import stops at: each has its turn, then ever more seldom; a good one that joins them comes in soon (alpha.32)', async () => {
    const h = setup();
    const bad = ['A.png', 'B.png', 'C.png', 'D.png', 'E.png', 'F.png'];
    for (const name of bad) h.stopsAt.add(name);
    await h.service.setFolder(folder);
    for (const name of bad) await put(name, `placeholder ${name}`);
    for (let i = 0; i < 3; i++) await h.settle();
    const before = h.imports.length;
    for (let i = 0; i < 20; i++) await h.settle();
    const tries = h.imports.slice(before).flatMap((i) => i.names);
    expect([...new Set(tries)].sort(), 'each has its turn').toEqual(bad);
    for (let i = 0; i < 100; i++) await h.settle();
    expect(h.imports.length - before, 'of 120 looks').toBeLessThan(20);
    await put('Z.png', 'placeholder Z');
    for (let i = 0; i < 3; i++) await h.settle();
    expect(h.dropped()).toEqual(['Z.png']);
  });

  it('a Cancel holds: what it never came to does not begin again by itself, and says why; a changed file does (alpha.31)', async () => {
    const h = setup();
    await h.service.setFolder(folder);
    for (const name of ['A.png', 'B.png']) await put(name, `placeholder ${name}`);
    h.cancels.next = true;
    for (let i = 0; i < 3; i++) await h.settle();
    expect(h.imports).toEqual([]);
    const reason = 'Its import was cancelled. Use Import… to bring it in.';
    const notTaken = ['A.png', 'B.png'].map((name) => ({ name, reason, tooLarge: false }));
    expect(h.service.view()).toMatchObject({ waiting: 0, notTaken });
    await put('B.png', 'placeholder B, a new copy');
    await h.settle();
    expect(h.dropped()).toEqual(['B.png']);
  });

  it('a Cancel holds for what alpha.10 listed as not taken for its type, too: it is not tried again at the next look (alpha.32)', async () => {
    await put('Talk.mp3', 'a sound');
    const db = openDatabase(':memory:');
    const { size, mtimeMs } = await stat(join(folder, 'Talk.mp3'));
    db.prepare(
      `INSERT INTO drop_files (folder, name, size, mtime_ms, state, media_id, reason, seen_at)
       VALUES (?, 'Talk.mp3', ?, ?, 'not-taken', NULL, 'Only pictures and videos are taken from the drop folder.', '2026-10-20T10:00:00.000Z')`,
    ).run(folder, size, Math.round(mtimeMs));
    const h = setup({ db });
    h.cancels.next = true;
    await h.service.setFolder(folder);
    for (let i = 0; i < 3; i++) await h.settle();
    expect(h.imports).toEqual([]);
  });

  it('a Cancel after a file stopped the import for the third time: that one is listed once, as what it is (alpha.31)', async () => {
    const h = setup();
    h.stopsAt.add('B.png');
    await h.service.setFolder(folder);
    for (const name of ['A.png', 'B.png', 'C.png']) await put(name, `placeholder ${name}`);
    // All three, then A and B, A, B: the Cancel comes as C's turn does.
    Object.defineProperty(h.cancels, 'next', { get: () => h.imports.length === 4, set: () => undefined });
    for (let i = 0; i < 3; i++) await h.settle();
    expect(h.dropped()).toEqual(['A.png']);
    const said = h.service.view().notTaken.map(({ name, reason }) => `${name}: ${reason.slice(0, 25)}`);
    expect(said.toSorted()).toEqual(['B.png: Drashti could not read it', 'C.png: Its import was cancelled.']);
  });

  it('a file another program still has open waits (Windows’ check), then is taken', async () => {
    const h = setup();
    await put('Held.png', 'picture');
    h.busy.add('Held.png');
    await h.service.setFolder(folder);
    await h.settle();
    h.clock.now += 20_000;
    await h.service.scan();
    expect(h.imports).toEqual([]);
    h.busy.delete('Held.png');
    await h.settle();
    expect(h.imports).toHaveLength(1);
  });

  it('waits while the stream is on air or recording, then takes what held still', async () => {
    const air = { on: true };
    const h = setup({ air });
    await put('Darshan.png', 'picture one');
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports).toEqual([]);
    expect(h.service.view()).toMatchObject({ state: 'waiting', waiting: 1 });
    air.on = false;
    await h.service.scan();
    expect(h.imports).toHaveLength(1);
    expect(h.service.view()).toMatchObject({ state: 'watching', waiting: 0 });
  });

  it('over the size limit: listed, and imported anyway when asked (not on air)', async () => {
    const air = { on: false };
    const h = setup({ maxBytes: 10, air });
    await put('Huge.mp4', 'more than ten bytes');
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports).toEqual([]);
    expect(h.service.view().notTaken).toEqual([
      { name: 'Huge.mp4', reason: 'Larger than 10 bytes: it can be imported anyway.', tooLarge: true },
    ]);
    air.on = true;
    expect(await h.service.importAnyway('Huge.mp4')).toMatchObject({ ok: false });
    air.on = false;
    expect(await h.service.importAnyway('Huge.mp4')).toMatchObject({ ok: true, view: { notTaken: [] } });
    expect(h.dropped()).toEqual(['Huge.mp4']);
    expect(h.importOptions).toEqual([{}]);
  });

  it('takes a file once (after a restart too), again only when it changes; a file gone leaves its media', async () => {
    const db = openDatabase(':memory:');
    const first = setup({ db });
    await put('Darshan.png', 'picture one');
    await first.service.setFolder(folder);
    await first.settle();
    expect(first.imports).toHaveLength(1);
    first.service.stop();
    // Drashti again: nothing new.
    const again = setup({ db });
    again.settings.set('dropFolder', { folder, on: true });
    await again.settle();
    expect(again.imports).toEqual([]);
    // Changed: taken again, as a new picture.
    await put('Darshan.png', 'picture one, edited');
    await again.settle();
    expect(again.imports).toHaveLength(1);
    // Gone: its media stays.
    await rm(join(folder, 'Darshan.png'));
    await again.settle();
    expect(again.dropped()).toEqual(['Darshan.png', 'Darshan.png']);
  });

  it('never takes again by itself a file whose media the operator deleted, however it changes, here or after a restart; a new file still comes in (alpha.15)', async () => {
    const db = openDatabase(':memory:');
    const first = setup({ db });
    await put('Darshan.png', 'picture one');
    await first.service.setFolder(folder);
    await first.settle();
    expect(first.imports).toHaveLength(1);
    const { id } = db.prepare("SELECT id FROM media WHERE name = 'Darshan.png'").get() as { id: string };
    const media = new MediaRemoval(db, { onScreens: () => new Set() });
    expect(media.remove([id])).toEqual([id]);
    // Fetched again by a cloud folder: a new time, and new bytes too.
    await put('Darshan.png', 'picture one, fetched again');
    await first.settle();
    expect(first.imports).toHaveLength(1);
    first.service.stop();
    // Drashti again, the file changed once more while it was closed: still not taken; a new file is.
    await put('Darshan.png', 'picture one, fetched once more');
    await put('Cover.png', 'picture two');
    const again = setup({ db });
    again.settings.set('dropFolder', { folder, on: true });
    await again.settle();
    expect(again.imports.map((i) => i.names)).toEqual([['Cover.png']]);
    expect(again.service.view()).toMatchObject({ waiting: 0, notTaken: [] });
    // Brought back (Undo): what changes next is taken again, as before.
    expect(media.restore([id])).toEqual([id]);
    await put('Darshan.png', 'picture one, edited');
    await again.settle();
    expect(again.imports.map((i) => i.names)).toEqual([['Cover.png'], ['Darshan.png']]);
  });

  it('never writes to the folder', async () => {
    await put('Darshan.png', 'picture one');
    await put('Talk.mp3', 'a sound');
    await put('broken.png', 'broken');
    const before = await Promise.all(
      (await readdir(folder))
        .sort()
        .map(async (n) => [
          n,
          (await stat(join(folder, n))).mtimeMs,
          await readFile(join(folder, n), 'utf8'),
        ]),
    );
    const h = setup();
    await h.service.setFolder(folder);
    await h.settle();
    const after = await Promise.all(
      (await readdir(folder))
        .sort()
        .map(async (n) => [
          n,
          (await stat(join(folder, n))).mtimeMs,
          await readFile(join(folder, n), 'utf8'),
        ]),
    );
    expect(after).toEqual(before);
    // The one that would not import is listed, with why.
    expect(h.service.view().notTaken.map((n) => n.name)).toEqual(['broken.png']);
  });

  it('in Simple Mode it carries on, with no notice', async () => {
    const h = setup({ simple: true });
    await put('Darshan.png', 'picture one');
    await h.service.setFolder(folder);
    await h.settle();
    expect(h.imports).toHaveLength(1);
    expect(h.notices).toEqual([]);
  });

  it('the watching stopping: looks again at once, and watches again', async () => {
    const h = setup();
    await h.service.setFolder(folder);
    expect(h.watching.count).toBe(1);
    await put('Darshan.png', 'picture one');
    h.watching.failed?.();
    // Looked at once: the file is seen.
    await new Promise((r) => setTimeout(r, 0));
    await h.service.scan();
    expect(h.service.view().waiting).toBe(1);
    const rewatch = h.scheduled.find((s) => s.ms === 5000 && h.watching.count === 1);
    rewatch?.run();
    expect(h.watching.count).toBe(2);
  });

  it('never Drashti’s own folder; a folder kept by a cloud service is said', async () => {
    const h = setup();
    await mkdir(join(root, 'Drashti data', 'Media'), { recursive: true });
    expect(await h.service.setFolder(join(root, 'Drashti data', 'Media'))).toMatchObject({ ok: false });
    expect(await h.service.setFolder(join(root, 'nowhere'))).toMatchObject({ ok: false });
    expect(cloudOf('C:\\Users\\Mandir\\OneDrive\\Drop')).toBe('OneDrive');
    expect(cloudOf('/Users/mandir/Library/Mobile Documents/com~apple~CloudDocs/Drop')).toBe('iCloud Drive');
    expect(cloudOf('/Users/mandir/Dropbox/Drop')).toBe('Dropbox');
    expect(cloudOf('/Users/mandir/Library/CloudStorage/GoogleDrive-x/My Drive/Drop')).toBe('Google Drive');
    expect(cloudOf('/Users/mandir/Pictures/Drop')).toBeNull();
  });

  it('passes over names left while writing', () => {
    // The folders' system files go by their whole name, in any case (Session 57, IM-8): a file merely named like one
    // (a picture, or a plain "icon" with no extension, which the folder lists as any such file) is looked at as ever.
    expect(['a.png', 'b.mp4', 'Icon.png', 'icon'].every(droppedName)).toBe(true);
    expect(['desktop.ini', 'DESKTOP.INI', 'Thumbs.db', 'THUMBS.DB', 'Icon\r'].filter(droppedName)).toEqual(
      [],
    );
    expect(
      ['.a.png', '~$b.png', 'c.part', 'd.crdownload', 'e.download', 'f.tmp', 'g.mp4.partial'].some(
        droppedName,
      ),
    ).toBe(false);
  });
});
