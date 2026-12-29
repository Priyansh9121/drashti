import { expect, type Page, test } from '@playwright/test';
import { usedOnce } from '../buttons-and-movement/after-opening';
import { letTimePass, operatorPage, operatorReady, OWN_APPEARANCE, relaunchApp } from '../helpers/helpers';
import { relaunchApp as openedAgain } from '../pictures/opening-folder';
import { logLines } from '../helpers/log-lines';
import { fromThePagesStart } from '../pictures/opening-hold';

/*
 * A start with no opening, as an older iMac's recording showed it (29 Dec 2026): an empty black window for 0.6 s, then three
 * layouts within 0.3 s, the empty library's page first. The window comes with its first picture on it, and Home is drawn
 * once. Placeholder names only.
 */
type Seen = typeof globalThis & { firstLooks?: string[] };

/** In the operator page from its first moment: every different layout it is drawn in, until two seconds after the first. */
function noteLooks(): void {
  const g = globalThis as Seen;
  if (g.firstLooks) return;
  const looks: string[] = [];
  g.firstLooks = looks;
  const PARTS = {
    lists: '[data-arrangement-slot="left"]',
    middle: '[data-testid="column-middle"] > main',
    live: '[data-testid="live-preview"]',
    next: '[data-testid="show-next"]',
    blackout: '[data-testid="blackout-button"]',
    beginning: '[data-today="beginning"]',
    playlist: '[data-testid="playlist-node"]',
    greeting: '[data-today-greeting]',
    card: '.today-card',
    recent: '.today-recent',
  };
  let until = Infinity;
  const look = () => {
    if (document.getElementById('root')?.childElementCount) {
      if (until === Infinity) until = performance.now() + 2000;
      const is = Object.entries(PARTS)
        .map(([name, words]) => {
          const box = document.querySelector(words)?.getBoundingClientRect();
          return box ? `${name} ${[box.x, box.y, box.width].map(Math.round).join(',')}` : `no ${name}`;
        })
        .join('; ');
      if (looks.at(-1) !== is) looks.push(is);
    }
    if (performance.now() < until) requestAnimationFrame(look);
  };
  look();
}
const phase = (userData: string, what: string) => {
  const line = logLines(userData).findLast((l) => l.includes(`Start: operator window ${what} at `));
  return Number(/ at (\d+) ms/u.exec(line ?? '')?.[1]);
};
const paintedAt = (win: Page) =>
  win.evaluate(
    () =>
      performance.timeOrigin +
      (performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Number.NaN),
  );

test('a start with no opening: the window shows with its first picture on it, and Home is drawn once', async () => {
  test.setTimeout(120_000);
  const userData = await usedOnce();
  for (let start = 1; start <= 3; start++) {
    const { app } = await relaunchApp(userData);
    try {
      await fromThePagesStart(app, noteLooks);
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.getByTestId('today')).toBeVisible();
      await letTimePass(win, 2500, 'the layouts drawn after the first are noted meanwhile');
      const began = await app.evaluate(() => Date.now() - process.uptime() * 1000);
      const painted = Math.round((await paintedAt(win)) - began);
      const [shown, drawn] = [phase(userData, 'shown'), phase(userData, 'drawn')];
      const looks = await win.evaluate(() => (globalThis as Seen).firstLooks ?? []);
      console.log(
        `start ${String(start)}: shown at ${String(shown)} ms, controls drawn at ${String(drawn)}, first picture on it at ${String(painted)}; ${String(looks.length)} layouts\n  ${looks.join('\n  ')}`,
      );
      expect.soft(shown, 'shown before its first picture').toBeGreaterThanOrEqual(painted);
      expect.soft(looks.join(' '), 'the empty library’s page').not.toMatch(/(?<!no )beginning/u);
      expect.soft(looks, 'layouts, one after another').toHaveLength(1);
    } finally {
      await app.close();
    }
  }
});

/** One frame the operator window drew: when, and how much of it is the placeholder photo's blue half. */
interface Frame {
  t: number;
  photo: number;
}
type Watched = typeof globalThis & { firstFrames?: { shownAt: number; frames: Frame[] } };

test('a start with the opening: the photo is on the window’s very first picture, whole, and on every one until it goes', async () => {
  test.setTimeout(120_000);
  const userData = await usedOnce();
  for (let start = 1; start <= 3; start++) {
    const { app } = await openedAgain(userData, { ...OWN_APPEARANCE, DRASHTI_TEST_OPENING: '1' });
    try {
      await app.evaluate(({ app: electronApp }) => {
        const seen = { shownAt: Number.NaN, frames: [] as Frame[] };
        (globalThis as Watched).firstFrames = seen;
        electronApp.on('browser-window-created', (_event, w) => {
          // From its making: a window may be shown before its page's code has run, and counts as unseen in a quiet test.
          w.once('show', () => {
            if (w.webContents.getURL().includes('/index.html')) seen.shownAt = Date.now();
          });
          w.webContents.once('dom-ready', () => {
            if (!w.webContents.getURL().includes('/index.html')) return;
            w.webContents.beginFrameSubscription(false, (image) => {
              // Blue, green, red, whole: the photo's right half is (40, 60, 110), and nothing else there is so blue.
              const at = image.resize({ width: 64 }).toBitmap();
              let blue = 0;
              for (let i = 0; i < at.length; i += 4) if ((at[i] ?? 0) - (at[i + 2] ?? 0) >= 30) blue += 1;
              seen.frames.push({ t: Date.now(), photo: blue / (at.length / 4) });
            });
          });
        });
      });
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.getByTestId('opening-start')).toHaveCount(0, { timeout: 30_000 });
      const { shownAt, frames } = await app.evaluate(
        () => (globalThis as Watched).firstFrames ?? { shownAt: Number.NaN, frames: [] },
      );
      // What is on it as it is shown: the last frame drawn by then, or the first one after.
      const first = Math.max(
        frames.findLastIndex((f) => f.t <= shownAt),
        0,
      );
      const on = frames.slice(first);
      const whole = Math.max(...on.map((f) => f.photo));
      const goes = on.findLastIndex((f) => f.photo >= whole * 0.95);
      const without = on.slice(0, goes).filter((f) => f.photo < whole * 0.95);
      console.log(
        `start ${String(start)}: ${String(frames.length)} frames, ${String(goes + 1)} drawn with the photo up; the first ${String((on[0]?.t ?? NaN) - shownAt)} ms from its show, ${(on[0]?.photo ?? 0).toFixed(3)} of it the photo’s blue, whole ${whole.toFixed(3)}; the window without it ${String((on[goes + 1]?.t ?? NaN) - shownAt)} ms after its show`,
      );
      expect.soft(shownAt, 'when it was shown').not.toBeNaN();
      expect.soft(whole, 'the photo whole').toBeGreaterThan(0.1);
      expect.soft(on[0]?.photo, 'the photo on the first picture').toBeGreaterThanOrEqual(whole * 0.95);
      expect.soft(without, 'pictures without the whole photo until it goes').toEqual([]);
    } finally {
      await app.close();
    }
  }
});
