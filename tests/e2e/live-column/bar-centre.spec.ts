import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * Clear all's and the Wallpaper's and Black-out's icon and words in the middle of their buttons while they are off
 * (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's audit of rc6: their
 * see-through key kept its room after the words, which sat 12 to 17 px left of the middle). With Help off the seen icon
 * and words are centred to half a pixel; with Help on a cover's key shows at the end of the room, inside the button's
 * padding, clear of the words, and nothing in the button or the bar moves between the two. Clear all's words make room
 * for its key with Help on instead, as a lit clear's (ui-live11's pass 2: its room held the key on both sides, and the
 * bar's ? at 1008 px pushed Wallpaper and Black-out past the window's edge): its box the same, its icon, words and key
 * centred together. Pro and Simple Mode, from Drashti's least width (1008) to full HD. Placeholder content only.
 */

const WIDTHS = [1008, 1024, 1280, 1440, 1920] as const;

async function help(win: Page, on: boolean): Promise<void> {
  const toggle = win.getByTestId('help-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== String(on)) await toggle.dispatchEvent('click');
  await expect(toggle).toHaveAttribute('aria-pressed', String(on));
  if (on) await expect(win.locator('html')).not.toHaveAttribute('data-keys-hidden');
  else await expect(win.locator('html')).toHaveAttribute('data-keys-hidden', '');
}

/**
 * The window at `width`, and the operator's columns laid out for it, before anything is read (lead-approved, 16 Dec).
 * Pro Mode's arranged grid takes its width from the window's resize event (ArrangementGrid.tsx: useSyncExternalStore on
 * innerWidth), which comes a frame after the window is resized, and lays its columns out from it. GitHub's Mac read
 * the bar in that frame (run 49657544787, 26e20bbe4c): at 1280 Clear all's room was 212 px, 1024's first column less
 * 12, then 246 with the box up, 1280's. So: the window's width the one asked, the grid's own width
 * (`data-window-width`) the same, the first column's box what the grid gives the bar for that width
 * (`--arrangement-first-column`), then two frames for the bar. It read :85's Pro bar in that frame too (job
 * 153118595923, 616294a05e): at 1920 Clear all was 208 px with Help off, a first column of 224 (1024's) less 16, and
 * 242 with Help on, whose re-render laid the grid out again. Simple Mode's columns (Layout.tsx Columns) take the width
 * from that event alone and say the width they are laid out for the same way (`data-window-width`, as window-size.ts's
 * columnsLaidOutFor reads it): its bar is read once they say this one.
 */
async function sizedAndLaidOut(win: Page, width: number, simple = false): Promise<void> {
  await win.setViewportSize({ width, height: 720 });
  await expect
    .poll(
      () =>
        win.evaluate((simple) => {
          if (simple)
            return {
              window: window.innerWidth,
              columns: [...document.querySelectorAll('[data-window-width]')].map((el) =>
                Number(el.getAttribute('data-window-width')),
              ),
            };
          const grid = document.querySelector<HTMLElement>('[data-testid="arrangement-grid"]');
          const first = document.querySelector('[data-testid="column-left"]')?.getBoundingClientRect().width;
          const bar = grid?.querySelector<HTMLElement>(':scope > [data-arrangement-slot="bar"]');
          const given = Number.parseFloat(bar?.style.getPropertyValue('--arrangement-first-column') ?? '');
          return {
            window: window.innerWidth,
            grid: Number(grid?.dataset['windowWidth']),
            firstColumn: first !== undefined && Math.abs(first - given) <= 0.5,
          };
        }, simple),
      `${String(width)}: the ${simple ? 'columns' : 'grid'} laid out for the window`,
    )
    .toEqual(
      simple ? { window: width, columns: [width] } : { window: width, grid: width, firstColumn: true },
    );
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

/** Each cover off, and Clear all: its box, its seen icon and words' middle against the box's, and its key's place. */
const covers = (win: Page, ids: readonly string[]) =>
  win.evaluate((ids) => {
    const round = (n: number) => Math.round(n * 10) / 10;
    return ids.map((id) => {
      const button = document.querySelector(id);
      if (!(button instanceof HTMLElement)) throw new Error(`Missing ${id}`);
      const own = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const key = button.querySelector('kbd');
      // A clear's identity dot (alpha.29, 6d606bdb4 "Give tools and slide groups semantic colour identities";
      // BUILD-SPEC.md §1: each clear "has a 1 px --clear-<slug>-edge and a dot"): its first child, a 4 px mark out of
      // the flow at the start of its padding (ui/drawing/identity-colours.css), as the lit corner dot is at its end. It is
      // not its icon or words, so they are measured after it, as before it came.
      const first = button.firstChild;
      const dot = first instanceof Element && first.matches('[data-clear-identity-dot]') ? first : null;
      // The icon (from 1280 px) and the word: everything before the key.
      const seen = document.createRange();
      if (dot) seen.setStartAfter(dot);
      else seen.setStartBefore(first ?? button);
      if (key) seen.setEndBefore(key);
      else seen.setEndAfter(button.lastChild ?? button);
      const words = [...seen.getClientRects()].filter((r) => r.width > 0);
      const left = Math.min(...words.map((r) => r.left));
      const right = Math.max(...words.map((r) => r.right));
      const d = dot?.getBoundingClientRect();
      const k = key?.getBoundingClientRect();
      const shownKey = k !== undefined && key !== null && getComputedStyle(key).position !== 'absolute';
      const inner =
        own.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight);
      return {
        id,
        dimmed: button.dataset['dimmed'] === 'true',
        box: [round(own.x), round(own.width)],
        off: round((left + right) / 2 - (own.left + own.width / 2)),
        // The identity dot: out of the flow (so it moves nothing), and how far it keeps clear of the words.
        dot:
          dot && d
            ? { out: getComputedStyle(dot).position === 'absolute', clear: round(left - d.right) }
            : null,
        key: k
          ? {
              gap: round(k.left - right),
              end: round(inner - k.right),
              mid: round(k.top + k.height / 2 - (own.top + own.height / 2)),
              // The icon, words and key together, when the key is in the flow (Clear all's with Help on).
              whole: shownKey ? round((left + k.right) / 2 - (own.left + own.width / 2)) : null,
            }
          : null,
      };
    });
  }, ids);

for (const simple of [false, true])
  test(`${simple ? 'Simple' : 'Pro'} Mode: Clear all and the Wallpaper and Black-out off have their icon and words centred, Help off; a cover's key at the room's end, clear of the words, Help on, Clear all's beside its words; no box moves between`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({
          ok: true,
        });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const clearAll = simple ? '[data-testid="simple-clear-all"]' : '[data-bar-room="clear-all"] > button';
      // alpha.29 (lead-approved, 16 Dec): Pro Mode's arranged bar has no Wallpaper cover by design (design-zones/
      // BUILD-SPEC.md 0a: "?, Help, then Black-out in the end cell. Legacy and Simple retain Wallpaper"; LayerBar.tsx
      // draws it outside the arrangement only). Its Wallpaper is the left column's Wallpaper row (WallpaperRow.tsx), no
      // cover, so Pro's centred covers are Black-out and Clear all, and the bar holding none is pinned at every width.
      const ids = (simple ? ['simple-wallpaper', 'simple-blackout'] : ['blackout-button'])
        .map((id) => `[data-testid="${id}"]`)
        .concat([clearAll]);
      // Clear all's key beside its words: the least gap less half a pixel. In Pro Mode's arranged strip a button's
      // words and key are 3 px apart (arrangement-bottom.css, 6d21cc92d), as :236 reads it (82c9d286f); Simple's 4.
      const keyGap = simple ? 3.5 : 2.5;
      const soft = expect.configure({ soft: true });
      const records = [];
      for (const width of WIDTHS) {
        await sizedAndLaidOut(win, width, simple);
        if (!simple) {
          await expect(
            win.getByTestId('layer-bar').locator('[data-testid="wallpaper-button"]'),
            `${String(width)}: no Wallpaper cover in Pro Mode's arranged bar`,
          ).toHaveCount(0);
          await expect(
            win.locator('[data-zone="left"] [data-testid="wallpaper-button"]'),
            `${String(width)}: the one Wallpaper, the left column's row`,
          ).toHaveCount(1);
        }
        await help(win, false);
        const off = await covers(win, ids);
        await help(win, true);
        const on = await covers(win, ids);
        records.push({ width, off, on });
        for (const [i, c] of off.entries()) {
          const shown = on[i];
          soft(c.dimmed, `${String(width)} ${c.id}: off`).toBe(true);
          soft(
            Math.abs(c.off),
            `${String(width)} ${c.id}: icon and word ${String(c.off)} px from the middle, Help off`,
          ).toBeLessThanOrEqual(0.5);
          soft(shown?.box, `${String(width)} ${c.id}: its box the same with Help on`).toEqual(c.box);
          if (c.id === clearAll) {
            // Its words make room for its key with Help on: the key beside them, the three centred together.
            soft(
              shown?.key?.whole ?? null,
              `${String(width)} ${c.id}: its key in the flow with Help on`,
            ).not.toBe(null);
            soft(
              shown?.key?.gap ?? 0,
              `${String(width)} ${c.id}: the key clear of the words`,
            ).toBeGreaterThanOrEqual(keyGap);
            soft(
              Math.abs(shown?.key?.whole ?? 99),
              `${String(width)} ${c.id}: icon, words and key centred together`,
            ).toBeLessThanOrEqual(0.5);
            soft(
              Math.abs(shown?.key?.mid ?? 99),
              `${String(width)} ${c.id}: the key centred up and down`,
            ).toBeLessThanOrEqual(0.5);
            continue;
          }
          soft(shown?.off, `${String(width)} ${c.id}: the word does not move as the key shows`).toBe(c.off);
          if (shown?.key) {
            soft(shown.key.gap, `${String(width)} ${c.id}: the key clear of the word`).toBeGreaterThanOrEqual(
              4,
            );
            soft(
              Math.abs(shown.key.end),
              `${String(width)} ${c.id}: the key at the padding's end`,
            ).toBeLessThanOrEqual(0.5);
            soft(
              Math.abs(shown.key.mid),
              `${String(width)} ${c.id}: the key centred up and down`,
            ).toBeLessThanOrEqual(0.5);
          }
        }
      }
      await test.info().attach('cover-centre.json', {
        body: JSON.stringify(records, null, 2),
        contentType: 'application/json',
      });
      // The bar whole in one row at every width (no sideways scroll), as before; and in Depth (the look a new install
      // starts in) its first button at the outer edge of the panels above it (ui-live11's audit: 2 px inside them), its
      // start never under the 4 px a focus ring needs, and its last button the normal 12 px from the window's corner,
      // as in every other look (alpha.28 P7's pr-3; the owner's "Yes, 12 px", 11 Dec 2026).
      await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
      // With Help on: the bar's ? in it too (ui-live11's pass 2: at 1008 px it pushed Wallpaper and Black-out 8 px past
      // the window's edge while Clear all's room held its key on both sides).
      await help(win, true);
      const spares: { width: number; spare: number }[] = [];
      for (const width of WIDTHS) {
        await sizedAndLaidOut(win, width, simple);
        const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
        expect(
          await bar.evaluate((b) => b.scrollWidth - b.clientWidth),
          `${String(width)}: no sideways scroll`,
        ).toBe(0);
        const ends = await bar.evaluate((b, simple) => {
          const seen = (el: Element) => el.getBoundingClientRect().width > 0;
          // The panels above the bar: Depth's inner viewports in Simple Mode (Layout.tsx); in Pro Mode the Console
          // grid's three columns (ArrangementGrid.tsx, 6883eeb92), which Depth's viewport is not in (as
          // appearance-professional reads them; lead-approved, 16 Dec).
          const panels = [
            ...document.querySelectorAll(
              simple
                ? '[data-depth-column-content]'
                : ['left', 'middle', 'right'].map((zone) => `[data-testid="column-${zone}"]`).join(', '),
            ),
          ]
            .filter(seen)
            .map((el) => el.getBoundingClientRect());
          // The columns' own left edge: the left column's box, not what it holds, which starts 24 px in from it where
          // the column has the room since alpha.28 (Layout.tsx leftColumnStart; the owner, 11 Dec 2026: "the space on
          // the left side is uneven"). The bar did not move with it.
          const column = document.querySelector('[data-testid="column-left"]')?.getBoundingClientRect();
          if (!column || column.width <= 0) throw new Error('The left column is drawn');
          const grid = document.querySelector('[data-testid="arrangement-grid"]')?.getBoundingClientRect();
          if (!simple && !grid) throw new Error('Missing Console grid');
          const parts = [...b.children].filter(seen).map((el) => el.getBoundingClientRect());
          const style = getComputedStyle(b);
          // The room left in the bar (labels10: 10.9 px at 1008 on this Mac's fonts, CI Windows' Segoe UI wider):
          // the widest gap between its parts, less the bar's own gap.
          const sorted = [...parts].sort((x, y) => x.left - y.left);
          const gaps = sorted.slice(1).map((r, i) => r.left - (sorted[i]?.right ?? r.left));
          return {
            spare: Math.round((Math.max(0, ...gaps) - Number.parseFloat(style.columnGap)) * 10) / 10,
            panels: panels.length,
            first: Math.min(...parts.map((r) => r.left)) - column.left,
            last:
              (simple ? innerWidth : (grid?.right ?? Number.NaN)) - Math.max(...parts.map((r) => r.right)),
            padding: [style.paddingLeft, style.paddingRight],
          };
        }, simple);
        expect(ends.panels, `${String(width)}: the panels above the bar`).toBeGreaterThan(0);
        // alpha.28 UI (Direction A): the columns are full-bleed, so the bar's start sits its 4 px in from theirs, and
        // its end its 12 px.
        soft(Math.abs(ends.first - 12), `${String(width)}: the approved12px start inset`).toBeLessThanOrEqual(
          0.5,
        );
        soft(
          Math.abs(ends.last - 12),
          `${String(width)}: the last button 12 px in from the columns' right edge`,
        ).toBeLessThanOrEqual(0.5);
        soft(ends.padding, `${String(width)}: approved12px focus-ring room at both ends`).toEqual([
          '12px',
          '12px',
        ]);
        spares.push({ width, ...ends });
      }
      console.log(`A27_BAR_CENTRE_SPARE ${JSON.stringify({ mode: simple ? 'simple' : 'pro', spares })}`);
    } finally {
      await app.close();
    }
  });

/*
 * A lit clear (the lead's ruling (b), 9 Dec): its words in the middle at rest, its hidden key out of the flow
 * (help.css); with Help on its key back beside the words, inside the padding, the button's box the same, its key
 * said (aria-keyshortcuts) and in the button all the while. A placeholder slide goes up, nothing else.
 *
 * alpha.29: the clear carries its identity dot (6d606bdb4), out of the flow at its padding's start, so its words are
 * measured without it (covers above) and the dot is checked to stay out of the flow and clear of them. In Pro Mode's
 * arranged strip (6d21cc92d "Arrange the bottom strip while preserving show actions") a button's words and key are
 * 3 px apart at every width (arrangement-bottom.css: `[data-arrangement-bottom='true'] button { gap: 3px }`), where
 * alpha.28's bar, Simple Mode's still, has at least 4 px (LayerBar.tsx BAR_BUTTON: gap-1, gap-1.5 from 1280 px); the
 * key is held to the least gap less half a pixel in both, as before.
 */
for (const simple of [false, true])
  test(`${simple ? 'Simple' : 'Pro'} Mode: a lit clear has its words centred at rest, its key beside them with Help on, its box the same`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (simple) {
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
        ).toMatchObject({ ok: true });
        await expect(win.getByTestId('simple-buttons')).toBeVisible();
      }
      await win.evaluate(() => document.fonts.ready.then(() => undefined));
      const problem = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const [first] = await d.library.listPresentations();
        if (!first) return 'no placeholder presentation';
        await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
        return '';
      });
      expect(problem).toBe('');
      const lit = '[data-clear-room="slide"] > button';
      await expect(win.locator(lit)).toHaveAttribute('data-lit', 'true');
      await expect(win.locator(lit)).toHaveAccessibleName(/^Clear slide \(on screen\)/u);
      const soft = expect.configure({ soft: true });
      // The least words-to-key gap less half a pixel: 3 px in Pro's arranged strip, 4 px in Simple Mode's bar (above).
      const keyGap = simple ? 3.5 : 2.5;
      const records = [];
      for (const width of WIDTHS) {
        await sizedAndLaidOut(win, width, simple);
        await help(win, false);
        const [rest] = await covers(win, [lit]);
        await help(win, true);
        const [shown] = await covers(win, [lit]);
        records.push({ width, rest, shown });
        const at = `${String(width)} Clear slide, lit`;
        soft(rest?.dimmed, `${at}: lit`).toBe(false);
        soft(
          Math.abs(rest?.off ?? 99),
          `${at}: words ${String(rest?.off)} px from the middle at rest`,
        ).toBeLessThanOrEqual(0.5);
        // Its identity dot (BUILD-SPEC.md §1: each clear in the strip has one): out of the flow, clear of the words,
        // at rest and with Help on.
        if (!simple) soft(rest?.dot, `${at}: its identity dot`).not.toBeNull();
        for (const [when, look] of [
          ['at rest', rest],
          ['with Help on', shown],
        ] as const) {
          if (look?.dot) {
            soft(look.dot.out, `${at}: its dot out of the flow ${when}`).toBe(true);
            soft(look.dot.clear, `${at}: its dot clear of the words ${when}`).toBeGreaterThanOrEqual(0);
          }
        }
        soft(shown?.box, `${at}: its box the same with Help on`).toEqual(rest?.box);
        soft(shown?.key, `${at}: its key shown with Help on`).not.toBeNull();
        if (shown?.key) {
          soft(shown.key.gap, `${at}: the key clear of the words`).toBeGreaterThanOrEqual(keyGap);
          soft(shown.key.end, `${at}: the key inside the padding`).toBeGreaterThanOrEqual(-0.5);
          soft(Math.abs(shown.key.mid), `${at}: the key centred up and down`).toBeLessThanOrEqual(0.5);
        }
      }
      await help(win, false);
      // Its key still said at rest (its name is its aria-label, its key its aria-keyshortcuts), and still in the
      // button, see-through (help.css), never taken out of it.
      await expect(win.locator(lit)).toHaveAttribute('aria-keyshortcuts', /F2/u);
      await expect(win.locator(`${lit} > kbd`)).toHaveText('F2');
      await test.info().attach('lit-clear-centre.json', {
        body: JSON.stringify(records, null, 2),
        contentType: 'application/json',
      });
      for (const width of WIDTHS) {
        await sizedAndLaidOut(win, width, simple);
        const bar = win.getByTestId(simple ? 'simple-buttons' : 'layer-bar');
        expect(
          await bar.evaluate((b) => b.scrollWidth - b.clientWidth),
          `${String(width)}: no sideways scroll`,
        ).toBe(0);
      }
    } finally {
      await app.close();
    }
  });

/*
 * Picture in Picture lit (Take off) stood in this bar with its icon and words centred from 1280 px (alpha.27, ui-live11's
 * pass 2) until alpha.28, when it left the bar (P7: the top bar's alone, opening its own window, P8). The box going up
 * now changes nothing in the bar: no button's box moves, at any width, and none is lit by it. A placeholder picture
 * goes in the box, nothing else.
 */
test('Pro Mode: the box going up moves no button of the bar at any width, and lights none (Picture in Picture left the bar, alpha.28 P7)', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => document.fonts.ready.then(() => undefined));
    const dir = mkdtempSync(join(tmpdir(), 'drashti-a28-pip-bar-'));
    const [pictureId = ''] = await importAndGetIds(win, [
      await makeTestImage(win, join(dir, 'Placeholder box.png'), { color: '#2d6a4f' }),
    ]);
    expect(pictureId).not.toBe('');
    const bar = win.getByTestId('layer-bar');
    // Every button of the bar: its name, its box, and whether it is lit.
    const look = () =>
      bar.locator('button').evaluateAll((all) =>
        all.map((b) => {
          const round = (n: number) => Math.round(n * 10) / 10;
          const own = b.getBoundingClientRect();
          return {
            name: b.getAttribute('aria-label') ?? (b as HTMLElement).innerText.replace(/\s+/gu, ' ').trim(),
            box: [round(own.x), round(own.width)],
            lit: b.getAttribute('data-lit') ?? '',
          };
        }),
      );
    const soft = expect.configure({ soft: true });
    const before = new Map<number, Awaited<ReturnType<typeof look>>>();
    for (const width of WIDTHS) {
      await sizedAndLaidOut(win, width);
      const now = await look();
      expect(
        now.map((b) => b.name).join(' | '),
        `${String(width)}: no Picture in Picture in the bar`,
      ).not.toMatch(/Picture in Picture/u);
      before.set(width, now);
    }
    expect(
      await win.evaluate(
        (id) =>
          (globalThis as PageGlobals).drashti.engine.dispatch({
            type: 'showPip',
            source: { kind: 'media', mediaId: id },
          } as never),
        pictureId,
      ),
    ).toMatchObject({ ok: true });
    await expect
      .poll(() =>
        win.evaluate(
          async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.pip !== null,
        ),
      )
      .toBe(true);
    const records = [];
    for (const width of WIDTHS) {
      await sizedAndLaidOut(win, width);
      const up = await look();
      records.push({ width, up });
      soft(up, `${String(width)}: the bar with the box up as without`).toEqual(before.get(width));
    }
    await test.info().attach('pip-bar-still.json', {
      body: JSON.stringify(records, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});
