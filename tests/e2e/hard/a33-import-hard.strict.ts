import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  cpSync,
  existsSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import type { Session } from 'node:inspector';
import type { Worker } from 'node:worker_threads';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ImportReport } from '../../../src/shared/library/import';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import { makeClip } from '../helpers/seeing/hall-looks';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Files brought in several at once (alpha.33), at their worst: 200 of them while Main must answer; something put up in
 * the middle of long videos; a Cancel, a drive pulled out and a full one in the middle; the same file twice. After each
 * the library holds each file once, in the order given, and the media folder holds nothing that no row names.
 *   A33_ONLY=held   the 200 pictures alone (with nothing beside it on the computer: how long Main is held)
 *   A33_PROFILE=1   writes what Main did through the 200 files to A31_OUT
 */
const GB = 1024 ** 3;
const MB = 1024 ** 2;
const HELD_MS = 50;
const LONG = 'Placeholder long kirtan';
const others = (name: string, run: () => Promise<void>) => {
  if (process.env['A33_ONLY'] === 'held') test.skip(name, run);
  else test(name, run);
};

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-import-hard-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Films no two of which are alike, each `bytes` long by an empty box at its end that takes no room on the disk. */
function films(at: string, count: number, bytes: number, name = 'Placeholder film'): string[] {
  mkdirSync(at, { recursive: true });
  return Array.from({ length: count }, (_, n) => {
    const file = makeClip(join(at, `${name} ${String(n + 1)}.mp4`), 'h264', 1 + n);
    const { size } = statSync(file);
    const header = Buffer.alloc(16);
    header.writeUInt32BE(1, 0);
    header.write('free', 4, 'latin1');
    header.writeBigUInt64BE(BigInt(bytes), 8);
    const fd = openSync(file, 'r+');
    writeSync(fd, header, 0, header.length, size);
    ftruncateSync(fd, size + bytes);
    closeSync(fd);
    return file;
  });
}

function photos(at: string, count: number, seed: number): string[] {
  mkdirSync(at, { recursive: true });
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i'],
    `testsrc2=s=2560x1440:r=30,noise=alls=24:allf=t:all_seed=${String(seed)}`,
    ...['-frames:v', String(count), '-q:v', '5', join(at, 'Placeholder photo %03d.jpg')],
  ]);
  if (made.status !== 0) throw new Error(made.stderr.toString());
  return Array.from({ length: count }, (_, n) =>
    join(at, `Placeholder photo ${String(n + 1).padStart(3, '0')}.jpg`),
  );
}

/** One late turn: when, how late, what of it the thread's own work took, and how late a bare thread was meanwhile. */
type Long = [at: number, ms: number, cpu: number, beside: number];
type Held = typeof globalThis & {
  a33held?: { from: number; last: number; long: Long[]; over: boolean };
  a33beside?: Worker;
  a33prof?: Session;
};
/**
 * Main's turns, watched: each time it came 20 ms late or more. Beside it a thread with nothing to do keeps the same
 * time: where that one is late too, the computer was, and not Main.
 */
const watchMain = (app: ElectronApplication, profile: boolean) =>
  app.evaluate(async (_electron, profile) => {
    const g = globalThis as Held;
    const { Worker } = process.getBuiltinModule('node:worker_threads');
    g.a33beside = new Worker(
      `const { parentPort } = require('node:worker_threads');
       const now = () => performance.timeOrigin + performance.now();
       const late = []; let last = now();
       setInterval(() => { const at = now(); if (at - last > 10) late.push([last, at]); last = at; }, 5);
       parentPort.once('message', () => parentPort.postMessage(late));`,
      { eval: true },
    );
    const cpu = () => {
      const { user, system } = process.threadCpuUsage();
      return (user + system) / 1000;
    };
    const begin = () => {
      let used = cpu();
      const now = performance.now();
      const seen: NonNullable<Held['a33held']> = { from: now, last: now, long: [], over: false };
      g.a33held = seen;
      setImmediate(() => {
        const timer = setInterval(() => {
          const at = performance.now();
          const ms = at - seen.last - 5;
          const usedNow = cpu();
          if (ms >= 20) seen.long.push([seen.last, ms, Math.round(usedNow - used), 0]);
          seen.last = at;
          used = usedNow;
          if (seen.over) clearInterval(timer);
        }, 5);
      });
    };
    if (!profile) {
      begin();
      return;
    }
    const { Session } = process.getBuiltinModule('node:inspector');
    const session = (g.a33prof = new Session());
    session.connect();
    await new Promise((r) => session.post('Profiler.enable', r));
    await new Promise((r) => session.post('Profiler.setSamplingInterval', { interval: 1000 }, r));
    await new Promise((r) => session.post('Profiler.start', r));
    begin();
  }, profile);
const heldMain = (app: ElectronApplication) =>
  app.evaluate(async () => {
    const g = globalThis as Held;
    if (!g.a33held) throw new Error('not watched');
    g.a33held.over = true;
    const session = g.a33prof;
    const profile = session
      ? await new Promise<string>((resolve) => {
          session.post('Profiler.stop', (_error, { profile }) => {
            resolve(JSON.stringify(profile));
          });
        })
      : null;
    session?.disconnect();
    delete g.a33prof;
    const beside = g.a33beside;
    const late = await new Promise<[number, number][]>((resolve) => {
      beside?.once('message', resolve);
      beside?.postMessage('over');
    });
    await beside?.terminate();
    const { from } = g.a33held;
    const long = g.a33held.long.map(([last, ms, cpu]): Long => {
      const [begun, over] = [performance.timeOrigin + last, performance.timeOrigin + last + ms + 5];
      const both = late.map(([a, b]) => Math.min(b, over) - Math.max(a, begun) - 5);
      return [Math.round(last - from), Math.round(ms), cpu, Math.round(Math.max(0, ...both))];
    });
    return { long, profile };
  });

/** An import left going in the page. */
type Going = typeof globalThis & { a33over?: Promise<string> };

const bring = (win: Page, paths: string[]): Promise<ImportReport> =>
  win.evaluate(async (paths) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.library.importPaths(paths);
    if (!made.ok) throw new Error(made.message);
    const report = await d.library.getImportReport(made.run.id);
    if (!report) throw new Error('no report');
    return report;
  }, paths);
const mediaOf = (win: Page) =>
  win.evaluate(() =>
    (globalThis as PageGlobals).drashti.library.listMedia().then((m) => m.map((x) => x.name)),
  );
const follow = (win: Page, folder: string) =>
  win.evaluate(
    async (path) =>
      (await (globalThis as PageGlobals).drashti.playlists.createSmartFrom([path])).made[0] ?? '',
    folder,
  );
const rowsOf = (win: Page, id: string) =>
  win.evaluate(
    async (list) => (await (globalThis as PageGlobals).drashti.playlists.items(list)).map((i) => i.label),
    id,
  );

/** What the media folder's folders hold: those that go as they are looked at hold nothing. */
const inside = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
/** The copies under way in the media folder, and the films whole in it. */
const copying = (userData: string) =>
  inside(join(userData, 'Media')).filter((n) => n.startsWith('.importing')).length;
const kept = (userData: string) =>
  inside(join(userData, 'Media'))
    .filter((n) => !n.startsWith('.'))
    .flatMap((n) => inside(join(userData, 'Media', n)))
    .filter((n) => n.endsWith('.mp4')).length;

const baseName = (path: string) => path.split('/').at(-1) ?? '';
const start = async (env: Record<string, string> = {}, userData?: string) => {
  const made = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_TEST_FAKE_DEVICES: '1',
      DRASHTI_TEST_SMART_SCAN_MS: '1000',
      ...env,
    },
    userData,
  );
  const win = await operatorPage(made.app);
  await operatorReady(win);
  return { ...made, win };
};

test('Main never stands still as 200 pictures come in, by hand or in a followed folder', async () => {
  test.setTimeout(6 * 60_000);
  const out = process.env['A31_OUT'];
  const given = photos(join(dir, 'by hand'), 200, 1);
  const folder = join(dir, 'Followed');
  photos(folder, 200, 2);
  const { app, win } = await start();
  try {
    await letTimePass(win, 6000, 'the start is over');
    const profile = process.env['A33_PROFILE'] === '1';
    const watched = async (what: string, go: () => Promise<unknown>) => {
      await watchMain(app, profile);
      const from = Date.now();
      await go();
      const took = Date.now() - from;
      await letTimePass(win, 3000, 'what follows an import');
      const { long, profile: made } = await heldMain(app);
      const longest = Math.max(0, ...long.map(([, ms]) => ms));
      console.log(JSON.stringify({ what, took, longest, long }));
      // Its own work in one turn, whatever else the computer does.
      expect
        .soft(Math.max(0, ...long.map(([, , cpu]) => cpu)), `${what}: Main's own work`)
        .toBeLessThanOrEqual(HELD_MS);
      if (out && made) writeFileSync(join(out, `${what}.cpuprofile`), made);
      return longest;
    };
    const rest = await watched('at rest', () => Promise.resolve());
    const byHand = await watched('200 by hand', async () => {
      const report = await bring(win, given);
      expect(report.items.map((i) => i.sourcePath)).toEqual(given);
      expect(report.totals).toMatchObject({ imported: 200, failed: 0 });
    });
    const followed = await watched('200 in a followed folder', async () => {
      const id = await follow(win, folder);
      await expect
        .poll(() => rowsOf(win, id).then((r) => r.length), { timeout: 180_000, intervals: [1000] })
        .toBe(200);
      expect(await rowsOf(win, id)).toEqual(given.map(baseName));
    });
    console.log(JSON.stringify({ rest, byHand, followed }));
    expect(Math.max(byHand, followed)).toBeLessThanOrEqual(HELD_MS);
  } finally {
    await app.close();
  }
});

others('long videos come in several at once only while nothing is up, and none is lost', async () => {
  test.setTimeout(6 * 60_000);
  const given = films(join(dir, 'films'), 7, 5 * GB);
  const { app, win, userData } = await start();
  try {
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await setUpPlaceholderShow(win);
    const long = await makeSlides(
      win,
      LONG,
      Array.from({ length: 20 }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}` })),
      { kind: 'cut', durationMs: 0 },
    );
    await win.evaluate(
      async ({ list, id }) => {
        const { playlists } = (globalThis as PageGlobals).drashti;
        const at = (await playlists.tree()).find((p) => p.name === list)?.id ?? '';
        const added = await playlists.addItems(at, null, [{ kind: 'presentation', presentationId: id }]);
        if (!added.ok) throw new Error(added.message);
      },
      { list: PLAYLIST, id: long },
    );
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    const slide = slidesOf(win, LONG).nth(0);
    await expect(slide).toBeVisible();
    const seen: { at: number; copying: number; kept: number }[] = [];
    const from = Date.now();
    const look = setInterval(() => {
      const now = { copying: copying(userData), kept: kept(userData) };
      const last = seen.at(-1);
      if (last?.copying !== now.copying || last.kept !== now.kept)
        seen.push({ at: Date.now() - from, ...now });
    }, 10);
    try {
      const over = bring(win, given);
      await expect
        .poll(() => Math.max(0, ...seen.map((s) => s.copying)), { timeout: 60_000 })
        .toBeGreaterThan(1);
      await slide.click();
      await expect(hall.getByText('Placeholder line 1', { exact: true })).toBeVisible();
      const up = Date.now() - from;
      const report = await over;
      console.log(JSON.stringify({ up, over: Date.now() - from }));
      expect(report.items.map((i) => i.sourcePath)).toEqual(given);
      expect(report.totals).toMatchObject({ imported: given.length, failed: 0 });
      // Up for half a second: one at a time from here on.
      const after = seen.filter((s) => s.at > up + 500);
      expect(after.length, 'films still came in after it went up').toBeGreaterThan(0);
      expect(Math.max(0, ...after.map((s) => s.copying))).toBeLessThanOrEqual(1);
    } finally {
      clearInterval(look);
      console.log(JSON.stringify({ seen, now: Date.now() - from }));
    }
    expect((await mediaOf(win)).filter((n) => n.startsWith('Placeholder film')).sort()).toEqual(
      given.map(baseName),
    );
  } finally {
    await app.close();
  }
});

others(
  'the same film twice, a Cancel and a folder gone in the middle leave each file once and nothing half',
  async () => {
    test.setTimeout(6 * 60_000);
    const at = join(dir, 'twice');
    const some = films(at, 5, 3 * GB);
    const [first = ''] = some;
    // Its twin straight after it, and one of another name.
    const twin = join(at, 'Placeholder film 1 again.mp4');
    spawnSync('/bin/cp', ['-c', first, twin]);
    if (!existsSync(twin)) cpSync(first, twin);
    const given = [first, twin, ...some.slice(1)];
    const { app, win, userData } = await start();
    const nothingHalf = async (rows: number) => {
      await expect.poll(() => copying(userData), { timeout: 20_000 }).toBe(0);
      const names = await mediaOf(win);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toHaveLength(rows);
      expect(kept(userData), 'films in the media folder, and rows').toBe(rows);
    };
    try {
      for (const after of [30, 400, 1500]) {
        const run = await win.evaluate((given) => {
          const g = globalThis as PageGlobals & Going;
          const { library } = g.drashti;
          const begun = new Promise<string>((resolve) => {
            const off = library.onImportProgress((p) => {
              off();
              resolve(p.runId);
            });
          });
          g.a33over = library.importPaths(given).then((made) => (made.ok ? made.run.status : 'cancelled'));
          return begun;
        }, given);
        await letTimePass(win, after, 'the import goes on until its Cancel');
        const how = await win.evaluate(async (run) => {
          const g = globalThis as PageGlobals & Going;
          await g.drashti.library.cancelImport(run);
          return g.a33over;
        }, run);
        console.log(JSON.stringify({ after, how, rows: await mediaOf(win), kept: kept(userData) }));
        await nothingHalf((await mediaOf(win)).length);
      }
      const report = await bring(win, given);
      expect(report.items.map((i) => i.sourcePath)).toEqual(given);
      expect(report.totals.failed).toBe(0);
      await nothingHalf(5);

      // A followed folder on a drive pulled out in the middle: back in, all of it is there, in its order.
      const folder = join(dir, 'Pulled');
      const lain = new Date(Date.now() - 3_600_000);
      for (const file of films(folder, 6, 3 * GB + MB, 'Placeholder reel')) utimesSync(file, lain, lain);
      const id = await follow(win, folder);
      await expect.poll(() => copying(userData), { timeout: 30_000, intervals: [5] }).toBeGreaterThan(0);
      renameSync(folder, `${folder} out`);
      await letTimePass(win, 3000, 'the drive is out');
      renameSync(`${folder} out`, folder);
      await expect
        .poll(() => rowsOf(win, id), { timeout: 120_000, intervals: [1000] })
        .toEqual(Array.from({ length: 6 }, (_, n) => `Placeholder reel ${String(n + 1)}.mp4`));
      // Its rows are there long before its films are copied: until none says that it still is.
      await expect
        .poll(
          () =>
            win.evaluate(() =>
              (globalThis as PageGlobals).drashti.library.comingNotes().then((n) => n.length),
            ),
          { timeout: 120_000, intervals: [1000] },
        )
        .toBe(0);
      await nothingHalf(11);
    } finally {
      await app.close();
    }
  },
);

others(
  'a drive that fills as films come in says which did not fit, keeps the others, and nothing half',
  async () => {
    test.skip(process.platform !== 'darwin', 'a small drive is made as a Mac makes one');
    test.setTimeout(6 * 60_000);
    const at = join(dir, 'disk');
    mkdirSync(at);
    const [image, mount] = [join(at, 'small.sparseimage'), join(at, 'mount')];
    mkdirSync(mount);
    const hdiutil = (...args: string[]) => {
      const made = spawnSync('/usr/bin/hdiutil', args);
      if (made.status !== 0) throw new Error(made.stderr.toString());
    };
    const small = ['-type', 'SPARSE', '-size', '3g', '-fs', 'APFS', '-volname', 'Placeholder small'];
    hdiutil('create', ...small, '-quiet', image);
    hdiutil('attach', image, '-nobrowse', '-quiet', '-mountpoint', mount);
    try {
      const userData = join(mount, 'data');
      mkdirSync(userData);
      // Room beside the 2 GB that stay free: for some of them, never for all.
      const given = films(join(dir, 'too many'), 14, 100 * MB);
      const { app, win } = await start({}, userData);
      try {
        const report = await bring(win, given);
        const [came, not] = [
          report.items.filter((i) => i.outcome === 'imported'),
          report.items.filter((i) => i.outcome === 'failed'),
        ];
        console.log(JSON.stringify({ came: came.length, not: not.map((i) => i.issues[0]?.code) }));
        expect(report.items.map((i) => i.sourcePath)).toEqual(given);
        expect(came.length).toBeGreaterThan(2);
        expect(not.length).toBeGreaterThan(2);
        expect(new Set(not.map((i) => i.issues[0]?.code))).toEqual(new Set(['no-space']));
        // Each has its row; those with no room say so, and play from where they are.
        expect((await mediaOf(win)).sort()).toEqual(given.map(baseName).sort());
        const said = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.comingNotes());
        expect(said).toHaveLength(not.length);
        expect(said.every((n) => n.note?.includes('full'))).toBe(true);
        await expect.poll(() => copying(userData)).toBe(0);
        expect(kept(userData)).toBe(came.length);
      } finally {
        await app.close();
      }
    } finally {
      spawnSync('/usr/bin/hdiutil', ['detach', mount, '-force', '-quiet']);
    }
  },
);
