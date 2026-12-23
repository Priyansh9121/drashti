import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  type OutputGlobals,
  type PageGlobals,
} from './helpers';
import { makeSlides } from './placeholder-slides';
import { testFfmpeg } from './stream-helpers';

/*
 * Combine videos… beside a show (alpha.31, the owner: "combine video is also very slow, basically all other windows
 * should be fast and efficient as well"): how long Next takes with nothing else going, and while videos are combined,
 * from the press to the hall's painted picture. Says its times, and judges only that the combine was still going.
 *   A31_COMBINE_VIDEOS=/a.mov,/b.mov   real videos to combine: long ones that must be encoded (two made here)
 *   A31_COMBINE_PICTURES=/folder       the operator window's pictures, with Combine's window closed and open
 */
const PRESSES = 24;

/** The worst and the middle of the presses (ms), and how many frames the hall drew late meanwhile. */
async function nexts(win: Page, hall: Page): Promise<{ worst: number; middle: number; late: number }> {
  const before = await hall.evaluate(() => {
    const seen = globalThis as OutputGlobals;
    return { painted: seen.drashtiPaintLog?.length ?? 0, late: seen.drashtiLateFrames ?? 0 };
  });
  await win.evaluate(() => {
    const times: number[] = [];
    Object.assign(globalThis, { pressedAt: times });
    document.addEventListener('keydown', () => times.push(performance.timeOrigin + performance.now()), true);
  });
  for (let n = 0; n < PRESSES; n += 1) {
    await win.keyboard.press('ArrowRight');
    await letTimePass(win, 900, 'the slide and its transition are over');
  }
  const pressed = await win.evaluate(() => (globalThis as { pressedAt?: number[] }).pressedAt ?? []);
  const { log, late } = await hall.evaluate(() => {
    const seen = globalThis as OutputGlobals;
    return { log: seen.drashtiPaintLog ?? [], late: seen.drashtiLateFrames ?? 0 };
  });
  const took = pressed.map((at) => {
    const painted = log.slice(before.painted).find((one) => one.sentAt >= at - 1);
    if (!painted) throw new Error('A press changed nothing in the hall.');
    return painted.wallAt - at;
  });
  const sorted = [...took].sort((a, b) => a - b);
  return {
    worst: Math.round(sorted.at(-1) ?? 0),
    middle: Math.round(sorted[PRESSES / 2] ?? 0),
    late: late - before.late,
  };
}

test('Next while videos are combined', async () => {
  test.setTimeout(420_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-combine-next-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const make = (name: string, args: string[]) => {
      const file = join(dir, name);
      const made = spawnSync(testFfmpeg() ?? '', [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        ...args,
        file,
      ]);
      expect(made.status, made.stderr.toString()).toBe(0);
      return file;
    };
    const source = (size: string, more: string) => ['-f', 'lavfi', '-i', `testsrc2=s=${size}:${more}`];
    const videos = process.env['A31_COMBINE_VIDEOS']?.split(',') ?? [
      make('Placeholder A.mp4', [...source('1920x1080', 'r=30:d=60'), '-preset', 'ultrafast']),
      make('Placeholder B.mp4', [...source('1280x720', 'r=25:d=60'), '-preset', 'ultrafast']),
    ];
    const ids = await importAndGetIds(win, videos);
    const photos = await importAndGetIds(
      win,
      [0, 1, 2].map((n) =>
        make(`Placeholder photo ${String(n)}.jpg`, [
          ...source('1920x1080', `d=1,hue=h=${String(n * 120)}`),
          ...['-frames:v', '1'],
        ]),
      ),
    );
    const deck = await makeSlides(
      win,
      'Placeholder deck',
      Array.from({ length: 2 * PRESSES + 2 }, (_, n) => ({
        picture: photos[n % 3],
        words: `Placeholder line ${String(n + 1)}`,
      })),
      { kind: 'dissolve', durationMs: 500 },
    );
    const listId = await win.evaluate(async (presentationId) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const made = await playlists.create('Placeholder beside', null, false);
      if (!made.ok) throw new Error(made.message);
      const added = await playlists.addItems(made.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId },
      ]);
      if (!added.ok) throw new Error(added.message);
      return made.ids[0] ?? '';
    }, deck);
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder beside' }).click();
    await win.getByTestId('slide-thumb').first().click();
    await letTimePass(win, 3000, 'the first slide is up');
    const alone = await nexts(win, hall);
    await win.evaluate(
      async ({ mediaIds, playlistId }) => {
        const asked = await (globalThis as PageGlobals).drashti.media.combineVideos({
          ...{ mediaIds, transition: 'dissolve', transitionMs: 1000, saveCopy: false },
          into: { playlistId, itemIds: [] },
        });
        if (!asked.ok) throw new Error(asked.message);
      },
      { mediaIds: ids, playlistId: listId },
    );
    const job = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.media.combineList())[0]);
    await expect.poll(async () => (await job())?.state, { timeout: 60_000 }).toBe('preparing');
    await letTimePass(win, 2000, 'it is well on its way');
    const beside = await nexts(win, hall);
    const now = await job();
    console.log(`Next alone ${JSON.stringify(alone)}, beside a combine ${JSON.stringify(beside)}`);
    console.log(
      `the combine: ${String(now?.state)} ${String(now?.progress)}, left ${String(now?.leftMs)} ms`,
    );
    expect(now?.state, 'the combine was still going').toBe('preparing');
    const pictures = process.env['A31_COMBINE_PICTURES'];
    if (pictures === undefined) return;
    await win.screenshot({ path: join(pictures, 'window-closed.png') });
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    const [first, second] = ['Placeholder A', 'Placeholder B'].map((name) =>
      win.getByTestId('media-item').filter({ hasText: name }).first(),
    );
    await first?.click();
    await second?.click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] });
    await second?.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Combine videos…', exact: true }).click();
    await letTimePass(win, 1500, 'the window has opened');
    await win.screenshot({ path: join(pictures, 'window-open.png') });
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('The video windows open: from the press to the window, and to the video’s first picture', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-video-windows-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    const file = join(dir, 'Placeholder A.mp4');
    const source = ['-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=30:d=60', '-preset', 'ultrafast', file];
    const made = spawnSync(testFfmpeg() ?? '', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...source]);
    expect(made.status, made.stderr.toString()).toBe(0);
    await importAndGetIds(win, [file]);
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    const row = win.getByTestId('media-item').first();
    /** The page's own clock, from the press's event to the first frame painted with `selector` in it. */
    const opens = async (
      name: string,
      button: Locator,
      selector: string,
      before = () => Promise.resolve(),
    ) => {
      const times: string[] = [];
      for (let round = 0; round < 4; round += 1) {
        await before();
        await expect(button).toBeVisible();
        const seen = win.evaluate(
          (selector) =>
            new Promise<{ shown: number; picture: number | null }>((ok) => {
              document.addEventListener(
                'pointerup',
                () => {
                  const at = performance.now();
                  let shown: number | null = null;
                  const look = () => {
                    const dialog = document.querySelector(selector);
                    if (dialog && shown === null) shown = performance.now() - at;
                    const ready = (dialog?.querySelector('video')?.readyState ?? 0) >= 2;
                    if (ready || performance.now() - at > 5000)
                      ok({
                        shown: Math.round(shown ?? -1),
                        picture: ready ? Math.round(performance.now() - at) : null,
                      });
                    else requestAnimationFrame(look);
                  };
                  requestAnimationFrame(look);
                },
                { once: true, capture: true },
              );
            }),
          selector,
        );
        await button.click();
        const { shown, picture } = await seen;
        times.push(`${String(shown)}/${String(picture)}`);
        await win.keyboard.press('Escape');
        await expect(win.locator(selector)).toHaveCount(0);
      }
      console.log(`${name}: window/first picture (ms) ${times.join('  ')}`);
    };
    await opens(
      'Trim and markers',
      win.getByTestId('media-markers').first(),
      '[data-testid="markers-dialog"]',
    );
    const entry = win.getByRole('menuitem', { name: 'Edit Video…', exact: true });
    await opens('Edit Video', entry, '[data-testid="edit-video"]', () => row.click({ button: 'right' }));
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
