import { expect, test, type Page } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { settledRead } from '../helpers/help';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * What stands in the open tool's place while no tool is open, in Pro Mode, which starts with none.
 * alpha.31 (the owner's approved picture, 22 Dec 2026): the "On screen" list, six rows, one for each layer of the
 * screens, in place of the line "Choose a tool.". Its box starts at LIVE's foot, as an open tool's does; every row is
 * whole in the window at every size from CI's to full HD, with nothing to scroll to; and a layer coming up or going off
 * changes a row's words, never its place. A timer for the audience has a row after the six, only while it is up, whole
 * in sight at every size too; its own keys come in over the list then, which starts lower, and LIVE, Back, Next and Oops
 * stay where they are. The tools, in the rail beside it, never show steps.
 * For the record: alpha.29's line was 4 px under LIVE's foot, alpha.28's 8 px under the grid of tools, alpha.27's level
 * with the rail's first row (the owner's "i still see a lot of UI mis-center in the app", 9 Dec).
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;
const ROWS = ['Slide', 'Background', 'Picture in Picture', 'Lower thirds', 'Messages', 'Audio'];

const read = (win: Page) =>
  win.evaluate(() => {
    const list = document.querySelector('[data-testid="on-screen-list"]');
    const place = document.querySelector('[data-testid="tool-drawer-scroll"]');
    const live = document.querySelector('[data-arrangement-slot="live"]');
    if (!list || !place || !live) return null;
    const box = place.getBoundingClientRect();
    const tenth = (n: number) => Math.round(n * 10) / 10;
    return {
      steps: document.querySelector('[data-testid="tool-steps-up"]') !== null,
      slot: list.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
      // LIVE's picture and the keys of a show under it: nothing on this list ever moves them.
      stands: ['live-preview', 'show-back', 'show-next', 'show-oops'].map((id) => {
        const at = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
        return at ? `${id} ${[at.x, at.y, at.width, at.height].map(tenth).join(' ')}` : `${id} is not there`;
      }),
      under: tenth(list.getBoundingClientRect().top - live.getBoundingClientRect().bottom),
      hidden: place.scrollHeight - place.clientHeight,
      rows: [...list.querySelectorAll('li')].map((row) => {
        const r = row.getBoundingClientRect();
        const [name, state] = [...row.querySelectorAll<HTMLElement>('span:not([aria-hidden])')];
        return {
          name: name?.textContent ?? '',
          state: state?.textContent ?? '',
          top: tenth(r.top),
          height: tenth(r.height),
          whole: r.top >= box.top - 0.5 && r.bottom <= Math.min(box.bottom, innerHeight) + 0.5,
          cut: [name, state].some((el) => !el || el.scrollWidth > el.clientWidth + 1),
        };
      }),
    };
  });

test('Pro Mode: with no tool open, what is on the screens stands right under LIVE, every row whole, and no row moves as a layer comes or goes (but for a timer’s own keys over them); the tools never show steps', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(win.getByTestId('on-screen-list')).toBeVisible();
    await openLibrary(win);
    await win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Language test slides/ })
      .click();
    await closeLibrary(win);
    const soft = expect.configure({ soft: true });
    const records = [];
    const timerId = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder timer',
        kind: 'countdown',
        durationMs: 300_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      const at = `${String(size.width)} × ${String(size.height)}`;
      const off = await settledRead(win, size, () => read(win), `${at}: the window settled`);
      if (!off) throw new Error(`${at}: no list, tool's place or LIVE`);
      records.push({ ...size, ...off });
      soft(off.steps, `${at}: the tools show no steps`).toBe(false);
      soft(off.slot, `${at}: in the open tool's place`).toBe('tool');
      soft(Math.abs(off.under), `${at}: right under LIVE's foot (${String(off.under)})`).toBeLessThanOrEqual(
        0.5,
      );
      soft(off.hidden, `${at}: nothing of it to scroll to`).toBeLessThanOrEqual(0);
      soft(
        off.rows.map((r) => `${r.name} ${r.state}`),
        at,
      ).toEqual(ROWS.map((name) => `${name} Off`));
      soft(
        off.rows.filter((r) => !r.whole || r.cut),
        `${at}: every row whole`,
      ).toEqual([]);
      await win.getByTestId('slide-thumb').first().click();
      const slide = win.getByTestId('on-screen-list').locator('li').first();
      await expect(slide).toContainText('Showing');
      const on = await read(win);
      soft(on?.rows, `${at}: a slide is up, and only its row's word changed`).toEqual(
        off.rows.map((r, n) => (n === 0 ? { ...r, state: 'Showing' } : r)),
      );
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'slide' }),
      );
      await expect(slide).toContainText('Off');
      const rows = win.getByTestId('on-screen-list').locator('li');
      await win.evaluate(
        (id) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'showAudienceTimer', timerId: id }),
        timerId,
      );
      await expect(rows).toHaveCount(7);
      const timed = await read(win);
      // The timer's own keys come in under Next (LivePreview.tsx, AudienceTimerUp), so the list has less room and starts
      // lower; its six rows stay the first six, whole.
      const told = (rows: typeof off.rows | undefined) =>
        rows?.map(({ name, state, whole, cut }) => ({ name, state, whole, cut }));
      soft(
        told(timed?.rows.slice(0, 6)),
        `${at}: a timer is up, and the six rows are there as before`,
      ).toEqual(told(off.rows));
      soft(off.stands.join(), `${at}: LIVE, Back, Next and Oops`).not.toContain('not there');
      soft(timed?.stands, `${at}: and LIVE, Back, Next and Oops stay where they were`).toEqual(off.stands);
      soft(timed?.rows[6], `${at}: its own row is the last, whole in sight`).toMatchObject({
        name: 'Timer',
        state: 'Showing',
        whole: true,
        cut: false,
      });
      soft(timed?.hidden, `${at}: nothing of it to scroll to`).toBeLessThanOrEqual(0);
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'hideAudienceTimer' }),
      );
      await expect(rows).toHaveCount(6);
    }
    await test.info().attach('on-screen-list.json', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});
