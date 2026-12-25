import { consoleRailWidth } from '../helpers/seeing/console-columns';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

// Fixed acceptance fixtures, independent of Layout's constants and the separator's reported maximum.
const SIZES = [
  // alpha.28 UI (Direction A): two 1 px dividers and the playlists' least 242, so the live column's most is the width
  // less 644, up to 620: its default 380 fits from 1024. P3b: its default is 420 from 1400 px wide (Layout.tsx).
  { width: 1008, reset: 364, max: 364, shiftLeft: 364, arrowRight: 348 },
  { width: 1024, reset: 380, max: 380, shiftLeft: 380, arrowRight: 364 },
  { width: 1039, reset: 380, max: 395, shiftLeft: 380, arrowRight: 364 },
  { width: 1040, reset: 380, max: 396, shiftLeft: 380, arrowRight: 364 },
  { width: 1280, reset: 380, max: 620, shiftLeft: 380, arrowRight: 364 },
  { width: 1399, reset: 380, max: 620, shiftLeft: 380, arrowRight: 364 },
  { width: 1400, reset: 420, max: 620, shiftLeft: 380, arrowRight: 364 },
] as const;
/*
 * alpha.29, Pro Mode (Simple Mode keeps alpha.28's Layout above: ui29 CHANGES-29.md Layout §9): the console arrangement's
 * columns (6883eeb92 grid, 96a5ae10b sizing; design-zones/BUILD-SPEC.md §2: 224 · 1fr · 300 at 1024, 258 · 1fr · 340 at
 * 1280, linear between, the 1280 endpoints held above). The splitters lie over the columns with no room of their own
 * (arrangement-grid.css `.arrangement-divider`), so the live column's most is the window less the 400 px middle and the
 * playlists' least 224, up to 620 (arrangement-columns.ts `liveMax`; arrangement-columns.test.tsx: [224, '1fr', 400] at
 * 1024), and its default (Enter, a double-click: stored null) is 300 + 40 × (width − 1024) / 256, between 300 and 340
 * (arrangement-grid.ts `fraction`), which no window clamps. Its least stays 300.
 */
// Owner-approved Console has a side rail; retain every width and keyboard step using its normative bounds.
const proBounds = (width: number) => {
  const columns = arrangementColumns(arrangementGrid('console', width), width);
  const live = columns.dividers.find((d) => d.column === 'live');
  const list = columns.dividers.find((d) => d.column === 'list');
  if (!live || !list) throw new Error('Missing Console divider bounds');
  return { live, list };
};
const PRO_SIZES = SIZES.map(({ width }) => {
  const { live } = proBounds(width);
  const shiftLeft = Math.min(live.max, Math.round(Math.min(live.max, live.min + 80)));
  return {
    width,
    reset: live.defaultValue,
    max: live.max,
    shiftLeft,
    arrowRight: Math.max(live.min, Math.round(shiftLeft - 16)),
  };
});
const LIVE = 'Resize the live column';
const STORED_WIDTH = 'drashti.ui.layout.right';
const PLAYLISTS = 'Resize the playlists';
const STORED_PLAYLISTS = 'drashti.ui.layout.left';

async function resize(app: ElectronApplication, win: Page, width: number, max: number) {
  await sizeOperatorWindow(app, win, { width, height: 645 });
  // Match the existing UI1 proof: a late native resize must not leave React on an older viewport width.
  await win.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(win.getByRole('separator', { name: LIVE, exact: true })).toHaveAttribute(
    'aria-valuemax',
    String(max),
  );
}

async function overflowingPlaylists(win: Page) {
  if (process.platform !== 'win32') {
    // A declared customized scrollbar fixture, as in the accepted UI1 proof, exposes a real track on overlay Macs.
    await win.addStyleTag({
      content: `
      [data-testid="playlist-tree"] { scrollbar-width: auto; scrollbar-color: auto; }
      [data-testid="playlist-tree"]::-webkit-scrollbar { width: 11px; }
      [data-testid="playlist-tree"]::-webkit-scrollbar-track { background: var(--color-panel); }
      [data-testid="playlist-tree"]::-webkit-scrollbar-thumb { background: var(--color-field); }
    `,
    });
  }
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (let i = 1; i <= 40; i++) {
      const made = await d.playlists.create(`Placeholder reset ${String(i).padStart(2, '0')}`, null, false);
      if (!made.ok) throw new Error(made.message);
    }
  });
  await expect(win.getByTestId('playlist-node').filter({ hasText: /^Placeholder reset /u })).toHaveCount(40);
}

async function geometry(win: Page, expectedWidth: number, pro: boolean) {
  const narrow = arrangementGrid('console', 1024);
  const given = {
    expected: expectedWidth,
    pro,
    playlists: PLAYLISTS,
    minima: [narrow.listColumn, narrow.flexMinimum, proBounds(1024).live.min],
    railWidth: consoleRailWidth(await win.evaluate(() => innerWidth)),
  };
  return win.evaluate(({ expected, pro, playlists, minima, railWidth }) => {
    interface Box {
      left: number;
      top: number;
      right: number;
      bottom: number;
    }
    const meet = (a: Box, b: Box): Box | null => {
      const box = {
        left: Math.max(a.left, b.left),
        top: Math.max(a.top, b.top),
        right: Math.min(a.right, b.right),
        bottom: Math.min(a.bottom, b.bottom),
      };
      return box.right - box.left > 0.5 && box.bottom - box.top > 0.5 ? box : null;
    };
    const seen = (el: Element): Box | null => {
      if (el.getClientRects().length === 0) return null;
      const ownStyle = getComputedStyle(el);
      if (ownStyle.visibility === 'hidden' || Number(ownStyle.opacity) === 0) return null;
      let box: Box | null = meet(el.getBoundingClientRect(), {
        left: 0,
        top: 0,
        right: innerWidth,
        bottom: innerHeight,
      });
      for (let p = el.parentElement; p && box; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
        const r = p.getBoundingClientRect();
        const clipX = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX);
        const clipY = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowY);
        if (clipX || clipY)
          box = meet(box, {
            left: clipX ? r.left + p.clientLeft : box.left,
            right: clipX ? r.left + p.clientLeft + p.clientWidth : box.right,
            top: clipY ? r.top + p.clientTop : box.top,
            bottom: clipY ? r.top + p.clientTop + p.clientHeight : box.bottom,
          });
      }
      return box;
    };
    const faults: string[] = [];
    const columns = ['column-left', 'column-middle', 'column-right'].map((id) => {
      const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!el) throw new Error(`Missing ${id}`);
      return el;
    });
    const widths = columns.map((el) => el.getBoundingClientRect().width);
    if (widths[2] !== expected)
      faults.push(`Actual LIVE width ${String(widths[2])}, expected fixed ${String(expected)}`);
    // The playlists' least: Simple Mode's alpha.28 242; Pro Mode's 224, the console arrangement's 1024 width.
    for (const [i, min] of (pro ? minima : [242, 400, 300]).entries()) {
      if ((widths[i] ?? 0) < min - 0.5) faults.push(`Column ${String(i)} is below ${String(min)}`);
    }
    const separators = [
      ...document.querySelectorAll<HTMLElement>('[role="separator"][aria-orientation="vertical"]'),
    ];
    if (separators.length !== 2) faults.push(`Expected two splitters, got ${String(separators.length)}`);
    const targets = [
      ...document.querySelectorAll(
        'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="tab"], [data-show-control], [data-testid="next-up"]',
      ),
    ].flatMap((el) => {
      const box = seen(el);
      return box ? [{ el, box }] : [];
    });
    const tracks = [...document.querySelectorAll<HTMLElement>('*')].flatMap((el) => {
      if (!seen(el) || el.scrollHeight <= el.clientHeight + 1) return [];
      const style = getComputedStyle(el);
      if (!['auto', 'scroll'].includes(style.overflowY)) return [];
      const width =
        el.offsetWidth -
        el.clientWidth -
        parseFloat(style.borderLeftWidth) -
        parseFloat(style.borderRightWidth);
      if (width <= 0) return [];
      const r = el.getBoundingClientRect();
      const right = r.right - parseFloat(style.borderRightWidth);
      const visible = seen(el);
      const track =
        visible &&
        meet(
          {
            left: right - width,
            right,
            top: r.top + el.clientTop,
            bottom: r.top + el.clientTop + el.clientHeight,
          },
          visible,
        );
      return track
        ? [
            {
              ...track,
              host: el.getAttribute('data-testid') ?? el.tagName,
              width,
              overflow: el.scrollHeight - el.clientHeight,
            },
          ]
        : [];
    });
    for (const el of separators) {
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? 'Unnamed splitter';
      // Simple Mode (alpha.28's Layout): the columns either side are its own neighbours, 1 px apart (its line's room),
      // and its target ends where the next column starts. Pro Mode (alpha.29's arrangement grid): it lies over the two
      // columns it divides (the playlists | the middle, the middle | LIVE), which touch, and its 1 px line is the next
      // column's first pixel (ArrangementGrid.tsx: its 1 px layer at the columns' boundary, arrangement-grid.css).
      const pair: readonly [number, number] | null = pro ? (name === playlists ? [0, 1] : [1, 2]) : null;
      const before = (pair ? columns[pair[0]] : el.previousElementSibling)?.getBoundingClientRect();
      const after = (pair ? columns[pair[1]] : el.nextElementSibling)?.getBoundingClientRect();
      const line = pro ? { room: 0, over: 1 } : { room: 1, over: 0 };
      // alpha.28 UI (Direction A): 24 px back over the column before it and its own 1 px line (ui/panels/splitter-targets.css).
      // Pro Mode's playlists divider (lead-approved, 16 Dec, the rule targets-24.spec.ts holds; Console only): sc-run1's
      // 7fcb0cb5f3 evens the list at 8 px at both ends and puts the divider's 24 px target past its line ([0, +24],
      // arrangement-grid.css `[data-arrangement-past-line]`; the slot after it starts its controls 24 px in). So it is
      // one box, at least 24 px wide and tall, that contains its own 1 px line (the divider's 1 px layer, ±0.5), the
      // columns either side still touching, and every press on it lands on it, covering no control and no scrollbar
      // (below), in place of 25 px: 24 back over the list and its line.
      const pastLine = pro && name === playlists;
      const ownLine = el.parentElement?.getBoundingClientRect();
      if (
        pastLine
          ? !ownLine ||
            el.getClientRects().length !== 1 ||
            r.width < 24 ||
            r.height < 24 ||
            r.left > ownLine.left + 0.5 ||
            r.right < ownLine.right - 0.5
          : r.width !== 25 || r.height < 24
      )
        faults.push(
          pastLine
            ? `${name}: target is not one box of at least 24 px containing its 1 px line`
            : `${name}: target is not 25px wide and at least 24px tall`,
        );
      if (
        !before ||
        !after ||
        (!pastLine &&
          (Math.abs(before.right - r.left - 24) > 0.5 || Math.abs(r.right - after.left - line.over) > 0.5)) ||
        Math.abs(after.left - before.right - line.room) > 0.5
      )
        faults.push(`${name}: protected overlap/gap changed`);
      for (let y = r.top + 4; y <= r.bottom - 4; y += 16) {
        for (const x of [r.left + 0.5, (r.left + r.right) / 2, r.right - 0.5]) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !(hit === el || el.contains(hit))) faults.push(`${name}: pointer edge is stolen`);
        }
      }
      for (const target of targets)
        if (meet(r, target.box)) faults.push(`${name}: overlaps a visible control`);
      for (const track of tracks)
        if (meet(r, track)) faults.push(`${name}: overlaps a scrollbar track/thumb`);
    }
    // Simple Mode: two 1 px dividers (alpha.28 UI, Direction A: ui/panels/Splitter.tsx COLUMN_SPLITTER_SPACE). Pro Mode: none,
    // the splitters lying over the columns (alpha.29's arrangement grid).
    if (Math.abs(widths.reduce((sum, width) => sum + width, 0) + (pro ? railWidth : 2) - innerWidth) > 1)
      faults.push('Columns and gaps do not fill viewport');
    if (columns.some((el) => el.scrollWidth > el.clientWidth + 1)) faults.push('A column scrolls sideways');
    if (document.documentElement.scrollWidth > innerWidth + 1) faults.push('The window scrolls sideways');
    if (targets.length === 0) faults.push('No control targets measured');
    if (!tracks.some((track) => track.host === 'playlist-tree' && track.width > 0 && track.overflow > 0))
      faults.push('The overflowing playlist-tree fixture has no visible scrollbar track');
    return {
      faults,
      viewport: innerWidth,
      widths,
      targets: separators.map((el) => {
        const r = el.getBoundingClientRect();
        const before = el.previousElementSibling?.getBoundingClientRect();
        const after = el.nextElementSibling?.getBoundingClientRect();
        return {
          label: el.getAttribute('aria-label'),
          width: r.width,
          protectedOverlap: before ? before.right - r.left : null,
          gap: after && before ? after.left - before.right : null,
        };
      }),
      controlsMeasured: targets.length,
      scrollbarTracks: tracks,
    };
  }, given);
}

async function widthIs(win: Page, width: number, pro: boolean) {
  const splitter = win.getByRole('separator', { name: LIVE, exact: true });
  await expect(splitter).toHaveAttribute('aria-valuemin', String(pro ? proBounds(1024).live.min : 300));
  await expect(splitter).toHaveAttribute('aria-valuenow', String(width));
  await expect
    .poll(
      async () => (await geometry(win, width, pro)).faults,
      `Independent geometry at LIVE width ${String(width)}`,
    )
    .toEqual([]);
  return geometry(win, width, pro);
}

for (const mode of ['pro', 'simple'] as const) {
  test(`${mode}: fixed reset boundaries retain column minima, protected targets and keyboard/double-click behavior`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await chooseMenuItem(app, 'switch-mode');
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await overflowingPlaylists(win);
      const splitter = win.getByRole('separator', { name: LIVE, exact: true });
      const measurements: unknown[] = [];
      const pro = mode === 'pro';
      for (const size of pro ? PRO_SIZES : SIZES) {
        await resize(app, win, size.width, size.max);
        for (const [key, width] of [
          ['Enter', size.reset],
          ['Home', pro ? proBounds(size.width).live.min : 300],
          ['End', pro ? Math.min(size.max, Math.round(size.max)) : size.max],
          ['Home', pro ? proBounds(size.width).live.min : 300],
          ['ArrowLeft', pro ? Math.min(size.max, proBounds(size.width).live.min + 16) : 316],
          ['Shift+ArrowLeft', size.shiftLeft],
          ['ArrowRight', size.arrowRight],
          ['Shift+ArrowRight', pro ? proBounds(size.width).live.min : 300],
          ['ArrowRight', pro ? proBounds(size.width).live.min : 300],
        ] as const) {
          await splitter.press(key);
          const actual = await widthIs(win, width, pro);
          measurements.push({ action: key, ...actual });
        }
        await splitter.dblclick();
        const actual = await widthIs(win, size.reset, pro);
        measurements.push({ action: 'double-click', ...actual });
        await splitter.focus();
        await expect(splitter).toBeFocused();
        await splitter.press('Tab');
        await expect(splitter).not.toBeFocused();
        await win.keyboard.press('Shift+Tab');
        await expect(splitter).toBeFocused();
      }
      await test.info().attach('fixed-column-reset-measurements', {
        body: JSON.stringify(measurements, null, 2),
        contentType: 'application/json',
      });
    } finally {
      await app.close();
    }
  });

  // P3b (alpha.28 UI, Direction A): Enter and a double-click store the default itself (null), not a number, so it
  // follows the window: 420 from 1400 px wide, 380 below. A width the operator chose stays his in every window.
  // alpha.29's Pro Mode keeps the rule (96a5ae10b: the live column's reset stores null, arrangement-columns.test.tsx
  // "preserves the existing live-null/default"), its default the console arrangement's (PRO_SIZES' note): 300 at 1024,
  // 302.5 at 1040, 340 from 1280 and 339.84375 a pixel under it (1279), as alpha.28's 420 from 1400 and 380 at 1399.
  test(`${mode}: viewport clamping preserves the preference, and Enter and double-click store the default (null), which follows the window's width`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await chooseMenuItem(app, 'switch-mode');
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await overflowingPlaylists(win);
      const splitter = win.getByRole('separator', { name: LIVE, exact: true });
      /** What is stored: a width, or null for "the default". */
      const storedIs = async (width: number | null) => {
        await expect
          .poll(() => win.evaluate((key) => localStorage.getItem(key), STORED_WIDTH))
          .toBe(JSON.stringify(width));
      };
      const pro = mode === 'pro';
      // This mode's numbers: the most at 1024 and 1040, the default there, the wide default's first width and the
      // default there, a pixel under it and the default there, and Shift+ArrowRight from the wide default (Pro Mode's
      // 340 − 64 stops at the least, 300).
      const at = pro
        ? {
            most1024: proBounds(1024).live.max,
            most1040: proBounds(1040).live.max,
            at1024: proBounds(1024).live.defaultValue,
            at1040: proBounds(1040).live.defaultValue,
            wide: 1280,
            wideIs: proBounds(1280).live.defaultValue,
          }
        : { most1024: 380, most1040: 396, at1024: 380, at1040: 380, wide: 1400, wideIs: 420 };
      const under = pro
        ? {
            width: 1279,
            is: proBounds(1279).live.defaultValue,
            chosen: Math.max(proBounds(1279).live.min, Math.round(proBounds(1280).live.defaultValue - 64)),
          }
        : { width: 1399, is: 380, chosen: 356 };
      // alpha.28 UI (Direction A): from 1024 no window clamps the default (380; 1024 allows 380), so
      // the clamping is shown with the widest preference, End's 620 at 1280. alpha.29's Pro Mode: none clamps its default
      // either (300 to 340; 1024 allows 400).
      await resize(app, win, 1280, pro ? proBounds(1280).live.max : 620);
      await splitter.press('End');
      await widthIs(win, pro ? proBounds(1280).live.max : 620, pro);
      await storedIs(pro ? proBounds(1280).live.max : 620);
      await resize(app, win, 1024, at.most1024);
      await widthIs(win, at.most1024, pro);
      await storedIs(pro ? proBounds(1280).live.max : 620);
      await resize(app, win, 1040, at.most1040);
      await widthIs(win, at.most1040, pro);
      await storedIs(pro ? proBounds(1280).live.max : 620);
      await splitter.press('Enter');
      await widthIs(win, at.at1040, pro);
      await storedIs(null);
      for (const reset of ['Enter', 'double-click'] as const) {
        await resize(app, win, 1024, at.most1024);
        await splitter.press('Home');
        await widthIs(win, pro ? proBounds(1024).live.min : 300, pro);
        await storedIs(pro ? proBounds(1024).live.min : 300);
        if (reset === 'Enter') await splitter.press('Enter');
        else {
          await splitter.dblclick();
          // K25 (bh-opui, 17 Dec; the lead's ruling O35): a splitter a press focused, a double-click's too, leaves its
          // arrows to the show (→ Next slide, Shift+→ Next item) until the focus leaves it. Shift+ArrowRight below is
          // the splitter's, so the keyboard is given back first, as an operator would: Tab away and back.
          await win.keyboard.press('Tab');
          await expect(splitter).not.toBeFocused();
          await win.keyboard.press('Shift+Tab');
          await expect(splitter).toBeFocused();
        }
        // U02 (the lead's ruling A, 2 Dec): the default is stored, and shown whole (no allowed window clamps it now).
        await widthIs(win, at.at1024, pro);
        await storedIs(null);
        // The default follows the window's width, and stays the default.
        await resize(app, win, at.wide, pro ? proBounds(at.wide).live.max : 620);
        await widthIs(win, at.wideIs, pro);
        await storedIs(null);
        await resize(app, win, under.width, pro ? proBounds(under.width).live.max : 620);
        await widthIs(win, under.is, pro);
        await storedIs(null);
        // A width chosen in a wide window is kept in a narrower one: no longer the default.
        await resize(app, win, 1512, pro ? proBounds(1512).live.max : 620);
        await widthIs(win, at.wideIs, pro);
        await splitter.press('Shift+ArrowRight');
        await widthIs(win, under.chosen, pro);
        await storedIs(under.chosen);
        await resize(app, win, under.width, pro ? proBounds(under.width).live.max : 620);
        await widthIs(win, under.chosen, pro);
        await storedIs(under.chosen);
        await resize(app, win, 1512, pro ? proBounds(1512).live.max : 620);
        if (reset === 'Enter') await splitter.press('Enter');
        else await splitter.dblclick();
        await widthIs(win, at.wideIs, pro);
        await storedIs(null);
      }
    } finally {
      await app.close();
    }
  });

  // U02's note (n-ui3-a27-u02): the playlists' splitter keeps the live column's rule. At 1024 the playlists have room for
  // 242 (alpha.28 UI: 1 px dividers); Enter or a double-click there stores their default, 316, not the 242 shown, so a
  // window wide enough for it (1120) shows 316 again.
  // alpha.29, Pro Mode (lead-approved, 16 Dec; the change sc-picker2 mapped in wallpaper-missing): the Console
  // arrangement's playlists are 224 at least (96a5ae10b; arrangement-columns.ts `min: narrow.listColumn`, BUILD-SPEC §2
  // 224 at 1024), in place of 242. Their default is the grid's own list column at the window's width (`defaultValue:
  // grid.listColumn`, 224 at 1024 and 258 at 1280, linear between), so at 1024 Enter or a double-click stores 224, the
  // least, and 1120 shows that stored 224.
  // The live column's most, which `resize` waits for, is Pro Mode's own there too (PRO_SIZES' header: the window less
  // the 400 px middle and the playlists' least 224, up to 620; arrangement-columns.ts `liveMax`), where Simple Mode's
  // is the window less 644 (SIZES): 400 at 1024 and 496 at 1120 in Pro, 380 and 476 in Simple, 620 at 1280 in both.
  const least = mode === 'pro' ? proBounds(1024).list.min : 242;
  const narrowDefault = mode === 'pro' ? proBounds(1024).list.defaultValue : 316;
  const liveMost = (width: number) =>
    mode === 'pro' ? proBounds(width).live.max : Math.min(620, width - 644);
  test(`${mode}: narrow Enter and double-click on the playlists store their default, shown clamped`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await chooseMenuItem(app, 'switch-mode');
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const splitter = win.getByRole('separator', { name: PLAYLISTS, exact: true });
      const playlistsAre = async (shown: number, stored: number) => {
        await expect(splitter).toHaveAttribute('aria-valuenow', String(shown));
        await expect
          .poll(() => win.getByTestId('column-left').evaluate((el) => el.getBoundingClientRect().width))
          .toBe(shown);
        await expect
          .poll(() => win.evaluate((key) => localStorage.getItem(key), STORED_PLAYLISTS))
          .toBe(String(stored));
      };
      for (const reset of ['Enter', 'double-click'] as const) {
        await resize(app, win, 1280, liveMost(1280));
        await splitter.press('Home');
        await playlistsAre(least, least);
        await resize(app, win, 1024, liveMost(1024));
        await playlistsAre(least, least);
        if (reset === 'Enter') await splitter.press('Enter');
        else await splitter.dblclick();
        await playlistsAre(least, narrowDefault);
        await resize(app, win, 1120, liveMost(1120));
        await playlistsAre(narrowDefault, narrowDefault);
      }
    } finally {
      await app.close();
    }
  });
}
