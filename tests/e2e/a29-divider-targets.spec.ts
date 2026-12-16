import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  closeLibrary,
  closePlaylistIfOpen,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.29, Pro Mode: every column divider in every arrangement keeps a target at least 24 × 24 px, one unbroken target
 * (every press across it lands on it), that holds its 1 px line, and covers no control and no scrollbar (the lead's
 * rule of 16 Dec, for the playlists' divider and the LIVE column's alike). Until now the LIVE divider took the first
 * pixel of the tool rail's chips in Daylight (C) and Reading desk (J), and of Back in Media workbench (K), where the
 * Sound column's divider also reached a control 4 px back (SC-RUN1-LEFT-REPORT.md); the playlists' divider took the
 * rail chips' first pixel in Inner spine (R) and Paired bays (T) until 7fcb0cb5f3's successor.
 *
 * One sweep, a test for each window size (so the release run's parts balance and a failure names its size): the 20
 * arrangements at 1024 × 645, 1280 × 720, 1440 × 900 (the owner's 13" MacBooks), 1512 × 982 and 1920 × 1080, with
 * nothing open in the middle, then an empty playlist, a playlist (its strip and rows), and a presentation's slides
 * there. The controls are what targets-24.spec.ts counts as one, with the lists' rows. A scrollbar is its own width
 * where the system draws it in the layout, or, where it overlays (macOS's default), 11 px along the scroller's end when
 * it scrolls (a25-ui1-depth-targets.spec.ts's track). Placeholder names only.
 */

const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1512, height: 982 },
  { width: 1920, height: 1080 },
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

const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"], [role="option"], [role="treeitem"], [data-show-control], [data-testid="next-up"], [data-testid="playlist-node"]';
const PLAYLIST = 'Placeholder 01';
const EMPTY = 'Placeholder 02';
const DECK = 'Placeholder words';

/** Every divider's faults: its size, its line, its unbroken target, and what lies under it. */
const sweep = (win: Page) =>
  win.evaluate((controls) => {
    const faults: string[] = [];
    const named = (el: Element) =>
      el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
    /** The part of a box its clipping ancestors let show. */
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
    const over = (a: { left: number; right: number; top: number; bottom: number }, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
        ? Math.min(a.right, b.right) - Math.max(a.left, b.left)
        : 0;
    const dividers = [...document.querySelectorAll('[data-arrangement-divider]')];
    for (const divider of dividers) {
      const target = divider.querySelector('[role="separator"]');
      const name = target?.getAttribute('aria-label') ?? 'a divider';
      const line = divider.getBoundingClientRect();
      const r = target?.getBoundingClientRect();
      if (!target || !r || r.width === 0) {
        faults.push(`${name}: no target`);
        continue;
      }
      if (r.width < 24 - 0.5 || r.height < 24 - 0.5)
        faults.push(
          `${name}: its target is ${r.width.toFixed(1)} × ${r.height.toFixed(1)} px, below 24 × 24`,
        );
      if (r.left > line.left + 0.5 || r.right < line.right - 0.5)
        faults.push(`${name}: its target does not hold its line`);
      for (let y = Math.max(r.top, 0) + 4; y <= Math.min(r.bottom, innerHeight) - 4; y += 24)
        for (let x = Math.ceil(r.left) + 0.5; x < r.right; x += 1) {
          const hit = document.elementFromPoint(x, y);
          if (!hit || !(hit === target || target.contains(hit))) {
            faults.push(
              `${name}: a press at ${(x - line.left).toFixed(1)} px from its line lands on ${hit ? named(hit) : 'nothing'}`,
            );
            break;
          }
        }
      for (const el of document.querySelectorAll(controls)) {
        if (divider.contains(el) || el.closest('[inert], [aria-hidden="true"], [hidden]')) continue;
        if (el.getClientRects().length === 0 || getComputedStyle(el).visibility === 'hidden') continue;
        const s = shown(el);
        if (s.right - s.left < 1 || s.bottom - s.top < 1) continue;
        const width = over(s, r);
        if (width > 0)
          faults.push(
            `${name}: its target covers ${named(el)} (${width.toFixed(1)} px, ${(s.left - line.left).toFixed(1)} to ${(s.right - line.left).toFixed(1)} from its line)`,
          );
      }
      for (const el of document.querySelectorAll('*')) {
        if (!(el instanceof HTMLElement) || el.getClientRects().length === 0) continue;
        const style = getComputedStyle(el);
        if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') continue;
        const drawn =
          el.offsetWidth -
          el.clientWidth -
          parseFloat(style.borderLeftWidth) -
          parseFloat(style.borderRightWidth);
        const bar = drawn > 0 ? drawn : el.scrollHeight > el.clientHeight + 1 ? 11 : 0;
        if (bar <= 0) continue;
        const b = el.getBoundingClientRect();
        const end = b.right - parseFloat(style.borderRightWidth);
        const width = over({ left: end - bar, right: end, top: b.top, bottom: b.bottom }, r);
        if (width > 0)
          faults.push(`${name}: its target covers ${named(el)}'s scrollbar (${width.toFixed(1)} px)`);
      }
    }
    return { dividers: dividers.length, faults: [...new Set(faults)] };
  }, CONTROLS);

for (const size of SIZES)
  test(`alpha.29 Pro: every divider in every arrangement at ${String(size.width)} × ${String(size.height)} keeps an unbroken target of at least 24 × 24 px that holds its line and covers no control and no scrollbar`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await win.evaluate(
        async ({ first, deck }) => {
          const d = (globalThis as PageGlobals).drashti;
          const words = await d.library.newFromWords(
            deck,
            Array.from({ length: 24 }, (_, i) => `Placeholder slide ${String(i + 1)}`).join('\n\n'),
          );
          if (!words.ok) throw new Error(words.message);
          for (let i = 1; i <= 30; i++) {
            const made = await d.playlists.create(
              i === 1 ? first : `Placeholder ${String(i).padStart(2, '0')}`,
              null,
              false,
            );
            if (!made.ok) throw new Error(made.message);
            if (i === 1) {
              const added = await d.playlists.addItems(
                made.ids[0] ?? '',
                null,
                Array.from({ length: 30 }, () => ({
                  kind: 'presentation' as const,
                  presentationId: words.id,
                })),
              );
              if (!added.ok) throw new Error(added.message);
            }
          }
        },
        { first: PLAYLIST, deck: DECK },
      );
      await sizeOperatorWindow(app, win, size);
      for (const middle of ['nothing', 'an empty playlist', 'a playlist', 'a presentation'] as const) {
        if (middle === 'nothing') {
          await closePlaylistIfOpen(win);
          await expect(win.getByTestId('open-playlist')).toHaveCount(0);
        } else if (middle !== 'a presentation') {
          await win
            .getByTestId('playlist-node')
            .filter({ hasText: middle === 'a playlist' ? PLAYLIST : EMPTY })
            .click();
          await expect(win.getByTestId('open-playlist')).toBeVisible();
        } else {
          await closePlaylistIfOpen(win);
          await openLibrary(win);
          await win.getByTestId('presentation-row').filter({ hasText: DECK }).click();
          await closeLibrary(win);
          await expect(win.getByTestId('slide-grid')).toBeVisible();
        }
        for (const id of ARRANGEMENTS) {
          expect(
            await win.evaluate(
              (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
              `arrangement:${id}`,
            ),
          ).toEqual({ ok: true });
          await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
          await win.evaluate(
            () =>
              new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
          );
          const got = await sweep(win);
          const at = `${id} at ${String(size.width)} × ${String(size.height)}, ${middle} in the middle`;
          expect(got.dividers, at).toBe(2);
          // Soft, so one arrangement's faults do not hide the next's.
          expect.soft(got.faults, at).toEqual([]);
        }
      }
    } finally {
      await app.close();
    }
  });
