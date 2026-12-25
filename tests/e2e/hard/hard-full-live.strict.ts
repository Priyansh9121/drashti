import { expect, test } from '@playwright/test';
import { type ChildProcess, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  fsyncSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../../src/shared/messages-and-timers/timer-look';
import { hallReady, keep, NEW, start } from './upgrade/hard-upgrade-run';
import { outputPage, setUpScreen, type PageGlobals } from '../helpers/helpers';
import { goLive, makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * The computer's disk fills while a show is live (alpha.31's hard testing): something else on the computer fills it, a
 * download or a film. Drashti goes on, its hall too, and it quits as always. The data folder is on a small disk image of
 * its own, never this Mac's disk. How it is run: hard-upgrade.strict.ts.
 */

/** Chromium's caches kept as a mapped file, by the name of their folder. */
function mapped(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return mapped(path);
    return entry.name === 'index' || /^data_\d$/u.test(entry.name) ? [path] : [];
  });
}

test('the disk fills while a show is live: the show goes on, and Drashti quits as always', async () => {
  test.skip(process.platform !== 'darwin', 'a disk image is a Mac’s');
  test.setTimeout(420_000);
  const home = mkdtempSync(join(tmpdir(), 'drashti-a31-full-'));
  const image = join(home, 'small.dmg');
  const disk = join(home, 'disk');
  mkdirSync(disk);
  execFileSync('hdiutil', ['create', '-size', '400m', '-fs', 'APFS', '-volname', 'x10live', '-quiet', image]);
  execFileSync('hdiutil', ['attach', image, '-nobrowse', '-quiet', '-mountpoint', disk]);
  const running: ChildProcess[] = [];
  try {
    const userData = join(disk, 'data');
    mkdirSync(userData);
    const { app, win } = await start(NEW, userData);
    const child = app.process();
    running.push(child);
    const how = () =>
      child.signalCode ?? (child.exitCode === null ? 'on' : `ended, ${String(child.exitCode)}`);
    await setUpScreen(win, 'Placeholder big screen');
    const hall = await outputPage(app);
    await hallReady(hall);
    const id = await makeSlides(
      win,
      'Placeholder sabha',
      [{ words: 'Placeholder one' }, { words: 'Placeholder two' }],
      { kind: 'dissolve', durationMs: 300 },
    );
    const timerId = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs: 600_000,
        targetTime: null,
        allowsOverrun: false,
      });
      return made.ok ? made.id : '';
    });
    expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
    console.log(
      `caches: ${mapped(userData)
        .map((path) => path.slice(userData.length + 1))
        .join(', ')}`,
    );
    const filler = join(disk, 'filler');
    /** Whatever room there is now, taken: Chromium throws a cache away and Drashti a file, and there is some again. */
    const fill = () => {
      let took = 0;
      for (const size of [1 << 20, 4096])
        try {
          for (;;) {
            appendFileSync(filler, Buffer.alloc(size, 7));
            took += size;
          }
        } catch {
          // Full.
        }
      return took;
    };
    for (const [round, digits] of TIMER_SHOWS.entries()) {
      // What the computer does by itself every half minute: the mapped pages are written out, and each next write asks the
      // disk for room again.
      for (const path of mapped(userData))
        try {
          const fd = openSync(path, 'r');
          try {
            fsyncSync(fd);
          } finally {
            closeSync(fd);
          }
        } catch {
          // No room, or Chromium has just thrown this cache away.
        }
      const took = fill();
      const did = await win
        .evaluate(
          async ({ id, timerId, slideIndex, look }) => {
            const d = (globalThis as PageGlobals).drashti;
            const saved = await d.timers.update(timerId, {
              name: 'Placeholder timer',
              kind: 'countdown',
              durationMs: 600_000,
              targetTime: null,
              allowsOverrun: false,
              look,
            });
            const live = await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex });
            const timer = await d.engine.dispatch({ type: 'showAudienceTimer', timerId });
            return { saved: saved.ok, live: live.ok, timer: timer.ok };
          },
          { id, timerId, slideIndex: round % 2, look: { ...DEFAULT_TIMER_LOOK, digits } },
        )
        .catch((error: unknown) => String(error));
      console.log(
        `${digits}: ${String(took)} bytes more taken, ${how()}, ${JSON.stringify(did).slice(0, 160)}`,
      );
      expect(did, `${digits}: a slide on a full disk`).toMatchObject({ live: true, timer: true });
      expect(how(), `Drashti as ${digits} was shown on a full disk`).toBe('on');
      await expect(hall.getByText(round % 2 === 0 ? 'Placeholder one' : 'Placeholder two')).toBeAttached();
      await expect(hall.locator('canvas').first()).toBeAttached();
    }
    await keep(hall, 'full-live-hall');
    await keep(win, 'full-live-operator');
    await app.close();
    expect(how(), 'how it quit').toBe('ended, 0');
  } finally {
    // Gone first, whatever happened: its mapped files taken away with the disk would crash it, a fault of the test's own.
    for (const child of running) child.kill('SIGKILL');
    execFileSync('hdiutil', ['detach', disk, '-force', '-quiet']);
    rmSync(home, { recursive: true, force: true });
  }
});
