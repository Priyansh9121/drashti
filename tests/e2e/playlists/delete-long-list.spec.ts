import { expect, type ElectronApplication, type Locator, type Page, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { writeFileSync } from 'node:fs';
import { closeLibrary, importAndGetIds, openLibrary, type PageGlobals } from '../helpers/helpers';
import { drawPicture, makeSlides, plain } from '../helpers/shows/placeholder-slides';
import { launchMotionApp, owner } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * One row deleted from a long playlist (alpha.31): the dust and the rows that close up ask nothing of the rows far out of
 * sight, so the window answers as soon as in a short one, and a Next pressed just after is not kept waiting. Undo while the
 * dust still flies gathers the row at once: the dust that was leaving is gone, and nothing goes on closing a gap that is no
 * more. Counted, not timed: a count is the same on a slow computer. A31_LONG_OUT=<file> times it instead, at 20, 500 and
 * 2,000 rows (or A31_LONG_ROWS=500), as fast as this computer is and four times slower, and writes to <file>.look how each
 * row of a short playlist moves, to be held beside the same of another build. Placeholder names only.
 */

interface Moved {
  id: string;
  frames: string;
  timing: string;
  top: number;
  seen: boolean;
}
type Page31 = typeof globalThis & {
  moved31?: Moved[];
  asked31?: { styles: number; finds: number };
  took31?: { answered: number; longest: number };
  next31?: { late: number; answered: number };
};
const items = (win: Page): Locator => win.getByTestId('open-playlist').getByTestId('playlist-item');
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/movement/motion.ts). */
const quiet = async (win: Page): Promise<void> => {
  await expect.poll(async () => (await owner(win)).sinceShow ?? 0).toBeGreaterThan(800);
  await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
};

async function openList(win: Page, name: string, count: number, mediaId: string): Promise<void> {
  await win.evaluate(
    async ({ name, count, mediaId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create(name, null, false);
      if (!list.ok) throw new Error(list.message);
      for (let at = 0; at < count; at += 250) {
        const added = await d.playlists.addItems(
          list.ids[0] ?? '',
          null,
          Array.from({ length: Math.min(250, count - at) }, (_, i) =>
            (at + i) % 10 === 0
              ? { kind: 'header' as const, label: `Placeholder part ${String(at + i)}` }
              : { kind: 'media' as const, mediaId },
          ),
        );
        if (!added.ok) throw new Error(added.message);
      }
    },
    { name, count, mediaId },
  );
  await win.getByTestId('playlist-node').filter({ hasText: name }).click();
  // A long list is drawn a few rows at a time: only the longest, timed by hand, wait longer.
  await expect(items(win)).toHaveCount(count, { timeout: Math.max(60_000, count * 100) });
}

/** From here on the page writes down each row that is moved, and how often its style or a row is asked for. */
async function count(win: Page): Promise<void> {
  await win.evaluate(() => {
    const page = globalThis as Page31;
    page.moved31 = [];
    const asked = (page.asked31 = { styles: 0, finds: 0 });
    const animate = Reflect.get(Element.prototype, 'animate');
    Element.prototype.animate = function (this: Element, frames, timing) {
      const id = this.getAttribute('data-select-id');
      if (id !== null) {
        const box = this.getBoundingClientRect();
        // Where it is drawn first, and where it lies: a row that is seen at neither is moved for nobody.
        const from = Number(
          /(-?[\d.]+)px$/u.exec(String((frames as Keyframe[] | null)?.[0]?.['translate']))?.[1] ?? 0,
        );
        page.moved31?.push({
          id,
          frames: JSON.stringify(frames),
          timing: JSON.stringify(timing),
          top: box.top,
          seen:
            Math.max(box.bottom, box.bottom + from) >= 0 && Math.min(box.top, box.top + from) <= innerHeight,
        });
      }
      return animate.call(this, frames, timing);
    };
    const style = globalThis.getComputedStyle;
    globalThis.getComputedStyle = (...of) => {
      if (of[0].hasAttribute('data-select-id')) asked.styles += 1;
      return style(...of);
    };
    const find = Reflect.get(Document.prototype, 'querySelector');
    Reflect.set(Document.prototype, 'querySelector', function (this: Document, s: string) {
      if (s.includes('data-select-id=')) asked.finds += 1;
      return find.call(this, s);
    });
  });
}

/** The row's own menu, open, and the middle of what takes it out of the playlist. */
async function removal(win: Page, row: Locator): Promise<{ x: number; y: number }> {
  await row.click({ button: 'right' });
  const entry = win.getByRole('menuitem', { name: /^Remove from playlist/u });
  await expect(entry).toBeVisible();
  // Come to rest: a menu opens with a movement, and a real press lands where it is now.
  let box = await entry.boundingBox();
  await expect
    .poll(async () => {
      const was = box;
      box = await entry.boundingBox();
      return box !== null && box.y === was?.y && box.height === was.height;
    })
    .toBe(true);
  if (!box) throw new Error('no such entry');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}
/** Presses of a real mouse, each `after` ms from the first, whatever the page is busy with. */
async function press(
  app: ElectronApplication,
  win: Page,
  presses: readonly { x: number; y: number; after: number }[],
): Promise<void> {
  await (
    await app.browserWindow(win)
  ).evaluate((w: BrowserWindow, presses) => {
    for (const { x, y, after } of presses)
      setTimeout(() => {
        w.webContents.sendInputEvent({ type: 'mouseMove', x, y });
        for (const type of ['mouseDown', 'mouseUp'] as const)
          w.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
      }, after);
  }, presses);
}

test('a row deleted from 500 moves the rows in sight alone, and asks no other for its style, and Undo while its dust flies gathers it at once', async () => {
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const file = test.info().outputPath('Placeholder picture.png');
    await drawPicture(win, file, plain('60,90,160'));
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await openList(win, 'Placeholder long', 500, mediaId);
    await quiet(win);
    const at = await removal(win, items(win).nth(2));
    await count(win);
    await press(app, win, [{ ...at, after: 0 }]);
    await expect(win.locator('[data-showpiece31="dust"]')).toHaveCount(1);
    const { moved, asked, sight } = await win.evaluate(() => {
      const page = globalThis as Page31;
      const rows = [...document.querySelectorAll('[data-testid="open-playlist"] [data-select-id]')];
      return {
        moved: [...(page.moved31 ?? [])],
        asked: { ...(page.asked31 ?? { styles: NaN, finds: NaN }) },
        sight: rows.filter((row) => row.getBoundingClientRect().top <= innerHeight).length,
      };
    });
    expect(sight).toBeGreaterThan(5);
    expect(sight).toBeLessThan(60);
    // Every row under it that can be seen closes up; none that cannot is moved, and few are asked about.
    expect(moved.filter(({ seen }) => !seen)).toEqual([]);
    expect(moved.length).toBeGreaterThanOrEqual(sight - 4);
    expect(asked.styles).toBeLessThanOrEqual(sight + 10);
    expect(asked.finds).toBeLessThanOrEqual(10);

    await win.getByRole('button', { name: /^Undo/u }).first().click();
    await expect(items(win)).toHaveCount(500);
    await expect(win.locator('[data-showpiece31="gather"]')).toHaveCount(1);
    expect(
      await win.evaluate(() => ({
        dust: document.querySelectorAll('[data-showpiece31="dust"]').length,
        moving: document
          .getAnimations()
          .filter((a) => (a.effect as KeyframeEffect | null)?.target?.hasAttribute('data-select-id')).length,
      })),
    ).toEqual({ dust: 0, moving: 0 });
    await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

const OUT = process.env['A31_LONG_OUT'];
test('how long a delete takes to answer, by how long the playlist is', async () => {
  test.skip(!OUT, 'timed by hand: A31_LONG_OUT=<file>');
  test.setTimeout(900_000);
  const table: unknown[] = [];
  const said = (row: Record<string, unknown>) => {
    table.push(row);
    console.log(`LONG ${JSON.stringify(row)}`);
  };
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const file = test.info().outputPath('Placeholder picture.png');
    await drawPicture(win, file, plain('60,90,160'));
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    // Open in the middle, so that Next has something to start; it goes on after each Clear all, so with slides enough.
    await makeSlides(
      win,
      'Placeholder words',
      Array.from({ length: 12 }, () => ({})),
      { kind: 'cut', durationMs: 0 },
    );
    const sheet = await openLibrary(win);
    await sheet.getByTestId('presentation-row').filter({ hasText: 'Placeholder words' }).click();
    await closeLibrary(win);
    const cdp = await win.context().newCDPSession(win);
    const slower = (rate: number) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const middle = (of: number[]) => [...of].sort((a, b) => a - b)[Math.floor(of.length / 2)] ?? NaN;
    const round = (of: number[]) => of.map(Math.round);
    for (const rows of (process.env['A31_LONG_ROWS'] ?? '20,500,2000').split(',').map(Number)) {
      await openList(win, `Placeholder ${String(rows)}`, rows, mediaId);
      for (const rate of [1, 4]) {
        const answered: number[] = [];
        const longest: number[] = [];
        // The first of all warms the page up. 2,000 rows took a minute each: once.
        const turns = rows < 2000 ? 4 : 2 - Number(rate > 1);
        for (let turn = 0; turn < turns; turn++) {
          await quiet(win);
          const left = (await items(win).count()) - 1;
          const at = await removal(win, items(win).nth(2));
          await win.evaluate(() => {
            const page = globalThis as Page31;
            delete page.took31;
            const list = document.querySelector('[data-testid="open-playlist"]');
            const before = list?.querySelectorAll('[data-select-id]').length ?? 0;
            addEventListener(
              'pointerup',
              ({ timeStamp }) => {
                let last = timeStamp;
                let long = 0;
                let answer = 0;
                const frame = () => {
                  const { port1, port2 } = new MessageChannel();
                  // Once this frame is drawn.
                  port1.onmessage = () => {
                    const now = performance.now();
                    long = Math.max(long, now - last);
                    last = now;
                    if (answer === 0 && (list?.querySelectorAll('[data-select-id]').length ?? 0) < before)
                      answer = now - timeStamp;
                    if (now - timeStamp > 1500 && answer > 0)
                      page.took31 = { answered: answer, longest: long };
                    else requestAnimationFrame(frame);
                  };
                  port2.postMessage(0);
                };
                requestAnimationFrame(frame);
              },
              { once: true, capture: true },
            );
          });
          await slower(rate);
          await press(app, win, [{ ...at, after: 0 }]);
          await expect
            .poll(() => win.evaluate(() => (globalThis as Page31).took31 !== undefined), { timeout: 240_000 })
            .toBe(true);
          await slower(1);
          const took = await win.evaluate(() => (globalThis as Page31).took31);
          expect(await items(win).count()).toBe(left);
          if (turn === 0 && turns > 1) continue;
          answered.push(took?.answered ?? NaN);
          longest.push(took?.longest ?? NaN);
        }
        said({
          rows,
          rate,
          answered: round(answered),
          longest: round(longest),
          middle: Math.round(middle(answered)),
        });
      }
      if (rows !== 500) continue;
      const next = await win.getByTestId('show-next').boundingBox();
      if (!next) throw new Error('no Next');
      for (const rate of [1, 4]) {
        const late: number[] = [];
        const answered: number[] = [];
        for (let turn = 0; turn < 4; turn++) {
          await win.evaluate(async () => {
            await (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' });
          });
          await quiet(win);
          await expect(win.getByTestId('show-next')).toBeEnabled();
          const at = await removal(win, items(win).nth(2));
          await win.evaluate(() => {
            const page = globalThis as Page31;
            delete page.next31;
            const back = document.querySelector('[data-testid="show-back"]');
            document.querySelector('[data-testid="show-next"]')?.addEventListener(
              'click',
              ({ timeStamp }) => {
                const late = performance.now() - timeStamp;
                const watch = new MutationObserver(() => {
                  watch.disconnect();
                  requestAnimationFrame(() => {
                    const { port1, port2 } = new MessageChannel();
                    port1.onmessage = () => {
                      page.next31 = { late, answered: performance.now() - timeStamp };
                    };
                    port2.postMessage(0);
                  });
                });
                // Back wakes as the first slide is up.
                if (back) watch.observe(back, { attributes: true, attributeFilter: ['disabled'] });
              },
              { once: true, capture: true },
            );
          });
          await slower(rate);
          await press(app, win, [
            { ...at, after: 0 },
            { x: Math.round(next.x + next.width / 2), y: Math.round(next.y + next.height / 2), after: 100 },
          ]);
          await expect
            .poll(() => win.evaluate(() => (globalThis as Page31).next31 !== undefined), { timeout: 240_000 })
            .toBe(true);
          await slower(1);
          const took = await win.evaluate(() => (globalThis as Page31).next31);
          if (turn === 0) continue;
          late.push(took?.late ?? NaN);
          answered.push(took?.answered ?? NaN);
        }
        said({
          rows,
          rate,
          next: 'pressed 100 ms after the delete',
          late: round(late),
          answered: round(answered),
        });
      }
      await win.evaluate(async () => {
        await (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' });
      });
    }
  } finally {
    if (OUT) writeFileSync(OUT, `${JSON.stringify(table, null, 1)}\n`);
    await app.close();
  }
});

test('how each row of a short playlist moves as one is deleted', async () => {
  test.skip(!OUT, 'compared by hand: A31_LONG_OUT=<file>');
  test.setTimeout(120_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    const file = test.info().outputPath('Placeholder picture.png');
    await drawPicture(win, file, plain('60,90,160'));
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await openList(win, 'Placeholder look', 20, mediaId);
    await quiet(win);
    const at = await removal(win, items(win).nth(2));
    const ids = await win.evaluate(() =>
      [...document.querySelectorAll('[data-testid="open-playlist"] [data-select-id]')].map((row) =>
        row.getAttribute('data-select-id'),
      ),
    );
    await count(win);
    await press(app, win, [{ ...at, after: 0 }]);
    await expect(win.locator('[data-showpiece31="dust"]')).toHaveCount(1);
    const moved = await win.evaluate(() => (globalThis as Page31).moved31 ?? []);
    const rows = moved.map(({ id, ...row }) => ({ row: ids.indexOf(id), ...row }));
    writeFileSync(`${OUT ?? ''}.look`, `${JSON.stringify(rows, null, 1)}\n`);
  } finally {
    await app.close();
  }
});
