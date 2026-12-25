import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { streamPage } from '../helpers/shows/stream-helpers';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The Stream panel and Simple Mode, alpha.27's A pass (ui-top11, 9 Dec 2026, for the owner's "please fix all UI
 * issues"): what a sweep of them found at 1024 × 645 to 1920 × 1080 in White, Black and a contrast theme (forced
 * colours), each fix pinned here.
 */

/** The Stream panel open at CI's window, its On air controls in. */
async function openStream(app: ElectronApplication, win: Page): Promise<Locator> {
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.getByTestId('open-stream').click();
  await streamPage(app);
  const panel = win.getByTestId('stream-panel');
  await expect(panel.getByTestId('go-live')).toBeVisible();
  return panel;
}

/** A contrast theme's own colour, as the system has it (read where the theme leaves it be). */
const systemColour = (win: Page, colour: string) =>
  win.evaluate((c) => {
    const probe = document.createElement('span');
    probe.style.forcedColorAdjust = 'none';
    probe.style.backgroundColor = c;
    document.body.append(probe);
    const read = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return read;
  }, colour);

const NO_KEY = 'Paste the stream key in Stream settings to go live.';

test('the Stream panel opens at CI’s 1024 × 645 with On air in view: Go live…, what it says beside it and the line under it, the Program picture no taller than leaves them room and still the panel’s width (ui-top11’s A pass: all three under the picture before)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const panel = await openStream(app, win);
  // A new profile has no key: Go live… is off, and the line under it says why.
  await expect(panel.getByTestId('go-live')).toBeDisabled();
  await expect(panel.getByText(NO_KEY, { exact: true })).toBeAttached();
  const seen = () =>
    panel.evaluate((p, noKey) => {
      const goLive = p.querySelector('[data-testid="go-live"]');
      let body = goLive?.parentElement ?? null;
      while (body && !/(auto|scroll)/u.test(getComputedStyle(body).overflowY)) body = body.parentElement;
      if (!goLive || !body) return null;
      const b = body.getBoundingClientRect();
      const top = b.top + body.clientTop;
      const bottom = top + body.clientHeight;
      // How far each is out of the body's view (px), none of it when 0 or less.
      const out = (el: Element | null | undefined) => {
        if (!el) return Infinity;
        const r = el.getBoundingClientRect();
        return Math.max(top - r.top, r.bottom - bottom);
      };
      const picture = p.querySelector('[data-a11y-picture]')?.getBoundingClientRect();
      return {
        scrolled: body.scrollTop,
        out: {
          goLive: out(goLive),
          state: out(p.querySelector('[data-testid="stream-live-state"]')),
          line: out([...p.querySelectorAll('p')].find((x) => x.textContent === noKey)),
        },
        picture: picture?.height ?? 0,
        pictureWidth: picture?.width ?? 0,
        bodyWidth: body.clientWidth - parseFloat(getComputedStyle(body).paddingLeft) * 2,
      };
    }, NO_KEY);
  // As the sheet has slid in.
  await expect
    .poll(async () => {
      const s = await seen();
      return s ? Math.max(s.out.goLive, s.out.state, s.out.line) : Infinity;
    })
    .toBeLessThanOrEqual(0.5);
  const s = await seen();
  expect(s?.scrolled, 'the body as it opened').toBe(0);
  // Still a picture to judge the stream by: the panel's whole width, at least 300 px tall.
  expect(s?.pictureWidth ?? 0).toBeCloseTo(s?.bodyWidth ?? -1, 0);
  expect(s?.picture ?? 0).toBeGreaterThanOrEqual(300);
  await app.close();
});

test('in a contrast theme (forced colours) the Stream panel’s sound meter still draws its level: its fill in the theme’s highlight, not painted over in its Canvas (ui-top11’s A pass: an empty meter beside “Too loud” before)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const panel = await openStream(app, win);
  const meter = panel.getByTestId('stream-level');
  await win.emulateMedia({ forcedColors: 'active' });
  const canvas = await systemColour(win, 'Canvas');
  const highlight = await systemColour(win, 'Highlight');
  expect(highlight, 'the theme’s highlight is not its Canvas').not.toBe(canvas);
  const paint = await meter.evaluate((m) => ({
    track: getComputedStyle(m).backgroundColor,
    fill: m.firstElementChild ? getComputedStyle(m.firstElementChild).backgroundColor : null,
  }));
  expect(paint.track, 'the track, in the theme’s Canvas as forced colours paint it').toBe(canvas);
  expect(paint.fill, 'the level, in the theme’s highlight').toBe(highlight);
  await app.close();
});

test('in a contrast theme (forced colours) the Stream panel shows which layout is chosen: its edge 2 px in the theme’s highlight, the other’s 1 px in another colour, and nothing in either moves (ui-top11’s A pass: the two looked the same before)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const panel = await openStream(app, win);
  await win.emulateMedia({ forcedColors: 'active' });
  const highlight = await systemColour(win, 'Highlight');
  const choices = await panel
    .locator('[role="radiogroup"][aria-label="What the stream shows"] [role="radio"]')
    .evaluateAll((radios) =>
      radios.map((el) => {
        const s = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        const words = el.querySelector('span span')?.getBoundingClientRect();
        return {
          chosen: el.getAttribute('aria-checked') === 'true',
          width: s.borderTopWidth,
          colour: s.borderTopColor,
          // Where its words sit in it.
          at: words ? [words.left - box.left, words.top - box.top] : null,
        };
      }),
    );
  expect(choices).toHaveLength(2);
  const chosen = choices.find((c) => c.chosen);
  const other = choices.find((c) => !c.chosen);
  expect(chosen?.width, 'the chosen one’s edge').toBe('2px');
  expect(chosen?.colour, 'in the theme’s highlight').toBe(highlight);
  expect(other?.width, 'the other’s edge').toBe('1px');
  expect(other?.colour, 'in another colour').not.toBe(chosen?.colour);
  for (const i of [0, 1])
    expect(chosen?.at?.[i] ?? -1, 'its words where the other’s are').toBeCloseTo(other?.at?.[i] ?? -2, 1);
  await app.close();
});

test('the Stream panel’s Record menu: each entry has its icon, Record video too (ui-top11’s A pass: the one without)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  const panel = await openStream(app, win);
  await panel.getByTestId('start-recording').click();
  const menu = win.getByRole('menu', { name: 'Record' });
  await expect(menu).toBeVisible();
  const entries = menu.getByRole('menuitem');
  await expect(entries).toHaveText(['Record sound', 'Record video', 'Choose recording folder…']);
  for (const entry of await entries.all())
    await expect(entry.locator('svg'), `${await entry.innerText()}: its icon`).toHaveCount(1);
  await win.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await app.close();
});

test('in a contrast theme (forced colours) a playlist row’s count keeps 4 px from the edges of the buttons at its end: Rename’s on the chosen row, ⋯’s under the mouse on another (ui-top11’s A pass: the chosen row’s count touched Rename’s edge)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (const name of ['Placeholder Ravi Sabha', 'Placeholder evening sabha']) {
      const made = await d.playlists.create(name, null, false);
      if (!made.ok) throw new Error(made.message);
    }
  });
  const row = (name: string) =>
    win
      .locator('[data-left-column] li')
      .filter({ has: win.getByTestId('playlist-node').filter({ hasText: name }) });
  const chosen = row('Placeholder Ravi Sabha');
  const other = row('Placeholder evening sabha');
  await chosen.getByTestId('playlist-node').click();
  await expect(chosen.getByTestId('row-rename')).toBeVisible();
  await win.emulateMedia({ forcedColors: 'active' });
  /** From the row's count to the button after it (px). */
  const gap = (li: Locator, button: string) =>
    li.evaluate((el, sel) => {
      const count = el.querySelector('[data-testid="playlist-node"] span.tabular-nums');
      const next = el.querySelector(sel);
      return count && next ? next.getBoundingClientRect().left - count.getBoundingClientRect().right : null;
    }, button);
  expect(
    await gap(chosen, '[data-testid="row-rename"]'),
    'the chosen row: its count to Rename',
  ).toBeGreaterThanOrEqual(3.5);
  await other.getByTestId('playlist-node').hover();
  expect(
    await gap(other, 'button[aria-label^="More for"]'),
    'another row, under the mouse: its count to ⋯',
  ).toBeGreaterThanOrEqual(3.5);
  await app.close();
});

test('a playlist row whose name ends in “…” shows its whole name on keyboard focus, only then: Simple Mode at 1024 × 645, the chosen row with Rename and Delete (ui-top11’s A pass, the lead’s M1: its name was “Sab…”, whole only in its title under the pointer)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const long = 'Placeholder Ravi Sabha with a longer name';
  const short = 'Placeholder';
  await win.evaluate(
    async (names) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const name of names) {
        const made = await d.playlists.create(name, null, false);
        if (!made.ok) throw new Error(made.message);
      }
    },
    [long, short],
  );
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await sizeOperatorWindow(app, win, CI_WINDOW);
  /** The tip with exactly this name (Rename's and Delete's have their own, on the keyboard's focus). */
  const tip = (name: string) =>
    win.locator('[role="tooltip"]').filter({ has: win.getByText(name, { exact: true }) });
  const row = (name: string) =>
    win
      .getByTestId('playlist-node')
      .filter({ has: win.getByTestId('playlist-node-name').getByText(name, { exact: true }) });
  /** Its name ends in "…", and the keyboard's focus is on the row itself. */
  const state = (name: string) =>
    row(name).evaluate((el) => {
      const words = el.querySelector('[data-testid="playlist-node-name"]');
      return {
        cut: words instanceof HTMLElement && words.scrollWidth > words.clientWidth,
        focused: document.activeElement === el && el.matches(':focus-visible'),
      };
    });
  const settled = () =>
    win.evaluate(
      () =>
        new Promise<void>((done) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              done();
            });
          });
        }),
    );
  // Chosen with the pointer: Rename and Delete beside it, its name cut, and no tip (the pointer has its title).
  await row(long).click();
  await expect(row(long)).toHaveAttribute('aria-current', 'true');
  await expect.poll(async () => (await state(long)).cut, 'the chosen row’s name ends in “…”').toBe(true);
  await expect(row(long).getByTestId('playlist-node-name')).toHaveAttribute('title', long);
  await row(long).focus();
  await settled();
  await expect(tip(long)).toHaveCount(0);
  // From the keyboard: Tab to its Rename and back.
  await win.keyboard.press('Tab');
  await expect(row(long)).not.toBeFocused();
  await win.keyboard.press('Shift+Tab');
  await expect.poll(async () => (await state(long)).focused).toBe(true);
  await expect(tip(long)).toHaveCount(1);
  await expect(tip(long)).toBeVisible();
  const box = await tip(long).boundingBox();
  expect(box, 'the tip').not.toBeNull();
  expect(box?.x ?? -1, 'in the window').toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0), 'in the window').toBeLessThanOrEqual(CI_WINDOW.width);
  // Off it, to Rename: gone.
  await win.keyboard.press('Tab');
  await expect(row(long)).not.toBeFocused();
  await expect(tip(long)).toHaveCount(0);
  // A row whose name is whole has none, from the keyboard too.
  const order = await win.getByTestId('playlist-node-name').allTextContents();
  const towards = order.indexOf(short) > order.indexOf(long) ? 'Tab' : 'Shift+Tab';
  for (let i = 0; i < 8 && !(await state(short)).focused; i++) await win.keyboard.press(towards);
  expect(await state(short), 'the short name: whole, the keyboard on its row').toEqual({
    cut: false,
    focused: true,
  });
  await settled();
  await expect(tip(short)).toHaveCount(0);
  await expect(tip(long)).toHaveCount(0);
  await app.close();
});
