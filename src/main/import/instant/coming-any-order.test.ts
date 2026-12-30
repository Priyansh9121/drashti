import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';
import type { ComingNote } from '../../../shared/library/import';
import { openDatabase, type Db } from '../../db/base/database';
import { isBusy } from '../../db/base/later-writes';
import { ImportRepo } from '../../db/media/imports';
import { MediaRepo } from '../../db/media/media';
import { PlaylistRepo } from '../../db/playlists/playlists';
import { MediaRemoval } from '../../library/media/media-removal';
import { beginMediaRepointSession, resolveMediaRepoint } from '../../library/media/media-repoints';
import { handleMediaRequest } from '../../media/media-protocol';
import { MediaStore } from '../media/media-store';
import { runImport } from '../work/pipeline';
import { ComingFiles } from './coming-media';

/*
 * The whole life of files from their drop to their copy, in any order (alpha.33): given, given again, saved again,
 * moved away and back, deleted, undone, cancelled, an import's process stopped, Drashti quit; the import going on
 * beside it all with a connection of its own, as its process has. After it all: no file of a person's is changed, no
 * row is lost or shows another file, nothing deleted is back, and nothing is on its way still.
 */
const LIVES = Number(process.env['DRASHTI_LIVES'] ?? 12);
const SEED = Number(process.env['DRASHTI_LIVES_FROM'] ?? 1);
const STEPS = Number(process.env['DRASHTI_LIVES_STEPS'] ?? 25);

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const bytesOf = (words: string) => Buffer.concat([PNG, Buffer.from(words)]);
const CONTENTS = ['aaaa', 'bbbb', 'cccccc', 'dddddddd'];
const NAMES = ['One.png', 'Two.png', 'Three.png'];

let base: string;
beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'drashti-lives-'));
  openDatabase(join(base, 'empty.sqlite')).close();
});
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const wait = (ms: number) => new Promise<void>((done) => void setTimeout(done, ms));

/** What a person gave Drashti once, as they know it. */
interface Gift {
  id: string;
  path: string;
  /** What its file held since it was given, until Drashti had it: its row may show no other. */
  may: Set<string>;
  live: boolean;
  /** Taken out with its row by a cancel. */
  cancelled: boolean;
  items: { id: string; live: boolean }[];
  in: boolean;
}

async function life(seed: number, tell: (line: string) => void): Promise<string[]> {
  const roll = dice(seed);
  const pick = <T>(from: readonly T[]) => from[Math.floor(roll() * from.length)];
  const dir = mkdtempSync(join(base, 'life-'));
  const [stick, pocket, mediaDir] = [join(dir, 'Stick'), join(dir, 'Pocket'), join(dir, 'Media')];
  for (const d of [stick, pocket, mediaDir]) mkdirSync(d);
  const file = join(dir, 'library.sqlite');
  copyFileSync(join(base, 'empty.sqlite'), file);
  const wrong: string[] = [];
  /** A person's own files, as they left them. */
  const own = new Map<string, string>();
  const clones = roll() < 0.5;
  const gifts: Gift[] = [];
  let up = new Set<string>();
  let db: Db;
  let removals: MediaRemoval;
  let coming: ComingFiles;
  /** What the person does while an import goes on; `stop` is its process. */
  const hand: { quits: boolean; cancel: 'before' | 'during' | null; stop: AbortController | null } = {
    quits: false,
    cancel: null,
    stop: null,
  };
  const quits = () => hand.quits;
  let queue: Promise<void> = Promise.resolve();
  let waiting = 0;
  /** The files of the imports asked for, from before their rows are given until each begins. */
  const asked = new Set<string[]>();
  /** What a file given held as its import came to it, though it was saved again since. */
  const since = new Set<string>();
  let notes: ComingNote[] = [];
  let undo: { ids: string[]; gifts: Gift[]; items: { id: string; live: boolean }[] }[] = [];

  const now = (id: string) =>
    db.prepare('SELECT 1 FROM media WHERE id = ?').get(id) ? id : resolveMediaRepoint(db, id);
  const row = (id: string) =>
    db.prepare('SELECT id, path, sha256, missing, deleted_at, bytes FROM media WHERE id = ?').get(id) as
      | {
          id: string;
          path: string;
          sha256: string | null;
          missing: number;
          deleted_at: string | null;
          bytes: number;
        }
      | undefined;
  const wordsAt = (path: string) => readFileSync(path).subarray(PNG.length).toString();
  /** A write of Main's, in the library's turn. */
  const write = async <T>(what: () => T): Promise<T> => {
    for (;;) {
      if (hand.quits) throw new Error('quits');
      try {
        return what();
      } catch (error) {
        if (!isBusy(error)) throw error;
      }
      await wait(1);
    }
  };

  const importNow = (paths: string[], askedAt = new Date().toISOString()) => {
    const runId = randomUUID();
    waiting++;
    asked.add(paths);
    queue = queue.then(async () => {
      asked.delete(paths);
      try {
        if (quits()) return;
        const cancelled = hand.cancel === 'before';
        if (cancelled) {
          hand.cancel = null;
          await noteCancel(paths, () => coming.unfinished(runId, paths, true));
          return;
        }
        const files = await coming.forRun(runId, paths);
        const its = openDatabase(file);
        const stop = new AbortController();
        hand.stop = stop;
        let status: string | null = null;
        try {
          const run = await runImport({
            db: its,
            media: new MediaStore(its, { dir: mediaDir, freeBytes: () => 1024 ** 4 }),
            runId,
            paths,
            options: {},
            coming: files,
            askedAt,
            signal: stop.signal,
            isCancelled: () => hand.cancel === 'during',
          });
          status = stop.signal.aborted ? null : run.status;
        } catch (error) {
          if (!stop.signal.aborted) wrong.push(`the import failed: ${String((error as Error).stack)}`);
        } finally {
          hand.stop = null;
          its.close();
        }
        if (hand.cancel === 'during') hand.cancel = null;
        if (quits()) return;
        tell(`run of ${paths.map((p) => basename(p)).join(',')} ${status ?? 'stopped'}`);
        if (status === null) await coming.unfinished(runId, paths, false);
        else {
          const items = new ImportRepo(db).report(runId)?.items ?? [];
          await noteCancel(status === 'cancelled' ? paths : [], () =>
            coming.settle(runId, items, status === 'cancelled'),
          );
        }
      } catch (error) {
        wrong.push(`the run: ${String((error as Error).stack)}`);
      } finally {
        waiting--;
      }
    });
  };
  /** A cancel takes the rows not copied yet with it: those, and no other. */
  const noteCancel = async (paths: string[], end: () => Promise<void>) => {
    await end();
    for (const g of gifts)
      if (paths.some((p) => p === g.path || basename(p).startsWith(g.id)) && !row(now(g.id))) {
        g.cancelled = true;
        g.live = false;
        for (const i of g.items) i.live = false;
      }
  };

  const open = async () => {
    hand.quits = false;
    db = openDatabase(file);
    db.pragma('busy_timeout = 0');
    beginMediaRepointSession(db);
    removals = new MediaRemoval(db, { onScreens: () => up });
    const mine = removals;
    // As index.ts starts them.
    const cleared = (async () => {
      for (;;)
        try {
          return await mine.purge(mediaDir, up);
        } catch (error) {
          if (!isBusy(error)) return 0;
        }
    })();
    const mine_ = (coming = new ComingFiles({
      db,
      mediaDir,
      write: (what) => write(() => db.transaction(what).immediate()),
      importFiles: (paths) => {
        if (hand.quits || mine_ !== coming) return;
        tell(`by itself ${paths.map((p) => basename(p)).join(',')}`);
        importNow(paths, '');
      },
      waits: (path) => [...asked].some((paths) => paths.includes(path)),
      freeBytes: () => 1024 ** 4,
      up: (id) => [...up].some((u) => u === id),
      changed: () => undefined,
      said: (all) => void (notes = all),
      goneWhileUp: () => undefined,
      readyAgain: () => undefined,
      log: () => undefined,
      cleared,
    }));
    if (clones) {
      // As a Mac makes one of a large file.
      const c = coming as unknown as {
        dir: string;
        stopped: boolean;
        entries: Map<string, unknown>;
        cloneQueue: Promise<void>;
        clone: (e: {
          id: string;
          source: string;
          bytes: number;
          mtimeMs: number;
          held: string | null;
          cloning: unknown;
        }) => void;
      };
      c.clone = (e) => {
        c.cloneQueue = c.cloneQueue.then(async () => {
          if (c.stopped || !c.entries.has(e.id)) return;
          const at = join(c.dir, `${e.id}.png`);
          try {
            await mkdir(c.dir, { recursive: true });
            const s = statSync(e.source);
            if (s.size !== e.bytes || s.mtimeMs !== e.mtimeMs) return;
            await copyFile(e.source, at);
            if (!c.entries.has(e.id)) await rm(at, { force: true });
            else e.held = at;
          } catch {
            await rm(at, { force: true });
          }
        });
        e.cloning = c.cloneQueue;
      };
    }
    await coming.start();
  };
  const quit = async () => {
    hand.quits = true;
    coming.stop();
    hand.stop?.abort();
    await queue;
    for (const g of gifts) g.id = now(g.id);
    undo = [];
    up = new Set();
    notes = [];
    db.close();
  };

  /** Its id as the library has it, once it is in. */
  const look = () => {
    for (const g of gifts) {
      const r = row(now(g.id));
      if (r && r.path !== '' && r.sha256 !== null) g.in = true;
    }
  };
  const held = (id: string) =>
    (coming as unknown as { entries: Map<string, { held: string | null }> }).entries.get(id)?.held != null;

  const acts: Record<string, () => Promise<void>> = {
    save: async () => {
      const [name, words] = [pick(NAMES) ?? '', pick(CONTENTS) ?? ''];
      const path = join(stick, name);
      if (existsSync(join(pocket, name))) return;
      writeFileSync(path, bytesOf(words));
      const age = pick([0, 0, 0, -100_000, 5000]) ?? 0;
      if (age !== 0) utimesSync(path, new Date(), new Date(Date.now() + age));
      own.set(path, words);
      look();
      if (waiting > 0) since.add(words);
      for (const g of gifts) if (g.path === path && !g.in && !held(g.id)) g.may.add(words);
      tell(`save ${name} ${words} ${String(age)}`);
      await Promise.resolve();
    },
    give: async () => {
      const paths = [...own.keys()].filter((p) => existsSync(p) && roll() < 0.6);
      if (paths.length === 0) return;
      const was = new Map(paths.map((p) => [p, own.get(p) ?? '']));
      asked.add(paths);
      const rows = await coming.take(paths);
      look();
      for (const r of rows) {
        const words = was.get(r.path) ?? '';
        const there = row(now(r.id));
        if (there?.deleted_at !== null) wrong.push(`given a row that is not there: ${basename(r.path)}`);
        if (there?.sha256) {
          const got = wordsAt(join(mediaDir, there.path));
          if (got !== words) wrong.push(`${basename(r.path)} was ${words} and was given the row of ${got}`);
        }
        let g = gifts.find((x) => x.id === r.id && x.live);
        if (g) g.may.add(words);
        else {
          g = {
            id: r.id,
            path: r.path,
            may: new Set([words]),
            live: true,
            cancelled: false,
            items: [],
            in: false,
          };
          gifts.push(g);
        }
        const list = db.prepare('SELECT id FROM playlists LIMIT 1').pluck().get() as string;
        const [item] = await write(() =>
          new PlaylistRepo(db).addItems(list, null, [{ kind: 'media', mediaId: r.id }]),
        );
        if (item === undefined) wrong.push(`no place in the playlist for ${basename(r.path)}`);
        else g.items.push({ id: item, live: true });
      }
      tell(
        `give ${rows.map((r) => `${basename(r.path)}=${r.id.slice(0, 4)}${r.in ? ' in' : ''}`).join(', ')}`,
      );
      importNow(paths);
    },
    away: async () => {
      const path = pick([...own.keys()]);
      if (path === undefined || !existsSync(path)) return;
      renameSync(path, join(pocket, basename(path)));
      tell(`away ${basename(path)}`);
      await Promise.resolve();
    },
    back: async () => {
      for (const path of own.keys())
        if (existsSync(join(pocket, basename(path)))) {
          renameSync(join(pocket, basename(path)), path);
          tell(`back ${basename(path)}`);
        }
      await coming.lookAgain();
    },
    show: async () => {
      const one = pick(new MediaRepo(db).list());
      if (!one) return;
      if (roll() < 0.3) up = new Set([one.id]);
      const answer = await handleMediaRequest(new Request(`drashti-media://media/${one.id}`), {
        mediaDir,
        lookup: (at) => new MediaRepo(db).file(at) ?? new MediaRepo(db).file(resolveMediaRepoint(db, at)),
        coming,
      });
      if (answer.status !== 200) return;
      const words = Buffer.from(await answer.arrayBuffer())
        .subarray(PNG.length)
        .toString();
      for (const g of gifts)
        if (now(g.id) === now(one.id) && !g.may.has(words))
          wrong.push(`${g.id.slice(0, 4)} showed ${words}, given ${[...g.may].join('|')}`);
    },
    remove: async () => {
      const one = pick(new MediaRepo(db).list());
      if (!one) return;
      const id = one.id;
      // No hand is so quick that both fall in one millisecond.
      await wait(2);
      const removed = await write(() => {
        const done = removals.remove([id]);
        // In one turn with it: an import may merge the row a moment later.
        if (done.length > 0) {
          const its = gifts.filter((g) => g.live && now(g.id) === id);
          const items = its.flatMap((g) => g.items.filter((i) => i.live));
          for (const x of [...its, ...items]) x.live = false;
          undo.push({ ids: done, gifts: its, items });
        }
        return done;
      });
      tell(`delete ${id.slice(0, 4)}: ${String(removed.length)}`);
    },
    undo: async () => {
      const last = undo.pop();
      if (!last) return;
      const back = await write(() => removals.restore(last.ids));
      tell(`undo ${last.ids.map((i) => i.slice(0, 4)).join(',')}: ${String(back.length)}`);
      // Cancelled since: gone with its row, as one not deleted.
      if (back.length !== last.ids.length) {
        await queue;
        if (last.gifts.every((g) => g.cancelled)) return;
        wrong.push('Undo brought nothing back');
        return;
      }
      for (const x of [...last.gifts, ...last.items]) x.live = true;
    },
    cancel: async () => {
      if (waiting > 0) hand.cancel = roll() < 0.5 ? 'before' : 'during';
      tell('cancel');
      await Promise.resolve();
    },
    crash: async () => {
      hand.stop?.abort();
      tell('the import stops');
      await Promise.resolve();
    },
    quit: async () => {
      await quit();
      tell('quit');
      await open();
    },
    done: async () => {
      await queue;
    },
    moment: () => wait(Math.floor(roll() * 6)),
  };
  const often: [string, number][] = [
    ['save', 5], ['give', 7], ['away', 1], ['back', 2], ['show', 3], ['remove', 4], ['undo', 3],
    ['cancel', 1], ['crash', 1], ['quit', 1], ['done', 2], ['moment', 5],
  ]; // prettier-ignore
  const bag = often.flatMap(([act, n]) => Array.from({ length: n }, () => act));

  await open();
  await write(() => new PlaylistRepo(db).create('Placeholder', null, false));
  await acts['save']?.();
  for (let step = 0; step < STEPS && wrong.length === 0; step++) {
    await acts[pick(bag) ?? '']?.();
    for (const [path, words] of own) {
      const at = existsSync(path) ? path : join(pocket, basename(path));
      if (!existsSync(at) || wordsAt(at) !== words)
        wrong.push(`the person's ${basename(path)} was changed or removed`);
    }
  }
  // Every file back in its place, nothing asked for any more: all goes to its end by itself.
  hand.cancel = null;
  const quiet = async () => {
    for (let i = 0; i < 20; i++) {
      await acts['back']?.();
      let was;
      do await (was = queue);
      while (was !== queue);
      await wait(0);
      if (waiting === 0 && i > 2) break;
    }
    await coming.settled;
  };
  await quiet();
  const check = (when: string) => {
    look();
    const places = new Map(
      (db.prepare('SELECT id, media_id, deleted_at FROM playlist_items').all() as { id: string; media_id: string; deleted_at: string | null }[]).map((i) => [i.id, i]),
    ); // prettier-ignore
    const liveNow = new Set(gifts.filter((g) => g.live).map((g) => now(g.id)));
    for (const g of gifts) {
      const [id, short] = [now(g.id), `${basename(g.path)} ${g.id.slice(0, 4)}`];
      const r = row(id);
      if (g.live && r?.deleted_at !== null) wrong.push(`${when}: ${short} is lost`);
      if (g.live && r?.sha256 && r.path !== '') {
        const got = wordsAt(join(mediaDir, r.path));
        if (!g.may.has(got)) wrong.push(`${when}: ${short} is ${got}, given ${[...g.may].join('|')}`);
      } else if (
        g.live &&
        r?.missing === 0 &&
        !(when === 'at the end' && notes.some((n) => n.id === id && n.note !== null))
      )
        wrong.push(`${when}: ${short} is on its way still`);
      if (
        !g.live &&
        !g.cancelled &&
        r?.deleted_at === null &&
        !liveNow.has(id) &&
        !since.has(wordsAt(join(mediaDir, r.path)))
      )
        wrong.push(`${when}: ${short} was deleted and is back`);
      for (const i of g.items) {
        const at = places.get(i.id);
        if (i.live && at?.deleted_at !== null) wrong.push(`${when}: a place of ${short} is lost`);
        else if (i.live && at?.media_id !== id) wrong.push(`${when}: a place of ${short} shows another`);
        if (!i.live && at?.deleted_at === null) wrong.push(`${when}: a place of ${short} is back`);
      }
    }
    for (const { id, name } of new MediaRepo(db).list())
      if (!liveNow.has(id) && !since.has(wordsAt(join(mediaDir, row(id)?.path ?? ''))))
        wrong.push(`${when}: ${name} ${id.slice(0, 4)} is there, given by nobody`);
    if (notes.some((n) => n.note === null)) wrong.push(`${when}: said to be on its way still`);
  };
  if (wrong.length === 0) check('at the end');
  await acts['quit']?.();
  await quiet();
  if (wrong.length === 0) check('after the next start');
  await quit();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  return [...new Set(wrong)];
}

describe('files on their way, in any order of what a person does', () => {
  it('end as the person left them', async () => {
    const bad: string[] = [];
    const until = performance.now() + Number(process.env['DRASHTI_LIVES_MS'] ?? 15_000);
    let n = 0;
    for (; n < LIVES && performance.now() < until && bad.length < 12; n++) {
      const told: string[] = [];
      const wrong = await life(SEED + n, (line) => void told.push(line));
      if (wrong.length > 0)
        bad.push(`life ${String(SEED + n)}: ${wrong.join('; ')}\n      ${told.join(' > ')}`);
    }
    if (process.env['DRASHTI_LIVES']) console.log(`${String(n)} lives`);
    if (bad.length > 0) throw new Error(bad.join('\n'));
  }, 30_000);
});
