import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals, SavedLive } from './helpers';
import {
  killApp,
  killMainOnly,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  relaunchApp,
  setUpScreen,
} from './helpers';
import { instanceLines } from './log-lines';
import { type PlaceholderShow, setUpPlaceholderShow } from './placeholder-show';

/*
 * alpha.31, sudden death: Drashti's main process killed (kill -9) at a moment by chance, again and again on the same
 * data folder, while three hands work in it at once: one runs the show, one edits the library and the settings, one
 * imports and backs up. After every kill: each small file is whole or absent, the library is whole, no half media file
 * or backup is taken for a whole one; and the next start opens, says nothing alarming, has every single thing Drashti
 * had said was done, and has the show back as it was up to a second before. One start in four is itself killed.
 *   A31_ROUNDS=100     how many kills        A31_SEED=1     when and what (printed)
 *   A31_MINUTES=8      no new kill after so long: on a busy Mac it ends by itself, and says how many it did
 */
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? '12');
const SEED = Number(process.env['A31_SEED'] ?? '1');
const MINUTES = Number(process.env['A31_MINUTES'] ?? 'Infinity');
/** What of the show a kill may lose: a save comes at most 250 ms after a change, and takes its time to write. */
const SHOW_LOST_MS = 1000;

function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What must be there after the kill: each thing's last value Drashti said was saved, and any it was still saving. */
class Promised {
  private readonly things = new Map<string, unknown[]>();
  async save<T extends { ok: boolean }>(
    name: string,
    value: unknown,
    doIt: () => Promise<T>,
  ): Promise<T | null> {
    const before = this.things.get(name);
    this.things.set(name, [...(before ?? [undefined]), value]);
    const done = await doIt();
    if (done.ok) this.things.set(name, [value]);
    else this.things.set(name, before ?? [undefined]);
    return done.ok ? done : null;
  }
  set(name: string, value: unknown): void {
    this.things.set(name, [value]);
  }
  last(name: string): unknown {
    return this.things.get(name)?.at(-1);
  }
  /** Each thing that is not as promised, in words; what is there now is the promise from here on. */
  wrong(now: Map<string, unknown>): string[] {
    const wrong: string[] = [];
    for (const [name, may] of this.things) {
      const is = now.get(name);
      if (!may.some((v) => JSON.stringify(v) === JSON.stringify(is)))
        wrong.push(
          `${name}: ${JSON.stringify(is)} instead of ${may.map((v) => JSON.stringify(v)).join(' or ')}`,
        );
      this.things.set(name, [is]);
    }
    return wrong;
  }
}

/** A sound of random samples: real, and different every time. */
function wav(file: string, bytes: number): void {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(48_000, 24);
  head.writeUInt32LE(192_000, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes, 40);
  writeFileSync(file, Buffer.concat([head, randomBytes(bytes)]));
}
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Every file under a folder, by its path from it. */
const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    : [];

/** A copy that shares its bytes until one side changes, where the disk can do that. */
const CLONED = { recursive: true, mode: constants.COPYFILE_FICLONE };

/** What is wrong with the files a kill left, read before anything mends them. */
const known = new Map<string, string>();
function wrongOnDisk(dir: string, backups: string): string[] {
  const wrong: string[] = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json') || n.endsWith('.clean')))
    try {
      JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch {
      wrong.push(`${name} is not whole (${String(statSync(join(dir, name)).size)} bytes)`);
    }
  // A copy, so the look itself changes nothing the next start has to put right.
  const look = mkdtempSync(join(tmpdir(), 'drashti-look-'));
  for (const s of ['', '-wal', '-shm'])
    if (existsSync(join(dir, `drashti.sqlite${s}`)))
      cpSync(join(dir, `drashti.sqlite${s}`), join(look, `drashti.sqlite${s}`), CLONED);
  const db = new Database(join(look, 'drashti.sqlite'));
  const whole = db.pragma('integrity_check(1)', { simple: true });
  if (whole !== 'ok') wrong.push(`the library: ${String(whole)}`);
  if ((db.pragma('foreign_key_check') as unknown[]).length > 0)
    wrong.push('the library: a row points at nothing');
  for (const m of db.prepare('SELECT name, path, sha256, bytes FROM media').all() as {
    name: string;
    path: string;
    sha256: string;
    bytes: number;
  }[]) {
    const file = join(dir, 'Media', m.path);
    if (!existsSync(file)) wrong.push(`media “${m.name}” has no file`);
    else {
      if (!known.has(m.path)) known.set(m.path, sha(file));
      if (known.get(m.path) !== m.sha256 || statSync(file).size !== m.bytes)
        wrong.push(`media “${m.name}” is not the file it was made from`);
    }
  }
  db.close();
  rmSync(look, { recursive: true, force: true });
  // Every backup that says it is finished can be put back whole.
  const made = join(backups, 'Drashti scheduled backups');
  for (const name of existsSync(made) ? readdirSync(made) : []) {
    const folder = join(made, name);
    if (name === 'Media' || !existsSync(join(folder, 'backup.json'))) continue;
    try {
      JSON.parse(readFileSync(join(folder, 'backup.json'), 'utf8'));
      const copy = new Database(join(folder, 'drashti.sqlite'), { readonly: true });
      const ok = copy.pragma('quick_check(1)', { simple: true });
      copy.close();
      if (ok !== 'ok') wrong.push(`backup ${name}: ${String(ok)}`);
      const list = JSON.parse(readFileSync(join(folder, 'media.json'), 'utf8')) as { files: string[] };
      for (const path of list.files) {
        const file = join(made, 'Media', path);
        const hash = /([0-9a-f]{64})\.[a-z0-9]+$/u.exec(path)?.[1];
        if (!existsSync(file)) wrong.push(`backup ${name}: ${path} is missing`);
        else if (hash !== undefined && sha(file) !== hash) wrong.push(`backup ${name}: ${path} is not whole`);
      }
    } catch (error) {
      wrong.push(`backup ${name} says it is finished and cannot be read: ${String(error)}`);
    }
  }
  return wrong;
}

interface Up {
  at: number;
  slide: number | null;
  stage: string | null;
  lowerThird: string | null;
  timer: boolean;
}

test(`${String(ROUNDS)} kills at moments by chance (seed ${String(SEED)}): nothing said to be done is lost, and the show goes on`, async () => {
  test.setTimeout(ROUNDS * 60_000 + 180_000);
  const random = chance(SEED);
  const to = (n: number) => Math.floor(random() * n);
  const work = mkdtempSync(join(tmpdir(), 'drashti-kill-'));
  const backups = join(work, 'Backup drive');
  mkdirSync(backups);
  const outputs = { DRASHTI_WINDOWED_OUTPUTS: '1' };
  const promised = new Promised();
  /** What was live, as each change was answered. */
  let up: Up[] = [];
  const now = {
    slide: null as number | null,
    stage: null as string | null,
    lowerThird: null as string | null,
    timer: false,
  };
  const note = () => up.push({ at: Date.now(), ...now });

  let { app, userData } = await launchApp(outputs);
  let win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  await outputReady(await outputPage(app));
  const show: PlaceholderShow = await setUpPlaceholderShow(win, { video: true });
  const timerId = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.timers[0]?.id ?? '',
  );
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
  }, backups);
  await win.evaluate(async () => {
    const b = (globalThis as PageGlobals).drashti.backups;
    const picked = await b.pickFolder();
    const view = await b.view();
    const saved = await b.save({
      ...view.schedule,
      folder: picked.ok ? picked.folder : null,
      keep: 2,
      media: true,
    });
    if (!saved.ok) throw new Error(saved.message);
  });
  const songs: string[] = [];
  let n = 0;

  /** What each hand may do; each answers once Drashti has answered. */
  const live: ((win: Page) => Promise<void>)[] = [
    async (win) => {
      const index = to(show.kirtanOrder.length);
      const done = await win.evaluate(
        async ({ id, index }) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({
            type: 'goLive',
            presentationId: id,
            slideIndex: index,
          }),
        { id: show.kirtanId, index },
      );
      if (done.ok) now.slide = index;
    },
    async (win) => {
      const text = `Placeholder stage ${String(++n)}`;
      const done = await win.evaluate(
        (text) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setStageMessage', text }),
        text,
      );
      if (done.ok) now.stage = text;
    },
    async (win) => {
      const start = random() < 0.7;
      const done = await win.evaluate(
        ({ start, timerId }) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({
            type: start ? 'startTimer' : 'pauseTimer',
            timerId,
          }),
        { start, timerId },
      );
      if (done.ok) now.timer = start;
    },
  ];
  const edit: ((win: Page) => Promise<void>)[] = [
    async (win) => {
      const name = `Placeholder song ${String(++n)}`;
      const words = `Placeholder first line ${String(n)}\n\nPlaceholder second slide`;
      const made = await win.evaluate(
        ({ name, words }) => (globalThis as PageGlobals).drashti.library.newFromWords(name, words),
        { name, words },
      );
      if (!made.ok) return;
      songs.push(made.id);
      promised.set(`song ${made.id}`, name);
    },
    async (win) => {
      const id = songs[to(songs.length)];
      if (id === undefined) return;
      const name = `Placeholder renamed ${String(++n)}`;
      await promised.save(`song ${id}`, name, () =>
        win.evaluate(
          ({ id, name }) => (globalThis as PageGlobals).drashti.library.renamePresentation(id, name),
          { id, name },
        ),
      );
    },
    async (win) => {
      const id = songs[to(songs.length)];
      if (id === undefined) return;
      const order = [...((promised.last('playlist') as string[] | undefined) ?? [])];
      const added = await win.evaluate(
        ({ list, id }) =>
          (globalThis as PageGlobals).drashti.playlists.addItems(list, null, [
            { kind: 'presentation', presentationId: id },
            { kind: 'header', label: 'Placeholder header' },
          ]),
        { list: show.playlistId, id },
      );
      if (added.ok) promised.set('playlist', [...order, ...added.ids]);
    },
    async (win) => {
      const order = [...((promised.last('playlist') as string[] | undefined) ?? [])];
      if (order.length < 2) return;
      const from = to(order.length);
      const [moved = ''] = order.splice(from, 1);
      // To the end: the one place whose number means the same however the others are counted.
      order.push(moved);
      await promised.save('playlist', order, () =>
        win.evaluate(
          ({ list, id, to }) => (globalThis as PageGlobals).drashti.playlists.moveItems(list, [id], to),
          { list: show.playlistId, id: moved, to: order.length },
        ),
      );
    },
    async (win) => {
      const motion = (['calm', 'lively', 'off'] as const)[to(3)] ?? 'calm';
      await promised.save('motion', motion, () =>
        win.evaluate((m) => (globalThis as PageGlobals).drashti.appearance.setMotion(m), motion),
      );
    },
    async (win) => {
      const on = random() < 0.5;
      await promised.save('single keys', on, () =>
        win.evaluate((on) => (globalThis as PageGlobals).drashti.app.setSingleKeys(on), on),
      );
    },
  ];
  const files: ((win: Page) => Promise<void>)[] = [
    async (win) => {
      const dir = join(work, `import ${String(++n)}`);
      mkdirSync(dir);
      const paths = Array.from({ length: 1 + to(6) }, (_, i) =>
        join(dir, `Placeholder sound ${String(n)}-${String(i)}.wav`),
      );
      for (const p of paths) wav(p, 4 * (20_000 + to(random() < 0.15 ? 18_000_000 : 500_000)));
      const names = await win.evaluate(async (paths) => {
        const got = await (globalThis as PageGlobals).drashti.library.importPaths(paths);
        return got.ok
          ? (await (globalThis as PageGlobals).drashti.library.listMedia()).map((m) => m.name)
          : [];
      }, paths);
      for (const name of names) promised.set(`media ${name}`, true);
      rmSync(dir, { recursive: true, force: true });
    },
    async (win) => {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.backups.runNow());
      await letTimePass(win, to(1500), 'the backup goes on');
    },
  ];

  /** What the library holds now, by the promises' names. */
  const holds = async (win: Page): Promise<Map<string, unknown>> => {
    const got = await win.evaluate(async (list) => {
      const d = (globalThis as PageGlobals).drashti;
      return {
        songs: (await d.library.listPresentations()).map((p) => [`song ${p.id}`, p.name] as const),
        media: (await d.library.listMedia()).map((m) => [`media ${m.name}`, true] as const),
        playlist: (await d.playlists.items(list)).map((i) => i.id),
        motion: (await d.appearance.view()).motion,
        singleKeys: await d.app.singleKeys(),
      };
    }, show.playlistId);
    return new Map<string, unknown>([
      ...got.songs,
      ...got.media,
      ['playlist', got.playlist],
      ['motion', got.motion],
      ['single keys', got.singleKeys],
    ]);
  };
  for (const [name, value] of await holds(win)) promised.set(name, value);

  const wrong: string[] = [];
  const saidAtStart = new Map<string, number>();
  let lostMost = 0;
  let slowest = 0;
  let kills = 0;
  const begun = Date.now();
  for (let round = 1; round <= ROUNDS && Date.now() - begun < MINUTES * 60_000; round++) {
    const say = (what: string) => {
      wrong.push(`round ${String(round)}: ${what}`);
      console.log(`round ${String(round)}: WRONG: ${what}`);
    };
    // ---- three hands, and the kill --------------------------------------------
    up = up.slice(-1);
    let over = false;
    const isOver = () => over;
    const did: string[] = [];
    const hand = async (what: string, jobs: ((win: Page) => Promise<void>)[], pause: number) => {
      while (!isOver()) {
        const k = to(jobs.length);
        try {
          await jobs[k]?.(win);
          did.push(`${what}${String(k)}`);
          if (what === 'live') note();
          if (!isOver()) await letTimePass(win, to(pause), 'a hand between two things');
        } catch (error) {
          // The kill in the middle of it: neither done nor refused.
          if (!isOver() && !/closed|crashed|destroyed/iu.test(String(error))) throw error;
          return;
        }
      }
    };
    const hands = [hand('live', live, 250), hand('edit', edit, 120), hand('files', files, 200)];
    await letTimePass(win, 200 + to(4000), 'the moment of the kill');
    over = true;
    const alone = random() < 0.5;
    const killedAt = Date.now();
    await (alone ? killMainOnly(app) : killApp(app));
    await Promise.all(hands);
    for (const w of wrongOnDisk(userData, backups)) say(w);

    // ---- one start in four is killed as well ----------------------------------
    let startsKilled = 0;
    while (random() < 0.25 && startsKilled < 3) {
      const starting = await relaunchApp(userData, outputs);
      const first = starting.app.windows()[0] ?? (await starting.app.firstWindow());
      await letTimePass(first, to(2500), 'the start going on').catch(() => undefined);
      await killApp(starting.app);
      startsKilled++;
      for (const w of wrongOnDisk(userData, backups)) say(`after a killed start: ${w}`);
    }

    // ---- the next start -------------------------------------------------------
    const began = Date.now();
    ({ app, userData } = await relaunchApp(userData, outputs));
    win = await operatorPage(app);
    await operatorReady(win);
    const took = Date.now() - began;
    slowest = Math.max(slowest, took);
    for (const w of promised.wrong(await holds(win))) say(w);
    const back = await win.evaluate(async (timerId) => {
      const s = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
      return {
        slide: s.layers.slide?.slideIndex ?? null,
        stage: (s as { stageMessage?: string | null }).stageMessage ?? null,
        timer: s.timers.find((t) => t.id === timerId)?.startedAt != null,
      };
    }, timerId);
    const saved = existsSync(join(userData, 'live-state.json'))
      ? (JSON.parse(readFileSync(join(userData, 'live-state.json'), 'utf8')) as SavedLive)
      : {};
    // As it was at any moment from a second before the kill on.
    const from = up.findLastIndex((u) => u.at <= killedAt - SHOW_LOST_MS);
    const may = up.slice(Math.max(0, from));
    const match = may.findLast(
      (u) => u.slide === back.slide && u.stage === back.stage && u.timer === back.timer,
    );
    if (may.length > 0 && !match) {
      const ever = up.findLast(
        (u) => u.slide === back.slide && u.stage === back.stage && u.timer === back.timer,
      );
      say(
        `the show came back as ${JSON.stringify(back)}, ${ever ? `as it was ${String(killedAt - ever.at)} ms before the kill` : 'as it had not been in this run'}; it was ${JSON.stringify(may.at(-1))}; saved ${JSON.stringify({ slide: saved.slide?.slideIndex, stage: saved.stageMessage })}`,
      );
    } else if (match) {
      const next = up[up.indexOf(match) + 1];
      if (next) lostMost = Math.max(lostMost, killedAt - next.at);
    }
    await outputReady(await outputPage(app)).catch((error: unknown) => {
      say(`no picture on the screen: ${String(error).slice(0, 200)}`);
    });
    const left = filesUnder(join(userData, 'Media')).filter((f) =>
      /^\.(importing|converting|originals)/u.test(f),
    );
    if (left.length > 0) say(`left in the media folder: ${left.join(', ')}`);
    const lines = instanceLines(userData).filter((l) => l.includes('[error]'));
    if (lines.length > 0) say(`errors in the start's log: ${lines.map((l) => l.slice(0, 200)).join(' | ')}`);
    for (const text of await win.evaluate(() =>
      [...document.querySelectorAll('[role="alert"],[role="status"],[role="alertdialog"],[role="dialog"]')]
        .map((e) => e.textContent.replace(/\d+/gu, '#').trim().slice(0, 240))
        .filter(Boolean),
    ))
      saidAtStart.set(text, (saidAtStart.get(text) ?? 0) + 1);
    Object.assign(now, { slide: back.slide, stage: back.stage, timer: back.timer });
    note();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.dismissRecovery());
    console.log(
      `round ${String(round)}: ${alone ? 'main alone' : 'all of it'} killed after ${String(did.length)} things (${String(did.filter((d) => d.startsWith('files')).length)} of files), ${String(startsKilled)} starts killed, open again in ${String(took)} ms`,
    );
    kills++;
  }
  console.log(
    `seed ${String(SEED)}: ${String(kills)} kills, ${String(wrong.length)} things wrong, slowest start ${String(slowest)} ms, most of the show lost ${String(lostMost)} ms`,
  );
  for (const [text, times] of saidAtStart) console.log(`said ${String(times)} times: ${text}`);
  await closeQuietly(app);
  rmSync(work, { recursive: true, force: true });
  expect(wrong, wrong.join('\n')).toEqual([]);
});

/*
 * The first starts of a library alpha.30 left, after a crash with a slide live. The first start makes a list of the
 * slides whose import was cut short (the index slides_preparing), and for that reads every deck there is, before its
 * window comes; one library in three is also put in order first, in a process of its own (library/in-order.ts). The
 * kills come by chance in the first 3 s of a start, or, most of them until the list is made, in the first third of a
 * second after it opened the library: the list of 9,900 decks is made there.
 */
test(`the first starts of an old library killed at moments by chance (seed ${String(SEED)}): it is whole after each, and the start that is let be has all of it and the show`, async () => {
  test.setTimeout(ROUNDS * 60_000 + 180_000);
  const DECKS = Number(process.env['A31_DECKS'] ?? '9900');
  const random = chance(SEED);
  const to = (n: number) => Math.floor(random() * n);
  const outputs = { DRASHTI_WINDOWED_OUTPUTS: '1' };
  const work = mkdtempSync(join(tmpdir(), 'drashti-first-'));
  const old = join(work, 'old');
  const clone = (from: string, name: string) => {
    const dir = join(work, name);
    // Never its log (each start's own is read here), nor the lock of a Drashti that is gone.
    cpSync(from, dir, { ...CLONED, filter: (f) => !/[/\\](?:logs|Singleton\w+)$/u.test(f) });
    return dir;
  };

  // ---- the old library ------------------------------------------------------
  const first = await launchApp(outputs);
  const win = await operatorPage(first.app);
  await operatorReady(win);
  await setUpScreen(win);
  await outputReady(await outputPage(first.app));
  const show = await setUpPlaceholderShow(win);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 2,
      }),
    show.kirtanId,
  );
  const live = join(first.userData, 'live-state.json');
  await expect
    .poll(() => (existsSync(live) ? (JSON.parse(readFileSync(live, 'utf8')) as SavedLive) : {}).slide?.slideIndex)
    .toBe(2);
  const { env, exe } = await first.app.evaluate(() => ({ env: { ...process.env }, exe: process.execPath }));
  // Every copy of its folder is still this computer's: the list would refuse another's.
  const access = { standIn: first.access, hardwareId: env['DRASHTI_TEST_HARDWARE_ID'] ?? '' };
  await killApp(first.app);
  const db = new Database(join(first.userData, 'drashti.sqlite'));
  db.exec('DROP INDEX IF EXISTS slides_preparing');
  const deck = JSON.stringify({
    steps: [{ clipId: 'placeholder', clipMs: 1900, lastId: 'placeholder-last' }],
    media: [],
    words: 'placeholder '.repeat(2500),
  });
  const libraryId = db.prepare('SELECT id FROM libraries LIMIT 1').pluck().get();
  db.transaction(() => {
    const p = db.prepare('INSERT INTO presentations (id, library_id, name) VALUES (?, ?, ?)');
    const g = db.prepare(`INSERT INTO slide_groups (id, presentation_id, name, position) VALUES (?, ?, '', 0)`);
    const s = db.prepare('INSERT INTO slides (id, group_id, position, deck) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < DECKS; i++) {
      const talk = `talk ${String(Math.floor(i / 100))}`;
      if (i % 100 === 0) {
        p.run(talk, libraryId, `Placeholder ${talk}`);
        g.run(`${talk} group`, talk);
      }
      s.run(`${talk} slide ${String(i % 100)}`, `${talk} group`, i % 100, deck);
    }
  })();
  db.pragma('wal_checkpoint(TRUNCATE)');
  // Its newest change is in the journal alone, as after a crash: an import cut short.
  db.prepare(`UPDATE slides SET deck = json_set(deck, '$.preparing', json('true')) WHERE id = 'talk 0 slide 50'`).run();
  clone(first.userData, 'old');
  db.close();

  /** What the library in `dir` holds, and whether the list is made; read from a copy. */
  const holds = (dir: string) => {
    const look = mkdtempSync(join(tmpdir(), 'drashti-look-'));
    for (const s of ['', '-wal'])
      if (existsSync(join(dir, `drashti.sqlite${s}`)))
        cpSync(join(dir, `drashti.sqlite${s}`), join(look, `drashti.sqlite${s}`), CLONED);
    const db = new Database(join(look, 'drashti.sqlite'));
    const one = (sql: string) => db.prepare(sql).pluck().get() as number;
    const has = {
      made: one(`SELECT count(*) FROM sqlite_master WHERE name = 'slides_preparing'`) === 1,
      cutShort: one(`SELECT count(*) FROM slides WHERE id = 'talk 0 slide 50' AND deck IS NOT NULL`) === 1,
      all: {
        presentations: one('SELECT count(*) FROM presentations WHERE deleted_at IS NULL'),
        slides: one('SELECT count(*) FROM slides'),
        // All but the one cut short, which is a picture alone once a start has seen it.
        decks: one(`SELECT count(*) FROM slides WHERE deck = (SELECT deck FROM slides WHERE id = 'talk 0 slide 1')`),
      },
    };
    db.close();
    rmSync(look, { recursive: true, force: true });
    return has;
  };
  const before = holds(old);
  expect(before, 'the old library has no list yet, and an import cut short').toMatchObject({
    made: false,
    cutShort: true,
    all: { decks: DECKS - 1 },
  });

  const wrong: string[] = [];
  const said = new Map<string, number>();
  const cameTo = { 'before the library': 0, 'while the list was made': 0, 'after the list': 0 };
  let kills = 0;
  let inOrder = 0;
  let slowest = 0;
  let round = 0;
  const begun = Date.now();
  while (++round <= ROUNDS && Date.now() - begun < MINUTES * 60_000) {
    const dir = clone(old, `round ${String(round)}`);
    const say = (what: string) => {
      wrong.push(`round ${String(round)}: ${what}`);
      console.log(`round ${String(round)}: WRONG: ${what}`);
    };
    const mend = random() < 1 / 3;
    if (mend) {
      const db = new Database(join(dir, 'drashti.sqlite'));
      db.prepare(`INSERT INTO app_meta (key, value) VALUES ('indexes.anew', 1)`).run();
      db.close();
      inOrder++;
    }
    const at: string[] = [];
    let made = false;
    for (let k = 1 + to(6); k > 0; k--) {
      rmSync(join(dir, 'logs'), { recursive: true, force: true });
      const opened = () =>
        existsSync(join(dir, 'logs')) &&
        instanceLines(dir).some((l) => l.includes('Start: library open at '));
      // Started by itself, never by Playwright, which first has it for itself after a second or so.
      const child = spawn(exe, [process.env['DRASHTI_E2E_APP_DIR'] ?? '.'], {
        env: { ...env, DRASHTI_USER_DATA_DIR: dir },
        detached: true,
        stdio: 'ignore',
      });
      const gone = new Promise((resolve) => child.once('exit', resolve));
      let from = Date.now();
      let when = to(3000);
      if (random() < (made ? 0.2 : 0.85)) {
        await expect.poll(opened, { timeout: 60_000, intervals: [5] }).toBe(true);
        from = Date.now();
        when = to(350);
      }
      await expect
        .poll(() => Date.now() - from, { timeout: 10_000, intervals: [5] })
        .toBeGreaterThanOrEqual(when);
      const alone = random() < 0.5;
      if (child.exitCode !== null) say(`a start ended by itself (${String(child.exitCode)})`);
      else process.kill(alone ? (child.pid ?? 0) : -(child.pid ?? 0), 'SIGKILL');
      await gone;
      kills++;
      const has = holds(dir);
      made = has.made;
      const place = made ? 'after the list' : opened() ? 'while the list was made' : 'before the library';
      cameTo[place]++;
      at.push(place);
      for (const w of wrongOnDisk(dir, work)) say(`after a killed start (${place}): ${w}`);
      if (JSON.stringify(has.all) !== JSON.stringify(before.all))
        say(`after a killed start (${place}): ${JSON.stringify(has.all)} instead of ${JSON.stringify(before.all)}`);
    }

    // ---- the start that is let be ---------------------------------------------
    const began = Date.now();
    const { app } = await relaunchApp(dir, outputs, access);
    const win = await operatorPage(app);
    await operatorReady(win);
    const took = Date.now() - began;
    slowest = Math.max(slowest, took);
    const back = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return {
        slide: (await d.engine.snapshot()).state.layers.slide?.slideIndex ?? null,
        talks: (await d.library.listPresentations()).filter((p) => p.name.startsWith('Placeholder talk')).length,
      };
    });
    if (back.slide !== 2) say(`the show came back at slide ${String(back.slide)}, not the third`);
    if (back.talks !== Math.ceil(DECKS / 100)) say(`${String(back.talks)} talks in the list`);
    await outputReady(await outputPage(app)).catch((error: unknown) => {
      say(`no picture on the screen: ${String(error).slice(0, 200)}`);
    });
    const errors = instanceLines(dir).filter((l) => l.includes('[error]'));
    if (errors.length > 0) say(`errors in the start's log: ${errors.map((l) => l.slice(0, 200)).join(' | ')}`);
    for (const text of await win.evaluate(() =>
      [...document.querySelectorAll('[role="alert"],[role="status"],[role="alertdialog"],[role="dialog"]')]
        .map((e) => e.textContent.replace(/\d+/gu, '#').trim().slice(0, 240))
        .filter(Boolean),
    ))
      said.set(text, (said.get(text) ?? 0) + 1);
    await closeQuietly(app);
    const has = holds(dir);
    if (!has.made) say('the start that was let be made no list');
    if (has.cutShort) say('the slide of the import cut short still waits for its animations');
    if (JSON.stringify(has.all) !== JSON.stringify(before.all))
      say(`in the end: ${JSON.stringify(has.all)} instead of ${JSON.stringify(before.all)}`);
    for (const w of wrongOnDisk(dir, work)) say(`in the end: ${w}`);
    rmSync(dir, { recursive: true, force: true });
    console.log(
      `round ${String(round)}${mend ? ', put in order first' : ''}: killed ${at.join(', ')}; open in ${String(took)} ms`,
    );
  }
  console.log(
    `seed ${String(SEED)}: ${String(kills)} killed starts of ${String(round - 1)} old libraries (${String(inOrder)} put in order first), ${JSON.stringify(cameTo)}, ${String(wrong.length)} things wrong, slowest start ${String(slowest)} ms`,
  );
  for (const [text, times] of said) console.log(`said ${String(times)} times: ${text}`);
  rmSync(work, { recursive: true, force: true });
  expect(wrong, wrong.join('\n')).toEqual([]);
  expect(cameTo['while the list was made'], 'some kills came while the list was made').toBeGreaterThan(0);
});

const closeQuietly = (app: ElectronApplication) => app.close();
