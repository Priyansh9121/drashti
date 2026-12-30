import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ComingNote, ImportOptions } from '../../../shared/library/import';
import { openDatabase, type Db } from '../../db/base/database';
import { ImportRepo } from '../../db/media/imports';
import { ComingRepo } from '../../db/media/coming';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { MediaRemoval } from '../../library/media/media-removal';
import { resolveMediaRepoint } from '../../library/media/media-repoints';
import { handleMediaRequest } from '../../media/media-protocol';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { ComingFiles } from './coming-media';

/*
 * Files that have their rows and play from where they lie before their import is over (alpha.33): what goes wrong
 * meanwhile. Placeholder bytes only.
 */
let dir: string;
let db: Db;
let up: Set<string>;
let free: number;
let asked: { paths: string[]; options: ImportOptions }[];
let gone: string[];
let back: string[];
let notes: ComingNote[];
let coming: ComingFiles;
let cleared: Promise<void>;
/** Files an import that has not begun was asked for with. */
let waits: Set<string>;
/** While set, a write waits for it (an import that writes). */
let turn: Promise<void> | null;

const make = () =>
  new ComingFiles({
    db,
    mediaDir: join(dir, 'Media'),
    write: async (write) => {
      await turn;
      db.transaction(write).immediate();
    },
    importFiles: (paths, options) => void asked.push({ paths, options }),
    freeBytes: () => free,
    waits: (path) => waits.has(path),
    up: (id) => up.has(id),
    changed: () => undefined,
    said: (all) => void (notes = all),
    goneWhileUp: (id) => void gone.push(id),
    readyAgain: (id) => void back.push(id),
    log: () => undefined,
    cleared,
  });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-coming-'));
  mkdirSync(join(dir, 'Media'));
  mkdirSync(join(dir, 'Stick'));
  db = openDatabase(':memory:');
  [up, free, asked, gone, back, notes] = [new Set(), 1024 ** 4, [], [], [], []];
  cleared = Promise.resolve();
  waits = new Set();
  turn = null;
  coming = make();
});
afterEach(() => {
  coming.stop();
  db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const picture = (name: string, words = name, at = 'Stick') => {
  const path = join(dir, at, name);
  writeFileSync(path, Buffer.concat([PNG, Buffer.from(words)]));
  return path;
};
const bring = async (
  paths: string[],
  more: { freeBytes?: number; isCancelled?: () => boolean; askedAt?: string } = {},
) => {
  const runId = randomUUID();
  const media = new MediaStore(db, { dir: join(dir, 'Media'), freeBytes: () => more.freeBytes ?? 1024 ** 4 });
  const run = await runImport({
    db,
    media,
    runId,
    paths,
    options: {},
    coming: await coming.forRun(runId, paths),
    ...(more.isCancelled ? { isCancelled: more.isCancelled } : {}),
    ...(more.askedAt === undefined ? {} : { askedAt: more.askedAt }),
  });
  await coming.settle(runId, new ImportRepo(db).report(runId)?.items ?? [], run.status === 'cancelled');
  return run;
};
const media = () => new MediaRepo(db);
const read = async (id: string) => {
  const answer = await handleMediaRequest(new Request(`drashti-media://media/${id}`), {
    mediaDir: join(dir, 'Media'),
    lookup: (at) => media().file(at) ?? media().file(resolveMediaRepoint(db, at)),
    coming,
  });
  return {
    status: answer.status,
    words: Buffer.from(await answer.arrayBuffer())
      .subarray(PNG.length)
      .toString(),
  };
};
const one = async (path: string) => {
  const [row] = await coming.take([path]);
  if (!row) throw new Error('no row');
  return row;
};
const left = () =>
  readdirSync(join(dir, 'Media'), { recursive: true, withFileTypes: true }).filter((e) => e.isFile());

describe('a file given to Drashti', () => {
  it('has its row and plays before anything is copied, and keeps both as its own copy comes in', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    expect(media().list()).toMatchObject([{ id: row.id, name: 'Placeholder.png', missing: false }]);
    expect(left()).toHaveLength(0);
    expect(await read(row.id)).toEqual({ status: 200, words: 'Placeholder.png' });
    const run = await bring([path]);
    expect(run.totals).toMatchObject({ imported: 1, failed: 0 });
    rmSync(path);
    expect(await read(row.id)).toEqual({ status: 200, words: 'Placeholder.png' });
    expect(media().list()).toHaveLength(1);
    expect(media().file(row.id)?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(notes).toEqual([]);
  });

  it('that is in the library already, by its bytes, goes over to that one, up or not', async () => {
    const first = picture('Placeholder one.png', 'the same');
    const kept = await one(first);
    await bring([first]);
    const twin = picture('Placeholder two.png', 'the same');
    const row = await one(twin);
    expect(row.id).not.toBe(kept.id);
    const playlists = new PlaylistRepo(db);
    const list = playlists.create('Placeholder', null, false) ?? '';
    playlists.addItems(list, null, [{ kind: 'media', mediaId: row.id }]);
    up.add(row.id);
    const run = await bring([twin]);
    expect(run.totals).toMatchObject({ skipped: 1, failed: 0 });
    expect(media().list()).toHaveLength(1);
    expect(playlists.itemsOf(list)).toMatchObject([{ kind: 'media', mediaId: kept.id }]);
    // What is up asks by the row it went up with.
    expect(await read(row.id)).toEqual({ status: 200, words: 'the same' });
  });

  it('given again unchanged has the row it has', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    expect((await one(path)).id).toBe(row.id);
    await bring([path]);
    expect(await one(path)).toMatchObject({ id: row.id, in: true });
    expect(media().list()).toHaveLength(1);
  });

  it('deleted from Media while it comes in stays deleted; given again, it is there', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    db.prepare("UPDATE media SET deleted_at = '2026-12-30' WHERE id = ?").run(row.id);
    await bring([path]);
    expect(media().list()).toEqual([]);
    const twin = picture('Placeholder two.png');
    const second = await one(twin);
    db.prepare("UPDATE media SET deleted_at = '2026-12-30' WHERE id = ?").run(second.id);
    const again = await one(twin);
    expect(again.id).not.toBe(second.id);
    expect(media().list()).toMatchObject([{ id: again.id }]);
  });

  it('saved again and given again while its import goes on is the new file, and the first stays the first', async () => {
    const path = picture('Placeholder.png', 'as it was');
    const first = await one(path);
    const runId = randomUUID();
    const files = await coming.forRun(runId, [path]);
    await runImport({
      db,
      media: new MediaStore(db, { dir: join(dir, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId,
      paths: [path],
      options: {},
      coming: files,
    });
    // That import has a long deck still to go: it has not said that it is over.
    writeFileSync(path, Buffer.concat([PNG, Buffer.from('as it is now')]));
    const second = await one(path);
    expect(second.id).not.toBe(first.id);
    await bring([path]);
    expect(await read(second.id)).toEqual({ status: 200, words: 'as it is now' });
    expect(await read(first.id)).toEqual({ status: 200, words: 'as it was' });
  });

  it('saved again after a clone of it was made is the new file too', async () => {
    const path = picture('Placeholder.png', 'as it was');
    const first = await one(path);
    // As a Mac makes one of a large file.
    const held = join(dir, 'Media', '.coming', `${first.id}.png`);
    mkdirSync(join(dir, 'Media', '.coming'));
    writeFileSync(held, readFileSync(path));
    const { mtimeMs } = statSync(path);
    coming.stop();
    coming = make();
    await coming.start();
    writeFileSync(path, Buffer.concat([PNG, Buffer.from('as it is now')]));
    utimesSync(path, new Date(), new Date(mtimeMs + 5000));
    const second = await one(path);
    expect(second.id).not.toBe(first.id);
    await bring([path]);
    expect(await read(second.id)).toEqual({ status: 200, words: 'as it is now' });
    expect(await read(first.id)).toEqual({ status: 200, words: 'as it was' });
    await bring([held]);
    expect(await read(first.id)).toEqual({ status: 200, words: 'as it was' });
    expect(media().list()).toHaveLength(2);
  });

  it('another of the same name, size and an older date is not taken for the one before it', async () => {
    const path = picture('Placeholder.png', 'one');
    const first = await one(path);
    await bring([path]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    writeFileSync(path, Buffer.concat([PNG, Buffer.from('two')]));
    utimesSync(path, new Date(2020, 1, 1), new Date(2020, 1, 1));
    const second = await one(path);
    expect(second.id).not.toBe(first.id);
    expect(await read(second.id)).toEqual({ status: 200, words: 'two' });
  });

  /** A clone of it, as a Mac makes one of a large file. */
  const cloned = async (path: string) => {
    const row = await one(path);
    const held = join(dir, 'Media', '.coming', `${row.id}.png`);
    mkdirSync(join(dir, 'Media', '.coming'), { recursive: true });
    writeFileSync(held, readFileSync(path));
    coming.stop();
    coming = make();
    await coming.start();
    await expect.poll(() => asked.length).toBe(1);
    asked = [];
    return { row, held };
  };

  it('saved and given again before its import began has the first brought in from its clone by itself', async () => {
    const path = picture('Placeholder.png', 'as it was');
    const { held } = await cloned(path);
    writeFileSync(path, Buffer.concat([PNG, Buffer.from('as it is now')]));
    await one(path);
    await expect.poll(() => asked.map((a) => a.paths)).toEqual([[held]]);
  });

  it('whose import from its clone is cancelled before it began goes', async () => {
    const { held } = await cloned(picture('Placeholder.png'));
    await coming.unfinished(randomUUID(), [held], true);
    expect(media().list()).toEqual([]);
    expect(coming.views()).toEqual([]);
  });

  it('given twice, the first import cancelled, keeps its row for the second', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    await one(path);
    waits.add(path);
    await bring([path], { isCancelled: () => true });
    expect(media().list()).toMatchObject([{ id: row.id }]);
    waits.clear();
    await bring([path]);
    expect(media().file(row.id)?.sha256).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('given twice and deleted before the second import came to it stays deleted', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    await one(path);
    const askedAt = new Date(Date.now() - 1000).toISOString();
    await bring([path], { askedAt });
    new MediaRemoval(db, { onScreens: () => new Set() }).remove([row.id]);
    await bring([path], { askedAt });
    expect(media().list()).toEqual([]);
    // Asked for since, it is back.
    await bring([path], { askedAt: new Date(Date.now() + 1000).toISOString() });
    expect(media().list()).toHaveLength(1);
  });

  it('deleted on its way and given again: Undo has the place it had in a playlist back', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    const playlists = new PlaylistRepo(db);
    const list = playlists.create('Placeholder', null, false) ?? '';
    playlists.addItems(list, null, [{ kind: 'media', mediaId: row.id }]);
    const removals = new MediaRemoval(db, { onScreens: () => new Set() });
    removals.remove([row.id]);
    await one(path);
    await bring([path]);
    await bring([path]);
    expect(removals.restore([row.id])).toEqual([row.id]);
    expect(playlists.itemsOf(list)).toMatchObject([{ missing: false }]);
    expect(media().list()).toHaveLength(1);
  });

  it('that is up and deleted, given again, plays on', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    up.add(row.id);
    db.prepare("UPDATE media SET deleted_at = '2026-12-30' WHERE id = ?").run(row.id);
    expect((await one(path)).id).not.toBe(row.id);
    expect(await read(row.id)).toEqual({ status: 200, words: 'Placeholder.png' });
  });

  it('that no first byte tells is left to the import', async () => {
    const path = join(dir, 'Stick', 'Placeholder.png');
    writeFileSync(path, 'no picture');
    writeFileSync(join(dir, 'Stick', 'Empty.mp4'), '');
    expect(await coming.take([path, join(dir, 'Stick', 'Empty.mp4'), join(dir, 'Stick')])).toEqual([]);
    expect(media().list()).toEqual([]);
  });
});

describe('a file deleted from Media and given again', () => {
  const removal = () => new MediaRemoval(db, { onScreens: () => new Set() });
  /** In the library, deleted, and given again: the row it has while it comes in. */
  const again = async () => {
    const path = picture('Placeholder.png');
    const old = await one(path);
    await bring([path]);
    const removals = removal();
    removals.remove([old.id]);
    return { path, old, removals, row: await one(path) };
  };

  it('keeps the name and settings it was given while it came in', async () => {
    const { path, row } = await again();
    const look = JSON.stringify({ placeholder: 1 });
    db.prepare('UPDATE media SET name = ?, look = ? WHERE id = ?').run('Renamed', look, row.id);
    await bring([path]);
    expect(media().list()).toMatchObject([{ name: 'Renamed' }]);
    expect(db.prepare('SELECT look FROM media WHERE deleted_at IS NULL').pluck().get()).toBe(look);
  });

  it('and deleted again before it was in stays deleted; Undo has it back with its place in the playlist', async () => {
    const { path, removals, row } = await again();
    const playlists = new PlaylistRepo(db);
    const list = playlists.create('Placeholder', null, false) ?? '';
    playlists.addItems(list, null, [{ kind: 'media', mediaId: row.id }]);
    removals.remove([row.id]);
    await bring([path]);
    expect(media().list()).toEqual([]);
    expect(removals.restore([row.id])).toEqual([row.id]);
    expect(media().list()).toMatchObject([{ name: 'Placeholder.png' }]);
    expect(playlists.itemsOf(list)).toHaveLength(1);
  });
});

describe('a file that goes before it is copied', () => {
  it('says so, reads as missing, and comes in by itself once it is back, as the same row', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    up.add(row.id);
    renameSync(join(dir, 'Stick'), join(dir, 'Out'));
    expect((await read(row.id)).status).toBe(404);
    expect(gone).toEqual([row.id]);
    expect(notes).toMatchObject([{ id: row.id, note: expect.stringContaining('gone') as string }]);
    expect(media().list()).toMatchObject([{ id: row.id, missing: true }]);
    expect(await coming.lostNow(row.id)).toBe(true);
    renameSync(join(dir, 'Out'), join(dir, 'Stick'));
    await coming.lookAgain();
    expect(back).toEqual([row.id]);
    expect(await read(row.id)).toMatchObject({ status: 200 });
    await expect.poll(() => asked.length).toBe(1);
    await bring(asked[0]?.paths ?? []);
    expect(media().list()).toMatchObject([{ id: row.id, missing: false }]);
  });

  it('is looked for once at a time, however long the library or its drive keeps one look waiting: one import, not one a look', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    renameSync(join(dir, 'Stick'), join(dir, 'Out'));
    expect((await read(row.id)).status).toBe(404);
    renameSync(join(dir, 'Out'), join(dir, 'Stick'));
    let free: () => void = () => undefined;
    turn = new Promise<void>((resolve) => {
      free = resolve;
    });
    const looks = [coming.lookAgain(), coming.lookAgain(), coming.lookAgain()];
    await new Promise((resolve) => setTimeout(resolve, 50));
    free();
    await Promise.all(looks);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toHaveLength(1);
    expect(back).toEqual([row.id]);
  });

  it('is not served once it is another file', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    writeFileSync(path, Buffer.concat([PNG, Buffer.from('quite another')]));
    expect((await read(row.id)).status).toBe(404);
    expect(notes[0]?.note).toContain('changed');
    // Given again, the row it has is the new file's.
    expect(await one(path)).toMatchObject({ id: row.id, note: null });
    expect(await read(row.id)).toEqual({ status: 200, words: 'quite another' });
  });
});

describe('an import that does not end well', () => {
  it('cancelled, takes its rows with it, but never one that is up', async () => {
    const [a, b] = [picture('Placeholder a.png'), picture('Placeholder b.png')];
    const [first, second] = [await one(a), await one(b)];
    up.add(second.id);
    await bring([a, b], { isCancelled: () => true });
    expect(
      media()
        .list()
        .map((m) => m.id),
    ).toEqual([second.id]);
    expect(first.id).not.toBe(second.id);
    await expect.poll(() => asked).toEqual([{ paths: [b], options: { automatic: true } }]);
  });

  it('with no room, keeps the row playing, says so, and goes on once there is room', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    free = 0;
    await bring([path], { freeBytes: 0 });
    expect(notes[0]?.note).toContain('full');
    expect(await read(row.id)).toMatchObject({ status: 200 });
    await coming.lookAgain();
    expect(asked).toEqual([]);
    free = 1024 ** 4;
    await coming.lookAgain();
    await expect.poll(() => asked.length).toBe(1);
    await bring([path]);
    expect(notes).toEqual([]);
  });

  it('whose process stops twice leaves the row playing, and says it is not copied', async () => {
    const path = picture('Placeholder.png');
    const row = await one(path);
    for (const _ of [1, 2]) {
      const run = randomUUID();
      await coming.forRun(run, [path]);
      await coming.unfinished(run, [path], false);
    }
    await expect.poll(() => asked.length).toBe(1);
    expect(notes[0]?.note).toContain('could not be copied');
    expect(await read(row.id)).toMatchObject({ status: 200 });
  });

  it('ended by a quit goes on at the next start; what is gone by then reads as missing', async () => {
    const [a, b] = [picture('Placeholder a.png'), picture('Placeholder b.png')];
    const [first, second] = [await one(a), await one(b)];
    coming.stop();
    rmSync(b);
    coming = make();
    await coming.start();
    expect(media().list()).toMatchObject([
      { id: first.id, missing: false },
      { id: second.id, missing: true },
    ]);
    await expect.poll(() => asked).toEqual([{ paths: [a], options: { automatic: true } }]);
    expect(await read(first.id)).toMatchObject({ status: 200 });
  });

  it('ended by a quit is copied again only once the files deleted before are gone', async () => {
    const path = picture('Placeholder.png');
    await one(path);
    coming.stop();
    let gone: () => void = () => undefined;
    cleared = new Promise((resolve) => (gone = resolve));
    coming = make();
    const started = coming.start();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(asked).toEqual([]);
    gone();
    await started;
    await expect.poll(() => asked.length).toBe(1);
  });

  it('shows the still drawn of it before its copy came in while the import has other files to bring in yet', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
    const path = picture('Placeholder.png');
    const row = await one(path);
    expect(await coming.keepStill(row.id, jpeg)).toBe(true);
    const runId = randomUUID();
    await runImport({
      db,
      media: new MediaStore(db, { dir: join(dir, 'Media'), freeBytes: () => 1024 ** 4 }),
      runId,
      paths: [path],
      options: {},
      coming: await coming.forRun(runId, [path]),
    });
    expect(media().file(row.id)?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    const still = await handleMediaRequest(new Request(`drashti-media://still/${row.id}`), {
      mediaDir: join(dir, 'Media'),
      lookup: (at) => media().file(at),
      coming,
    });
    expect(still.status).toBe(200);
    expect(Buffer.from(await still.arrayBuffer())).toEqual(jpeg);
  });

  it('goes on at a start only with files Drashti gives rows: never another file a restored library names', async () => {
    const words = join(dir, 'Placeholder.txt');
    writeFileSync(words, 'Placeholder words');
    const film = picture('Placeholder.png');
    const row = { name: 'Placeholder', kind: 'image' as const, playable: true, format: 'PNG picture' };
    const bytes = (path: string) => readFileSync(path).length;
    new ComingRepo(db).add([
      { ...row, id: 'words', source: words, bytes: bytes(words) },
      { ...row, id: '../outside', source: film, bytes: bytes(film) },
    ]);
    await coming.start();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toEqual([]);
    expect((await read('words')).status).toBe(404);
    expect(media().list()).toMatchObject([{ missing: true }, { missing: true }]);
  });

  it('leaves nothing of its own behind once its files are in', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
    const path = picture('Placeholder.png');
    const row = await one(path);
    expect(await coming.keepStill(row.id, jpeg)).toBe(true);
    await bring([path]);
    const at = join(dir, 'Media', '.coming');
    expect(existsSync(at) ? readdirSync(at) : []).toEqual([]);
    const sha = media().file(row.id)?.sha256 ?? '';
    expect(readFileSync(join(dir, 'Media', 'stills', `${sha}.jpg`))).toEqual(jpeg);
  });
});

it('2,000 files have their rows part by part, Main taking its other turns in between', async () => {
  const paths = Array.from({ length: 2000 }, (_, n) =>
    picture(`Placeholder ${String(n).padStart(4, '0')}.png`),
  );
  let turns = 0;
  const timer = setInterval(() => turns++, 0);
  /** How many of Main's turns came before each part. */
  const at: number[] = [];
  const rows = await coming.take(paths, (part) => {
    expect(part).toHaveLength(40);
    at.push(turns);
  });
  clearInterval(timer);
  expect(rows).toHaveLength(2000);
  expect(new Set(at).size).toBeGreaterThan(40);
  expect(await coming.forRun(randomUUID(), paths)).toHaveLength(2000);
}, 30_000);
