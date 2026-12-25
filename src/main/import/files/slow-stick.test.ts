import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type * as Fs from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportRunSummary } from '../../../shared/library/import';
import { type Db, openDatabase } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { importKirtanBundle } from '../kirtans/kirtan-bundle-import';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { runRelink } from '../media/relink';
import { bundleLibrary } from '../testing/kirtan-bundle-fixture';
import { makeTestDocx } from '../testing/make-docx';
import { pp6Presentation } from '../testing/pp6-fixtures';
import { makeZip } from '../testing/zip-writer';

/*
 * A stick that is well, but slow (alpha.31): every file with "slow" in its name is read 64 KB at a time with a wait
 * between. Cancel ends the import at once wherever it reads, blaming nothing and leaving nothing; and the library is
 * never kept from the operator while a file is read.
 */

/** Between two pieces of 64 KB. */
const PIECE_MS = 40;
const slow = (path: unknown): boolean => String(path).includes('slow');
/** Told as a slow file's first piece has been read. */
let begun: () => void = () => undefined;

vi.mock('node:fs', async (original) => {
  const real = await original<typeof Fs>();
  const createReadStream: typeof Fs.createReadStream = (path, options) => {
    const given = typeof options === 'object' ? options : {};
    if (!slow(path)) return real.createReadStream(path, options);
    const signal = given.signal ?? undefined;
    async function* pieces() {
      for await (const piece of real.createReadStream(path, { ...given, highWaterMark: 64 * 1024 })) {
        yield piece as Buffer;
        begun();
        await pause(PIECE_MS, undefined, { signal });
      }
    }
    return Readable.from(pieces()) as Fs.ReadStream;
  };
  return { ...real, createReadStream };
});
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof FsPromises>();
  /** Another disk: nothing on it can be cloned into the media folder. */
  const copyFile: typeof FsPromises.copyFile = (from, to, mode) =>
    slow(from)
      ? Promise.reject(Object.assign(new Error('no clone'), { code: 'EXDEV' }))
      : real.copyFile(from, to, mode);
  return { ...real, copyFile };
});

const dir = mkdtempSync(join(tmpdir(), 'drashti-stick-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const libraries: Db[] = [];
// Closed as its test ends: Windows removes no folder with an open file in it.
afterEach(() => {
  for (const db of libraries.splice(0)) db.close();
});

/** 4 MB: over 2.5 s from the slow stick, for each time it is read. */
const CLIP = Buffer.alloc(4 * 1024 * 1024, 7);
const SONG = '[Verse 1]\nPlaceholder line\n';

let worlds = 0;
function world() {
  const at = join(dir, String(++worlds));
  const [stick, mediaDir, temp] = ['stick', 'Media', 'temp'].map((name) => join(at, name)) as [
    string,
    string,
    string,
  ];
  for (const folder of [stick, mediaDir, temp]) mkdirSync(folder, { recursive: true });
  const file = join(at, 'drashti.sqlite');
  const db = openDatabase(file);
  libraries.push(db);
  const media = new MediaStore(db, { dir: mediaDir, freeBytes: () => 1024 ** 4 });
  const items = (run: ImportRunSummary) =>
    (new ImportRepo(db).report(run.id)?.items ?? []).map((i) => `${i.outcome}: ${i.name ?? ''}`);
  /** What Cancel must do: `run` begins to read a slow file, is cancelled, and ends long before the file would. */
  const cancelled = async (
    run: (signal: AbortSignal, isCancelled: () => boolean) => Promise<ImportRunSummary>,
  ) => {
    const stopper = new AbortController();
    let pressed = 0;
    begun = () => {
      pressed ||= performance.now();
      stopper.abort();
    };
    const summary = await run(stopper.signal, () => stopper.signal.aborted);
    begun = () => undefined;
    expect(pressed, 'the slow file was never read').toBeGreaterThan(0);
    expect(performance.now() - pressed, 'how long Cancel took').toBeLessThan(1000);
    expect(readdirSync(mediaDir), 'left in the media folder').toEqual([]);
    expect(readdirSync(temp), 'left in the temporary folder').toEqual([]);
    return summary;
  };
  const bring = (paths: string[], more: Partial<Parameters<typeof runImport>[0]> = {}) =>
    runImport({
      db,
      media,
      runId: randomUUID(),
      paths,
      options: {},
      tempDir: temp,
      converters: false,
      ...more,
    });
  return {
    file,
    db,
    media,
    stick,
    temp,
    items,
    cancelled,
    bring,
    put(name: string, bytes: string | Buffer): string {
      const path = join(stick, name);
      writeFileSync(path, bytes);
      return path;
    },
    songs: () => (db.prepare('SELECT count(*) AS n FROM presentations').get() as { n: number }).n,
  };
}

describe('Cancel while a slow stick is read', () => {
  it.each([
    ['chosen', false],
    ['in a folder', true],
  ])('a video %s: ended at once, as cancelled and not as failed', async (_, inFolder) => {
    const w = world();
    const paths = [w.put('a.txt', SONG), w.put('slow.mp4', CLIP)];
    const run = await w.cancelled((signal, isCancelled) =>
      w.bring(inFolder ? [w.stick] : paths, { signal, isCancelled }),
    );
    expect(run).toMatchObject({ status: 'cancelled', message: 'Cancelled after 1 of 2 files.' });
    expect(w.items(run)).toEqual(['imported: a']);
  });

  it.each([
    ['chosen', false],
    ['in a folder', true],
  ])('a song %s whose background is being read is not kept without it', async (_, inFolder) => {
    const w = world();
    w.put('slow.mov', CLIP);
    const song = w.put(
      'song.pro6',
      pp6Presentation({
        groups: [{ name: 'Verse', slides: [{ background: { path: 'slow.mov', kind: 'video' } }] }],
      }),
    );
    const run = await w.cancelled((signal, isCancelled) =>
      w.bring([inFolder ? w.stick : song], { signal, isCancelled }),
    );
    expect(run.status).toBe('cancelled');
    expect(w.items(run)).toEqual([]);
    expect(w.songs()).toBe(0);
  });

  it('a Word file', async () => {
    const w = world();
    // Words that do not pack small: more than one piece of it.
    const path = w.put('slow.docx', makeTestDocx(Array.from({ length: 6000 }, () => randomUUID())));
    const run = await w.cancelled((signal, isCancelled) => w.bring([path], { signal, isCancelled }));
    expect(run.status).toBe('cancelled');
    expect(w.items(run)).toEqual([]);
  });

  it('Find missing media', async () => {
    const w = world();
    const id = w.media.addMissing('/gone/slow.mp4', 'video', { kind: 'media', path: '/gone/slow.mp4' });
    w.put('slow.mp4', CLIP);
    const run = await w.cancelled((signal, isCancelled) =>
      runRelink({ db: w.db, media: w.media, runId: randomUUID(), folder: w.stick, signal, isCancelled }),
    );
    expect(run).toMatchObject({ status: 'cancelled', message: 'Cancelled after 0 of 1 missing files.' });
    expect(w.items(run)).toEqual([]);
    expect(w.media.missing([id])).toHaveLength(1);
  });

  it('the media in a file of kirtans', async () => {
    const w = world();
    const from = await bundleLibrary();
    await from.exportBundle();
    const given: (AbortSignal | undefined)[] = [];
    const stage = vi.spyOn(w.media, 'stage').mockImplementation((_path, _height, signal) => {
      given.push(signal);
      return Promise.resolve({ ok: false, issue: { severity: 'error', code: 'x', message: 'x', fix: null } });
    });
    const stopper = new AbortController();
    await expect(
      importKirtanBundle({
        options: {},
        db: w.db,
        media: w.media,
        path: from.output,
        sourcePath: from.output,
        tempDir: w.temp,
        signal: stopper.signal,
        write: () => Promise.resolve(),
      }),
    ).rejects.toThrow();
    expect(stage).toHaveBeenCalled();
    expect(given).toEqual([stopper.signal]);
  });

  it('while its folders are still looked through', async () => {
    const w = world();
    for (let i = 0; i < 40; i++) mkdirSync(join(w.stick, String(i)));
    const last = join(w.stick, '39', 'song.txt');
    writeFileSync(last, SONG);
    const stopper = new AbortController();
    let looked = 0;
    const run = await w.bring([w.stick], {
      skipDir: () => {
        if (++looked > 5) stopper.abort();
        return false;
      },
      signal: stopper.signal,
      isCancelled: () => stopper.signal.aborted,
    });
    expect(run.status).toBe('cancelled');
    expect(looked).toBeLessThan(10);
  });

  it('a bundle, between two of its songs, is not said to be done', async () => {
    const w = world();
    const bundle = w.put(
      'songs.probundle',
      makeZip(['a', 'b', 'c'].map((name) => ({ name: `${name}.txt`, data: SONG, deflate: true }))),
    );
    const stopper = new AbortController();
    // Cancelled as its first song is written.
    w.db.function('press_cancel', () => {
      stopper.abort();
      return null;
    });
    w.db.exec('CREATE TEMP TRIGGER cancelled AFTER INSERT ON presentations BEGIN SELECT press_cancel(); END');
    const run = await w.bring([bundle], {
      signal: stopper.signal,
      isCancelled: () => stopper.signal.aborted,
    });
    expect(run).toMatchObject({ status: 'cancelled', message: 'Cancelled after 0 of 1 files.' });
    expect(w.items(run), 'the song that was read stays').toEqual(['imported: a']);
    expect(readdirSync(w.temp), 'left in the temporary folder').toEqual([]);
  });
});

describe('the library while a slow file is read', () => {
  it('is never kept from the operator: the songs before it are committed, and others can write', async () => {
    const w = world();
    for (const name of ['a.txt', 'b.txt', 'c.txt']) w.put(name, SONG.replace('line', name));
    w.put('slow.mp4', CLIP);
    // Main, as it saves an edit: another connection, asking whether it could write now.
    const main = new Database(w.file);
    main.pragma('busy_timeout = 0');
    let kept = 0;
    let since: number | null = null;
    let songs = 0;
    const look = setInterval(() => {
      try {
        main.exec('BEGIN IMMEDIATE');
        songs = (main.prepare('SELECT count(*) AS n FROM presentations').get() as { n: number }).n;
        main.exec('ROLLBACK');
        since = null;
      } catch {
        since ??= performance.now();
        kept = Math.max(kept, performance.now() - since);
      }
    }, 10);
    let songsAsRead = -1;
    begun = () => {
      songsAsRead = songs;
    };
    try {
      const run = await w.bring([w.stick]);
      expect(run.totals.failed).toBe(0);
      expect(w.items(run)).toHaveLength(4);
    } finally {
      begun = () => undefined;
      clearInterval(look);
      main.close();
    }
    expect(songsAsRead, 'songs the operator had while the clip was read').toBe(3);
    // It reads the clip for over 2.5 s; a group of songs is let go in a third of a second.
    expect(kept, 'the longest the library was kept, ms').toBeLessThan(1500);
  });
});
