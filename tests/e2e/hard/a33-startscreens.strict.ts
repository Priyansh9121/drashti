import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { Display } from 'electron';
import { openDatabase } from '../../../src/main/db/base/database';
import { fillHardLibrary } from '../../../src/main/db/testing/hard-library';
import {
  killApp,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputReady,
  type PageGlobals,
} from '../helpers/helpers';
import { instanceLines } from '../helpers/log-lines';
import { alive, stillRunning, under } from '../helpers/processes';
import { SCREENS } from '../helpers/seeing/hall-looks';

/*
 * alpha.33: starting, quitting and the screens. A computer changes its graphics chip, a dock lets go and takes hold, a
 * projector's cable is loose, the taskbar changes its room, all with a slide up: each screen keeps its own picture on
 * its own page. A quit at any moment of a start ends and leaves nothing running. A start with a library larger than
 * any mandir's is an ordinary start. Electron's display list is replaced in Main; placeholder names only.
 *   A33_SEED=<n>   another order of the loose cable
 */
const PRETEND = 900_000_000;
const SEED = Number(process.env['A33_SEED'] ?? '33');

interface Pretend {
  /** Its id, from the first pretend one. */
  id: number;
  label: string;
  /** Its place across the desktop. */
  place: number;
}
const ONE: Pretend = { id: 0, label: 'Placeholder projector', place: 1 };
const TWO: Pretend = { id: 1, label: 'Placeholder projector', place: 2 };

/** The displays the computer has beside its own, from now on; `tell`: Drashti hears of it. */
const plug = (app: ElectronApplication, list: Pretend[]) =>
  app.evaluate(
    ({ screen }, { list, first }) => {
      const g = globalThis as {
        a33Displays?: Display[];
        drashtiTestDisplays?: (n: number) => void;
      };
      if (!g.a33Displays) {
        const listed = screen.getAllDisplays.bind(screen);
        screen.getAllDisplays = () => [...listed(), ...(g.a33Displays ?? [])];
      }
      const p = screen.getPrimaryDisplay();
      g.a33Displays = list.map(({ id, label, place }) => {
        const at = { x: p.bounds.x + 60 * place, y: p.bounds.y + 60 * place };
        return {
          ...p,
          id: first + id,
          label,
          internal: false,
          bounds: { ...p.bounds, ...at },
          workArea: { ...p.workArea, ...at },
        };
      });
      g.drashtiTestDisplays?.(0);
    },
    { list, first: PRETEND },
  );

/** What each pretend display does, by its id from the first: "0: audience". */
const jobs = (win: Page) =>
  win.evaluate(async (first) => {
    const s = await (globalThis as PageGlobals).drashti.screens.get();
    return s.uses
      .filter((u) => u.displayId >= first && u.screenId !== null)
      .map((u) => `${String(u.displayId - first)}: ${u.role === 'stage' ? 'stage' : 'audience'}`)
      .sort();
  }, PRETEND);

/** Each output's window: its screen's job, where it is, whether it is seen, and when its page was loaded. */
async function outputs(app: ElectronApplication, win: Page) {
  const role = await win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.screens.get()).groups.flatMap((g) =>
      g.screens.map((s) => [s.id, g.role] as const),
    ),
  );
  const roles = new Map<string, string>(role);
  const found = await app.evaluate(({ BrowserWindow, screen }) => {
    const p = screen.getPrimaryDisplay().bounds;
    return Promise.all(
      BrowserWindow.getAllWindows()
        .filter((w) => !w.isDestroyed() && /output\.html\?.*screen=/u.test(w.webContents.getURL()))
        .map(async (w) => ({
          screen: new URL(w.webContents.getURL()).searchParams.get('screen') ?? '',
          place: Math.round((w.getBounds().x - 40 - p.x) / 60),
          seen: w.isVisible(),
          loaded: (await w.webContents.executeJavaScript('performance.timeOrigin')) as number,
        })),
    );
  });
  return found.map((w) => ({ ...w, role: roles.get(w.screen) ?? 'none' })).sort((a, b) => a.place - b.place);
}

/** Drashti with a slide up on two projectors of one model: the first the audience picture's, the second the stage's. */
async function sabha(env: Record<string, string> = {}) {
  const { app, userData } = await launchApp({ ...SCREENS, ...env });
  const win = await operatorPage(app);
  await operatorReady(win);
  await plug(app, [ONE]);
  await expect.poll(() => jobs(win), { timeout: 30_000 }).toEqual(['0: audience']);
  await plug(app, [ONE, TWO]);
  await expect.poll(() => jobs(win), { timeout: 30_000 }).toEqual(['0: audience', '1: stage']);
  await expect
    .poll(async () => (await outputs(app, win)).map((o) => o.seen), { timeout: 30_000 })
    .toEqual([true, true]);
  for (const page of app.windows()) if (/output\.html\?.*screen=/u.test(page.url())) await outputReady(page);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const first = (await d.library.listPresentations())[0]?.id ?? '';
    await d.engine.dispatch({ type: 'goLive', presentationId: first, slideIndex: 0 });
  });
  return { app, win, userData };
}
const kept = (list: Awaited<ReturnType<typeof outputs>>) =>
  list.map(({ role, loaded }) => `${role} ${String(loaded)}`).sort();

test('both projectors known by other ids from one moment to the next (another graphics chip): the same pages, each on its own', async () => {
  test.setTimeout(180_000);
  const { app, win } = await sabha();
  const before = await outputs(app, win);
  await plug(app, [
    { ...ONE, id: 2 },
    { ...TWO, id: 3 },
  ]);
  await expect.poll(() => jobs(win), { timeout: 20_000 }).toEqual(['2: audience', '3: stage']);
  await letTimePass(win, 2000, 'nothing else comes of it');
  const after = await outputs(app, win);
  console.log(`IDS ${JSON.stringify({ before, after })}`);
  expect(kept(after), 'the same pages, never loaded again').toEqual(kept(before));
  expect(after.map((o) => [o.role, o.seen])).toEqual([
    ['audience', true],
    ['stage', true],
  ]);
  await app.close();
});

test('both gone, and back one at a time under other ids, the second first: each shows its own picture again', async () => {
  test.setTimeout(180_000);
  const { app, win } = await sabha();
  const before = await outputs(app, win);
  await plug(app, []);
  await expect.poll(async () => (await outputs(app, win)).map((o) => o.seen)).toEqual([false, false]);
  await plug(app, [{ ...TWO, id: 3 }]);
  await expect.poll(async () => (await outputs(app, win)).filter((o) => o.seen).length).toBe(1);
  const alone = (await outputs(app, win)).filter((o) => o.seen);
  await plug(app, [
    { ...ONE, id: 2 },
    { ...TWO, id: 3 },
  ]);
  await expect.poll(async () => (await outputs(app, win)).filter((o) => o.seen).length).toBe(2);
  const after = await outputs(app, win);
  console.log(`BACK ${JSON.stringify({ alone, after })}`);
  expect(
    alone.map((o) => o.role),
    'the stage’s projector is back alone: the stage’s picture on it',
  ).toEqual(['stage']);
  expect(await jobs(win)).toEqual(['2: audience', '3: stage']);
  expect(kept(after)).toEqual(kept(before));
  await app.close();
});

test(`a loose cable, forty times in and out (seed ${String(SEED)}): one window each, on its own projector, and Next answers all along`, async () => {
  test.setTimeout(240_000);
  const { app, win } = await sabha();
  let r = SEED;
  const chance = (n: number) => (r = (r * 1103515245 + 12345) % 2147483648) % n;
  let slowest = 0;
  for (let i = 0; i < 40; i++) {
    await plug(
      app,
      [ONE, TWO].filter(() => chance(3) > 0),
    );
    slowest = Math.max(
      slowest,
      await win.evaluate(async (index) => {
        const d = (globalThis as PageGlobals).drashti;
        const first = (await d.library.listPresentations())[0]?.id ?? '';
        const from = performance.now();
        await d.engine.dispatch({ type: 'goLive', presentationId: first, slideIndex: index });
        return performance.now() - from;
      }, i % 2),
    );
    await letTimePass(win, 20 + chance(900), 'the cable as it is');
  }
  await plug(app, [ONE, TWO]);
  await expect.poll(async () => (await outputs(app, win)).map((o) => o.seen)).toEqual([true, true]);
  // Longer than a display that went is waited for: nothing closes late.
  await letTimePass(win, 12_000, 'no window kept for a drop closes one that is back');
  const after = await outputs(app, win);
  console.log(`CABLE ${JSON.stringify({ after, slowest })}`);
  expect(after.map((o) => [o.role, o.place, o.seen])).toEqual([
    ['audience', 1, true],
    ['stage', 2, true],
  ]);
  const screens = await win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.screens.get()).groups.map((g) => g.screens.length),
  );
  expect(
    screens.reduce((a, b) => a + b, 0),
    'no screen made beside them',
  ).toBe(2);
  expect(slowest, 'the slowest answer to a slide put up (ms)').toBeLessThan(500);
  await app.close();
});

test('the taskbar’s room changing thirty times in a sabha: no display read again, no window touched; a display plugged in is', async () => {
  test.setTimeout(180_000);
  const { app, win, userData } = await sabha();
  await letTimePass(win, 2000, 'the last reading has ended');
  const readings = () =>
    instanceLines(userData).filter((l) => l.includes('known by their own identity')).length;
  const before = { readings: readings(), outputs: kept(await outputs(app, win)) };
  for (let i = 0; i < 30; i++) {
    await app.evaluate(({ screen }) => {
      screen.emit('display-metrics-changed', {}, screen.getPrimaryDisplay(), ['workArea']);
    });
    await letTimePass(win, i % 3 === 0 ? 400 : 60, 'as people open and close programs');
  }
  await letTimePass(win, 2000, 'a reading would have ended');
  console.log(`ROOM ${JSON.stringify({ before: before.readings, after: readings() })}`);
  expect(readings()).toBe(before.readings);
  expect(kept(await outputs(app, win))).toEqual(before.outputs);
  await plug(app, [ONE]);
  await expect.poll(readings).toBeGreaterThan(before.readings);
  await app.close();
});

test('the laptop’s own display goes down to 1093 × 566 as a projector comes: the controls stand whole on it, and a hand can size them', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const small = { width: 1093, height: 566 };
  const now = () =>
    app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((o) => o.webContents.getURL().includes('index.html'));
      const { x = 0, y = 0, width = 0, height = 0 } = w?.getBounds() ?? {};
      return { at: { x, y, width, height }, least: w?.getMinimumSize() ?? [] };
    });
  const before = await now();
  await app.evaluate(({ screen }, size) => {
    const p = screen.getPrimaryDisplay();
    const to = { ...p, bounds: { ...p.bounds, ...size }, workArea: { ...p.workArea, ...size } };
    screen.getDisplayMatching = () => to;
    screen.emit('display-metrics-changed', {}, to, ['bounds', 'workArea']);
  }, small);
  await expect.poll(async () => (await now()).least[1], { timeout: 10_000 }).toBe(small.height);
  const after = await now();
  console.log(`ROOM GONE ${JSON.stringify({ before, after })}`);
  expect(after.at.width).toBeLessThanOrEqual(small.width);
  expect(after.at.height).toBeLessThanOrEqual(small.height);
  await app.close();
});

/** Asks Drashti to quit in `after` ms, and gives how long its main process took to go then; none of its processes is left. */
async function quits(app: ElectronApplication, what: string, after = 0): Promise<number> {
  const pid = app.process().pid ?? 0;
  /** All it started, as they are seen: a start under way makes more. */
  const helpers = new Map(under(pid).map((p) => [p.pid, p]));
  const from = Date.now() + after;
  // Never waited for: Drashti may be gone before it can answer.
  void app
    .evaluate(async ({ app: drashti }, ms) => {
      // On Main's own turn, not inside this call.
      await new Promise((turn) => setImmediate(turn));
      setTimeout(() => {
        drashti.quit();
      }, ms);
    }, after)
    .catch(() => undefined);
  try {
    await expect
      .poll(
        () => {
          for (const p of under(pid)) helpers.set(p.pid, p);
          return alive(pid);
        },
        { timeout: 15_000 + after, intervals: [50], message: `${what}: it never went` },
      )
      .toBe(false);
    const ms = Date.now() - from;
    await expect
      .poll(() => stillRunning([...helpers.values()]).length, {
        timeout: 5000,
        message: `${what}: left running`,
      })
      .toBe(0);
    return ms;
  } finally {
    if (alive(pid)) await killApp(app);
  }
}

test('quit at every moment of a start: Drashti goes soon, leaves nothing running, and the next start is whole', async () => {
  test.setTimeout(300_000);
  const said: string[] = [];
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-quit-'));
  for (const after of [0, 100, 250, 500, 900, 1500, 2500, 4000]) {
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, userData);
    said.push(
      `${String(after)}: ${String(await quits(app, `quit ${String(after)} ms after its start`, after))}`,
    );
  }
  console.log(`QUIT AT (ms after the start: ms to go) ${said.join(', ')}`);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, userData);
  const win = await operatorPage(app);
  await operatorReady(win);
  const names = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
  );
  expect(names).toBeGreaterThan(0);
  await app.close();
});

test('quit while a projector is away, and in the very moment it comes back: Drashti goes', async () => {
  test.setTimeout(240_000);
  for (const back of [false, true]) {
    const { app, win } = await sabha();
    await plug(app, [TWO]);
    await expect
      .poll(async () => (await outputs(app, win)).filter((o) => o.seen).map((o) => o.role))
      .toEqual(['stage']);
    // Told 300 ms before Drashti follows it: the quit is well under way by then.
    if (back) await plug(app, [ONE, TWO]);
    console.log(`QUIT AWAY ${String(back)}: ${String(await quits(app, `back: ${String(back)}`))} ms`);
  }
});

test('a start with 3,000 presentations, 2,000 songs and 500 playlists: its window as soon as with none, and its quit too', async () => {
  test.setTimeout(600_000);
  const full = join(mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-library-')), 'full.sqlite');
  const db = openDatabase(full);
  fillHardLibrary(db, 1);
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  const PHASES = ['library open', 'engine ready', 'operator window shown', 'operator window drawn'];
  const figures = { small: [] as number[][], full: [] as number[][] };
  const own = { small: [] as number[], full: [] as number[] };
  for (const which of ['small', 'full', 'full', 'small', 'small', 'full'] as const) {
    const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-a33-start-'));
    if (which === 'full') copyFileSync(full, join(userData, 'drashti.sqlite'));
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, userData);
    await operatorReady(await operatorPage(app));
    const at = () =>
      PHASES.map((phase) => {
        const line = instanceLines(userData).find((l) => l.includes(`Start: ${phase}`)) ?? '';
        return Number(/ at (\d+) ms/u.exec(line)?.[1] ?? Number.NaN);
      });
    await expect.poll(() => at().every((ms) => ms > 0), { timeout: 30_000 }).toBe(true);
    figures[which].push(at());
    await quits(app, which);
    const stops = instanceLines(userData).find((l) => l.includes('own stops took')) ?? '';
    own[which].push(Number(/took (\d+) ms/u.exec(stops)?.[1] ?? Number.NaN));
  }
  const least = (runs: number[][], i: number) => Math.min(...runs.map((run) => run[i] ?? Number.NaN));
  const said = PHASES.map((phase, i) => ({
    phase,
    small: least(figures.small, i),
    full: least(figures.full, i),
  }));
  console.log(`START ${JSON.stringify({ said, stops: own })}`);
  for (const { phase, small, full: large } of said)
    expect(large - small, `${phase}: later by (ms) with the full library`).toBeLessThan(700);
  expect(Math.max(...own.full), 'its own stops, with the full library (ms)').toBeLessThan(2000);
});
