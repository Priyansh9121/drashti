import { expect, test, type Page } from '@playwright/test';
import { createPackageWithOptions, extractAll, extractFile, listPackage } from '@electron/asar';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  type AudienceTimerLook,
  DEFAULT_TIMER_LOOK,
  type TimerShow,
} from '../../../../src/shared/messages-and-timers/timer-look';
import { hallReady, keep, NEW, start } from './hard-upgrade-run';
import { streamWatched } from '../../helpers/seeing/hall-looks';
import { outputPage, setUpScreen, type PageGlobals } from '../../helpers/helpers';
import { decodePng } from '../../helpers/seeing/png-decode';

/*
 * The app as an installer holds it (alpha.31's hard testing): the build put in one app.asar, as electron-builder does by
 * `files` and `asarUnpack`, and started from what comes out of it again: with its code in an archive Drashti takes no
 * test's hand, as it should be (main/app/switches.ts). Every rendered picture of the animated timers is in it, opens on the
 * hall's page, the operator's and the stream's, and each of those timers is drawn with them on the hall and in the
 * stream. How it is run: hard-upgrade.strict.ts.
 */

/** Those the build was made of. */
const PICTURES = join(NEW, 'src', 'renderer', 'src', 'render', 'timer-shows', 'rendered-pictures');

/** The build in one archive, as it is packed. */
async function packed(): Promise<string> {
  const home = mkdtempSync(join(tmpdir(), 'drashti-a31-packed-'));
  const from = join(home, 'app');
  cpSync(join(NEW, 'out'), join(from, 'out'), { recursive: true });
  cpSync(join(NEW, 'package.json'), join(from, 'package.json'));
  const database = realpathSync(join(NEW, 'node_modules', 'better-sqlite3'));
  const into = join(from, 'node_modules', 'better-sqlite3');
  mkdirSync(into, { recursive: true });
  for (const part of ['package.json', 'lib', 'prebuilds'])
    cpSync(join(database, part), join(into, part), { recursive: true });
  const archive = join(home, 'app.asar');
  await createPackageWithOptions(from, archive, { unpack: '**/*.node' });
  rmSync(from, { recursive: true });
  return archive;
}

/** How many colours a page's screenshot has, near ones taken as one: a few for words alone, many for a picture. */
async function colours(page: Page): Promise<number> {
  const { rgba: data } = decodePng(await page.screenshot());
  const seen = new Set<number>();
  for (let i = 0; i + 3 < data.length; i += 4 * 7)
    seen.add((((data[i] ?? 0) >> 4) << 8) | (((data[i + 1] ?? 0) >> 4) << 4) | ((data[i + 2] ?? 0) >> 4));
  return seen.size;
}

test('packed in one archive, every timer’s rendered pictures are there, and it is drawn with them in the hall and the stream', async () => {
  test.setTimeout(600_000);
  const archive = await packed();
  const inside = listPackage(archive, { isPack: false }).map((path) => path.replaceAll('\\', '/'));
  const assets = inside.filter((path) => /^\/out\/renderer\/assets\/.*\.webp$/u.test(path));
  // Those under 4 KB are inside the code (Vite), as data.
  const code = inside
    .filter((path) => /^\/out\/renderer\/assets\/.*\.js$/u.test(path))
    .map((path) => extractFile(archive, path.slice(1)).toString('utf8'))
    .join('\n');
  const shows = readdirSync(PICTURES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name as TimerShow);
  const lost: string[] = [];
  for (const show of shows)
    for (const file of readdirSync(join(PICTURES, show)).filter((name) => name.endsWith('.webp'))) {
      const bytes = readFileSync(join(PICTURES, show, file));
      const whole = assets.some((path) => extractFile(archive, path.slice(1)).equals(bytes));
      if (!whole && !code.includes(bytes.toString('base64'))) lost.push(`${show}/${file}`);
    }
  expect(lost, 'pictures of the timers that are not in the packed app').toEqual([]);
  expect(inside.filter((path) => /\.(?:map|test\.[jt]s|spec\.[jt]s|p12|pem|key)$/u.test(path))).toEqual([]);

  const opened = join(dirname(archive), 'opened');
  extractAll(archive, opened);
  const { app, win } = await start(opened, undefined, { DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    await setUpScreen(win, 'Placeholder big screen');
    const hall = await outputPage(app);
    await hallReady(hall);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    const stream = await streamWatched(app, win);
    for (const [name, page] of [
      ['the hall', hall],
      ['the operator’s window', win],
      ['the stream', stream],
    ] as const) {
      const shut = await page.evaluate(
        async (files) => {
          const out: string[] = [];
          for (const file of files) {
            const image = new Image();
            image.src = new URL(`./assets/${file}`, location.href).href;
            const opens = await image.decode().then(
              () => image.naturalWidth > 1,
              () => false,
            );
            if (!opens) out.push(file);
          }
          return out;
        },
        assets.map((path) => path.split('/').at(-1) ?? ''),
      );
      expect(shut, `pictures that do not open on ${name}`).toEqual([]);
    }
    const timerId = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs: 600_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    const wrong: string[] = [];
    const counted: Record<string, unknown> = {};
    for (const show of shows) {
      const look: AudienceTimerLook = { ...DEFAULT_TIMER_LOOK, digits: show, place: 'full' };
      await win.evaluate(
        async ({ timerId, look }) => {
          const d = (globalThis as PageGlobals).drashti;
          const saved = await d.timers.update(timerId, {
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 600_000,
            targetTime: null,
            allowsOverrun: false,
            look,
          });
          if (!saved.ok) throw new Error(saved.message);
          for (const type of ['resetTimer', 'startTimer', 'showAudienceTimer'] as const)
            await d.engine.dispatch({ type, timerId });
        },
        { timerId, look },
      );
      for (const [name, page] of [
        ['hall', hall],
        ['stream', stream],
      ] as const) {
        await expect(page.locator(`canvas[data-timer-show="${show}"]`).first()).toBeVisible();
        // The time alone stands there until the pictures are open: a dozen or two of colours.
        await expect
          .poll(() => colours(page), { timeout: 30_000, message: `${show}, ${name}: the time alone` })
          .toBeGreaterThan(80)
          .catch((error: unknown) => wrong.push(`${show}, ${name}: ${String(error).slice(0, 200)}`));
        counted[`${show} ${name}`] = await colours(page);
        await keep(page, `packed-${show}-${name}`);
      }
    }
    await keep(null, 'packed-colours', counted);
    expect(wrong).toEqual([]);
  } finally {
    await app.close();
    rmSync(join(archive, '..'), { recursive: true, force: true });
  }
});
