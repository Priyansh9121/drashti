import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chance } from '../../helpers/shows/seeded';

/*
 * alpha.31, sudden death in the middle of a restore, many times: one start after another carries out a restore, and now
 * and then the way back from it (restore-hand.ts: no window, so a start takes a second), and most are killed
 * (kill -9) at a moment by chance. After each kill the next start must open one whole library, the restored one or the
 * one before it, never a new empty one; and every song that was ever in the library is still there, in it or in a backup.
 *   A31_ROUNDS=300   A31_SEED=7
 */
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '100');
const SEED = Number(process.env['A31_SEED'] ?? '1');
/** Every so many starts, one is left to go to its end, and everything in the folder is looked at. */
const LOOK_EVERY = 8;

interface Line {
  start?: string;
  message?: string | null;
  library?: boolean;
  open?: string[];
  goingBack?: true;
  back?: true;
  but?: string | null;
  settled?: true;
  adding?: string;
  added?: string;
  asking?: string;
  its?: string[];
  asked?: true;
  refused?: string;
  failed?: string;
}
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const same = (a: string[] | null, b: string[]) => a !== null && a.join('\n') === b.join('\n');
const libraries = (at: string) =>
  existsSync(at)
    ? readdirSync(at)
        .map((name) => join(at, name))
        .filter((folder) => existsSync(join(folder, 'drashti.sqlite')))
    : [];

/** The files of a Media folder, by their own bytes. */
const mediaIn = (folder: string) =>
  existsSync(join(folder, 'Media'))
    ? readdirSync(join(folder, 'Media'), { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.png') && !name.includes('.importing-'))
        .map((name) => sha256(join(folder, 'Media', name)))
    : [];

/** A library file, its songs, the files it lists, and what is wrong with it and (where it has them) with those files. */
function look(folder: string, media: boolean): { songs: string[]; files: string[]; wrong: string[] } {
  const db = new Database(join(folder, 'drashti.sqlite'), { readonly: true });
  try {
    const said = String(db.pragma('integrity_check', { simple: true }));
    const wrong = said === 'ok' ? [] : [`its check says ${said.slice(0, 200)}`];
    const rows = db.prepare('SELECT path, sha256 FROM media WHERE missing = 0').all() as {
      path: string;
      sha256: string;
    }[];
    for (const row of media ? rows : []) {
      const file = join(folder, 'Media', row.path);
      if (!existsSync(file)) wrong.push(`it lists ${row.path}, and that is not there`);
      else if (sha256(file) !== row.sha256) wrong.push(`${row.path} is not whole`);
    }
    return {
      songs: db.prepare('SELECT name FROM presentations').pluck().all() as string[],
      files: rows.map((row) => row.sha256),
      wrong,
    };
  } finally {
    db.close();
  }
}

test(`${String(ROUNDS)} kills in restores and their ways back (seed ${String(SEED)}): always one whole library, and nothing gone`, async () => {
  test.setTimeout(60_000 + ROUNDS * 10_000);
  const base = mkdtempSync(join(process.env['A31_KEEP'] ?? tmpdir(), 'drashti-restore-kills-'));
  const [dir, backups] = [join(base, 'data'), join(base, 'backups')];
  mkdirSync(dir);
  mkdirSync(backups);
  const hand = join(base, 'hand.cjs');
  await build({
    entryPoints: [join(__dirname, 'restore-hand.ts')],
    outfile: hand,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['better-sqlite3', 'electron'],
    logLevel: 'error',
  });
  const random = chance(SEED);
  const wrong: string[] = [];
  const count: Record<string, number> = {};
  const ever = new Set<string>();
  /** The library as it stood, the one a restore was asked to bring, and the one from before the last restore. */
  let now: string[] = [];
  let next: string[] | null = null;
  let before: string[] | null = null;
  let adding: string | null = null;
  let kills = 0;
  /** What a start takes here, from the last one that went to its end: a kill falls anywhere in it. */
  let takes = 500;

  for (let round = 0; round <= ROUNDS && wrong.length <= 20; round++) {
    const toItsEnd = round % LOOK_EVERY === 0 || round === ROUNDS;
    const say = (what: string) => wrong.push(`start ${String(round)}: ${what}`);
    const from = Date.now();
    const told = join(base, 'lines');
    rmSync(told, { force: true });
    const ran = spawnSync(process.execPath, [hand, dir, backups, String(SEED), String(round), told], {
      encoding: 'utf8',
      env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') },
      killSignal: 'SIGKILL',
      ...(toItsEnd ? {} : { timeout: Math.round(takes * (0.2 + random())) }),
    });
    if (toItsEnd && round > 0) takes = Date.now() - from;
    const read = existsSync(told) ? readFileSync(told, 'utf8') : '';
    const lines = read
      .split('\n')
      .filter((line) => line.endsWith('}'))
      .map((line) => JSON.parse(line) as Line);
    if (ran.signal === 'SIGKILL') kills++;
    else if (ran.status !== 0) say(`it ended by itself (${String(ran.status)}): ${ran.stderr.slice(0, 600)}`);
    let songs: string[] = now;
    for (const line of lines) {
      if (line.failed) say(line.failed);
      if (line.refused) say(`refused: ${line.refused}`);
      if (line.start !== undefined) {
        count[line.start] = (count[line.start] ?? 0) + 1;
        if (round > 0 && line.library !== true)
          say('no library: Drashti would open a new, empty one without a word');
        if (['copy-failed', 'swap-failed', 'no-library', 'unfinished', 'unreadable'].includes(line.start))
          console.log(`start ${String(round)}: ${line.start}: ${String(line.message)}`);
      }
      if (line.open) {
        // A song can be saved and not yet said.
        const plus = adding === null ? now : [...now, adding].sort();
        const restored = same(next, line.open);
        if (restored && !same(now, line.open)) before = now;
        else if (!restored && !same(now, line.open) && !same(plus, line.open) && !same(before, line.open))
          say(
            `the library holds ${String(line.open.length)} songs, neither what it had (${String(now.length)}), what was asked for (${String(next?.length ?? 'none')}), nor what it had before (${String(before?.length ?? 'none')})`,
          );
        songs = line.open;
        for (const song of songs) ever.add(song);
        adding = null;
      }
      if (line.goingBack) count['going back'] = (count['going back'] ?? 0) + 1;
      if (line.back) {
        count['back'] = (count['back'] ?? 0) + 1;
        if (line.but) say(`back, but ${line.but}`);
      }
      if (line.settled) next = null;
      if (line.adding) adding = line.adding;
      if (line.added) {
        songs = [...songs, line.added].sort();
        ever.add(line.added);
        adding = null;
      }
      if (line.its) next = line.its;
      if (line.asked) count['asked'] = (count['asked'] ?? 0) + 1;
    }
    now = songs;
    if (!toItsEnd || !existsSync(join(dir, 'drashti.sqlite'))) continue;

    // Left to its end: everything in the folder is whole, and every song there ever was is in one of its libraries.
    const all = new Set<string>();
    const listed = new Set<string>();
    const there = new Set<string>();
    for (const folder of [dir, ...libraries(backups), ...libraries(join(dir, 'Backups'))]) {
      const name = folder.split('/').at(-1) ?? '';
      const note = join(folder, 'backup.json');
      for (const file of mediaIn(folder)) there.add(file);
      // One stopped half way has no note, nor has a restored library given up: Drashti offers neither.
      if (folder !== dir && !existsSync(note)) continue;
      const seen = look(folder, folder === dir || readFileSync(note, 'utf8').includes('"media": true'));
      for (const song of seen.songs) all.add(song);
      for (const file of seen.files) listed.add(file);
      for (const what of seen.wrong) say(`${name}: ${what}`);
    }
    for (const song of ever) if (!all.has(song)) say(`${song} is gone from every library`);
    const lost = [...listed].filter((file) => !there.has(file));
    if (lost.length > 0) say(`${String(lost.length)} files are in no Media folder any more`);
    const half = readdirSync(dir).filter((name) =>
      /\.tmp$|\.restoring|\.from-before-?|incoming/iu.test(name),
    );
    if (half.length > 0) say(`left behind: ${half.join(', ')}`);
  }
  console.log(
    `seed ${String(SEED)}: ${String(ROUNDS)} starts, ${String(kills)} killed; ${JSON.stringify(count)}; ${String(ever.size)} songs, ${String(libraries(join(dir, 'Backups')).length)} libraries kept in Backups`,
  );
  if (wrong.length === 0) rmSync(base, { recursive: true, force: true });
  else console.log(`kept: ${base}`);
  expect(wrong, wrong.join('\n')).toEqual([]);
});
