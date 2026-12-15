import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.29, Pro Mode's arrangements: the playlists' column is even at its two ends, 8 px in from the window's edge (or
 * the column before it) and 8 px from the divider's line, the approved mock's list head (ui29 design-zones/
 * mock.src.html `.lhead`, padding 6px 8px) and the Wallpaper row under it. Until now its parts stopped 32 px short of
 * the divider, the divider's 24 px grab area kept empty at the column's end (arrangement-grid.css), with nothing to
 * match it at the start (SC-SPECS2-REPORT.md; the lead's ruling of 16 Dec, option 2). The divider keeps a target at
 * least 24 × 24 px, now just past its line, the line its first pixel: the list's scroller runs to the column's end,
 * its scrollbar along the line, and the next column's start keeps clear of controls. A press on any control beside it
 * still reaches that control, and no scrollbar there lies under it. Enough placeholder playlists to scroll the list.
 *
 * Not Inner spine (R) and Paired bays (T), where the tool rail meets the line: its 58 px chips run across its whole
 * width, the owner's approved geometry (arrangement-qt.fixture.json), which leaves no room past the line, so the list
 * keeps the divider's 24 px at its end there, 8 px in and 32 px from the line (the lead's ruling of 16 Dec, an item
 * for the owner's look: a 74 px rail would even it). Its Wallpaper row is even. The divider's target there takes the
 * chips' first pixel, as before (SC-RUN1-LEFT-REPORT.md), so their presses are not read here.
 *
 * Every arrangement with the left column, at 1024 × 645, 1280 × 720 and 1512 × 982. Placeholder names only.
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
] as const;

const ARRANGEMENTS = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
] as const;

/** The mock's list head: 8 px at both ends. */
const INSET = 8;
/** Where the rail meets the list's line, the divider's room at the list's end (arrangement-grid.css). */
const RAIL_AFTER_LIST: readonly string[] = ['inner-spine', 'paired-bays'];
const GUTTER = 24;

interface Read {
  parts: { what: string; start: number | null; end: number | null }[];
  faults: string[];
}

/** The column's parts, by their distance from its two ends, and every divider on its edges, pressed along its length. */
const read = (win: Page, railed: boolean) =>
  win.evaluate((railed): Read => {
    const column = document.querySelector('[data-testid="column-left"]');
    if (!column) throw new Error('no left column');
    const c = column.getBoundingClientRect();
    const seen = (el: Element | null | undefined) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 ? b : null;
    };
    const parts: Read['parts'] = [];
    const part = (
      what: string,
      first: Element | null | undefined,
      last: Element | null | undefined = first,
    ) => {
      const a = seen(first);
      const b = seen(last);
      if (!a || !b) return;
      parts.push({ what, start: a.left - c.left, end: c.right - b.right });
    };
    part(
      'the Library and Sabha flow pills',
      column.querySelector('[data-testid="library-button"]'),
      column.querySelector('[data-testid="sabha-flow-button"]'),
    );
    part('the playlist row', column.querySelector('[data-testid="playlist-node"]'));
    const strip = column.querySelector('[data-testid="playlists"] [data-strip]');
    const lastButton = strip ? [...strip.querySelectorAll('button')].filter((b) => seen(b)).at(-1) : null;
    const lastBox = seen(lastButton);
    if (lastBox)
      parts.push({ what: 'Playlists and New: its last button', start: null, end: c.right - lastBox.right });
    const wall = document.querySelector('[data-arrangement-slot="wallpaper"]');
    const w = seen(wall);
    // The Wallpaper row under the column, where the arrangement puts it there.
    if (w && Math.abs(w.left - c.left) < 1 && Math.abs(w.right - c.right) < 1)
      parts.push({
        what: 'the Wallpaper row',
        start: (seen(wall?.querySelector('[data-testid="wallpaper-button"]'))?.left ?? NaN) - w.left,
        end: w.right - (seen(wall?.querySelector('[data-testid="wallpaper-choose"]'))?.right ?? NaN),
      });

    const faults: string[] = [];
    const CONTROLS =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="option"], [role="treeitem"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], [data-testid="playlist-node"]';
    const named = (el: Element) =>
      el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
    /** The part of a box its scrolling ancestors let show. */
    const shown = (el: Element) => {
      const b = el.getBoundingClientRect();
      let { left, right, top, bottom } = b;
      for (let at = el.parentElement; at; at = at.parentElement) {
        const s = getComputedStyle(at);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const a = at.getBoundingClientRect();
        left = Math.max(left, a.left);
        right = Math.min(right, a.right);
        top = Math.max(top, a.top);
        bottom = Math.min(bottom, a.bottom);
      }
      return { left, right, top, bottom: Math.min(bottom, innerHeight) };
    };
    for (const divider of document.querySelectorAll('[data-arrangement-divider]')) {
      const line = divider.getBoundingClientRect().left;
      // A divider on the column's edges: after it (the list's end) or before it (the list's start).
      if (Math.abs(line - c.right) > 1 && Math.abs(line - c.left) > 1) continue;
      const target = divider.querySelector('[role="separator"]');
      const name = target?.getAttribute('aria-label') ?? 'a divider';
      const r = target?.getBoundingClientRect();
      if (!target || !r) {
        faults.push(`${name}: no target`);
        continue;
      }
      if (r.width < 24 - 0.5 || r.height < 24 - 0.5)
        faults.push(
          `${name}: its target is ${r.width.toFixed(1)} × ${r.height.toFixed(1)} px, below 24 × 24`,
        );
      if (r.left > line + 0.5 || r.right < line + 0.5)
        faults.push(`${name}: its target is not across its line`);
      for (let y = Math.max(r.top, 0) + 4; y <= Math.min(r.bottom, innerHeight) - 4; y += 16)
        for (const x of [r.left + 0.5, (r.left + r.right) / 2, r.right - 0.5]) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !(hit === target || target.contains(hit)))
            faults.push(
              `${name}: a press at x ${(x - line).toFixed(1)} from its line lands on ${hit ? named(hit) : 'nothing'}`,
            );
        }
      // A scroller's scrollbar along the line (the list's own runs to the column's end): none under the target. An
      // 11 px track, the customised one a25-ui1-depth-targets.spec.ts gives (an overlay scrollbar draws there too).
      for (const el of document.querySelectorAll('*')) {
        const style = getComputedStyle(el);
        if (!/(auto|scroll)/u.test(style.overflowY) || el.scrollHeight <= el.clientHeight + 1) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.bottom <= r.top || b.top >= r.bottom) continue;
        const over = Math.min(b.right, r.right) - Math.max(b.right - 11, r.left);
        if (over > 0.5)
          faults.push(`${name}: its target covers ${named(el)}'s scrollbar (${over.toFixed(1)} px)`);
      }
      // Beside the rail (R, T) the target takes the chips' first pixel, as before: not read here.
      if (railed && Math.abs(line - c.right) <= 1) continue;
      for (const el of document.querySelectorAll(CONTROLS)) {
        if (divider.contains(el) || el.closest('[inert], [aria-hidden="true"], [hidden]')) continue;
        const s = shown(el);
        if (s.right - s.left < 1 || s.bottom - s.top < 1) continue;
        if (s.bottom <= r.top || s.top >= r.bottom) continue;
        // Within the divider's reach either side of its line, a press anywhere on the control's near edge.
        if (s.right < line - 40 || s.left > line + 40) continue;
        const xs = [s.left + 0.5, s.right - 0.5, (s.left + s.right) / 2];
        for (let y = Math.max(s.top, r.top) + 1; y <= Math.min(s.bottom, r.bottom) - 1; y += 4)
          for (const x of xs) {
            const hit = document.elementFromPoint(x, y);
            if (hit && (hit === target || target.contains(hit))) {
              faults.push(
                `${named(el)} loses a press at x ${(x - line).toFixed(1)} from the line to ${name}`,
              );
              break;
            }
          }
      }
    }
    return { parts, faults: [...new Set(faults)] };
  }, railed);

test('alpha.29 Pro: the playlists’ column is even, 8 px at both ends, in every arrangement at 1024, 1280 and 1512, and the divider beside it keeps a 24 px target that takes no press from a control', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(async () => {
      for (let i = 1; i <= 40; i++) {
        const name = `Placeholder ${String(i).padStart(2, '0')}`;
        const made = await (globalThis as PageGlobals).drashti.playlists.create(name, null, false);
        if (!made.ok) throw new Error(made.message);
      }
    });
    await win.getByTestId('playlist-node').first().click();
    for (const size of SIZES) {
      await sizeOperatorWindow(app, win, size);
      for (const id of ARRANGEMENTS) {
        const at = `${id} at ${String(size.width)} × ${String(size.height)}`;
        expect(
          await win.evaluate(
            (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
            `arrangement:${id}`,
          ),
        ).toEqual({ ok: true });
        await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
        await expect(win.getByTestId('playlist-node').first()).toBeVisible();
        await win.evaluate(
          () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        );
        const railed = RAIL_AFTER_LIST.includes(id);
        const got = await read(win, railed);
        const whats = got.parts.map((p) => p.what);
        expect(whats, at).toContain('the Library and Sabha flow pills');
        expect(whats, at).toContain('the playlist row');
        expect(whats, at).toContain('Playlists and New: its last button');
        // The list's end beside the rail keeps the divider's room; its Wallpaper row does not reach the divider.
        const end = (what: string) => (railed && what !== 'the Wallpaper row' ? INSET + GUTTER : INSET);
        const uneven = got.parts.flatMap((p) =>
          (p.start !== null && Math.abs(p.start - INSET) > 1) ||
          (p.end !== null && Math.abs(p.end - end(p.what)) > 1)
            ? [
                `${p.what}: ${p.start === null ? '' : `${p.start.toFixed(1)} px from the start, `}${p.end === null ? '?' : p.end.toFixed(1)} px from the end`,
              ]
            : [],
        );
        // Soft, so one arrangement's faults do not hide the next's.
        expect
          .soft(
            uneven,
            `${at}: the column's parts, ${String(INSET)} px in at both ends${railed ? ' (32 at its end beside the rail)' : ''}`,
          )
          .toEqual([]);
        expect.soft(got.faults, `${at}: the dividers on its edges`).toEqual([]);
      }
    }
  } finally {
    await app.close();
  }
});
