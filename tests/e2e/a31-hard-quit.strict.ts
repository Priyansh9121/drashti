import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { networkOn } from './devices';
import {
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slidesOf,
  type PageGlobals,
} from './helpers';
import { logText } from './log-lines';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { alive, type Proc, stillRunning, under } from './processes';

/*
 * alpha.31, sudden death: a quit that never ends, and an error that feeds itself. A sabha is live; one of Drashti's
 * processes stands still (stopped by the system, as a hung graphics chip or a dead disk holds one), or a window's page
 * never answers again, and the volunteer quits: Drashti must be gone within the promise. And with an error of the main
 * process that comes again and again, or the place of its log gone, the show must stay quick and the log small.
 */
/** What a volunteer waits before he pulls the plug: the stream's 5 s and the source's 5 s included. */
const QUIT_MS = 15_000;
/** With a process that stands still: the last deadline (30 s, quit-deadline.ts), its second, and a crowded computer. */
const DEADLINE_MS = 45_000;

interface Live {
  app: ElectronApplication;
  win: Page;
  userData: string;
  pid: number;
}
async function live(): Promise<Live> {
  const { app, userData } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  await outputReady(await outputPage(app));
  await networkOn(win);
  await setUpPlaceholderShow(win, { video: true });
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(1).click();
  return { app, win, userData, pid: await app.evaluate(() => process.pid) };
}

/** Ask Drashti to quit, or press its window's own X; and how long until its main process has gone (null: not within it). */
async function quitTime({ app, pid }: Live, within = QUIT_MS, x = false): Promise<number | null> {
  await app.evaluate(({ app: drashti, BrowserWindow }, x) => {
    const operator = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'));
    setImmediate(() => {
      if (x) operator?.close();
      else drashti.quit();
    });
  }, x);
  const asked = Date.now();
  await expect
    .poll(() => alive(pid), { timeout: within, intervals: [100] })
    .toBe(false)
    .catch(() => undefined);
  return alive(pid) ? null : Date.now() - asked;
}

/** What each of Drashti's processes is, by its number, as Electron names it. */
const named = (app: ElectronApplication) =>
  app.evaluate(({ app: drashti, BrowserWindow }) => {
    const pages = new Map(
      BrowserWindow.getAllWindows().map((w) => [
        w.webContents.getOSProcessId(),
        /([a-z-]+)\.html/u.exec(w.webContents.getURL())?.[1] ?? 'page',
      ]),
    );
    return drashti
      .getAppMetrics()
      .filter((m) => m.type !== 'Browser')
      .map((m) => ({ pid: m.pid, name: pages.get(m.pid) ?? m.name ?? m.serviceName ?? m.type }));
  });

test('its graphics process standing still, and its window closed by its own X: Drashti still quits', async () => {
  test.skip(process.platform === 'win32', 'Windows cannot stop a process from outside this way');
  test.setTimeout(180_000);
  const l = await live();
  let helpers: Proc[] = [];
  try {
    helpers = under(l.pid);
    const held = (await named(l.app)).filter((p) => p.name === 'GPU').map((p) => p.pid);
    expect(held, 'the graphics process').toHaveLength(1);
    for (const pid of held) process.kill(pid, 'SIGSTOP');
    const ms = await quitTime(l, DEADLINE_MS, true);
    console.log(
      `GPU standing still, by the X: ${ms === null ? 'NEVER QUIT' : `gone after ${String(ms)} ms`}`,
    );
    expect(ms, `Drashti had not gone ${String(DEADLINE_MS)} ms after its window was closed`).not.toBeNull();
  } finally {
    if (alive(l.pid)) await killApp(l.app);
    for (const p of stillRunning(helpers))
      try {
        process.kill(p.pid, 'SIGKILL');
      } catch {
        // Gone since.
      }
  }
});

test('with any one of its processes standing still, Drashti still quits', async () => {
  test.skip(process.platform === 'win32', 'Windows cannot stop a process from outside this way');
  test.setTimeout(900_000);
  const names = async () => {
    const l = await live();
    try {
      return [...new Set((await named(l.app)).map((p) => p.name))];
    } finally {
      await killApp(l.app);
    }
  };
  const wrong: string[] = [];
  for (const name of await names()) {
    const l = await live();
    let helpers: Proc[] = [];
    const held = (await named(l.app)).filter((p) => p.name === name).map((p) => p.pid);
    try {
      helpers = under(l.pid);
      for (const pid of held) process.kill(pid, 'SIGSTOP');
      const ms = await quitTime(l, DEADLINE_MS);
      const left = stillRunning(helpers).filter((p) => !held.includes(p.pid));
      console.log(
        `${name} (${String(held.length)}) standing still: ${ms === null ? 'NEVER QUIT' : `gone after ${String(ms)} ms`}; left running: ${left.map((p) => p.name).join(', ') || 'none'}; held ones left: ${String(held.filter(alive).length)}`,
      );
      if (held.length === 0) wrong.push(`${name}: not found the second time`);
      if (ms === null)
        wrong.push(`${name} standing still: Drashti had not gone ${String(DEADLINE_MS)} ms after Quit`);
    } finally {
      if (alive(l.pid)) await killApp(l.app);
      for (const p of stillRunning(helpers))
        try {
          process.kill(p.pid, 'SIGKILL');
        } catch {
          // Gone since.
        }
    }
  }
  expect(wrong).toEqual([]);
});

for (const which of ['operator', 'output'] as const)
  test(`the ${which} window's page never answers again: Drashti still quits`, async () => {
    test.setTimeout(180_000);
    const l = await live();
    try {
      const page = which === 'operator' ? l.win : await outputPage(l.app);
      // Never awaited: the page never comes back.
      page
        .evaluate(() => {
          for (;;);
        })
        .catch(() => undefined);
      const ms = await quitTime(l);
      console.log(`${which} hung: ${ms === null ? 'NEVER QUIT' : `gone after ${String(ms)} ms`}`);
      expect(ms, `${which} hung: Drashti had not gone ${String(QUIT_MS)} ms after Quit`).not.toBeNull();
    } finally {
      if (alive(l.pid)) await killApp(l.app);
    }
  });

/** The main process: the longest it kept anything waiting over `ms`, and the processor time it used in that time. */
const mainOver = (app: ElectronApplication, ms: number) =>
  app.evaluate(
    (_electron, ms) =>
      new Promise<{ longest: number; cpu: number }>((resolve) => {
        // On Main's own turn (e2e-main-evaluate.test.ts): a timer started inside the call itself can hang Main.
        setImmediate(() => {
          const cpu = process.cpuUsage();
          const from = performance.now();
          let last = from;
          let longest = 0;
          const tick = setInterval(() => {
            const now = performance.now();
            longest = Math.max(longest, now - last - 5);
            last = now;
            if (now - from < ms) return;
            clearInterval(tick);
            const used = process.cpuUsage(cpu);
            resolve({ longest, cpu: (used.user + used.system) / 1000 / (now - from) });
          }, 5);
        });
      }),
    ms,
  );

const ERROR_EVERY_MS = 20;
for (const logGone of [false, true])
  test(`an error in the main process every ${String(ERROR_EVERY_MS)} ms${logGone ? ', its log and data folder gone' : ''}: the show stays quick, the log small, and it quits`, async () => {
    test.setTimeout(180_000);
    const l = await live();
    const away = `${l.userData}-away`;
    try {
      const calm = await mainOver(l.app, 5000);
      if (logGone) {
        // The disk it is on is pulled out: every path in it is wrong from now on.
        renameSync(l.userData, away);
        writeFileSync(l.userData, 'no folder');
      }
      const lettersBefore = logGone ? 0 : logText(l.userData).length;
      await l.app.evaluate((_electron, every) => {
        setImmediate(() => {
          setInterval(() => {
            throw new Error('Placeholder error that comes again');
          }, every);
        });
      }, ERROR_EVERY_MS);
      const during = await mainOver(l.app, 15_000);
      const letters = logGone ? 0 : logText(l.userData).length - lettersBefore;
      console.log(
        `log gone ${String(logGone)}: calm longest ${calm.longest.toFixed(1)} ms, cpu ${calm.cpu.toFixed(3)}; during longest ${during.longest.toFixed(1)} ms, cpu ${during.cpu.toFixed(3)}; ${String(letters)} letters of log in 15 s`,
      );
      // The hall goes on: the next slide goes up as ever.
      await slidesOf(l.win, KIRTAN).nth(2).click();
      await expect
        .poll(() =>
          l.win.evaluate(
            async () =>
              (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slideIndex,
          ),
        )
        .toBe(2);
      expect.soft(letters, 'the log of the same error, in letters over 15 s').toBeLessThan(60_000);
      expect.soft(during.cpu, 'the part of a processor the same error takes').toBeLessThan(calm.cpu + 0.05);
      const ms = await quitTime(l);
      expect(ms, 'Drashti quits all the same').not.toBeNull();
    } finally {
      if (alive(l.pid)) await killApp(l.app);
      if (logGone) {
        rmSync(l.userData, { recursive: true, force: true });
        renameSync(away, l.userData);
      }
    }
  });

test('started by a program that goes away at once, and asked to go by the system: Drashti quits', async () => {
  test.skip(process.platform === 'win32', 'Windows has no such request to a process');
  test.setTimeout(120_000);
  // As launchApp starts it, but with no test program attached: Node waits for a debugger at a process's very end.
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  const env = await first.app.evaluate(() => ({ ...process.env }));
  const program = await first.app.evaluate(() => process.execPath);
  await first.app.close();
  const child = spawn(program, [process.env['DRASHTI_E2E_APP_DIR'] ?? '.'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const pid = child.pid ?? 0;
  try {
    child.stdout.destroy();
    child.stderr.destroy();
    const starts = () => logText(first.userData).split('Start: operator window drawn').length;
    const before = starts();
    await expect.poll(starts, { timeout: 60_000, message: 'it did not start' }).toBeGreaterThan(before);
    process.kill(pid, 'SIGTERM');
    const asked = Date.now();
    await expect
      .poll(() => alive(pid), { timeout: QUIT_MS, message: 'Drashti said Quitting and never quit' })
      .toBe(false);
    console.log(`started by a program that has gone: gone after ${String(Date.now() - asked)} ms`);
    expect(logText(first.userData)).toContain("Quit: Drashti's own stops took");
  } finally {
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
});
