import { test, type ElectronApplication, type Page } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import {
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
  type TimerShow,
} from '../../../src/shared/messages-and-timers/timer-look';
import { madeOf, readProcesses } from '../../soak/meters';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';

/*
 * What Drashti holds in memory (alpha.32; the owner, 29 Dec 2026: "drashti should use up less ram"), as macOS counts it
 * against each process, after each part of an evening: at rest, with a hall screen, with animated timers in the library,
 * with one after another up, and a while after all is cleared. MB; a line each in A31_OUT's folder, `memory.jsonl`.
 * A31_SHOWS: other timers, with commas between.
 */
const SHOWS = (process.env['A31_SHOWS']?.split(',') as TimerShow[] | undefined) ?? [
  'marble',
  'waterfall',
  'hole',
  'lion',
  'penguins',
];

test('what Drashti holds in memory through an evening', async () => {
  test.setTimeout(900_000);
  const wrong = SHOWS.filter((show) => !TIMER_SHOWS.includes(show));
  if (wrong.length > 0) throw new Error(`A31_SHOWS: no ${wrong.join()}`);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await said(app, win, 'the window alone', 20_000);
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  await said(app, win, 'with a hall screen', 30_000, true);
  const ids = await win.evaluate(
    async (looks) => {
      const { timers } = (globalThis as PageGlobals).drashti;
      const made: string[] = [];
      for (const [i, look] of looks.entries()) {
        const timer = await timers.create({
          name: `Placeholder ${String(i)}`,
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
          look,
        });
        if (!timer.ok) throw new Error(timer.message);
        made.push(timer.id);
      }
      return made;
    },
    SHOWS.map((digits) => ({ ...DEFAULT_TIMER_LOOK, digits })),
  );
  await said(app, win, `${String(ids.length)} animated timers ready`, 40_000);
  for (const [i, timerId] of ids.entries()) {
    await win.evaluate(async (timerId) => {
      const { engine } = (globalThis as PageGlobals).drashti;
      await engine.dispatch({ type: 'startTimer', timerId });
      await engine.dispatch({ type: 'showTimer', timerId });
    }, timerId);
    await said(app, win, `${String(SHOWS[i])} up`, 15_000, i === ids.length - 1);
  }
  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
  await said(app, win, 'a while after Clear all', 120_000, true);
  await app.close();
});

async function said(app: ElectronApplication, win: Page, when: string, after: number, whole = false) {
  await letTimePass(win, after, when);
  const all = (await readProcesses(app)).sort((a, b) => b.mb - a.mb);
  const line = {
    build: process.env['A31_BUILD'] ?? 'this',
    when,
    mb: Math.round(all.reduce((sum, p) => sum + p.mb, 0)),
    of: Object.fromEntries(all.map((p, i) => [`${p.name}#${String(i)}`, Math.round(p.mb)])),
  };
  console.log(JSON.stringify(line));
  if (whole)
    for (const p of all.slice(0, 5))
      console.log(
        `  ${p.name}: ${JSON.stringify(Object.fromEntries(Object.entries(await madeOf(p.pid)).slice(0, 7)))}`,
      );
  const out = process.env['A31_OUT'];
  if (out) appendFileSync(out.replace(/[^/]+$/u, 'memory.jsonl'), `${JSON.stringify(line)}\n`);
}
