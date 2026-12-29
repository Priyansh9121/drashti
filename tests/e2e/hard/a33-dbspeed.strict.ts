import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { appendFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openDatabase } from '../../../src/main/db/base/database';
import { fillLargeLibrary } from '../../../src/main/db/testing/large-library';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * What each thing a volunteer does asks of the library, in the app itself with a large one: 2,000 presentations of 30
 * slides, 20,000 playlist rows and 5,000 files of media (alpha.33; db/testing/large-library.ts). Main's one thread
 * reads and writes the library and carries every slide change, so for each action, until its lists are shown again:
 *   statements   run in Main, and `most`: how many times the one run most was (the same words, other ids)
 *   sql, held    ms in them, and Main's longest turn
 * One line each in A31_OUT. Judged are the counts, which are the same on any computer, and never the ms.
 */
const OUT = process.env['A31_OUT'];

/** Run in Main before Drashti's own code. */
const COUNTED = `
const { createRequire } = require('node:module');
const seen = (globalThis.a33 = { by: {}, held: 0 });
const Database = createRequire(process.env.A33_APP + '/package.json')('better-sqlite3');
let proto = null;
const wrap = (p) => {
  proto = p;
  for (const name of ['run', 'get', 'all', 'iterate']) {
    const real = p[name];
    p[name] = function (...args) {
      const from = performance.now();
      try { return real.apply(this, args); }
      finally {
        const one = (seen.by[this.source] ??= [0, 0]);
        one[0]++; one[1] += performance.now() - from;
      }
    };
  }
};
const prepare = Database.prototype.prepare;
Database.prototype.prepare = function (...args) {
  const made = prepare.apply(this, args);
  if (!proto) wrap(Object.getPrototypeOf(made));
  return made;
};
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  seen.held = Math.max(seen.held, now - last - 5);
  last = now;
}, 5).unref();
`;

type Drashti = PageGlobals['drashti'];
interface Counted {
  by: Record<string, [times: number, ms: number]>;
  held: number;
}
type MainGlobals = typeof globalThis & { a33: Counted };

const taken = (app: ElectronApplication): Promise<Counted> =>
  app.evaluate(() => {
    const g = globalThis as MainGlobals;
    const { by, held } = g.a33;
    Object.assign(g.a33, { by: {}, held: 0 });
    return { by, held };
  });

/** Everything asked for by the window's own calls, over the ids of the large library. */
const ACTIONS: Record<string, (d: Drashti) => Promise<unknown>> = {
  'the presentations': (d) => d.library.listPresentations(),
  'the media': (d) => d.library.listMedia(),
  'the playlists': (d) => d.playlists.tree(),
  'the smart playlists': (d) => d.playlists.smartViews(),
  "today's": (d) => d.playlists.today(),
  'a playlist opened': (d) => d.playlists.items('list-001'),
  'its cards': async (d) => {
    const rows = await d.playlists.items('list-001');
    const ids = rows.flatMap((r) => (r.kind === 'presentation' ? [r.presentationId] : []));
    return d.playlists.firstSlides(ids.slice(0, 50));
  },
  'a presentation opened': async (d) =>
    d.library.getPresentation((await d.library.listPresentations())[9]?.id ?? ''),
  'searched by a letter': (d) => d.library.search('p'),
  'searched by words': (d) => d.library.search('placeholder kirtan 00012'),
  'the music': (d) => d.music.view(),
  'the looks': (d) => d.media.looks(),
  'the imports': (d) => d.library.listImportRuns(),
  'a row moved': (d) => d.playlists.moveItems('list-001', ['list-001-050'], 0),
  '50 rows out': (d) =>
    d.playlists.removeItems(
      Array.from({ length: 50 }, (_, n) => `list-001-${String(n + 10).padStart(3, '0')}`),
    ),
  '50 rows back': (d) =>
    d.playlists.restoreItems(
      Array.from({ length: 50 }, (_, n) => `list-001-${String(n + 10).padStart(3, '0')}`),
    ),
  '100 presentations added': async (d) =>
    d.playlists.addItems(
      'list-002',
      null,
      (await d.library.listPresentations())
        .slice(0, 100)
        .map((p) => ({ kind: 'presentation' as const, presentationId: p.id })),
    ),
  '100 files added': async (d) =>
    d.playlists.addItems(
      'list-004',
      null,
      (await d.library.listMedia()).slice(0, 100).map((m) => ({ kind: 'media' as const, mediaId: m.id })),
    ),
  'a playlist copied': (d) => d.playlists.duplicate('list-005'),
  'a playlist renamed': (d) => d.playlists.rename('list-005', 'Placeholder other'),
  'a folder deleted': (d) => d.playlists.remove(['folder-06']),
  'a folder back': (d) => d.playlists.restore(['folder-06', 'list-006', 'list-066', 'list-126', 'list-186']),
  'the question before a file goes': (d) => d.media.usage(['media-00002']),
  '100 files deleted': async (d) =>
    d.media.remove((await d.library.listMedia()).slice(0, 100).map((m) => m.id)),
  '100 files back': (d) =>
    d.media.restore(
      Array.from({ length: 5000 }, (_, n) => `media-${String(n).padStart(5, '0')}`).slice(0, 100),
    ),
  'a file renamed': (d) => d.media.rename('media-00012', 'Placeholder other'),
  '100 presentations deleted': async (d) =>
    d.library.removePresentations((await d.library.listPresentations()).slice(300, 400).map((p) => p.id)),
  'a presentation renamed': async (d) =>
    d.library.renamePresentation((await d.library.listPresentations())[3]?.id ?? '', 'Placeholder other'),
  'an edit saved': async (d) => {
    const id = (await d.library.listPresentations())[8]?.id ?? '';
    const opened = await d.library.slidesForEdit(id);
    if (!opened.ok) throw new Error(opened.message);
    return d.library.saveSlides(id, opened.doc, opened.stamp);
  },
  'a slide up, and Next ten times': async (d) => {
    const presentationId = (await d.library.listPresentations())[11]?.id ?? '';
    const up = await d.engine.dispatch({ type: 'goLive', presentationId, slideIndex: 0 });
    if (!up.ok) throw new Error(up.message);
    for (let n = 0; n < 10; n++) await d.engine.dispatch({ type: 'next' });
    return up;
  },
};

test('nothing a volunteer does asks the library the same thing over and over', async () => {
  test.setTimeout(900_000);
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-dbspeed-'));
  const db = openDatabase(join(userData, 'drashti.sqlite'));
  fillLargeLibrary(db, 1);
  // 200 deleted 40 days ago: they go for good as Drashti starts.
  db.prepare(
    `UPDATE presentations SET deleted_at = '2026-01-02T00:00:00.000Z' WHERE rowid IN (SELECT rowid FROM presentations ORDER BY rowid LIMIT 200)`,
  ).run();
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  const counted = join(userData, 'counted.cjs');
  writeFileSync(counted, COUNTED);
  const wrong: string[] = [];
  const say = (what: string, { by, held }: Counted) => {
    const all = Object.entries(by).map(([sql, [times, ms]]) => ({
      sql: sql.replace(/\s+/gu, ' ').trim(),
      times,
      ms,
    }));
    const round = (n: number) => Math.round(n * 10) / 10;
    const most = all.reduce((a, b) => (b.times > a.times ? b : a), { sql: '', times: 0, ms: 0 });
    const line = {
      build: process.env['A31_BUILD'] ?? 'this',
      what,
      statements: all.reduce((sum, { times }) => sum + times, 0),
      most: most.times,
      sql: round(all.reduce((sum, { ms }) => sum + ms, 0)),
      held: round(held),
      often: all
        .filter(({ times }) => times > 5)
        .sort((a, b) => b.times - a.times)
        .slice(0, 6)
        .map(({ sql, times, ms }) => `${String(times)}x ${String(round(ms))}ms ${sql.slice(0, 110)}`),
      slow: all
        .filter(({ ms }) => ms > 2)
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 5)
        .map(({ sql, times, ms }) => `${String(times)}x ${String(round(ms))}ms ${sql.slice(0, 110)}`),
    };
    console.log(JSON.stringify(line));
    if (OUT) appendFileSync(join(OUT, 'dbspeed.jsonl'), `${JSON.stringify(line)}\n`);
    return line;
  };
  const start = () =>
    launchApp({ A33_APP: resolve(process.env['DRASHTI_E2E_APP_DIR'] ?? '.') }, userData, {}, ['-r', counted]);
  const times = ({ by }: Counted, words: string) =>
    Object.entries(by).reduce((sum, [sql, [n]]) => sum + (sql.includes(words) ? n : 0), 0);
  const { app } = await start();
  try {
    const win: Page = await operatorPage(app);
    await operatorReady(win);
    say('the start', await taken(app));
    await letTimePass(win, 30_000, 'what follows a start, the indexes of a quiet moment too');
    say('after the start', await taken(app));
    for (const [what, act] of Object.entries(ACTIONS)) {
      await taken(app);
      // As text: the action comes from here, and the page's own rules allow no code made in it.
      const answer: unknown = await win.evaluate(`(${act.toString()})(globalThis.drashti)`);
      const said =
        typeof answer === 'object' && answer !== null && 'ok' in answer && answer.ok === false
          ? JSON.stringify(answer)
          : null;
      if (said !== null) wrong.push(`${what}: ${said}`);
      await letTimePass(win, 1200, 'the lists read again');
      const asked = await taken(app);
      say(what, asked);
      // The ten followed folders, asked at each change of a playlist: together, and the open playlist's rows once.
      if (times(asked, 'i.own_order, i.passage') > 3)
        wrong.push(`${what}: each followed folder's rows alone`);
      if (times(asked, 'FROM audio_playlist_tracks t') > 3) wrong.push(`${what}: each folder's sounds alone`);
    }
  } finally {
    await app.close();
  }
  const { app: again } = await start();
  try {
    const win = await operatorPage(again);
    await operatorReady(win);
    await letTimePass(win, 15_000, 'what follows a start');
    const asked = await taken(again);
    say('the next start, and what follows it', asked);
    if (times(asked, 'SELECT id, deck FROM slides') > 5) wrong.push('each converted file looked for alone');
  } finally {
    await again.close();
  }
  const after = openDatabase(join(userData, 'drashti.sqlite'));
  const indexes = after.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").pluck().all();
  expect(after.pragma('integrity_check', { simple: true })).toBe('ok');
  expect(after.pragma('foreign_key_check')).toEqual([]);
  after.close();
  expect(indexes).toEqual(
    expect.arrayContaining(['playlist_items_by_arrangement', 'elements_by_media', 'slides_designed']),
  );
  expect(wrong).toEqual([]);
});
