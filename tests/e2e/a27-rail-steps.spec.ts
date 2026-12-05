import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { EXPECTED_LIVE_TOOLS, expectProToolInventory } from './live-tools';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from './window-size';

/*
 * The Tools rail's steps (alpha.27, N02 option B; ui3-help-rail's M1): while LIVE stands and the rail's tools are
 * taller than its room, two steps at its ends bring every tool wholly into view with the mouse alone, one tool a press.
 * A press takes no focus, opens nothing, never scrolls the rail sideways and moves no LIVE control. There are no steps
 * where every tool fits, where LIVE does not stand, or under the floor (two steps and one whole tool between them). At
 * the least rail LIVE stands in, the arrow keys still show each focused tool whole. Each window is found by its height,
 * as this platform and look lay it out: the only pixel counts here are the rail's own (its floor, and one tool a step).
 */

/** Two steps (IconButton `sm`, 28 px each), the padding above the first tool (4 px) and one whole tool (32 px). */
const FLOOR = 92;
/** What one step moves the rail: one tool and the gap after it. */
const STEP = 34;
const WIDTH = CI_WINDOW.width;
const IDS = EXPECTED_LIVE_TOOLS.map((tool) => tool.id);

interface Rail {
  /** LIVE stands (LiveColumn's data-still). */
  still: boolean;
  /** The rail's column: the room the dock gives it, which never depends on whether the steps are drawn. */
  room: number;
  /** The rail's tools (its scrollHeight), how much of them is seen, and where it is scrolled. */
  tools: number;
  seen: number;
  top: number;
  left: number;
  /** How many steps are drawn. */
  steps: number;
}

const readRail = (win: Page): Promise<Rail> =>
  win.evaluate(() => {
    const column = document.querySelector('[data-testid="live-column"]');
    const scroller = document.querySelector<HTMLElement>('[data-testid="tool-rail-scroll"]');
    const box = scroller?.parentElement;
    if (!column || !scroller || !box) throw new Error('The live column and its Tools rail are drawn');
    return {
      still: column.getAttribute('data-still') === 'true',
      room: box.clientHeight,
      tools: scroller.scrollHeight,
      seen: scroller.clientHeight,
      top: scroller.scrollTop,
      left: scroller.scrollLeft,
      steps: document.querySelectorAll('[data-testid^="tool-steps-"]').length,
    };
  });

/** What the rail reads once it has read the same for 300 ms (LIVE's verdict and the steps follow a resize by a frame). */
async function settledRail(win: Page, where: string): Promise<Rail> {
  let got = await readRail(win);
  let last = '';
  let since = 0;
  await expect
    .poll(
      async () => {
        got = await readRail(win);
        const now = JSON.stringify(got);
        if (now !== last) {
          last = now;
          since = Date.now();
        }
        // A stable geometry getter can precede a rendering update. Settle only with the same exact step rule.
        const shown = got.still && got.tools > got.room && got.room >= FLOOR;
        return Date.now() - since >= 300 && got.steps === (shown ? 2 : 0);
      },
      { message: `the rail held still for 300 ms ${where}`, intervals: [100] },
    )
    .toBe(true);
  return got;
}

/**
 * The rail at `height` once settled, held to the rule wherever it is read: two steps exactly while LIVE stands, its
 * tools are taller than its room, and that room leaves one whole tool between them; otherwise none.
 */
async function railAt(app: ElectronApplication, win: Page, height: number): Promise<Rail> {
  await sizeOperatorWindow(app, win, { width: WIDTH, height });
  const where = `at ${String(WIDTH)} × ${String(height)}`;
  const rail = await settledRail(win, where);
  const shown = rail.still && rail.tools > rail.room && rail.room >= FLOOR;
  expect(rail.steps, `${where}: ${JSON.stringify(rail)}`).toBe(shown ? 2 : 0);
  return rail;
}

/** Which tools are wholly inside the rail's view. */
const wholeTools = (win: Page): Promise<string[]> =>
  win.evaluate(() => {
    const scroller = document.querySelector('[data-testid="tool-rail-scroll"]');
    if (!scroller) return [];
    const view = scroller.getBoundingClientRect();
    return [...scroller.querySelectorAll('[data-testid^="tool-rail-"]')]
      .filter((tool) => {
        const box = tool.getBoundingClientRect();
        return box.top >= view.top - 0.5 && box.bottom <= view.bottom + 0.5;
      })
      .map((tool) => (tool.getAttribute('data-testid') ?? '').replace('tool-rail-', ''));
  });

/** Where the keyboard is. */
const focused = (win: Page): Promise<string> =>
  win.evaluate(() => {
    const at = document.activeElement;
    return at ? (at.getAttribute('data-testid') ?? at.tagName.toLowerCase()) : 'nothing';
  });

/** Each tool's aria-expanded, in the rail's order. */
const expanded = (win: Page): Promise<(string | null)[]> =>
  win
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .locator('[data-testid^="tool-rail-"]')
    .evaluateAll((all) => all.map((tool) => tool.getAttribute('aria-expanded')));

/** LIVE's fixed controls and the dock's parts: where each is and how big. */
const fixedParts = (win: Page): Promise<string[]> =>
  win.evaluate(() =>
    ['live-preview', 'show-back', 'show-next', 'show-oops', 'tool-dock-status', 'tool-rail-scroll'].map(
      (id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el || el.getClientRects().length === 0) return `${id}: not drawn`;
        const r = el.getBoundingClientRect();
        return `${id}: ${r.left.toFixed(1)}, ${r.top.toFixed(1)}, ${r.width.toFixed(1)} × ${r.height.toFixed(1)}`;
      },
    ),
  );

/** Press `step` with the mouse alone until it is disabled; each press moves the rail one tool, never past its end. */
async function pressUntilDisabled(win: Page, step: Locator, way: 'up' | 'down'): Promise<string[]> {
  const keyboard = await focused(win);
  const reached = new Set(await wholeTools(win));
  for (let presses = 0; ; presses += 1) {
    const rail = await readRail(win);
    const more = way === 'down' ? rail.top + rail.seen < rail.tools - 0.5 : rail.top > 0.5;
    if (!more) break;
    expect(presses, `${way}: at most one press a tool`).toBeLessThan(IDS.length);
    await expect(step).toBeEnabled();
    await step.click();
    const end = Math.max(0, rail.tools - rail.seen);
    const want = way === 'down' ? Math.min(end, rail.top + STEP) : Math.max(0, rail.top - STEP);
    await expect
      .poll(async () => Math.abs((await readRail(win)).top - want) <= 1, {
        message: `${way} press ${String(presses + 1)}: from ${String(rail.top)} to ${String(want)}`,
      })
      .toBe(true);
    expect(await focused(win), `${way} press ${String(presses + 1)}: the keyboard stays where it was`).toBe(
      keyboard,
    );
    expect((await readRail(win)).left, 'the rail never scrolls sideways').toBe(0);
    for (const id of await wholeTools(win)) reached.add(id);
  }
  await expect(step, `${way}: at its end the step is disabled, not taken away`).toBeDisabled();
  await expect(step).toBeVisible();
  return [...reached];
}

test('the Tools rail’s steps: only where LIVE stands and the rail overflows with room for them; the mouse alone reaches every tool, and the least rail keeps the keys', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await expectProToolInventory(win);
    const live = win.getByRole('complementary', { name: 'Live', exact: true });
    const down = win.getByTestId('tool-steps-down');
    const up = win.getByTestId('tool-steps-up');
    const tool = (id: string | undefined) => {
      if (id === undefined) throw new Error('One of the rail’s eleven tools');
      return win.getByTestId(`tool-rail-${id}`);
    };

    // Every tool fits in a tall window: no steps.
    const tall = await railAt(app, win, 1200);
    expect(tall.still, 'LIVE stands at 1200 high').toBe(true);
    expect(tall.tools, 'every tool fits at 1200 high').toBeLessThanOrEqual(tall.room);
    expect(tall.steps).toBe(0);

    // The least window LIVE stands in, by halves: standing at 900, not at 200.
    let standing = 900;
    let not = 200;
    expect((await railAt(app, win, standing)).still, 'LIVE stands at 900 high').toBe(true);
    expect((await railAt(app, win, not)).still, 'LIVE does not stand at 200 high').toBe(false);
    while (standing - not > 1) {
      const mid = Math.floor((standing + not) / 2);
      if ((await railAt(app, win, mid)).still) standing = mid;
      else not = mid;
    }
    const gone = await railAt(app, win, not);
    expect(gone.still, `LIVE does not stand at ${String(not)} high`).toBe(false);
    expect(gone.steps, 'no steps where LIVE does not stand').toBe(0);

    // The least rail LIVE stands in is under the floor (ui3-help-rail's M1): no steps, and the arrow keys still show
    // each focused tool whole, as before the steps.
    const least = await railAt(app, win, standing);
    expect(least.still).toBe(true);
    expect(least.tools, 'the least rail overflows').toBeGreaterThan(least.room);
    expect(least.room, `the least rail (${String(standing)} high) is under the steps’ floor`).toBeLessThan(
      FLOOR,
    );
    expect(least.steps, 'no steps under the floor').toBe(0);
    await tool(IDS[0]).focus();
    await expect(tool(IDS[0])).toBeInViewport({ ratio: 1 });
    for (const id of IDS.slice(1)) {
      await win.keyboard.press('ArrowDown');
      await expect(tool(id)).toBeFocused();
      await expect(tool(id), `${id}: whole in the least rail, by the keys`).toBeInViewport({ ratio: 1 });
    }
    await win.keyboard.press('Home');
    await expect(tool(IDS[0])).toBeFocused();
    await expect(tool(IDS[0])).toBeInViewport({ ratio: 1 });

    // The least window with the steps: from the floor up, a few pixels at a time.
    let shown = standing;
    let rail = least;
    while (rail.steps === 0) {
      shown += 4;
      expect(shown, 'the steps show within 200 px above the least window LIVE stands in').toBeLessThan(
        standing + 200,
      );
      rail = await railAt(app, win, shown);
    }
    expect(rail.room).toBeGreaterThanOrEqual(FLOOR);
    await liveColumnToTop(live);
    rail = await settledRail(win, `at ${String(WIDTH)} × ${String(shown)}, scrolled to the top`);
    expect(rail.top).toBe(0);
    await expect(down).toHaveAccessibleName('Scroll tools down');
    await expect(up).toHaveAccessibleName('Scroll tools up');
    for (const step of [down, up]) await expect(step, 'never a Tab stop').toHaveAttribute('tabindex', '-1');
    await expect(down).toBeEnabled();
    await expect(up, 'at the top, up is disabled').toBeDisabled();
    await expectProToolInventory(win);

    // The mouse alone: no wheel, no keys. The keyboard stays on the tool it was on.
    await expect(tool(IDS[0])).toBeFocused();
    const opened = await expanded(win);
    expect(
      opened.every((state) => state === 'false'),
      'nothing open',
    ).toBe(true);
    const fixed = await fixedParts(win);
    const reached = await pressUntilDisabled(win, down, 'down');
    expect([...reached].sort(), 'every tool came wholly into view').toEqual([...IDS].sort());
    await expect(tool(IDS[IDS.length - 1])).toBeInViewport({ ratio: 1 });
    await expect(up).toBeEnabled();
    expect(await expanded(win), 'no step opened or closed a tool').toEqual(opened);
    expect(await fixedParts(win), 'no LIVE control moved').toEqual(fixed);
    await pressUntilDisabled(win, up, 'up');
    await expect(tool(IDS[0])).toBeInViewport({ ratio: 1 });
    await expect(tool(IDS[0])).toBeFocused();
    expect(await expanded(win)).toEqual(opened);
    expect(await fixedParts(win)).toEqual(fixed);

    // In forced colours (a contrast theme) each step keeps an edge of the system's own colours, enabled or not.
    await win.emulateMedia({ forcedColors: 'active' });
    for (const step of [down, up]) {
      await expect(step).toBeVisible();
      const edge = await step.evaluate((b) => {
        const st = getComputedStyle(b);
        return {
          width: st.borderTopWidth,
          style: st.borderTopStyle,
          color: st.borderTopColor,
          ink: st.color,
        };
      });
      expect(edge.width).toBe('1px');
      expect(edge.style).toBe('solid');
      expect(edge.color, 'a drawn edge').not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/u);
      expect(edge.ink, 'a drawn chevron').not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/u);
    }
    await win.emulateMedia({ forcedColors: 'none' });
  } finally {
    await app.close();
  }
});
