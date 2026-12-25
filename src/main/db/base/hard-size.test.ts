import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPendingRestore, backupLibrary, checkBackup, requestRestore } from '../../library/backup/backup';
import { workNow } from '../../testing/processes/work-time';
import { AudioPlaylistRepo } from '../media/audio-playlists';
import { LATEST_VERSION, openDatabase } from './database';
import { MediaRepo } from '../media/media';
import { MessageRepo } from '../show/messages';
import { MIGRATIONS } from './migrate';
import { PlaylistRepo } from '../playlists/playlists';
import { PresentationRepo } from '../library/presentations';
import { SearchIndex } from '../library/search';
import { fillHardLibrary, type HardSizes } from '../testing/hard-library';
import { TimerRepo } from '../show/timers';

/*
 * A library larger than any mandir's (testing/hard-library.ts), at three sizes, each twice the one before: what each
 * thing the operator does costs the main process, which carries every slide change, in ms of its own work
 * (testing/processes/work-time.ts: a busy computer's other programs never count). At each size it is within its limit, and from
 * the smallest to the largest it grows with the size, never with its square.
 *
 * The suite runs it small. By hand, whole (3,000 presentations, 60,000 slides, 2,000 songs, 500 playlists of 300 rows,
 * 200 timers; about 10 minutes): A31_SHARE=1 node scripts/vitest-electron.mjs run src/main/db/base/hard-size.test.ts,
 * its figures in A31_OUT.
 */

const LARGEST = Number(process.env['A31_SHARE'] ?? '0.04');
const SHARES = [LARGEST / 4, LARGEST / 2, LARGEST];

/** The most a thing may hold the main process up at the whole library, in ms on the Mac this was measured on. */
const LIMITS = {
  'open the library': 60,
  'list the presentations': 60,
  'first list of the playlists in a run': 1200,
  'list the playlists again after a change': 120,
  'open a playlist of 300 rows': 30,
  'move a row': 30,
  'move half the rows': 30,
  'take out half the rows, and Undo': 50,
  'add 20 rows': 40,
  'duplicate a playlist': 60,
  'delete a playlist, and Undo': 30,
  'open a presentation': 30,
  'delete 100 presentations, and Undo': 200,
  'list the media': 40,
  'list the music': 60,
  'move a song': 30,
  'list the timers': 20,
  'list the messages': 20,
  'search "p"': 40,
  'search "placeholder kirtan 00012"': 40,
  'search "namuna pankti 1"': 60,
  'search words that are nowhere': 20,
  'check a backup': 100,
  'upgrade a library with old announcements': 1500,
} as const;
type Thing = keyof typeof LIMITS;

/** What each thing took at each size, in ms. */
const took = new Map<Thing, number[]>();
const others: string[] = [];
let dir: string;

/** Its middle time of `times`, noted. */
function time<T>(what: Thing, run: () => T, times = 5): T {
  const all: number[] = [];
  let out!: T;
  for (let i = 0; i < times; i++) {
    const start = workNow();
    out = run();
    all.push(workNow() - start);
  }
  all.sort((a, b) => a - b);
  took.set(what, [...(took.get(what) ?? []), all[Math.floor(times / 2)] ?? NaN]);
  return out;
}

async function use(share: number): Promise<HardSizes> {
  const at = mkdtempSync(join(dir, 'library-'));
  const file = join(at, 'drashti.sqlite');
  const made = openDatabase(file);
  const sizes = fillHardLibrary(made, share);
  made.close();
  const db = time('open the library', () => openDatabase(file), 1);

  const presentations = new PresentationRepo(db);
  const list = time('list the presentations', () => {
    const all = presentations.list();
    // The answer to the window is a copy of it, which costs as much.
    serialize(all);
    return all;
  });
  expect(list).toHaveLength(sizes.presentations);

  const playlists = new PlaylistRepo(db);
  const tree = () => serialize(playlists.tree());
  time('first list of the playlists in a run', tree, 1);
  time('list the playlists again after a change', tree);
  const id = 'hard-playlist-1';
  const items = time('open a playlist of 300 rows', () => playlists.itemsOf(id)).map((i) => i.id);
  const half = items.slice(0, 150);
  let turn = 0;
  time('move a row', () => playlists.moveItems(id, items.slice(0, 1), turn++ % 2 === 0 ? 299 : 0), 7);
  time('move half the rows', () => playlists.moveItems(id, half, turn++ % 2 === 0 ? 150 : 0), 7);
  time('take out half the rows, and Undo', () => playlists.restoreItems(playlists.removeItems(half)));
  expect(new Set(playlists.itemsOf(id).map((i) => i.id))).toEqual(new Set(items));
  const twenty = list.slice(0, 20).map((p) => ({ kind: 'presentation' as const, presentationId: p.id }));
  time('add 20 rows', () => playlists.addItems('hard-playlist-2', 0, twenty));
  time('duplicate a playlist', () => playlists.duplicate('hard-playlist-3'));
  time('delete a playlist, and Undo', () => playlists.restore(playlists.remove(['hard-playlist-4'])));

  time('open a presentation', () => presentations.get(list[5]?.id ?? ''));
  const hundred = list.slice(0, 100).map((p) => p.id);
  // Fewer of them in the suite's small sizes: as many at each, so the times can be compared.
  const some = hundred.slice(0, Math.round(3000 * (SHARES[0] ?? 0)));
  time('delete 100 presentations, and Undo', () => presentations.restore(presentations.remove(some)), 3);

  time('list the media', () => serialize(new MediaRepo(db).list()));
  const music = new AudioPlaylistRepo(db);
  const songs = time('list the music', () => music.list());
  time('move a song', () => music.moveTrack(songs[0]?.tracks[0]?.id ?? '', turn++ % 2 === 0 ? 15 : 0));
  time('list the timers', () => serialize(new TimerRepo(db).list()));
  time('list the messages', () => serialize(new MessageRepo(db).list()));

  const search = new SearchIndex(db);
  time('search "p"', () => serialize(search.search('p')));
  time('search "placeholder kirtan 00012"', () => serialize(search.search('placeholder kirtan 00012')));
  time('search "namuna pankti 1"', () => serialize(search.search('namuna pankti 1')));
  time('search words that are nowhere', () => serialize(search.search('nowhere atall')));

  mkdirSync(join(at, 'Media', 'songs'), { recursive: true });
  for (let i = 0; i < sizes.songs; i++)
    writeFileSync(join(at, 'Media', 'songs', `${String(i).padStart(5, '0')}.mp3`), Buffer.alloc(64, i));
  const into = join(at, 'to');
  mkdirSync(into);
  const options = { app: '1.0.0', schema: LATEST_VERSION, now: new Date() };
  let start = [workNow(), performance.now()] as const;
  const since = () =>
    `${(workNow() - start[0]).toFixed(0)} ms of work, ${(performance.now() - start[1]).toFixed(0)} by the clock`;
  const backup = await backupLibrary(db, into, { ...options, mediaDir: join(at, 'Media') });
  others.push(`backup at ${String(share)}: ${since()}`);
  expect(backup.mediaFiles).toBe(sizes.songs);
  time('check a backup', () => {
    expect(checkBackup(backup.folder, LATEST_VERSION).ok).toBe(true);
  });
  // Something changed since: the restore takes it back.
  presentations.remove(list.map((p) => p.id).slice(0, 10));
  db.close();
  requestRestore(at, backup.folder);
  start = [workNow(), performance.now()];
  applyPendingRestore(at, options);
  others.push(`restore at ${String(share)}: ${since()}`);
  const back = openDatabase(file);
  expect(new PresentationRepo(back).list()).toHaveLength(sizes.presentations);
  back.close();
  rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  return sizes;
}

/** A library as alpha.25 left it, with this many announcements of old in its queue, opened by this version. */
function upgrade(announcements: number): void {
  const file = join(dir, `announcements-${String(announcements)}.sqlite`);
  const v94 = openDatabase(
    file,
    MIGRATIONS.filter((m) => m.version <= 94),
  );
  const add = v94.prepare(
    `INSERT INTO announcements (id, text, sent_text, from_name, minutes, device_name, status, sent_at)
     VALUES (?, 'Placeholder words', 'Placeholder words', 'Placeholder volunteer', 5, 'Placeholder phone', 'ended', ?)`,
  );
  v94.transaction(() => {
    for (let i = 0; i < announcements; i++) add.run(`a-${String(i)}`, '2026-11-01T11:00:00.000Z');
  })();
  v94.close();
  time('upgrade a library with old announcements', () => openDatabase(file), 1).close();
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-hard-size-'));
  // Once unmeasured: the first of anything is slower.
  await use(SHARES[0] ?? LARGEST);
  took.clear();
  others.length = 0;
  for (const share of SHARES) {
    await use(share);
    upgrade(Math.round(5000 * share));
  }
  const figures = [...took].map(([what, ms]) => `${what}: ${ms.map((n) => n.toFixed(1)).join(' | ')} ms`);
  const out = process.env['A31_OUT'];
  if (out) writeFileSync(out, [`shares ${SHARES.join(' | ')}`, ...figures, ...others].join('\n'));
}, 1_800_000);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe(`a library of ${String(LARGEST)} of 3,000 presentations and 500 playlists of 300 rows`, () => {
  it.each(Object.keys(LIMITS) as Thing[])(
    '%s: within its limit, and never with the square of the size',
    (what) => {
      const ms = took.get(what) ?? [];
      const said = `${what} took ${ms.map((n) => n.toFixed(1)).join(', ')} ms at ${SHARES.join(', ')} of the library`;
      expect(ms, said).toHaveLength(3);
      const [small = NaN, , large = NaN] = ms;
      expect(large, said).toBeLessThan(LIMITS[what]);
      // Four times the size: four times the work, and as much again for luck; the square would be 16. Under 3 ms it
      // is too short to say.
      if (large > 3) expect(large / Math.max(small, 0.5), said).toBeLessThan(9);
    },
  );
});
