import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, NO_PLACEHOLDERS, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { settledRead } from './help';
import { sizeOperatorWindow } from './window-size';

/*
 * The owner's look at his second alpha.28 app (11 Dec 2026, ~18:27), two changes.
 *
 * 1. "the space on the left side is uneven": the left column's Library and Sabha flow pills, its playlist rows and its
 *    strips' last buttons (New, Import…) started 8 px from the window's edge but stopped 32 px short of the divider
 *    (their own 8 px and the divider's grab area's 24 px, kept empty: ui/splitter-targets.css). Now they run evenly
 *    to both edges: as far from the window's edge as from the divider's line. In Pro and Simple Mode, at his MacBook's
 *    1512 × 982 and at 1280 × 720.
 * 2. The diya, "Both of those": none before "Drashti" in the top bar (its Gujarati name stays, on the name's line), and
 *    none in the empty places, which keep their words and their own icon. The Welcome, About and the opening keep theirs
 *    (first-start.spec.ts, a28-ui-art.spec.ts, opening.spec.ts).
 *
 * Placeholder names only.
 */

const SIZES = [
  { width: 1512, height: 982 },
  { width: 1280, height: 720 },
] as const;

interface Edge {
  what: string;
  left: number;
  right: number;
}

/** The left column's edges: the window's edge, the divider's line, and each part that runs across it. */
const leftColumn = (win: Page) =>
  win.evaluate(() => {
    const column = document.querySelector('[data-testid="column-left"]');
    if (!column) throw new Error('no left column');
    const shown = (el: Element | null | undefined): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== 'hidden';
    const edge = (what: string, els: Element[]) => {
      const boxes = els.map((el) => el.getBoundingClientRect());
      return {
        what,
        left: Math.min(...boxes.map((b) => b.left)),
        right: Math.max(...boxes.map((b) => b.right)),
      };
    };
    const parts: Edge[] = [];
    const pills = ['library-button', 'sabha-flow-button']
      .map((id) => column.querySelector(`[data-testid="${id}"]`))
      .filter(shown);
    if (pills.length > 0) parts.push(edge('the Library and Sabha flow pills', pills));
    const row = column.querySelector('[data-testid="playlist-node"]');
    if (shown(row)) parts.push(edge('the playlist row', [row]));
    for (const [what, strip] of [
      ['Playlists and New', column.querySelector('[data-testid="playlists"] [data-strip]')],
      ['Wallpapers and Import…', column.querySelector('[data-testid="wallpapers"] [data-strip]')],
    ] as const) {
      if (!shown(strip)) continue;
      // The strip's heading starts with its icon on the pills' icon line; its last button ends where the rows end.
      const buttons = [...strip.querySelectorAll('button')].filter(shown);
      const last = buttons.at(-1);
      if (last)
        parts.push({
          what: `${what}: its last button`,
          left: NaN,
          right: last.getBoundingClientRect().right,
        });
    }
    const box = column.getBoundingClientRect();
    return { left: box.left, right: box.right, parts };
  });

/** Each part's insets, from the window's edge and from the divider's line, in whole hundredths. */
const insets = (got: Awaited<ReturnType<typeof leftColumn>>) =>
  got.parts.map((p) => ({
    what: p.what,
    left: Number.isNaN(p.left) ? null : Math.round((p.left - got.left) * 100) / 100,
    right: Math.round((got.right - p.right) * 100) / 100,
  }));

test('the left column runs evenly to both edges: its parts as far from the window’s edge as from the divider’s line, ±1 px, in Pro and Simple Mode at 1512 × 982 and 1280 × 720 (the owner, 11 Dec 2026: “the space on the left side is uneven”)', async () => {
  test.setTimeout(150_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.playlists.create('Placeholder A', null, false);
      if (!made.ok) throw new Error(made.message);
    });
    for (const mode of ['pro', 'simple'] as const) {
      await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
      await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
      for (const size of SIZES) {
        const at = `${mode} ${String(size.width)} × ${String(size.height)}`;
        await sizeOperatorWindow(app, win, size);
        await expect(win.getByTestId('playlist-node').first()).toBeVisible();
        const got = insets(await settledRead(win, size, () => leftColumn(win), `${at}: the left column`));
        const whats = got.map((p) => p.what);
        expect(whats, at).toContain('the playlist row');
        expect(whats, at).toContain('Playlists and New: its last button');
        expect(whats, at).toContain('Wallpapers and Import…: its last button');
        if (mode === 'pro') expect(whats, at).toContain('the Library and Sabha flow pills');
        // The column's start: where its pills and rows begin (each line's own start, the same for all of them).
        const starts = got.flatMap((p) => (p.left === null ? [] : [p.left]));
        const start = Math.min(...starts);
        const faults = got.flatMap((p) => {
          const out: string[] = [];
          if (p.left !== null && Math.abs(p.left - p.right) > 1)
            out.push(
              `${p.what}: ${String(p.left)} px from the window's edge, ${String(p.right)} px from the divider`,
            );
          if (p.left === null && Math.abs(start - p.right) > 1)
            out.push(
              `${p.what}: ${String(p.right)} px from the divider, the column's start ${String(start)} px in`,
            );
          return out;
        });
        expect(faults, `${at}: ${JSON.stringify(got)}`).toEqual([]);
      }
    }
  } finally {
    await app.close();
  }
});

/** What draws a picture (the Blender art's box or picture, the drawn mark, the unlit lamp) in this place. */
const PICTURES = '[data-art], img, picture, svg[data-mark], [data-testid="unlit-lamp"]';

test('no diya before “Drashti” in the top bar nor in the empty places, in Pro and Simple Mode; the Gujarati name stays on the name’s line, and the empty places keep their words and their icon (the owner, 11 Dec 2026: “Both of those”)', async () => {
  test.setTimeout(120_000);
  // Nothing chosen in the middle, so its Start here shows (no placeholder presentation to open).
  const { app } = await launchApp(NO_PLACEHOLDERS);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZES[0]);
    const header = win.getByTestId('app-header');
    const name = header.getByRole('heading', { level: 1 });
    await expect(name).toHaveText('Drashti');
    await expect(name.locator(PICTURES)).toHaveCount(0);
    await expect(header.locator('[data-art]')).toHaveCount(0);
    // The Gujarati name 6 px after "Drashti", on its line: their middles within half a pixel. alpha.29's arranged top bar
    // (4dd45994e; ui29 design-zones/mock.src.html, the approved photos' `.brand small`: 6 px); alpha.28's was 10 px.
    const gujarati = header.locator('[data-wordmark]');
    await expect(gujarati).toBeVisible();
    const [a, b] = [await name.boundingBox(), await gujarati.boundingBox()];
    expect(Math.abs((a?.y ?? 0) + (a?.height ?? 0) / 2 - ((b?.y ?? 0) + (b?.height ?? 0) / 2))).toBeLessThan(
      0.5,
    );
    expect((b?.x ?? 0) - ((a?.x ?? 0) + (a?.width ?? 0))).toBeCloseTo(6, 0);
    // The empty places: the playlists' (no playlist yet) and the middle's, Today's first steps (alpha.28 UI pass, P8).
    const playlists = win.locator('.lamp-empty').filter({ has: win.getByText('No playlists yet') });
    await expect(playlists).toBeVisible();
    await expect(playlists.locator(PICTURES)).toHaveCount(0);
    // Its own icon, as every other empty place has (the Wallpapers' beside it), on the empty places' tile; re-pinned
    // 12 Dec 2026 (alpha.28 UI P2, was one svg in all): the second is its way on, New playlist's icon.
    await expect(playlists.locator('[data-empty-tile] svg')).toHaveCount(1);
    await expect(playlists.locator('svg')).toHaveCount(2);
    const start = win.getByTestId('start-here');
    await expect(start.getByRole('heading', { name: 'Start here · 3 steps' })).toBeVisible();
    await expect(start.locator(PICTURES)).toHaveCount(0);
    // Its heading is the first thing drawn in it, and the steps follow.
    expect(await start.evaluate((el) => el.querySelector('h2, h3, svg, [data-art]')?.tagName)).toBe('H3');
    await expect(start.getByTestId('start-step')).toHaveCount(3);
    // Simple Mode's top bar and its empty open playlist.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    const simple = win.getByTestId('simple-mode');
    await expect(simple).toBeVisible();
    const simpleName = simple.getByRole('heading', { level: 1 });
    await expect(simpleName).toHaveText('Drashti');
    await expect(simpleName.locator(PICTURES)).toHaveCount(0);
    await expect(simple.locator('header [data-art]')).toHaveCount(0);
    const empty = simple.locator('.lamp-empty');
    await expect(empty.first()).toBeVisible();
    await expect(empty.locator(PICTURES)).toHaveCount(0);
  } finally {
    await app.close();
  }
});
