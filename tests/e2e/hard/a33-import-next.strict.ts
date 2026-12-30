import { expect, type Page, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * alpha.33: a real Next pressed twenty times while 200 pictures come in, from the key going down to the first frame of
 * the hall that has the new slide, beside twenty at rest. Made-up pictures and words only. It asks for nothing alpha.32
 * lacks, so that it can be run on it too. Opt-in, with tests/settings/strict.playwright.config.ts.
 */

const FILES = 200;
const PRESSES = 20;
/** Between two presses: the twenty go through the most of the import. */
const PAUSE_MS = 600;
const LIMIT_MS = 250;
const LONG = 'Placeholder long kirtan';

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-import-next-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function photos(): string[] {
  const at = join(dir, 'photos');
  mkdirSync(at);
  const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i'],
    'testsrc2=s=2560x1440:r=30,noise=alls=24:allf=t:all_seed=7',
    ...['-frames:v', String(FILES), '-q:v', '5', join(at, 'Placeholder photo %03d.jpg')],
  ]);
  if (made.status !== 0) throw new Error(made.stderr.toString());
  return Array.from({ length: FILES }, (_, n) =>
    join(at, `Placeholder photo ${String(n + 1).padStart(3, '0')}.jpg`),
  );
}

type Pressed = typeof globalThis & { a33down?: number };
type Coming = typeof globalThis & { a33run?: Promise<number>; a33over?: boolean };

test('Next pressed twenty times while 200 pictures come in is on the hall as soon as at rest', async () => {
  test.setTimeout(8 * 60_000);
  const given = photos();
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await setUpPlaceholderShow(win);
    const long = await makeSlides(
      win,
      LONG,
      Array.from({ length: 2 * PRESSES + 5 }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}` })),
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
    await slidesOf(win, LONG).nth(0).click();
    await expect(hall.getByText('Placeholder line 1', { exact: true })).toBeVisible();
    await win.evaluate(() => {
      const down = () => ((globalThis as Pressed).a33down = performance.timeOrigin + performance.now());
      addEventListener('pointerdown', down, { capture: true });
    });
    await letTimePass(win, 6000, 'the start is over');

    let line = 1;
    const next = win.getByTestId('show-next');
    const press = async (page: Page): Promise<number> => {
      line++;
      const there = hall.evaluate(
        (words) =>
          new Promise<number>((resolve) => {
            const look = () => {
              const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              for (let t = texts.nextNode(); t; t = texts.nextNode())
                if (
                  t.textContent === words &&
                  t.parentElement?.checkVisibility({ opacityProperty: true, visibilityProperty: true })
                ) {
                  resolve(performance.timeOrigin + performance.now());
                  return;
                }
              requestAnimationFrame(look);
            };
            look();
          }),
        `Placeholder line ${String(line)}`,
      );
      await next.click();
      const at = await there;
      return Math.round(at - (await page.evaluate(() => (globalThis as Pressed).a33down ?? 0)));
    };
    const presses = async (): Promise<number[]> => {
      const took: number[] = [];
      for (let n = 0; n < PRESSES; n++) {
        took.push(await press(win));
        await letTimePass(win, PAUSE_MS, 'the next press');
      }
      return took;
    };
    const told = (what: string, took: number[]) => {
      const sorted = [...took].sort((a, b) => a - b);
      const slowest = sorted.at(-1) ?? 0;
      console.log(JSON.stringify({ what, middle: sorted[PRESSES >> 1], slowest, took }));
      return slowest;
    };
    told('at rest', await presses());
    await win.evaluate((paths) => {
      const g = globalThis as PageGlobals & Coming;
      const from = performance.now();
      g.a33run = g.drashti.library.importPaths(paths).then((made) => {
        g.a33over = true;
        if (!made.ok) throw new Error(made.message);
        return Math.round(performance.now() - from);
      });
    }, given);
    const took = await presses();
    const beside = await win.evaluate(() => (globalThis as Coming).a33over !== true);
    const slowest = told('200 pictures coming in', took);
    const whole = await win.evaluate(() => (globalThis as Coming).a33run);
    console.log(JSON.stringify({ whole, 'still coming in after the last press': beside }));
    expect(slowest).toBeLessThan(LIMIT_MS);
  } finally {
    await app.close();
  }
});
