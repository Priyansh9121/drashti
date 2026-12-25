import { expectLiveWords } from '../helpers/seeing/live-words';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import type { OutputGlobals, PageGlobals } from '../helpers/helpers';
import { launchApp, openLibrary, operatorPage, outputReady } from '../helpers/helpers';
import {
  outputRefreshes,
  paintFrames,
  paintParts,
  startRefreshTrace,
  stopRefreshTrace,
  watchPaintFrames,
} from '../transitions/paint-frames';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

async function outputPage(app: ElectronApplication): Promise<Page> {
  const existing = app.windows().find((w) => w.url().includes('output.html'));
  if (existing) return existing;
  return app.waitForEvent('window', { predicate: (w) => w.url().includes('output.html') });
}

async function oneScreen(win: Page): Promise<void> {
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const created = await d.screens.createGroup('Main Hall');
    if (!created.ok) throw new Error(created.message);
    const assigned = await d.screens.assignDisplay(
      created.snapshot.groups[0]?.id ?? '',
      created.snapshot.displays[0]?.id ?? -1,
      { coverOperator: true },
    );
    if (!assigned.ok) throw new Error(assigned.message);
  });
}

const engineRev = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).rev);

test('operator: pick a presentation, go live by click and keyboard, clear layers, black-out', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await openLibrary(win);
  const list = win.getByTestId('presentation-list');
  await expect(list.getByTestId('presentation-row')).toHaveCount(2);
  await oneScreen(win);
  const output = await outputPage(app);
  await outputReady(output);

  const latencies: number[] = [];
  const revs: number[] = [];
  /** Wait until the output has painted the engine's current revision, and note how long it took. */
  const outputCaughtUp = async (note = true) => {
    const rev = await engineRev(win);
    await expect(output.getByTestId('output-root')).toHaveAttribute('data-painted-rev', String(rev));
    if (!note) return;
    latencies.push(Number(await output.getByTestId('output-root').getAttribute('data-latency-ms')));
    revs.push(rev);
  };

  // Warm the output up first (Session 16): its first paint of each slide (new text, fonts, layers) was
  // slower on CI Macs, 11 of 78 over 34 ms in the first three changes against 8 of 312 after, and the
  // check below is of slide changes as they go during a sabha. Every slide once, then clear.
  for (const p of await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listPresentations())) {
    for (let slideIndex = 0; slideIndex < 3; slideIndex++) {
      await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), {
        type: 'goLive' as const,
        presentationId: p.id,
        slideIndex,
      });
      await outputCaughtUp(false);
    }
  }
  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
  await outputCaughtUp(false);
  // From here, the output's frames and the frame that painted each change, and Chromium's own record of the refreshes
  // it dropped (a21, QA21-FLAKY-1: tests/e2e/transitions/paint-frames.ts).
  await watchPaintFrames(output);
  const traceFile = join(test.info().outputDir, 'refreshes.trace.json');
  await startRefreshTrace(app, output);

  // The first presentation is selected; its three slides are shown as thumbnails.
  await list.getByRole('button', { name: /^Language test slides/ }).click();
  const thumbs = win.getByTestId('slide-thumb');
  await expect(thumbs).toHaveCount(3);

  // Click slide 2: it goes live everywhere.
  await thumbs.nth(1).click();
  await expectLiveWords(win, 'Language test slides · slide 2 of 3');
  await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(output.locator('[data-lang="en"]')).toHaveText('Second test slide');
  await outputCaughtUp();

  // Arrow keys and space move through the slides, and stop at the end. The hall's screen keeps the slide before up while
  // the new one waits for its pictures (Session 59, X19: render/slide/SlideLayerView.tsx, picturesFirst), so for a moment both
  // are on the page: the third slide alone, once it is the only one there (alpha.24 oopsfix's Windows ask: the single
  // locator met both, a strict-mode error, 1 of 3).
  await win.keyboard.press('ArrowRight');
  await expect(output.locator('[data-lang="en"]')).toHaveText(['Third test slide']);
  await outputCaughtUp();
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('Space');
  await expectLiveWords(win, 'Language test slides · slide 3 of 3');
  await win.keyboard.press('ArrowLeft');
  await expectLiveWords(win, 'Language test slides · slide 2 of 3');
  await outputCaughtUp();

  // Clear the slide (F2): the output empties but the cursor stays, so Next continues. The top bar says Off and the
  // cleared place, never Live beside Off (topbar, a25 list item 32).
  await win.keyboard.press('F2');
  await expect(win.getByTestId('live-text')).toHaveText('Cleared: Language test slides · slide 2 of 3');
  await expect(output.locator('[data-layer="slide"]')).toHaveCount(0);
  await outputCaughtUp();
  await win.keyboard.press('ArrowRight');
  await expect(output.locator('[data-lang="en"]')).toHaveText('Third test slide');

  // Black-out (B) covers everything and comes off again without losing the slide.
  await win.keyboard.press('b');
  await expect(output.getByTestId('blackout')).toHaveCount(1);
  await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);
  await expect(win.getByTestId('blackout-button')).not.toHaveAttribute('aria-pressed');
  await outputCaughtUp();
  await win.getByTestId('blackout-button').click();
  await expect(output.getByTestId('blackout')).toHaveCount(0);
  await expect(output.locator('[data-lang="en"]')).toHaveText('Third test slide');

  // Choosing another presentation and pressing Space starts it at slide 1.
  await list.getByRole('button', { name: /^Sample kirtan/ }).click();
  await expect(thumbs).toHaveCount(3);
  await win.keyboard.press('Space');
  await expectLiveWords(win, 'Sample kirtan (placeholder) · slide 1 of 3');
  await expect(output.locator('[data-lang="translit"]')).toHaveText('Namūnānī pahelī paṅkti');

  // A message and Clear all (F1) through the buttons and keys.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'showMessage',
      message: { id: 'm', text: 'Car 123 please move' },
    }),
  );
  await expect(output.locator('[data-layer="messages"]')).toHaveText('Car 123 please move');
  await win.getByRole('button', { name: 'Clear messages' }).click();
  await expect(output.locator('[data-layer="messages"]')).toHaveCount(0);
  await win.keyboard.press('F1');
  await expect(output.locator('[data-layer]')).toHaveCount(0);
  // With nothing left to clear, Put it back takes Clear all's place until something goes up again.
  await expect(win.getByRole('button', { name: /Clear all/ })).toHaveCount(0);
  await win.getByTestId('put-back').click();
  await expect(output.locator('[data-layer="slide"]')).toBeVisible();
  await expect(win.getByRole('button', { name: /Clear all/ })).toBeEnabled();
  await win.keyboard.press('F1');
  await expect(output.locator('[data-layer]')).toHaveCount(0);

  // Keys typed into a field (here the Screens dialog) never drive the show.
  const before = await engineRev(win);
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  await win.getByLabel('New group name').pressSequentially('B. F2 ');
  await win.getByLabel('New group name').press('ArrowRight');
  expect(await engineRev(win)).toBe(before);
  await win.getByRole('button', { name: 'Close screens' }).click();

  // Ten more slide changes, so the median below is of fifteen (five swung with a CI Mac's moods).
  await thumbs.nth(0).click();
  await expectLiveWords(win, 'Sample kirtan (placeholder) · slide 1 of 3');
  for (let i = 0; i < 10; i++) {
    await win.keyboard.press(i % 2 === 0 ? 'ArrowRight' : 'ArrowLeft');
    await expectLiveWords(win, `Sample kirtan (placeholder) · slide ${i % 2 === 0 ? 2 : 1} of 3`);
    await outputCaughtUp();
  }

  await stopRefreshTrace(app, traceFile);
  const frameRecord = await paintFrames(output);
  const parts = paintParts(
    new Map(revs.map((rev, i) => [rev, latencies[i] ?? Infinity])),
    frameRecord,
    outputRefreshes(traceFile),
  );
  // Every change reaches the very first frame the output begins after it is drawn into the page: Drashti adds no
  // frame of its own.
  expect(
    parts.filter((p) => !p.firstFrame).map((p) => p.rev),
    `changes painted later than the first frame after they were drawn into the page: ${JSON.stringify(
      parts
        .filter((p) => !p.firstFrame)
        .map((p) => ({
          ...p,
          paint: frameRecord.paints.find((paint) => paint.rev === p.rev),
          frames: frameRecord.frames.filter(([time]) => {
            const paint = frameRecord.paints.find((paint) => paint.rev === p.rev);
            return paint && time >= paint.frameTime - 80 && time <= paint.frameTime + 20;
          }),
        })),
    )}`,
  ).toEqual([]);
  // Updates reach a painted frame on the output within one 60 Hz frame (16.7 ms) of leaving
  // the main process. The median must meet that; the slow end too: the 12th of the 15 (about 3 in 4)
  // within two frames (34 ms). A rare scheduling hiccup is tolerated, a stall is not. Drashti's part: less any
  // refresh Chromium itself dropped while the change waited (its trace says which: on CI's Mac its frame timer wakes
  // late, a21), the owner's "A, yes" (QA21-FLAKY-1).
  const sorted = parts.map((p) => p.drashti).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? Infinity;
  const slowEnd = sorted[11] ?? Infinity;
  const worst = sorted.at(-1) ?? Infinity;
  console.log(
    `output paint latency (ms): ${latencies.join(', ')}; Drashti's part ${parts.map((p) => p.drashti).join(', ')}; median ${median}, 12th of ${sorted.length} ${slowEnd}, worst ${worst}; refreshes Chromium dropped while a change waited: ${parts.flatMap((p) => p.dropped).join(', ') || 'none'}`,
  );
  // Where the time went (Sessions 31–36, the named flake: a CI Mac's median 18): each change's message and
  // render (sent to drawn into the page), then its wait for the next frame; and how far apart the output's
  // frames come.
  const split = await output.evaluate((revs) => {
    const log = (globalThis as OutputGlobals).drashtiPaintLog ?? [];
    return revs.map((rev) => {
      const p = log.filter((e) => e.rev === rev).at(-1);
      return p
        ? `${String(Math.round(p.committedAt - p.sentAt))}+${String(Math.round(p.paintedAt - p.committedAt))}`
        : '?';
    });
  }, revs);
  const gaps = await output.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const at: number[] = [];
        const tick = (t: number) => {
          at.push(t);
          if (at.length <= 60) requestAnimationFrame(tick);
          else resolve(at.slice(1).map((t2, i) => t2 - (at[i] ?? t2)));
        };
        requestAnimationFrame(tick);
      }),
  );
  const gapsSorted = [...gaps].sort((a, b) => a - b);
  console.log(
    `output paint latency, message and render + wait for the frame (ms): ${split.join(', ')}; the output's frames ${(gapsSorted[Math.floor(gapsSorted.length / 2)] ?? 0).toFixed(1)} ms apart (median of 60), ${(gapsSorted.at(-1) ?? 0).toFixed(1)} at most`,
  );
  expect(parts).toHaveLength(15);
  expect(median).toBeLessThanOrEqual(17);
  expect(slowEnd).toBeLessThanOrEqual(34);
  expect(worst).toBeLessThan(250);
  test.info().annotations.push({ type: 'output paint latency (ms)', description: latencies.join(', ') });
  await app.close();
});

/** The engine's messages reach the operator window 300 ms late, as on a busy machine. */
async function hearLate(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.webContents.getURL().includes('index.html')) continue;
      const contents = w.webContents;
      const send = contents.send.bind(contents);
      contents.send = (channel: string, ...args: unknown[]) => {
        if (channel === 'engine:message') setTimeout(() => send(channel, ...args), 300);
        else send(channel, ...args);
      };
    }
  });
}

test('Next pressed quickly goes on through what is live, even when the window hears of it late', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await setUpPlaceholderShow(win);
  await hearLate(app);
  // Space starts the kirtan; the arrows that follow at once go on through it, not back to its start.
  await openLibrary(win);
  await win.getByTestId('presentation-list').getByRole('button', { name: KIRTAN }).click();
  await expect(win.getByTestId('slide-thumb')).toHaveCount(5);
  await win.keyboard.press('Space');
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('ArrowRight');
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 3 of 5`);
  await app.close();
});

test('in Simple Mode, the first quick Next starts the playlist and the ones after it go on through it', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await setUpPlaceholderShow(win);
  // Its playlist open in Pro Mode: Simple Mode's one playlist (Session 55, Part 18). Three items, and two headers.
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(win.getByTestId('playlist-title')).toHaveText(PLAYLIST);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(
    win.getByTestId('simple-mode').locator('[data-testid="playlist-item"]:not([data-kind="header"])'),
  ).toHaveCount(3);
  await hearLate(app);
  // The welcome slide, then the kirtan's first and second slides.
  for (let i = 0; i < 3; i++) await win.keyboard.press('ArrowRight');
  await expect(win.getByTestId('live-text')).toContainText(`${KIRTAN} · slide 2 of 5`);
  await app.close();
});
