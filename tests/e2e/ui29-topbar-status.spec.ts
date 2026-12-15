import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { answerAgain, stopAnswering } from './access';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * The top bar's live status is always drawn whole (the lead's ruling of 16 Dec 2026, after the 1280 px More fold left
 * "Nothing live" cut short in 36 of the BASICS probe's 80 cells, and the access line took it away at 1024): what is
 * live, its badge and the on-air states beside it. The tools give it the room, folding into More from the last one, and
 * no more of them than that needs: one fewer folded would not fit (with top-bar-fold.ts's margin, so a live line a few
 * pixels longer or shorter never folds and unfolds a chip at each slide). One tool alone is never folded, as More would
 * take its place and free nothing.
 */

const ARRANGEMENTS = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
] as const;
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
  { width: 1512, height: 982 },
  { width: 1920, height: 1080 },
] as const;
/** The tools in the top bar's toolbar, in their order (live-tools.tsx; Picture in Picture is the top bar's own). */
const ORDER = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
].map((id) => `tool-rail-${id}`);
/** top-bar-fold.ts UNFOLD_MARGIN, and its pixel against a cut sub-pixel, and one of rounding. */
const MARGIN = 16 + 2;

interface TopBar {
  placement: string | null;
  chips: string[];
  folded: string[];
  /** How many pixels of the live status are cut: its words' ellipsis, or its box past one that clips it. */
  cut: number;
  /** Room the live status has to spare in its place, past its last part. */
  spare: number;
  /** A chip's width (More's, where every tool is folded). */
  chip: number;
  words: string;
}

/** Runs in the operator page. Self-contained: Playwright sends its source. */
function readTopBar(): TopBar {
  const header = document.querySelector('header[data-header]');
  const status = header?.querySelector<HTMLElement>('[data-header-states] [data-testid="live-status"]');
  const words = status?.querySelector<HTMLElement>('[data-testid="live-text"]');
  const place = status?.parentElement;
  if (!header || !status || !words || !place) throw new Error('No live status in the top bar');
  const own = status.getBoundingClientRect();
  let left = own.right;
  let right = own.left;
  for (const part of status.children) {
    const box = part.getBoundingClientRect();
    if (box.width === 0) continue;
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  let cut = Math.max(0, words.scrollWidth - words.clientWidth);
  for (let at: HTMLElement | null = place; at && at !== document.body; at = at.parentElement) {
    if (!/hidden|clip|auto|scroll/u.test(getComputedStyle(at).overflowX)) continue;
    const box = at.getBoundingClientRect();
    cut = Math.max(cut, right - box.right, box.left - left);
  }
  if (own.width === 0 || words.getBoundingClientRect().width === 0) cut = Math.max(cut, 1);
  const tools = header.querySelector('[data-tool-placement]');
  const ids = (root: Element | null | undefined) =>
    [...(root?.querySelectorAll('[data-testid^="tool-rail-"]') ?? [])].map(
      (node) => node.getAttribute('data-testid') ?? '',
    );
  const bar = tools?.querySelector('[role="toolbar"]');
  const menu = document.querySelector('[data-testid="tool-more-menu"]');
  const chip =
    bar?.querySelector('.placed-tool-trigger, .placed-tool-more')?.getBoundingClientRect().width ?? 0;
  return {
    placement: tools?.getAttribute('data-tool-placement') ?? null,
    chips: ids(bar).filter((id) => id !== 'tool-rail-scroll'),
    folded: ids(menu),
    cut,
    spare: place.getBoundingClientRect().right - right,
    chip,
    words: words.textContent,
  };
}

const topBar = (win: Page) => win.evaluate(readTopBar);

/** Two frames after the fonts: the top bar measured and folded for what it now holds. */
async function settle(win: Page) {
  await win.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          done();
        });
      });
    });
  });
}

/** What is wrong with the top bar `bar` by the ruling, as lines (none when it is right). */
function faults(bar: TopBar): string[] {
  const out: string[] = [];
  if (bar.cut > 0) out.push(`"${bar.words}" cut ${String(bar.cut)} px`);
  if (bar.placement !== 'topbar') return out;
  if (JSON.stringify([...bar.chips, ...bar.folded]) !== JSON.stringify(ORDER))
    out.push(`tools out of order: ${[...bar.chips, '|', ...bar.folded].join(' ')}`);
  if (bar.folded.length === 1) out.push(`one tool alone folded (${bar.folded.join('')})`);
  if (bar.folded.length > 0 && bar.spare >= bar.chip + MARGIN)
    out.push(
      `${String(bar.folded.length)} folded with ${String(bar.spare)} px to spare (a chip is ${String(bar.chip)})`,
    );
  return out;
}

test('the top bar’s live status is whole in every Layout from 1024 to 1920 px, the fewest tools folded into More for it', async () => {
  test.setTimeout(5 * 60_000);
  const { app } = await launchApp();
  const cells: (TopBar & { arrangement: string; width: number })[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      for (const id of ARRANGEMENTS) {
        expect(
          await win.evaluate(
            (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
            `arrangement:${id}`,
          ),
        ).toEqual({ ok: true });
        await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
        await settle(win);
        cells.push({ ...(await topBar(win)), arrangement: id, width: size.width });
      }
    }
  } finally {
    const out = process.env['UI29_TOPBAR_OUT'];
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'top-bar-folds.json'), JSON.stringify(cells, null, 1));
    }
    await app.close();
  }
  expect(cells).toHaveLength(ARRANGEMENTS.length * SIZES.length);
  const wrong = cells.flatMap((cell) =>
    faults(cell).map((line) => `${cell.arrangement} ${String(cell.width)}: ${line}`),
  );
  expect(wrong, `${String(wrong.length)} top-bar fault(s)`).toEqual([]);
});

test('a live line folds more tools at 1280 × 720, whole, and they come back when nothing is live', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await settle(win);
    const idle = await topBar(win);
    expect(idle.words).toBe('Nothing live');
    expect(faults(idle)).toEqual([]);
    const made = await win.evaluate(
      ([title, text]) => (globalThis as PageGlobals).drashti.library.newFromWords(title, text),
      ['Morning sabha · long verses', 'One\n\nTwo\n\nThree'] as const,
    );
    if (!made.ok) throw new Error(made.message);
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 0,
        }),
      made.id,
    );
    await expect(win.getByTestId('live-text')).toContainText('slide 1 of 3');
    await settle(win);
    const live = await topBar(win);
    expect(faults(live)).toEqual([]);
    expect(live.folded.length).toBeGreaterThan(idle.folded.length);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
    await expect(win.getByTestId('live-text')).toHaveText('Nothing live');
    await settle(win);
    // The tools come back as far as the room allows (a tool back only with the margin to spare, so as few as before
    // or, where the room before was within the margin, one more).
    const after = await topBar(win);
    expect(faults(after)).toEqual([]);
    expect(after.folded.length).toBeLessThan(live.folded.length);
  } finally {
    await app.close();
  }
});

test('the access line at 1024 × 645 folds tools for itself; the live status stays whole, and the tools come back as it goes', async () => {
  test.setTimeout(150_000);
  // As access-stop.spec.ts's QUICK: a check every 2 s, the line after 12 s with no answer; "the hour" 10 minutes.
  const { app, access } = await launchApp({
    DRASHTI_TEST_ACCESS_CHECK_MS: '2000',
    DRASHTI_TEST_ACCESS_TIMEOUT_MS: '1000',
    DRASHTI_TEST_ACCESS_BAR_MS: '12000',
    DRASHTI_TEST_ACCESS_STOP_MS: '600000',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await settle(win);
    const before = await topBar(win);
    expect(faults(before)).toEqual([]);
    stopAnswering(access);
    const line = win.getByTestId('access-offline-notice');
    await expect(line).toBeVisible({ timeout: 60_000 });
    await settle(win);
    const crowded = await topBar(win);
    expect(faults(crowded)).toEqual([]);
    expect(crowded.words).toBe('Nothing live');
    expect(crowded.folded.length).toBeGreaterThan(before.folded.length);
    answerAgain(access);
    await expect(line).toHaveCount(0, { timeout: 30_000 });
    await settle(win);
    const after = await topBar(win);
    expect(faults(after)).toEqual([]);
    expect(after.folded.length).toBeLessThan(crowded.folded.length);
  } finally {
    await app.close();
  }
});
