import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { chooseMenuItem, closeLibrary, launchApp, openLibrary, operatorPage, operatorReady } from './helpers';
import { EXPECTED_LIVE_TOOLS, selectLiveTool, SIMPLE_ONLY_LIVE_TOOLS } from './live-tools';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.29 bug hunt, the operator UI (bh-opui, 16 Dec 2026): every control of the redesigned operator window reached by
 * pointer and by keyboard in the combinations no other spec checks. a11y-display:72 checks the text at 200% at
 * 1280 x 720, Pro Mode first (reh1's Mac red there, 'OopsF9' and 'Sound on', is sc-a11y-2's, and while it fails its
 * Simple Mode part never runs); focus-keeper and small-window check rings and fit at 1024 x 645 in Pro Mode. Here:
 * - the smallest window Drashti allows (operator-window.ts minWidth 1024 x minHeight 640: Windows' least content is
 *   1008 x 601, under the Mac's 1024 x 612), at 100%, Pro and Simple Mode, in Black and in White (dark and light);
 * - Simple Mode with the text at 200% (View > Zoom In twice) at 1280 x 720, in Black and in White, and at the smallest;
 * and in each: every control in the window scrolled to as the keyboard would, then drawn on top where it is and not cut
 * off by the window or a box around it (as it opens, and with the show's playlist open in the middle); every Tab stop
 * round the window has a focus ring, is in sight, is not covered, and the keyboard is never left on the window's body;
 * the Screens dialog's controls, and Esc gives the keyboard back to what opened it. Then: every pointer tooltip whole in
 * the window; each tool open in turn; every menu the keyboard opens whole in the window (Pro Mode at 200% too, its menus
 * only: bh-opui's bug of 16 Dec, ui/Menu.tsx had no most height, so at 200% the open playlist's Playlist actions ran
 * 85 px off the window's foot, Duplicate, Rename playlist… and Delete playlist… out of reach).
 * On a failure each line names the control and prints BH_OPUI evidence (its box, what is on top, the box that cuts it).
 */

/** The smallest operator window's content: Windows' least (1008 wide, 1024 - 16 border; 640 - 31 title - 8 border). */
const SMALLEST = { width: 1008, height: 601 } as const;

type Look = 'black' | 'white';
type Mode = 'pro' | 'simple';

/** Zoom the operator window as View > Zoom In does (1 is 100%). */
async function zoom(app: ElectronApplication, factor: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, f) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(f);
  }, factor);
}

/**
 * Every visible control under `within` that cannot be reached: scrolled to (block and inline centre, as the keyboard
 * brings it), then something else is drawn at its middle, it has no size, or a box around it (or the window) cuts off
 * more than 1 px of it while that box has room for all of it. Each with its evidence.
 */
async function unreachable(page: Page, within: string, least: number): Promise<string[]> {
  const { checked, out } = await page.evaluate((selector) => {
    const out: string[] = [];
    let checked = 0;
    const root = document.querySelector(selector) ?? document.body;
    const controls = [
      ...root.querySelectorAll<HTMLElement>(
        'button, select, input, textarea, a[href], [role="separator"][tabindex="0"], [role="tab"], [role="switch"], [role="slider"]',
      ),
    ];
    const name = (el: Element) =>
      (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/gu, ' ').slice(0, 50);
    const where = (el: Element | null) =>
      el
        ? `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid') ?? ''}]` : ''} "${name(el).slice(0, 30)}"`
        : 'nothing';
    const box = (r: DOMRect) =>
      `${String(Math.round(r.left))},${String(Math.round(r.top))} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`;
    for (const el of controls) {
      if (el.offsetParent === null || el.closest('[hidden], [aria-hidden="true"], [inert]')) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      checked++;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(x, y);
      const sized = r.width > 0 && r.height > 0;
      const onTop = sized && hit !== null && (el === hit || el.contains(hit) || hit.contains(el));
      // The room it has: the window, and each box around it that clips what overflows it (its client box).
      let [top, left, bottom, right] = [0, 0, innerHeight, innerWidth];
      let cutter: Element | null = null;
      for (let up = el.parentElement; up; up = up.parentElement) {
        const st = getComputedStyle(up);
        if (st.overflowX === 'visible' && st.overflowY === 'visible') continue;
        const room = up.getBoundingClientRect();
        const t = room.top + up.clientTop;
        const l = room.left + up.clientLeft;
        const b = t + up.clientHeight;
        const rr = l + up.clientWidth;
        if (t > top || l > left || b < bottom || rr < right) cutter = up;
        [top, left, bottom, right] = [
          Math.max(top, t),
          Math.max(left, l),
          Math.min(bottom, b),
          Math.min(right, rr),
        ];
      }
      const roomFits = bottom - top >= r.height - 1 && right - left >= r.width - 1;
      const cutH = r.height - Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top));
      const cutW = r.width - Math.max(0, Math.min(r.right, right) - Math.max(r.left, left));
      const cut = roomFits && (cutH > 1 || cutW > 1);
      if (!onTop || cut)
        out.push(
          `${where(el)} at ${box(r)}: ${!sized ? 'no size' : !onTop ? `under ${where(hit)}` : ''}${cut ? ` cut ${String(Math.round(cutW))}x${String(Math.round(cutH))} by ${where(cutter)}` : ''}`,
        );
    }
    return { checked, out };
  }, within);
  // A sweep that found next to nothing to check has not checked the window.
  expect(checked, `controls checked under ${within}`).toBeGreaterThanOrEqual(least);
  console.log(`BH_OPUI checked ${String(checked)} controls under ${within}`);
  return out;
}

interface Stop {
  name: string;
  testid: string;
  ring: boolean;
  inView: boolean;
  /** How much of its box is on screen (0 to 1). */
  seen: number;
  covered: string;
  box: string;
}

/**
 * Where the keyboard is: null on the window's body (or nowhere). In view: some of it on screen, never entirely hidden
 * (WCAG 2.4.11, as a11y-keyboard.spec.ts judges); covered: something opaque drawn over the middle of what is on screen
 * of it. The window itself there (html or body: nothing of the page, or its scrollbar shown over the window's edge as it
 * scrolls) covers nothing.
 */
function focusOf(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) return null;
    const style = getComputedStyle(el);
    const ring =
      (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) ||
      (style.boxShadow !== 'none' && style.boxShadow !== '');
    const r = el.getBoundingClientRect();
    const across = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const down = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    const inView = r.width > 0 && r.height > 0 && across > 0 && down > 0;
    const seen = inView ? (across * down) / (r.width * r.height) : 0;
    const mx = Math.max(r.left, 0) + across / 2;
    const my = Math.max(r.top, 0) + down / 2;
    const hit = inView ? document.elementFromPoint(mx, my) : null;
    const middle = hit === document.documentElement || hit === document.body ? null : hit;
    // A see-through notice may lie over a control (the owner, 11 Nov 2026; a11y-keyboard.spec.ts's focusOf): only an
    // opaque thing over its middle covers it.
    const notice = document.querySelector('[data-testid="operator-notice"]');
    const back = notice ? getComputedStyle(notice).backgroundColor : '';
    const alpha = Number(
      /\/\s*([0-9.]+)\s*\)\s*$/u.exec(back)?.[1] ?? /^rgba\([^)]*,\s*([0-9.]+)\s*\)$/u.exec(back)?.[1] ?? 1,
    );
    const through = middle !== null && notice !== null && notice.contains(middle) && alpha < 1;
    const covered =
      middle !== null && middle !== el && !el.contains(middle) && !through
        ? `${middle.tagName.toLowerCase()}[${middle.getAttribute('data-testid') ?? ''}]`
        : '';
    return {
      name: (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/gu, ' ').slice(0, 50),
      testid: el.dataset['testid'] ?? '',
      ring,
      inView,
      seen,
      covered,
      box: `${String(Math.round(r.left))},${String(Math.round(r.top))} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`,
    };
  });
}

/**
 * Tab once round the window, from the top (the keyboard on the body), until the first stop comes again: every stop, and
 * how many presses left the keyboard on the body or nowhere (after the first stop, that is focus lost).
 */
async function tabRound(page: Page, max = 400): Promise<{ stops: Stop[]; lost: number; round: boolean }> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const stops: Stop[] = [];
  let lost = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const f = await focusOf(page);
    if (!f) {
      // Chromium leaves the keyboard on the body once between the last stop and the first: not a loss.
      if (stops.length > 0) lost++;
      continue;
    }
    const first = stops[0];
    if (first && stops.length > 3 && f.testid === first.testid && f.name === first.name)
      return { stops, lost: Math.max(0, lost - 1), round: true };
    stops.push(f);
  }
  return { stops, lost, round: false };
}

async function setUp(look: Look, mode: Mode, size: { width: number; height: number }, factor: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win, { video: false });
  await chooseMenuItem(app, `appearance-${look}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', look);
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
  } else await expect(win.getByTestId('arrangement-grid')).toBeVisible();
  await sizeOperatorWindow(app, win, size);
  if (factor !== 1) {
    await zoom(app, factor);
    await expect
      .poll(() => win.evaluate(() => window.innerWidth))
      .toBeLessThanOrEqual(Math.ceil(size.width / factor) + 1);
  }
  return { app, win };
}

/** The show's playlist open in the middle (Pro Mode opens on a presentation there), its items in sight. */
async function openThePlaylist(win: Page): Promise<void> {
  await win.evaluate(() => window.scrollTo(0, 0));
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
  await expect(win.getByTestId('playlist-item').first()).toBeVisible();
}

const evidence = (what: string, lines: readonly string[]) => {
  for (const line of lines) console.log(`BH_OPUI ${what} :: ${line}`);
};

const COMBOS: { mode: Mode; look: Look; size: { width: number; height: number }; factor: number }[] = [
  { mode: 'pro', look: 'black', size: SMALLEST, factor: 1 },
  { mode: 'pro', look: 'white', size: SMALLEST, factor: 1 },
  { mode: 'simple', look: 'black', size: SMALLEST, factor: 1 },
  { mode: 'simple', look: 'white', size: SMALLEST, factor: 1 },
  { mode: 'simple', look: 'black', size: { width: 1280, height: 720 }, factor: 2 },
  { mode: 'simple', look: 'white', size: { width: 1280, height: 720 }, factor: 2 },
  // The text at 200% in the smallest window: Simple Mode's least (960 x 540, SimpleApp.tsx) is then wider and taller
  // than the window, which scrolls both ways.
  { mode: 'simple', look: 'black', size: SMALLEST, factor: 2 },
];

for (const { mode, look, size, factor } of COMBOS) {
  const what = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode in ${look === 'black' ? 'Black' : 'White'} at ${String(size.width)} x ${String(size.height)}, text ${String(factor * 100)}%`;
  test(`${what}: every control reached by pointer, and by Tab with its focus seen, never covered or lost`, async () => {
    test.setTimeout(180_000);
    const { app, win } = await setUp(look, mode, size, factor);
    const root = mode === 'simple' ? '[data-testid="simple-mode"]' : '#root';
    const soft = expect.configure({ soft: true });

    const inWindow = await unreachable(win, root, 20);
    evidence(`${what} window`, inWindow);
    soft(inWindow, `${what}: controls not reached by pointer`).toEqual([]);
    // The show's playlist open in the middle: its items and its own bar's controls too.
    await openThePlaylist(win);
    const withPlaylist = await unreachable(win, root, 20);
    evidence(`${what} window, its playlist open`, withPlaylist);
    soft(withPlaylist, `${what}, its playlist open: controls not reached by pointer`).toEqual([]);
    // Nothing runs off the window sideways that the window cannot scroll to (the reach above), and the columns are
    // all on screen: the window scrolls sideways only when its content is wider than the window.
    if (factor === 1) {
      const wide = await win.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      soft(wide, `${what}: the window scrolls sideways at its own size`).toBeLessThanOrEqual(0);
    }

    // Pro Mode's library over the playlists: every control of its own reached.
    if (mode === 'pro') {
      await openLibrary(win);
      const library = await unreachable(win, '[data-testid="library-sheet"]', 5);
      evidence(`${what} library`, library);
      soft(library, `${what}: the library's controls not reached`).toEqual([]);
      await closeLibrary(win);
    }

    // A dialog: Screens (Simple Mode's header opens it from its screens summary), as large as the window allows,
    // scrolling inside; opened by the keyboard and closed by Esc, the keyboard back on what opened it.
    await win.evaluate(() => window.scrollTo(0, 0));
    const opener =
      mode === 'simple'
        ? win.getByTestId('screens-summary')
        : win.getByRole('button', { name: 'Screens', exact: true }).first();
    await opener.focus();
    await win.keyboard.press('Enter');
    const dialog = win.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const screens = await unreachable(win, '[role="dialog"]', 2);
    evidence(`${what} Screens`, screens);
    soft(screens, `${what}: the Screens dialog's controls not reached`).toEqual([]);
    await win.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(
      opener,
      `${what}: Esc on the Screens dialog gives the keyboard back to what opened it`,
    ).toBeFocused();

    // The keyboard once round the window.
    const { stops, lost, round } = await tabRound(win);
    const bad = stops
      .filter((s) => !s.ring || !s.inView || s.covered !== '')
      .map(
        (s) =>
          `"${s.name}" [${s.testid}] at ${s.box}:${s.ring ? '' : ' no ring'}${s.inView ? '' : ' out of sight'}${s.covered ? ` covered by ${s.covered}` : ''}`,
      );
    // Noted, not judged (WCAG 2.4.11's minimum is "not entirely hidden"): a stop the keyboard leaves mostly off screen.
    // Chromium's focus scrolls a control the window shows part of no further on that axis (bh-opui, 16 Dec: Simple Mode
    // at 200%, WallpaperF12 17 px of 153 at the right edge, the window not scrolled sideways).
    const partly = stops
      .filter((s) => s.inView && s.seen < 0.5)
      .map(
        (s) =>
          `partly off screen: "${s.name}" [${s.testid}] at ${s.box}, ${String(Math.round(s.seen * 100))}% seen`,
      );
    evidence(`${what} Tab`, [
      `${String(stops.length)} stops, round ${String(round)}, lost ${String(lost)}`,
      ...partly,
      ...bad,
    ]);
    expect(round, `${what}: Tab came round to the first stop`).toBe(true);
    soft(stops.length, `${what}: Tab stops`).toBeGreaterThan(10);
    soft(lost, `${what}: Tab presses that left the keyboard on the body`).toBe(0);
    soft(bad, `${what}: Tab stops with no ring, out of sight or covered`).toEqual([]);

    if (factor !== 1) await zoom(app, 1);
    await app.close();
  });
}

/*
 * Every tooltip the pointer brings (ui/Tooltip.tsx, the anchors marked data-tip-words) at the smallest window in Pro
 * Mode and with the text at 200% in Simple Mode: it shows whole inside the window (Tooltip.tsx places it above, or
 * below where there is no room, kept 4 px in from the sides) and never over the control it is about. One that does not
 * show in its moment (onlyWhen: a row's name shown whole needs none) is counted, not judged.
 */
for (const { mode, size, factor } of [
  { mode: 'pro' as const, size: SMALLEST, factor: 1 },
  { mode: 'simple' as const, size: { width: 1280, height: 720 }, factor: 2 },
]) {
  const what = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} x ${String(size.height)}, text ${String(factor * 100)}%`;
  test(`${what}: every pointer tooltip shows whole inside the window and off its own control`, async () => {
    test.setTimeout(240_000);
    const { app, win } = await setUp('black', mode, size, factor);
    const root = mode === 'simple' ? '[data-testid="simple-mode"]' : '#root';
    const count = await win.evaluate(
      (sel) =>
        [...(document.querySelector(sel) ?? document.body).querySelectorAll<HTMLElement>('[data-tip-words]')]
          .length,
      root,
    );
    const tip = win.getByRole('tooltip', { includeHidden: true });
    const bad: string[] = [];
    let shown = 0;
    for (let i = 0; i < count; i++) {
      const anchor = win.locator(root).locator('[data-tip-words]').nth(i);
      const words = (await anchor.getAttribute('data-tip-words')) ?? '';
      const control = anchor.locator(':scope > *').first();
      if (
        !(await control.isVisible()) ||
        (await anchor.evaluate((a) => a.closest('[inert], [aria-hidden="true"]') !== null))
      )
        continue;
      await win.mouse.move(1, 1);
      await expect.poll(() => tip.count(), { message: 'no tooltip before the pointer comes' }).toBe(0);
      await control.scrollIntoViewIfNeeded();
      await control.hover();
      // Its moment is 450 ms: a tip that has not come in 2 s is one onlyWhen holds back.
      const came = await expect
        .poll(() => tip.count(), { timeout: 2000 })
        .toBe(1)
        .then(
          () => true,
          () => false,
        );
      if (!came) continue;
      // Placed (it is drawn at -9999 until its place is worked out). One its owner takes away meanwhile (a status
      // whose words came back) is not judged.
      await expect
        .poll(() =>
          win.evaluate(() => {
            const t = document.querySelector('[role="tooltip"]');
            return t ? t.getBoundingClientRect().left > -1000 : 'gone';
          }),
        )
        .not.toBe(false);
      const found = await win.evaluate(
        ({ sel, n }) => {
          const a = [
            ...(document.querySelector(sel) ?? document.body).querySelectorAll<HTMLElement>(
              '[data-tip-words]',
            ),
          ][n];
          const t = document.querySelector('[role="tooltip"]');
          if (!a || !t) return 'gone';
          const own = (a.firstElementChild ?? a).getBoundingClientRect();
          const r = t.getBoundingClientRect();
          const out: string[] = [];
          if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
            out.push('outside the window');
          const across = Math.min(r.right, own.right) - Math.max(r.left, own.left);
          const down = Math.min(r.bottom, own.bottom) - Math.max(r.top, own.top);
          if (across > 1 && down > 1)
            out.push(`over its control by ${String(Math.round(across))}x${String(Math.round(down))}`);
          const b = (x: DOMRect) =>
            `${String(Math.round(x.left))},${String(Math.round(x.top))} ${String(Math.round(x.width))}x${String(Math.round(x.height))}`;
          return out.length
            ? `${out.join(', ')}: tip ${b(r)}, control ${b(own)}, window ${String(innerWidth)}x${String(innerHeight)}`
            : '';
        },
        { sel: root, n: i },
      );
      if (found === 'gone') continue;
      shown++;
      if (found) bad.push(`"${words.slice(0, 40)}" ${found}`);
    }
    evidence(`${what} tooltips`, [`${String(count)} anchors, ${String(shown)} shown`, ...bad]);
    expect(shown, `${what}: tooltips shown`).toBeGreaterThan(3);
    expect(bad, `${what}: tooltips cut off by the window or over their own control`).toEqual([]);
    if (factor !== 1) await zoom(app, 1);
    await app.close();
  });
}

/*
 * Each tool open in turn (the tools' toolbar; Simple Mode's own tools where it has them): every control of the window,
 * the open tool's drawer and its scroller among them, reached by pointer at the smallest window in Pro and Simple Mode
 * and with the text at 200% in Simple Mode. small-window.spec.ts checks LIVE's own controls fit with each tool at
 * 1024 x 645; here every control in the drawer too, at the least the window can be.
 */
for (const { mode, size, factor } of [
  { mode: 'pro' as const, size: SMALLEST, factor: 1 },
  { mode: 'simple' as const, size: SMALLEST, factor: 1 },
  { mode: 'simple' as const, size: { width: 1280, height: 720 }, factor: 2 },
]) {
  const what = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} x ${String(size.height)}, text ${String(factor * 100)}%`;
  test(`${what}: with each tool open, every control in the window and the tool reached by pointer`, async () => {
    test.setTimeout(240_000);
    const { app, win } = await setUp('black', mode, size, factor);
    const root = mode === 'simple' ? '[data-testid="simple-mode"]' : '#root';
    const soft = expect.configure({ soft: true });
    let opened = 0;
    for (const tool of [...EXPECTED_LIVE_TOOLS, ...SIMPLE_ONLY_LIVE_TOOLS]) {
      if ((await win.getByTestId(`tool-rail-${tool.id}`).count()) === 0) continue;
      await win.evaluate(() => window.scrollTo(0, 0));
      await selectLiveTool(win, tool.id);
      opened++;
      const bad = await unreachable(win, root, 20);
      evidence(`${what}, ${tool.name} open`, bad);
      soft(bad, `${what}, ${tool.name} open: controls not reached by pointer`).toEqual([]);
    }
    console.log(`BH_OPUI ${what}: ${String(opened)} tools opened`);
    expect(opened, `${what}: tools opened`).toBeGreaterThanOrEqual(
      mode === 'pro' ? EXPECTED_LIVE_TOOLS.length : 1,
    );
    if (factor !== 1) await zoom(app, 1);
    await app.close();
  });
}

/*
 * Every menu the window's own buttons open (aria-haspopup="menu": ui/Menu.tsx and the tools' More, a playlist row's
 * More, a video's captions), opened by the keyboard at the smallest window in Pro and Simple Mode and with the text
 * at 200% in Simple Mode (and at the smallest window too): the keyboard goes into it; every one of its choices is whole
 * inside the window and drawn on top, so the pointer can reach it; Esc shuts it and gives the keyboard back to what
 * opened it. Menu.tsx keeps a menu 4 px in from the window's edges where it fits.
 */
for (const { mode, size, factor } of [
  { mode: 'pro' as const, size: SMALLEST, factor: 1 },
  { mode: 'simple' as const, size: SMALLEST, factor: 1 },
  { mode: 'simple' as const, size: { width: 1280, height: 720 }, factor: 2 },
  { mode: 'simple' as const, size: SMALLEST, factor: 2 },
  // Pro Mode's own menus at 200% (its window's other controls there are a11y-display:72's).
  { mode: 'pro' as const, size: { width: 1280, height: 720 }, factor: 2 },
]) {
  const what = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} x ${String(size.height)}, text ${String(factor * 100)}%`;
  test(`${what}: every menu opened by the keyboard is whole in the window, its choices reached, and Esc gives the keyboard back`, async () => {
    test.setTimeout(240_000);
    const { app, win } = await setUp('black', mode, size, factor);
    const root = mode === 'simple' ? '[data-testid="simple-mode"]' : '#root';
    const bad: string[] = [];
    const seen: string[] = [];
    let total = 0;
    let opened = 0;
    // As the window opens (Pro Mode's middle on a presentation), then with the show's playlist open in the middle (its
    // Playlist actions, the longest of the window's menus, and its items' own).
    for (const state of ['as it opens', 'its playlist open']) {
      if (state !== 'as it opens') await openThePlaylist(win);
      // The buttons that open a menu (Enter), then the rows whose right-click menu the keyboard opens (Shift+F10): the
      // playlists' and the open playlist's items.
      const targets = [
        ...(await win.locator(root).locator('[aria-haspopup="menu"]').all()).map((at) => ({
          at,
          key: 'Enter',
        })),
        ...(await win.locator(root).getByTestId('playlist-node').all()).map((at) => ({
          at,
          key: 'Shift+F10',
        })),
        ...(await win.locator(root).getByTestId('playlist-item').all()).map((at) => ({
          at,
          key: 'Shift+F10',
        })),
      ];
      total += targets.length;
      for (const { at: opener, key } of targets) {
        const usable = await opener.evaluate(
          (el) =>
            el instanceof HTMLElement &&
            el.getClientRects().length > 0 &&
            !el.closest('[hidden], [aria-hidden="true"], [inert]') &&
            !(el as HTMLButtonElement).disabled,
        );
        if (!usable) continue;
        const name = ((await opener.getAttribute('aria-label')) ?? (await opener.textContent()) ?? '')
          .trim()
          .replace(/\s+/gu, ' ')
          .slice(0, 40);
        await opener.focus();
        await win.keyboard.press(key);
        const menu = win.getByRole('menu');
        await expect(menu, `${what}: "${name}" opens its menu by ${key}`).toHaveCount(1);
        opened++;
        // In place (Menu.tsx places it once laid out), and the keyboard in it.
        await expect
          .poll(() => menu.evaluate((m) => m.contains(document.activeElement)), {
            message: `${what}: the keyboard in "${name}"'s menu`,
          })
          .toBe(true);
        const found = await menu.evaluate((m) => {
          const out: string[] = [];
          const b = (r: DOMRect) =>
            `${String(Math.round(r.left))},${String(Math.round(r.top))} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`;
          const whole = m.getBoundingClientRect();
          for (const item of m.querySelectorAll<HTMLElement>('[role^="menuitem"]')) {
            // As the arrows bring it: a menu that scrolls inside itself (the tools' More) shows it.
            item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const r = item.getBoundingClientRect();
            const inside =
              r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
            const hit = inside ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
            const reached = hit !== null && (hit === item || item.contains(hit));
            if (!inside || !reached)
              out.push(
                `"${(item.getAttribute('aria-label') ?? item.textContent).trim().slice(0, 30)}" at ${b(r)}${inside ? ' under another' : ' outside the window'}`,
              );
          }
          const items = m.querySelectorAll('[role^="menuitem"]').length;
          return {
            seen: `${String(items)} choices, menu ${b(whole)} in a window ${String(innerWidth)}x${String(innerHeight)}`,
            out,
          };
        });
        seen.push(`${state}: "${name}" (${key}): ${found.seen}`);
        if (found.out.length) bad.push(`${state}: "${name}": ${found.seen}; ${found.out.join('; ')}`);
        await win.keyboard.press('Escape');
        await expect(menu, `${what}: Esc shuts "${name}"'s menu`).toHaveCount(0);
        await expect(opener, `${what}: Esc on "${name}"'s menu gives the keyboard back to it`).toBeFocused();
      }
    }
    evidence(`${what} menus`, [`${String(total)} openers, ${String(opened)} opened`, ...seen, ...bad]);
    expect(opened, `${what}: menus opened`).toBeGreaterThanOrEqual(1);
    expect(bad, `${what}: menu choices outside the window or covered`).toEqual([]);
    if (factor !== 1) await zoom(app, 1);
    await app.close();
  });
}
