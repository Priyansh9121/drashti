import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { build } from 'esbuild';
import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chance } from './seeded';

/*
 * alpha.31, sudden death, many times: Drashti's own library, media folder, backups and live state worked by a small
 * program (a31-kill-hand.ts: no window, so a round takes a second), killed (kill -9) at a moment by chance and started
 * again on the same folder, round after round. Whatever it said was done must be there, whole, every time.
 *   A31_ROUNDS=300   A31_SEED=7
 */
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '100');
const SEED = Number(process.env['A31_SEED'] ?? '1');
/** The show may be this much older after a restart (and as much more as the program stood still): 250 ms, and the write. */
const SHOW_MS = 1000;

interface Line {
  open?: true;
  back?: number | null;
  clean?: boolean;
  did?: 'song' | 'setting' | 'items' | 'media' | 'backup' | 'scheduled';
  id?: string;
  name?: string;
  value?: string;
  order?: string[];
  sha256?: string;
  folder?: string;
  slide?: number;
  at: number;
  failed?: string;
}

/** Everything the library file must be: every page and link of it whole. */
function whole(file: string): string[] {
  const db = new Database(file, { readonly: true });
  try {
    const said = db.pragma('integrity_check', { simple: true });
    const links = db.pragma('foreign_key_check') as unknown[];
    return [
      ...(said === 'ok' ? [] : [`its check says ${String(said).slice(0, 200)}`]),
      ...(links.length ? [`${String(links.length)} rows point to nothing`] : []),
    ];
  } finally {
    db.close();
  }
}
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

test(`${String(ROUNDS)} kills of the library, media, backups and live state (seed ${String(SEED)}): nothing said to be done is lost`, async () => {
  test.setTimeout(60_000 + ROUNDS * 10_000);
  const base = mkdtempSync(join(tmpdir(), 'drashti-kills-'));
  const [dir, backups] = [join(base, 'data'), join(base, 'backups')];
  mkdirSync(dir);
  mkdirSync(backups);
  const hand = join(base, 'hand.cjs');
  await build({
    entryPoints: [join(__dirname, 'a31-kill-hand.ts')],
    outfile: hand,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['better-sqlite3', 'electron'],
    logLevel: 'error',
  });
  const random = chance(SEED);
  const songs = new Map<string, string>();
  const media = new Map<string, string>();
  let setting: string | null = null;
  let order: string[] = [];
  let shown: { slide: number; at: number }[] = [];
  let killedAt = 0;
  /** The longest the program said nothing at all before its end: a crowded computer, not a slow save. */
  let still = 0;
  const wrong: string[] = [];
  const count: Record<string, number> = {};
  let inFlight = 0;
  let oldest = 0;

  let child: ChildProcess | null = null;
  try {
    for (let round = 0; round <= ROUNDS; round++) {
      const say = (what: string) => wrong.push(`round ${String(round)}: ${what}`);
      // One start in five is killed too, as it opens.
      const early = round > 0 && round < ROUNDS && random() < 0.2;
      const end = early ? random() * 250 : 20 + random() ** 2 * 1500;
      child = spawn(
        process.execPath,
        [hand, dir, backups, String(SEED), String(round), String(end), early ? 'start' : 'open'],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') },
        },
      );
      const running = child;
      const lines: Line[] = [];
      let errors = '';
      let rest = '';
      running.stdout?.on('data', (more: Buffer) => {
        const parts = (rest + more.toString('utf8')).split('\n');
        rest = parts.pop() ?? '';
        for (const part of parts) lines.push(JSON.parse(part) as Line);
      });
      running.stderr?.on('data', (more: Buffer) => {
        errors += more.toString('utf8');
      });
      const [code] = (await once(running, 'close')) as [number | null];
      child = null;
      if (code !== null) say(`it ended by itself (${String(code)}): ${errors.slice(0, 600)}`);

      const start = lines.find((line) => line.open);
      if (start && shown.length > 0) {
        // The show as it stood within the last second before the kill, or one that was just being saved.
        const may = shown.filter((_, i) => (shown[i + 1]?.at ?? Infinity) >= killedAt - still - SHOW_MS);
        const back = may.find((one) => one.slide === start.back);
        if (start.clean) say('the start took the kill for a quit on purpose');
        else if (!back && start.back !== (may.at(-1)?.slide ?? 0) + 1)
          say(`slide ${String(start.back)} came back; it was ${JSON.stringify(may.slice(-3))} at the kill`);
        if (back) oldest = Math.max(oldest, killedAt - (shown[shown.indexOf(back) + 1]?.at ?? killedAt));
      }
      if (start) {
        const slides = lines.filter((line) => line.slide !== undefined);
        const last = start.back ?? null;
        shown = [
          ...(last === null ? [] : [{ slide: last, at: 0 }]),
          ...slides.map((line) => ({ slide: line.slide ?? 0, at: line.at })),
        ];
        killedAt = lines.at(-1)?.at ?? 0;
        still = Math.max(0, ...lines.slice(1).map((line, i) => line.at - (lines[i]?.at ?? 0)));
      }
      for (const line of lines) {
        if (line.failed) say(`refused: ${line.failed}`);
        if (line.did) count[line.did] = (count[line.did] ?? 0) + 1;
        if (line.did === 'song') songs.set(line.id ?? '', line.name ?? '');
        if (line.did === 'setting') setting = line.value ?? null;
        if (line.did === 'items') order = line.order ?? [];
        if (line.did === 'media') media.set(line.id ?? '', line.sha256 ?? '');
      }

      const file = join(dir, 'drashti.sqlite');
      if (!existsSync(file) || songs.size === 0) continue;
      for (const what of whole(file)) say(`the library: ${what}`);
      const db = new Database(file, { readonly: true });
      const names = new Map(
        (
          db.prepare('SELECT id, notes AS name FROM presentations').all() as { id: string; name: string }[]
        ).map((p) => [p.id, p.name]),
      );
      for (const [id, name] of songs) {
        const now = names.get(id);
        if (now === undefined) say(`${name} is gone`);
        else if (now !== name) {
          // One change can be saved and not yet said.
          if (!now.startsWith('changed ')) say(`${name} is ${now} again`);
          else inFlight++;
          songs.set(id, now);
        }
      }
      const kept = db.prepare("SELECT value FROM app_meta WHERE key = 'setting.placeholder'").pluck().get();
      const value = typeof kept === 'string' ? (JSON.parse(kept) as string) : null;
      const later = (a: string, b: string) => {
        const [r1 = 0, n1 = 0] = a.split('-').map(Number);
        const [r2 = 0, n2 = 0] = b.split('-').map(Number);
        return r1 > r2 || (r1 === r2 && n1 >= n2);
      };
      if (setting !== null && (value === null || !later(value, setting)))
        say(`the setting is ${String(value)}, and ${setting} was said`);
      setting = value;
      const items = db
        .prepare(
          `SELECT i.id FROM playlist_items i JOIN playlists p ON p.id = i.playlist_id
            WHERE p.name = 'Placeholder list' ORDER BY i.position`,
        )
        .pluck()
        .all() as string[];
      const missing = order.filter((id) => !items.includes(id));
      if (missing.length) say(`${String(missing.length)} playlist items are gone`);
      if (new Set(items).size !== items.length || items.length > order.length + 1)
        say(`the playlist has ${String(items.length)} items, and ${String(order.length)} were said`);
      // One move, or one item more, can be saved and not yet said: with that one out, the order is as it was.
      const moved = items.some((id) => {
        const without = (list: string[]) => list.filter((other) => other !== id).join();
        return without(items) === without(order);
      });
      if (items.length > 0 && items.join() !== order.join() && !moved)
        say('the playlist is in an order nobody gave it');
      order = items;
      const rows = db.prepare('SELECT id, path, sha256 FROM media WHERE missing = 0').all() as {
        id: string;
        path: string;
        sha256: string;
      }[];
      db.close();
      for (const id of media.keys())
        if (!rows.some((row) => row.id === id)) say('a file that came in is gone from the library');
      for (const row of rows) {
        const stored = join(dir, 'Media', row.path);
        if (!existsSync(stored)) say(`the library lists ${row.path}, and it is not there`);
        // Each file's bytes in the round it came in, all of them in the last.
        else if ((round === ROUNDS || !media.has(row.id)) && sha256(stored) !== row.sha256)
          say(`${row.path} is not whole`);
        media.set(row.id, row.sha256);
      }
      const finished = [
        ...folders(join(backups, 'by hand')),
        ...folders(join(backups, 'Drashti scheduled backups')),
      ].filter((folder) => existsSync(join(folder, 'backup.json')));
      for (const folder of round === ROUNDS ? finished : finished.slice(-2)) checkBackup(folder, say);
      if (wrong.length > 20) break;
    }
  } finally {
    child?.kill('SIGKILL');
  }
  const left = readdirSync(dir).filter((name) => name.endsWith('.tmp'));
  const importing = readdirSync(join(dir, 'Media')).filter((name) => name.startsWith('.importing-'));
  const halfByHand = folders(join(backups, 'by hand')).filter((f) => !existsSync(join(f, 'backup.json')));
  console.log(
    `seed ${String(SEED)}, ${String(ROUNDS)} kills: said to be done ${JSON.stringify(count)}; saved and not yet said ${String(inFlight)}; the show at most ${String(oldest)} ms older, standstills counted; left behind: ${String(left.length)} .tmp, ${String(importing.length)} half copies, ${String(halfByHand.length)} unfinished backups by hand of ${String(folders(join(backups, 'by hand')).length)}`,
  );
  for (const f of halfByHand)
    if (!f.includes('(not finished)'))
      wrong.push(`${f.split('/').at(-1) ?? ''} looks like a backup, and is none`);
  if (importing.length > 1) wrong.push(`${String(importing.length)} half copies stay in Media`);
  if (left.length > 2)
    wrong.push(`${String(left.length)} half files stay in the data folder: ${left.slice(0, 5).join(', ')}`);
  rmSync(base, { recursive: true, force: true });
  expect(wrong, wrong.join('\n')).toEqual([]);
});

const folders = (at: string) =>
  existsSync(at)
    ? readdirSync(at)
        .filter((name) => name.startsWith('Drashti backup'))
        .sort()
        .map((name) => join(at, name))
    : [];

/** A backup with its note is one Drashti offers: its library and every file of it must be whole. */
function checkBackup(folder: string, say: (what: string) => void): void {
  const name = folder.split('/').slice(-2).join('/');
  for (const what of whole(join(folder, 'drashti.sqlite'))) say(`the backup ${name}: ${what}`);
  const pool = join(folder, 'media.json');
  const media = existsSync(pool) ? join(folder, '..', 'Media') : join(folder, 'Media');
  const db = new Database(join(folder, 'drashti.sqlite'), { readonly: true });
  const rows = db.prepare('SELECT path, sha256 FROM media WHERE missing = 0').all() as {
    path: string;
    sha256: string;
  }[];
  db.close();
  for (const row of rows) {
    const file = join(media, row.path);
    if (!existsSync(file)) say(`the backup ${name} lists ${row.path}, and it is not there`);
    else if (statSync(file).size === 0 || sha256(file) !== row.sha256)
      say(`the backup ${name}: ${row.path} is not whole`);
  }
  const half = readdirSync(media).filter((f) => f.startsWith('.importing-'));
  if (half.length) say(`the backup ${name} holds ${String(half.length)} half copies`);
}
