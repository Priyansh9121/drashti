import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { neverMoves, standsStill } from '../helpers/seeing/every-frame';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { practicePlaylist } from '../pip/pip-window';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.31, alerts over the columns (a hall screen that stopped, one for each). Each pushes LIVE down by its height, and
 * two at once put Back, Next and Oops wholly under what stands below LIVE in Pro Mode, at 1024 × 645 and at 1280 × 720.
 * One alert is as it always was; more scroll in the room LIVE leaves them. Placeholder names only.
 *
 * Then (alpha.31, the alert's own room): an alert stands over the slides' column alone, in a row of its own at its top.
 * It covers nothing: the slides under it have that much less height. LIVE, Back, Next, Oops, Black-out and Clear all
 * stand where they did to the pixel, with one alert or five, at every size, with LIVE's column as wide as it goes.
 * Simple Mode's first steps stand there too: they go as the first slide goes live, when nothing may jump.
 */

const PLACE = '[data-arrangement-alerts]';

/** The window told that this many hall screens have stopped, as the main process tells it. */
async function stopScreens(app: ElectronApplication, win: Page, count: number): Promise<void> {
  const now = await win.evaluate(() => (globalThis as PageGlobals).drashti.screens.get());
  const status = Array.from({ length: count }, (_, i) => ({
    screenId: `placeholder-screen-${String(i + 1)}`,
    state: 'stopped',
    displayId: null,
  }));
  await app.evaluate(
    ({ BrowserWindow }, snapshot) => {
      const page = BrowserWindow.getAllWindows().find((b) =>
        b.webContents.getURL().includes('index.html'),
      )?.webContents;
      if (!page) throw new Error('no operator window');
      // Main's own word of the screens (this computer's display changed, say) keeps these stopped, as a true one would.
      const held = page as typeof page & { told?: typeof page.send; stopped?: unknown };
      const told = (held.told ??= page.send.bind(page));
      held.stopped = snapshot.status;
      page.send = (channel, ...args: unknown[]) => {
        if (channel === 'screens:changed') told(channel, { ...(args[0] as object), status: held.stopped });
        else told(channel, ...args);
      };
      page.send('screens:changed', snapshot);
    },
    { ...now, status },
  );
  await expect(win.getByTestId('screen-stopped-notice')).toHaveCount(count);
  await standsStill(
    win,
    ['[data-testid="live-preview"]', '[data-testid="show-next"]'],
    'LIVE where the alerts leave it',
  );
}

/** The show's keys, each with how many of five points of it (its middle, and 2 px in from its corners) a press meets. */
const pressable = (win: Page) =>
  win.evaluate(() => {
    const button = (words: RegExp) =>
      [...document.querySelectorAll('button')].find((b) => words.test((b.textContent || '').trim()));
    const keys: Record<string, Element | null | undefined> = {
      Back: document.querySelector('[data-testid="show-back"]'),
      Next: document.querySelector('[data-testid="show-next"]'),
      'Black-out': button(/^Black-out/u),
      'Clear all': button(/^Clear all/u),
    };
    // Simple Mode has no Oops button.
    if (!document.querySelector('[data-testid="simple-mode"]'))
      keys['Oops'] = document.querySelector('[data-testid="show-oops"]');
    return Object.fromEntries(
      Object.entries(keys).map(([name, key]) => {
        if (!key) return [name, -1];
        const b = key.getBoundingClientRect();
        // 8 px along from a corner, past its curve.
        const points = [
          [b.left + b.width / 2, b.top + b.height / 2],
          [b.left + 8, b.top + 2],
          [b.right - 8, b.top + 2],
          [b.left + 8, b.bottom - 2],
          [b.right - 8, b.bottom - 2],
        ] as const;
        return [name, points.filter(([x, y]) => key.contains(document.elementFromPoint(x, y))).length];
      }),
    );
  });

for (const mode of ['pro', 'simple'] as const)
  test(`several alerts at once leave Back, Next and the clears whole, and each is reached, ${mode === 'pro' ? 'Pro' : 'Simple'} Mode`, async () => {
    test.setTimeout(90_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const place = win.locator(PLACE);
      const all = {
        Back: 5,
        Next: 5,
        'Black-out': 5,
        'Clear all': 5,
        ...(mode === 'pro' ? { Oops: 5 } : {}),
      };
      for (const [width, height] of [
        // Windows at 125 % on a 1366 × 768 laptop, at 150 % on a 1920 × 1080 one, and Drashti's least there.
        [1077, 527],
        [1264, 633],
        [1008, 601],
        [1024, 645],
        [1024, 700],
        [1280, 700],
        [1280, 720],
      ] as const) {
        const where = `${String(width)} × ${String(height)}`;
        await sizeOperatorWindow(app, win, { width, height });
        // One: nothing about it changes, so it is whole and does not scroll.
        await stopScreens(app, win, 1);
        expect(await place.evaluate((el) => getComputedStyle(el).overflowY), `${where}, one alert`).toBe(
          'visible',
        );
        expect(await pressable(win), `${where}, one alert`).toEqual(all);
        for (const count of [2, 5]) {
          await stopScreens(app, win, count);
          expect(await pressable(win), `${where}, ${String(count)} alerts`).toEqual(all);
        }
        // From the first alert's Try again, the keyboard comes to the second's, in sight: its Dismiss is between them.
        const again = win.getByTestId('screen-stopped-try-again');
        await again.first().focus();
        await win.keyboard.press('Tab');
        await win.keyboard.press('Tab');
        await expect(again.nth(1), `${where}: the second alert's Try again`).toBeFocused();
        await expect(again.nth(1), `${where}: the second alert's Try again`).toBeInViewport({ ratio: 0.99 });
        await stopScreens(app, win, 0);
      }
    } finally {
      await app.close();
    }
  });

/** What never moves, each with its place to the fraction of a pixel: LIVE's picture and the show's keys. */
const stands = (win: Page) =>
  win.evaluate(() => {
    const button = (words: RegExp) =>
      [...document.querySelectorAll('button')].find((b) => words.test((b.textContent || '').trim()));
    const parts: Record<string, Element | null | undefined> = {
      LIVE: document.querySelector('[data-testid="live-preview"]'),
      Back: document.querySelector('[data-testid="show-back"]'),
      Next: document.querySelector('[data-testid="show-next"]'),
      Oops: document.querySelector('[data-testid="show-oops"]'),
      'Black-out': button(/^Black-out/u),
      'Clear all': button(/^Clear all/u),
    };
    return Object.fromEntries(
      Object.entries(parts).flatMap(([name, el]) => {
        const b = el?.getBoundingClientRect();
        return b ? [[name, [b.x, b.y, b.width, b.height].map((n) => n.toFixed(2)).join(' ')]] : [];
      }),
    );
  });

/** What is wrong with where the alerts are: the first not whole, in sight and on top, or anything of the slides under them. */
const badlyPlaced = (win: Page) =>
  win.evaluate(() => {
    const faults: string[] = [];
    const place = document.querySelector<HTMLElement>('[data-arrangement-alerts]');
    const first = place?.querySelector('[data-notice]');
    const slides = document.querySelector(
      '[data-testid="column-middle"] :is(main, [aria-labelledby="practice-slides"])',
    );
    const live = document.querySelector('[data-testid="column-right"]');
    if (!place || !first || !slides || !live)
      return Object.entries({
        'the alerts’ place': place,
        'an alert': first,
        'the slides': slides,
        LIVE: live,
      })
        .filter(([, el]) => !el)
        .map(([name]) => `missing: ${name}`);
    const [p, a, s, l] = [place, first, slides, live].map((el) => el.getBoundingClientRect()) as [
      DOMRect,
      DOMRect,
      DOMRect,
      DOMRect,
    ];
    if (a.top < p.top || a.bottom > p.bottom + 0.5 || a.bottom > window.innerHeight)
      faults.push(`the first alert is cut: ${String(a.top)}-${String(a.bottom)}`);
    if (place.querySelectorAll('[data-notice]').length <= 2 && place.scrollHeight > place.clientHeight + 1)
      faults.push(
        `two alerts are not whole at once: ${String(place.scrollHeight)} px in ${String(place.clientHeight)}`,
      );
    if (a.right > l.left) faults.push('the alert is over LIVE’s column');
    if (p.bottom > s.top + 0.5) faults.push(`the alerts lie over the slides: ${String(p.bottom - s.top)} px`);
    if (s.bottom - s.top < 180) faults.push(`the slides keep only ${String(s.bottom - s.top)} px`);
    // Its corners, its middle and each of its buttons take the press that is seen on them.
    const points = [first, ...first.querySelectorAll('button')].flatMap((el) => {
      const b = el.getBoundingClientRect();
      const x = [b.left + 6, b.left + b.width / 2, b.right - 6];
      const y = [b.top + 6, b.top + b.height / 2, b.bottom - 6];
      return x.flatMap((px) => y.map((py) => ({ el, px, py })));
    });
    for (const { el, px, py } of points)
      if (!el.contains(document.elementFromPoint(px, py)))
        faults.push(`something is over the alert's ${el.tagName} at ${String(px)}, ${String(py)}`);
    return faults;
  });

/** The least height the window can be given: its own least, less its frame. */
async function leastHeight(app: ElectronApplication): Promise<number> {
  const least = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('index.html'));
    if (!w) throw new Error('no operator window');
    return (w.getMinimumSize()[1] ?? 0) - ((w.getSize()[1] ?? 0) - (w.getContentSize()[1] ?? 0));
  });
  expect(least).toBeGreaterThan(500);
  return least;
}

for (const mode of ['pro', 'simple'] as const)
  test(`an alert moves neither LIVE nor a show button by a pixel, and covers nothing, ${mode === 'pro' ? 'Pro' : 'Simple'} Mode`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const least = await leastHeight(app);
      const live = win.getByRole('separator', { name: 'Resize the live column' });
      for (const width of [1024, 1280, 1440, 1920])
        for (const height of [least, 720, 1000]) {
          await sizeOperatorWindow(app, win, { width, height });
          for (const [wide, key] of [
            ['LIVE at its own width', 'Enter'],
            ['LIVE as wide as it goes', 'End'],
          ] as const) {
            const where = `${String(width)} × ${String(height)}, ${wide}`;
            await live.focus();
            await win.keyboard.press(key);
            await stopScreens(app, win, 0);
            const still = await stands(win);
            const pressed = await pressable(win);
            expect(Object.keys(still), where).toHaveLength(mode === 'pro' ? 6 : 5);
            for (const count of [1, 2, 5]) {
              await stopScreens(app, win, count);
              const alerts = `${where}, ${String(count)} alerts`;
              expect.soft(await stands(win), alerts).toEqual(still);
              expect.soft(await pressable(win), alerts).toEqual(pressed);
              expect.soft(await badlyPlaced(win), alerts).toEqual([]);
            }
          }
        }
    } finally {
      await app.close();
    }
  });

test('nor in the practice show, whose LIVE, Back and Next stand as a show’s do', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const name = await practicePlaylist(win);
    await win.getByTestId('playlist-node').filter({ hasText: name }).click();
    await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
    await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
    await expect(win.getByTestId('practice-banner')).toBeVisible();
    for (const [width, height] of [
      [1024, 645],
      [1280, 720],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      await stopScreens(app, win, 0);
      const still = await stands(win);
      expect(Object.keys(still)).toEqual(expect.arrayContaining(['LIVE', 'Back', 'Next', 'Oops']));
      for (const count of [1, 2, 5]) {
        await stopScreens(app, win, count);
        const alerts = `${String(width)} × ${String(height)}, ${String(count)} alerts`;
        expect.soft(await stands(win), alerts).toEqual(still);
        expect.soft(await badlyPlaced(win), alerts).toEqual([]);
      }
    }
  } finally {
    await app.close();
  }
});

/** What is wrong with where Simple Mode's first steps are: not whole, over LIVE or the slides, or a button of them covered. */
const stepsBadlyPlaced = (win: Page) =>
  win.evaluate(() => {
    const steps = document.querySelector('[data-testid="simple-first-run"]');
    const slides = document.querySelector('[data-testid="column-middle"] main');
    const live = document.querySelector('[data-testid="column-right"]');
    if (!steps || !slides || !live) return ['missing: the first steps, the slides or LIVE'];
    const [c, s, l] = [steps, slides, live].map((el) => el.getBoundingClientRect()) as [
      DOMRect,
      DOMRect,
      DOMRect,
    ];
    const faults: string[] = [];
    if (c.right > l.left) faults.push('the steps are over LIVE’s column');
    if (c.bottom > s.top + 0.5) faults.push(`the steps lie over the slides: ${String(c.bottom - s.top)} px`);
    if (s.bottom - s.top < 120) faults.push(`the slides keep only ${String(s.bottom - s.top)} px`);
    const words = steps.querySelector('p')?.getBoundingClientRect();
    if (!words || words.width < 280) faults.push(`the words are ${String(words?.width)} px wide`);
    for (const b of steps.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)))
        faults.push(`${b.textContent} takes no press`);
    }
    return faults;
  });

test('nor do Simple Mode’s first steps, as they go with the first slide that goes live', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_TEST_NO_WIZARD: '0' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const steps = win.getByTestId('simple-first-run');
    await expect(steps).toBeVisible();
    const shown = [
      '[data-testid="live-preview"]',
      '[data-testid="show-back"]',
      '[data-testid="show-next"]',
      '[data-testid="simple-blackout"]',
      '[data-testid="simple-clear-all"]',
    ];
    const live = win.getByRole('separator', { name: 'Resize the live column' });
    const least = await leastHeight(app);
    /** Where LIVE and the show's keys stand at each size, with LIVE's column at its own width and as wide as it goes. */
    const everywhere = async (look: (where: string) => Promise<void>) => {
      const places: Record<string, Record<string, string>> = {};
      for (const [width, height] of [
        [1024, least],
        [1077, 527],
        [1280, 720],
        [1440, 900],
        [1920, 1080],
      ] as const) {
        await sizeOperatorWindow(app, win, { width, height });
        for (const key of ['Enter', 'End']) {
          await live.focus();
          await win.keyboard.press(key);
          await standsStill(win, shown, 'LIVE at its new width');
          const where = `${String(width)} × ${String(height)}, LIVE ${key === 'End' ? 'as wide as it goes' : 'at its own width'}`;
          const now = await stands(win);
          expect(Object.keys(now), where).toHaveLength(5);
          places[where] = now;
          await look(where);
        }
      }
      return places;
    };
    let before: Record<string, Record<string, string>> = {};
    for (const step of ['1', '2', '3']) {
      await expect(steps).toHaveAttribute('data-step', step);
      before = await everywhere(async (where) => {
        expect.soft(await stepsBadlyPlaced(win), `${where}, step ${step}`).toEqual([]);
      });
      if (step !== '3') await steps.getByTestId('simple-first-run-next').click();
    }
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    await neverMoves(win, shown, 'the first slide goes live and the first steps go', async () => {
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const id =
          (await d.library.listPresentations()).find((p) => p.name === 'Language test slides')?.id ?? '';
        await d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 });
      });
      await expect(steps).toHaveCount(0);
    });
    expect(await everywhere(() => Promise.resolve())).toEqual(before);
  } finally {
    await app.close();
  }
});
