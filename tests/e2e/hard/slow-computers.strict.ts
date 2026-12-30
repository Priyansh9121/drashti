import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { appendFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../../src/shared/messages-and-timers/timer-look';
import {
  launchApp,
  letTimePass,
  openLibrary,
  closeLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { oldComputer } from '../helpers/old-computer';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * What a volunteer does all evening, on the computers a mandir has (alpha.32; the owner, 29 Dec 2026: "build tests that
 * would simulate running on slow macs and windows"). In Bold, by a real mouse, with a hall screen: nothing live first,
 * then a show. A31_COMPUTERS names them, with commas between (all of them):
 *   imac2019   the owner's: a graphics chip, its processor held back by its heat (about four times slower than this Mac)
 *   mac2015    an old Intel Mac: Intel's own graphics (Drashti draws as `light`), six times slower
 *   officepc   an office PC: no graphics chip Chromium can use, four times slower; Drashti finds out itself
 *   weakpc     a two-core laptop on a spinning disk: no chip, six times slower
 *   this       this Mac as it is
 * What no switch gives is said in old-computer.ts: a weak graphics chip's own slowness.
 *
 * For each action (ms):
 *   answer    the press to the next frame painted after it
 *   settled   the press until nothing it began moves any more
 *   frame     the longest frame, lost the time in frames over 25 ms, task the longest piece of work
 * One line each in A31_OUT (a .jsonl), with A31_BUILD's name, so that builds can be held side by side. It judges the
 * answers alone, and only with A31_JUDGE=1: 200 ms nothing live, 120 ms for Next.
 */
const CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const COMPUTERS: Readonly<Record<string, { pc: string; env?: Record<string, string> }>> = {
  imac2019: { pc: 'cdp4', env: { ...CHIP, DRASHTI_TEST_BRISK: '1' } },
  mac2015: { pc: 'cdp6', env: { ...CHIP, DRASHTI_TEST_BRISK: '1', DRASHTI_TEST_PERFORMANCE: 'light' } },
  officepc: { pc: 'cdp4,nochip,auto' },
  weakpc: { pc: 'cdp6,nochip,auto,disk10' },
  this: { pc: '', env: CHIP },
};
const wanted = (process.env['A31_COMPUTERS'] ?? Object.keys(COMPUTERS).join(',')).split(',');
const KEPT = process.env['A31_OUT'];
/** A folder of the Mac's list of jobs, or a file by name. */
const OUT = KEPT && existsSync(KEPT) && statSync(KEPT).isDirectory() ? join(KEPT, 'presses.jsonl') : KEPT;
const JUDGED = process.env['A31_JUDGE'] === '1';

interface Seen {
  answer: number;
  settled: number;
  frame: number;
  lost: number;
  task: number;
}
type Watch = typeof globalThis & {
  slow32?: { pressed: number; answer: number; moved: number; frames: number[]; tasks: number[]; on: boolean };
};

/** From here the page watches itself: the first press or key after it, its frames, its work, and what moves. */
const watch = (win: Page) =>
  win.evaluate(() => {
    const seen = {
      pressed: 0,
      answer: 0,
      moved: 0,
      frames: [] as number[],
      tasks: [] as number[],
      on: true,
    };
    (globalThis as Watch).slow32 = seen;
    const press = () => {
      if (seen.pressed > 0) return;
      seen.pressed = performance.now();
      // The frame after the one its handlers ran before has it painted.
      requestAnimationFrame(() => {
        const paints = new MessageChannel();
        paints.port1.onmessage = () => {
          seen.answer = performance.now() - seen.pressed;
        };
        paints.port2.postMessage(null);
      });
    };
    for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, press, { capture: true });
    new PerformanceObserver((list, own) => {
      if (!seen.on) own.disconnect();
      else for (const entry of list.getEntries()) seen.tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
    let last = 0;
    const step = (at: number) => {
      if (!seen.on) {
        for (const kind of ['pointerdown', 'keydown']) removeEventListener(kind, press, { capture: true });
        return;
      }
      if (seen.pressed > 0) {
        if (last > 0) seen.frames.push(at - last);
        // What goes on for ever (a light at rest) is no answer to the press.
        const moves = document
          .getAnimations()
          .some(
            (a) =>
              a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)),
          );
        if (moves || document.querySelector('[data-showpiece]')) seen.moved = performance.now();
      }
      last = at;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
const read = (win: Page): Promise<Seen> =>
  win.evaluate(() => {
    const seen = (globalThis as Watch).slow32;
    if (!seen) throw new Error('nothing was watched');
    seen.on = false;
    const most = (of: number[]) => Math.round(Math.max(0, ...of));
    return {
      answer: Math.round(seen.answer),
      settled: Math.round(Math.max(seen.answer, seen.moved - seen.pressed)),
      frame: most(seen.frames),
      lost: Math.round(seen.frames.reduce((sum, ms) => sum + (ms > 25 ? ms - 16.7 : 0), 0)),
      task: most(seen.tasks),
    };
  });

for (const name of wanted) {
  const computer = COMPUTERS[name];
  if (!computer) throw new Error(`A31_COMPUTERS: no “${name}”`);
  test(`an evening’s presses on ${name}`, async () => {
    test.setTimeout(240_000);
    const old = oldComputer(computer.pc);
    let app: ElectronApplication | null = null;
    const late: string[] = [];
    try {
      ({ app } = await launchApp(
        {
          DRASHTI_WINDOWED_OUTPUTS: '1',
          DRASHTI_TEST_MOTION_AT_START: 'lively',
          ...old.env,
          ...computer.env,
        },
        undefined,
        {},
        old.args,
      ));
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await setUpScreen(win, 'Main Hall', 0);
      await outputReady(await outputPage(app));
      await win.evaluate(
        async (looks) => {
          const { timers } = (globalThis as PageGlobals).drashti;
          for (const [i, look] of looks.entries())
            await timers.create({
              name: `Placeholder ${String(i)}`,
              kind: 'countdown',
              durationMs: 300_000,
              targetTime: null,
              allowsOverrun: false,
              look,
            });
        },
        TIMER_SHOWS.slice(0, 3).map((digits) => ({ ...DEFAULT_TIMER_LOOK, digits })),
      );
      const deck = await makeSlides(
        win,
        'Placeholder slides',
        Array.from({ length: 12 }, () => ({})),
        { kind: 'dissolve', durationMs: 300 },
      );
      // Chosen in the library, as an operator's is: Next is that one's.
      const chosen = (await openLibrary(win))
        .getByTestId('presentation-row')
        .filter({ hasText: 'Placeholder slides' });
      await chosen.click();
      await expect(chosen).toHaveAttribute('aria-current', 'true');
      await closeLibrary(win);
      // What is made ready while the window rests is over.
      await letTimePass(win, 10_000, 'the start is over');
      await old.slow(app);
      await letTimePass(win, 1500, 'the slowed computer at rest');

      const act = async (what: string, go: () => Promise<unknown>, most: number, ms = 1500) => {
        await watch(win);
        await go();
        await letTimePass(win, ms, 'what the press began');
        const seen = await read(win);
        const line = { build: process.env['A31_BUILD'] ?? 'this', computer: name, what, ...seen };
        console.log(JSON.stringify(line));
        if (OUT) appendFileSync(OUT, `${JSON.stringify(line)}\n`);
        if (seen.answer > most) late.push(`${what}: ${String(seen.answer)} ms, not ${String(most)}`);
      };
      const press = async (id: string) => {
        const box = await win.getByTestId(id).first().boundingBox();
        if (!box) throw new Error(`${id} is not in sight`);
        await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      const away = () => win.mouse.move(700, 420);

      for (const round of ['first', 'again']) {
        for (const tool of ['timers', 'messages', 'lower-thirds', 'audio']) {
          await act(`tool ${tool}, ${round}`, () => press(`tool-rail-${tool}`), 200);
          await away();
        }
        await act(`Library opened, ${round}`, () => openLibrary(win), 200, 2000);
        await closeLibrary(win);
        await letTimePass(win, 800, 'the Library is gone');
        await act(
          `to Simple Mode, ${round}`,
          () => win.locator('.console-mode-group').getByRole('button').first().dblclick(),
          200,
          2500,
        );
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        await act(
          `to Pro Mode, ${round}`,
          () => win.locator('.console-mode-group').getByRole('button').first().dblclick(),
          200,
          2500,
        );
        await expect(win.getByTestId('simple-mode')).toHaveCount(0);
        // The tests start in Night: Sunrise first, or the first press would only close the switch.
        for (const stop of ['Sunrise', 'Night']) {
          const at = win.getByTestId('day-switch').first().getByRole('radio', { name: stop, exact: true });
          // On a slowed computer it may close again as it opens: then it is pressed again, as a hand would.
          await expect(async () => {
            if ((await win.getByTestId('day-switch').count()) === 0) await press('day-key');
            await at.hover({ timeout: 3000 });
            await letTimePass(win, 1200, 'the switch is open, the hand on it');
            await expect(at).toBeVisible({ timeout: 100 });
          }).toPass({ timeout: 30_000 });
          await expect(at).not.toBeChecked();
          await act(`colour ${stop}, ${round}`, () => at.click({ timeout: 10_000 }), 200, 2000);
          await expect(at).toBeChecked();
          await away();
          // It closes once the hand has left it.
          await expect(win.getByTestId('day-switch')).toHaveCount(0);
          await letTimePass(win, 700, 'the switch is closed');
        }
      }
      await goLive(win, deck, 0);
      await letTimePass(win, 1500, 'the first slide is up');
      for (let n = 1; n <= 8; n++)
        await act(`Next ${String(n)}`, () => win.keyboard.press('Space'), 120, 500);
      expect((await engineState(win)).layers.slide?.slideIndex, 'eight presses, eight slides').toBe(8);
      if (JUDGED) expect(late, `pressed on ${name}`).toEqual([]);
    } finally {
      await app?.close();
      await old.end();
    }
  });
}
