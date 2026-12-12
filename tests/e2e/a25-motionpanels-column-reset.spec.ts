import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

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

function geometry(win: Page, expectedWidth: number) {
  return win.evaluate((expected) => {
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
    for (const [i, min] of [242, 400, 300].entries()) {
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
      const before = el.previousElementSibling?.getBoundingClientRect();
      const after = el.nextElementSibling?.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? 'Unnamed splitter';
      // alpha.28 UI (Direction A): 24 px back over the column before it and its own 1 px line (ui/splitter-targets.css).
      if (r.width !== 25 || r.height < 24)
        faults.push(`${name}: target is not 25px wide and at least 24px tall`);
      if (
        !before ||
        !after ||
        Math.abs(before.right - r.left - 24) > 0.5 ||
        Math.abs(after.left - before.right - 1) > 0.5 ||
        Math.abs(r.right - after.left) > 0.5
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
    // Two 1 px dividers (alpha.28 UI, Direction A: ui/Splitter.tsx COLUMN_SPLITTER_SPACE).
    if (Math.abs(widths.reduce((sum, width) => sum + width, 0) + 2 - innerWidth) > 1)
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
  }, expectedWidth);
}

async function widthIs(win: Page, width: number) {
  const splitter = win.getByRole('separator', { name: LIVE, exact: true });
  await expect(splitter).toHaveAttribute('aria-valuemin', '300');
  await expect(splitter).toHaveAttribute('aria-valuenow', String(width));
  await expect
    .poll(
      async () => (await geometry(win, width)).faults,
      `Independent geometry at LIVE width ${String(width)}`,
    )
    .toEqual([]);
  return geometry(win, width);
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
      for (const size of SIZES) {
        await resize(app, win, size.width, size.max);
        for (const [key, width] of [
          ['Enter', size.reset],
          ['Home', 300],
          ['End', size.max],
          ['Home', 300],
          ['ArrowLeft', 316],
          ['Shift+ArrowLeft', size.shiftLeft],
          ['ArrowRight', size.arrowRight],
          ['Shift+ArrowRight', 300],
          ['ArrowRight', 300],
        ] as const) {
          await splitter.press(key);
          const actual = await widthIs(win, width);
          measurements.push({ action: key, ...actual });
        }
        await splitter.dblclick();
        const actual = await widthIs(win, size.reset);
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
      // alpha.28 UI (Direction A): from 1024 no window clamps the default (380; 1024 allows 380), so
      // the clamping is shown with the widest preference, End's 620 at 1280.
      await resize(app, win, 1280, 620);
      await splitter.press('End');
      await widthIs(win, 620);
      await storedIs(620);
      await resize(app, win, 1024, 380);
      await widthIs(win, 380);
      await storedIs(620);
      await resize(app, win, 1040, 396);
      await widthIs(win, 396);
      await storedIs(620);
      await splitter.press('Enter');
      await widthIs(win, 380);
      await storedIs(null);
      for (const reset of ['Enter', 'double-click'] as const) {
        await resize(app, win, 1024, 380);
        await splitter.press('Home');
        await widthIs(win, 300);
        await storedIs(300);
        if (reset === 'Enter') await splitter.press('Enter');
        else await splitter.dblclick();
        // U02 (the lead's ruling A, 2 Dec): the default is stored, and shown whole (no allowed window clamps it now).
        await widthIs(win, 380);
        await storedIs(null);
        // The default follows the window's width, and stays the default.
        await resize(app, win, 1400, 620);
        await widthIs(win, 420);
        await storedIs(null);
        await resize(app, win, 1399, 620);
        await widthIs(win, 380);
        await storedIs(null);
        // A width chosen in a wide window is kept in a narrower one: no longer the default.
        await resize(app, win, 1512, 620);
        await widthIs(win, 420);
        await splitter.press('Shift+ArrowRight');
        await widthIs(win, 356);
        await storedIs(356);
        await resize(app, win, 1399, 620);
        await widthIs(win, 356);
        await storedIs(356);
        await resize(app, win, 1512, 620);
        if (reset === 'Enter') await splitter.press('Enter');
        else await splitter.dblclick();
        await widthIs(win, 420);
        await storedIs(null);
      }
    } finally {
      await app.close();
    }
  });

  // U02's note (n-ui3-a27-u02): the playlists' splitter keeps the live column's rule. At 1024 the playlists have room for
  // 242 (alpha.28 UI: 1 px dividers); Enter or a double-click there stores their default, 316, not the 242 shown, so a
  // window wide enough for it (1120) shows 316 again.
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
        await resize(app, win, 1280, 620);
        await splitter.press('Home');
        await playlistsAre(242, 242);
        await resize(app, win, 1024, 380);
        await playlistsAre(242, 242);
        if (reset === 'Enter') await splitter.press('Enter');
        else await splitter.dblclick();
        await playlistsAre(242, 316);
        await resize(app, win, 1120, 476);
        await playlistsAre(316, 316);
      }
    } finally {
      await app.close();
    }
  });
}
