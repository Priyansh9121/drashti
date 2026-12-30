import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import { chooseMenuItem, launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { CI_WINDOW, columnsLaidOutFor } from '../helpers/seeing/window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool, type ExpectedLiveTool } from '../helpers/seeing/live-tools';

/*
 * The last small targets of the operator window (alpha.24, targets; the joined-tree hands-on's A4, the a25 list's
 * item 34; all as in alpha.23). Nothing clickable is smaller than 24 × 24 px (WCAG 2.5.8, docs/design.md):
 * - Audio's Music steps aside switch was 20 px tall. It is now a 24 px target in the 20 px line it had: it reaches
 *   2 px up into the block's padding and 2 px down into the gap under it, so nothing under it moves.
 * - The sound's two sliders (Audio, Video) were 6 px tall. Each is now 24 px tall in the 28 px row its Mute switch
 *   gives the line, so nothing moves. alpha.29: Pro Mode's sliders are the Sound desk's (CHANGES-29.md Layout §6, "the
 *   Audio and Video levels with their Sound on/Muted switches"; BUILD-SPEC.md §5; 6f5cf2461 "Restore native audio
 *   controls in the Sound desk"), whose Mute switches are their icon alone, 24 × 24 px (sound-desk.css:
 *   `[data-testid^='sound-mute-']` 24 px wide and tall, the words visually hidden), so the row each slider is 24 px
 *   tall in is 24 px; Simple Mode keeps alpha.28's 28 px row.
 * - The column splitters are 24 px targets: alpha.28 UI P1 (Direction A, full-bleed columns) gives each 1 px of layout,
 *   its line, and keeps the 24 px before it inside the preceding column empty (pr-6), where its target reaches.
 *   Layout budgets both gaps and protects that preceding edge, so neither rows nor customized scrollbar tracks
 *   or thumbs lie beneath a splitter. The owner approved replacing only the old 8 px/zero-space geometry contract.
 *   alpha.29: Simple Mode keeps that Layout (CHANGES-29.md Layout §9). Pro Mode's arrangement grid (6883eeb92,
 *   96a5ae10b) lays its splitters over the columns in their own layer, with no room of their own: each in a 1 px
 *   absolute divider at the columns' boundary, whose pixel is its line and the next column's first, its 25 px target
 *   reaching 24 px back over the preceding column, which keeps those 24 px empty (ArrangementGrid.tsx dividers;
 *   arrangement-grid.css `.arrangement-divider` and `[data-arrangement-gutter='end']`; ui/panels/splitter-targets.css), as
 *   ui1-depth-targets.spec.ts reads them (81b681ec1).
 * Measured at 1024 × 645, 1280 × 720 and 1410 × 900, Pro and Simple, following the computer and the first dark colour
 * by name, both scrolled ends.
 */

const OWNERS_WINDOW = { width: 1410, height: 900 } as const;

const SIZES = [CI_WINDOW, { width: 1280, height: 720 }, OWNERS_WINDOW] as const;

/** The controls of a target: what fit.ts counts as one (help-targets.spec.ts's CONTROLS, with the show's own). */
const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"], [data-show-control], [data-testid="next-up"]';

/** The three small targets this spec grew, by test id. */
const GROWN = ['music-steps-aside-switch', 'sound-level-audio-slider', 'sound-level-video-slider'] as const;

/**
 * Laid out, and what a size or look change starts done: three frames, then every finite animation running then
 * finished (a11y's settled).
 */
async function laidOut(win: Page): Promise<void> {
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }),
  );
  await settled(win);
}

/** Every part of the window that scrolls up and down, at its top or at its end, then laid out. */
async function scrollAll(win: Page, end: boolean): Promise<void> {
  await win.evaluate((end) => {
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      const y = getComputedStyle(el).overflowY;
      if (y === 'auto' || y === 'scroll') el.scrollTop = end ? el.scrollHeight : 0;
    }
  }, end);
  await laidOut(win);
}

/**
 * Each way the operator window can be: while it follows the computer, and the first dark colour chosen by name (Depth
 * too, as every appearance is: appearance-service.test.ts proves them all, and covers the flat path an unmeasurable
 * palette still takes), each in Pro Mode and then Simple Mode (which keeps the look chosen in
 * Pro Mode), at each size; `visit` measures it.
 */
async function eachWay(
  app: ElectronApplication,
  win: Page,
  visit: (where: string, mode: 'pro' | 'simple') => Promise<void>,
  tool: ExpectedLiveTool = 'audio',
  includeSimple = true,
): Promise<void> {
  const simple = win.getByTestId('simple-mode');
  for (const look of ['follow', DEFAULT_DARK.id]) {
    for (const mode of includeSimple ? (['pro', 'simple'] as const) : (['pro'] as const)) {
      if (mode === 'pro') {
        if (await simple.isVisible()) {
          await chooseMenuItem(app, 'switch-mode');
          await expect(simple).toBeHidden();
        }
        await chooseMenuItem(app, `appearance-${look}`);
      } else {
        await chooseMenuItem(app, 'switch-mode');
        await expect(simple).toBeVisible();
      }
      await expect(win.locator('html')).toHaveAttribute('data-appearance', look === 'follow' ? /.+/u : look);
      await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
      await selectLiveTool(win, mode === 'simple' ? 'audio' : tool);
      for (const size of SIZES) {
        await win.setViewportSize(size);
        await expect
          .poll(() => win.evaluate(() => [window.innerWidth, window.innerHeight]))
          .toEqual([size.width, size.height]);
        // The columns take the width from the window's resize event, a frame or more later (alpha.29's arrangement grid
        // as alpha.28's Layout: data-window-width), before anything is measured.
        await columnsLaidOutFor(win, size.width);
        await laidOut(win);
        await visit(
          `${mode === 'pro' ? 'Pro' : 'Simple'} Mode, ${look === 'follow' ? 'following the computer' : DEFAULT_DARK.name}, at ${String(size.width)} × ${String(size.height)}`,
          mode,
        );
      }
    }
  }
}

/**
 * One grown target (by test id), scrolled into sight: its size; the other targets its box lies over, in sight (more
 * than half a pixel each way, as fit.ts counts it); where a press near each of its four edges lands (it must be on it);
 * and the room it takes: the switch's line (the words under it start 24 px below the block's padding, its 20 px line
 * and the 4 px gap, as before), a slider's row (as tall as its Mute switch, as before).
 */
const readGrown = (win: Page, id: string) =>
  win.evaluate(
    ({ id, controls }) => {
      interface Box {
        left: number;
        top: number;
        right: number;
        bottom: number;
      }
      const meet = (a: Box, b: Box): Box | null => {
        const m = {
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom),
        };
        return m.right - m.left > 0.5 && m.bottom - m.top > 0.5 ? m : null;
      };
      /** What of `el` is in sight: its box cut by the window and by every box round it that does not show overflow. */
      const seen = (el: Element): Box | null => {
        if (el.getClientRects().length === 0) return null;
        let box: Box | null = meet(el.getBoundingClientRect(), {
          left: 0,
          top: 0,
          right: innerWidth,
          bottom: innerHeight,
        });
        for (let at = el.parentElement; at && box; at = at.parentElement) {
          const style = getComputedStyle(at);
          const r = at.getBoundingClientRect();
          if (style.overflowX !== 'visible') box = meet(box, { ...box, left: r.left, right: r.right });
          if (box && style.overflowY !== 'visible') box = meet(box, { ...box, top: r.top, bottom: r.bottom });
        }
        return box;
      };
      const named = (el: Element) =>
        el.getAttribute('data-testid') ??
        el.getAttribute('aria-label') ??
        `${el.tagName.toLowerCase()} “${el.textContent.trim().slice(0, 30)}”`;
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const mine = seen(el);
      const over: string[] = [];
      if (mine)
        for (const other of document.querySelectorAll(controls)) {
          if (other === el || other.contains(el) || el.contains(other)) continue;
          const b = seen(other);
          const both = b && meet(mine, b);
          if (both)
            over.push(
              `${named(other)} (${(both.right - both.left).toFixed(1)} × ${(both.bottom - both.top).toFixed(1)} px)`,
            );
        }
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const presses: string[] = [];
      // Its ends in its last pixel, which is a whole px on a plain screen: half a px in is the neighbour's there.
      const last = 1 / devicePixelRatio;
      for (const [x, y, edge] of [
        [cx, r.top + 0.5, 'top'],
        [cx, r.bottom - last, 'bottom'],
        [r.left + 0.5, cy, 'left'],
        [r.right - last, cy, 'right'],
      ] as const) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(hit === el || el.contains(hit)))
          presses.push(`a press at its ${edge} edge lands on ${hit ? named(hit) : 'nothing'}`);
      }
      let room = '';
      if (id === 'music-steps-aside-switch') {
        const block = el.parentElement;
        const under = el.nextElementSibling;
        if (block && under) {
          const top = block.getBoundingClientRect().top + parseFloat(getComputedStyle(block).paddingTop);
          room = `the words under it start ${(under.getBoundingClientRect().top - top).toFixed(1)} px below the block's padding`;
        }
      } else {
        const row = el.closest('[data-testid="sound-level-audio"], [data-testid="sound-level-video"]');
        const mute = row?.querySelector('[role="switch"]');
        if (row && mute)
          room = `its row ${row.getBoundingClientRect().height.toFixed(1)} px tall, its Mute switch ${mute.getBoundingClientRect().height.toFixed(1)} px`;
      }
      // Whose it is: Pro Mode's Sound desk (alpha.29), or alpha.28's place (Simple Mode's LIVE column, Audio's switch).
      const desk = el.closest('[data-testid="sound-desk"]') !== null;
      return {
        width: r.width,
        height: r.height,
        over,
        presses,
        room,
        desk,
        tall: matchMedia('(height >= 860px)').matches,
        // 2 px less, for the 8 px over the bar's line (alpha.33, the owner's window of 690).
        short: matchMedia('(height < 780px)').matches,
      };
    },
    { id, controls: CONTROLS },
  );

/**
 * The column splitters: at least 24 × 24 px; 1 px of actual layout space (their line) plus 24 px protected in the
 * preceding column (alpha.28 UI P1); columns and lines together exactly fill the window. Every pointer edge/length and the prior circle
 * isolation checks remain, plus full target nonoverlap with all controls and customized scrollbars in every look.
 * alpha.29, Pro Mode (`pro`): the arrangement grid's splitters lie over the columns they divide (the playlists | the
 * middle, the middle | LIVE: Console's "left middle right"), which touch, each in its own absolute 1 px layer whose pixel
 * is its line and the next column's first; the 24 px before it protected as before; the columns alone fill the window.
 */
const readSplitters = (win: Page, pro: boolean) =>
  win.evaluate(
    ({ controls, pro }) => {
      interface Box {
        left: number;
        top: number;
        right: number;
        bottom: number;
      }
      const meet = (a: Box, b: Box): Box | null => {
        const m = {
          left: Math.max(a.left, b.left),
          top: Math.max(a.top, b.top),
          right: Math.min(a.right, b.right),
          bottom: Math.min(a.bottom, b.bottom),
        };
        return m.right - m.left > 0.5 && m.bottom - m.top > 0.5 ? m : null;
      };
      const seen = (el: Element): Box | null => {
        if (el.getClientRects().length === 0) return null;
        let box: Box | null = meet(el.getBoundingClientRect(), {
          left: 0,
          top: 0,
          right: innerWidth,
          bottom: innerHeight,
        });
        for (let at = el.parentElement; at && box; at = at.parentElement) {
          const style = getComputedStyle(at);
          const r = at.getBoundingClientRect();
          if (style.overflowX !== 'visible') box = meet(box, { ...box, left: r.left, right: r.right });
          if (box && style.overflowY !== 'visible') box = meet(box, { ...box, top: r.top, bottom: r.bottom });
        }
        return box;
      };
      const named = (el: Element) =>
        el.getAttribute('data-testid') ??
        el.getAttribute('aria-label') ??
        `${el.tagName.toLowerCase()} “${el.textContent.trim().slice(0, 30)}”`;
      /** How far a point is from a box (0 inside it). */
      const away = (x: number, y: number, b: Box) =>
        Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
      const faults = new Set<string>();
      const splitters = [
        ...document.querySelectorAll('[role="separator"][aria-orientation="vertical"]'),
      ].filter((s) => s.getClientRects().length > 0);
      const grid = document.querySelector('[data-testid="arrangement-grid"]');
      if ((grid !== null) !== pro)
        faults.add(
          pro ? "Pro Mode's columns are not the arrangement grid's" : "Simple Mode's columns are a grid's",
        );
      const columns = ['column-left', 'column-middle', 'column-right'].map((id) =>
        document.querySelector(`[data-testid="${id}"]`),
      );
      // The approved Console's tools stand in a rail of their own beside the three columns (alpha.30).
      const rail = grid?.querySelector('[data-arrangement-slot="rail"]:not([hidden])');
      const widths = [...columns, ...(rail ? [rail] : [])].map((c) => c?.getBoundingClientRect().width ?? 0);
      const gaps = splitters.reduce((sum, el) => {
        const style = getComputedStyle(el);
        return (
          sum +
          el.getBoundingClientRect().width +
          parseFloat(style.marginLeft) +
          parseFloat(style.marginRight)
        );
      }, 0);
      // Simple Mode: the columns and the splitters' own room (their 1 px lines) fill the window. Pro Mode: the columns
      // alone do, each splitter in its own absolute layer over them (ArrangementGrid.tsx; arrangement-grid.css).
      for (const s of pro ? splitters : []) {
        const layer = s.parentElement;
        if (
          !layer?.matches('.arrangement-divider') ||
          getComputedStyle(layer).position !== 'absolute' ||
          Math.abs(layer.getBoundingClientRect().width - 1) > 0.5
        )
          faults.add(
            `${s.getAttribute('aria-label') ?? 'a splitter'} is not in its own 1 px layer over the columns`,
          );
      }
      const sum = widths.reduce((a, b) => a + b, 0) + (pro ? 0 : gaps);
      if (Math.abs(sum - innerWidth) > 1)
        faults.add(
          `the columns are ${widths.map((w) => w.toFixed(1)).join(' + ')} px plus ${(pro ? 0 : gaps).toFixed(1)} px splitter space, not the window's ${String(innerWidth)}`,
        );
      const targets = [...document.querySelectorAll(controls)].flatMap((el) => {
        const box = seen(el);
        return box ? [{ el, box }] : [];
      });
      for (const s of splitters) {
        const name = s.getAttribute('aria-label') ?? 'a splitter';
        const r = s.getBoundingClientRect();
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        if (r.width < 24 || r.height < 24)
          faults.add(`${name} is ${r.width.toFixed(1)} × ${r.height.toFixed(1)} px, below 24 × 24`);
        // Simple Mode (alpha.28's Layout): the columns either side are its own neighbours, 1 px apart, the line's room, and
        // its target ends where the next column starts. Pro Mode: the two columns it divides touch, and its target ends on
        // the next column's first pixel, its line (as ui1-depth-targets.spec.ts reads them, 81b681ec1).
        const pair = !pro ? null : name === 'Resize the playlists' ? ([0, 1] as const) : ([1, 2] as const);
        const before = (pair ? columns[pair[0]] : s.previousElementSibling)?.getBoundingClientRect();
        const after = (pair ? columns[pair[1]] : s.nextElementSibling)?.getBoundingClientRect();
        const line = pro ? { room: 0, over: 1 } : { room: 1, over: 0 };
        // Pro Mode's playlists divider (lead-approved, 16 Dec, with the left column's 8/8 inset, the approved mock's
        // .lhead 8 px; sc-run1 makes the app match): its target straddles its line, about 8 px of the list, the line,
        // then the next column's first pixels. So it is one box, at least 24 px (above), that contains its 1 px line
        // (its own 1 px layer, above), and every press on it lands on it and it covers no control (below), in place of
        // the line plus exactly the preceding 24 px.
        const straddles = pro && name === 'Resize the playlists';
        const ownLine = s.parentElement?.getBoundingClientRect();
        if (
          !before ||
          !after ||
          (straddles
            ? !ownLine ||
              s.getClientRects().length !== 1 ||
              r.left > ownLine.left + 0.5 ||
              r.right < ownLine.right - 0.5
            : Math.abs(r.left - (before.right - 24)) > 0.5 ||
              Math.abs(r.right - (after.left + line.over)) > 0.5) ||
          Math.abs(after.left - before.right - line.room) > 0.5
        )
          faults.add(
            straddles
              ? `${name} is not one target containing its 1 px line`
              : `${name} does not take its 1 px line and the preceding 24 px protected edge`,
          );
        for (let y = Math.max(r.top, 0) + 4; y <= Math.min(r.bottom, innerHeight) - 4; y += 8)
          for (const [x, where] of [
            [r.left + 0.5, 'left edge'],
            [cx, 'middle'],
            [r.right - 0.5, 'right edge'],
          ] as const) {
            const hit = document.elementFromPoint(x, y);
            if (!hit || !(hit === s || s.contains(hit)))
              faults.add(`a press on ${name}'s ${where} lands on ${hit ? named(hit) : 'nothing'}`);
          }
        for (const { el, box } of targets) {
          if (el === s || s.contains(el)) continue;
          if (meet(r, box)) faults.add(`${name}'s target overlaps ${named(el)}`);
          const d = away(cx, cy, box);
          if (d < 12 - 0.5)
            faults.add(
              `the 24 px circle on ${name} reaches ${named(el)} (${d.toFixed(1)} px from its middle)`,
            );
          // Another small target's own 24 px circle (on its box's middle) may not meet this one.
          const w = box.right - box.left;
          const h = box.bottom - box.top;
          const whole = el.getBoundingClientRect();
          if (whole.width < 24 || whole.height < 24) {
            const apart = Math.hypot((box.left + box.right) / 2 - cx, (box.top + box.bottom) / 2 - cy);
            if (apart < 24 - 0.5)
              faults.add(
                `the 24 px circle on ${name} meets the small ${named(el)}'s (${w.toFixed(1)} × ${h.toFixed(1)} px, ${apart.toFixed(1)} px apart)`,
              );
          }
        }
        for (const el of document.querySelectorAll('*')) {
          if (!(el instanceof HTMLElement) || el.getClientRects().length === 0) continue;
          const style = getComputedStyle(el);
          if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') continue;
          const bar =
            el.offsetWidth -
            el.clientWidth -
            parseFloat(style.borderLeftWidth) -
            parseFloat(style.borderRightWidth);
          if (bar <= 0) continue;
          const b = el.getBoundingClientRect();
          const right = b.right - parseFloat(style.borderRightWidth);
          if (meet({ left: right - bar, top: b.top, right, bottom: b.bottom }, r))
            faults.add(`${named(el)}'s ${bar.toFixed(1)} px scroll bar lies under ${name}`);
        }
      }
      return { faults: [...faults], measured: splitters.length };
    },
    { controls: CONTROLS, pro },
  );

test('the Music steps aside switch and the two sound sliders are targets of at least 24 × 24 px in the room they had, over no other target, in Pro and Simple Mode, following the computer and in the first dark colour, at 1024 × 645 and 1410 × 900', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // Audio's actual switch and both persistent sound sliders are measured in each mode/look/size.
  await openSection(win, 'audio');
  await eachWay(app, win, async (where, mode) => {
    for (const id of GROWN) {
      await win.getByTestId(id).scrollIntoViewIfNeeded();
      await laidOut(win);
      const got = await readGrown(win, id);
      expect(got, `${where}: ${id} is there`).not.toBeNull();
      if (!got) continue;
      expect(
        { width: got.width >= 24, height: got.height >= 24 },
        `${where}: ${id} is at least 24 × 24 px (${got.width.toFixed(1)} × ${got.height.toFixed(1)})`,
      ).toEqual({ width: true, height: true });
      expect(got.over, `${where}: ${id} over another target`).toEqual([]);
      expect(got.presses, `${where}: a press anywhere on ${id} is its`).toEqual([]);
      // The sliders: Pro Mode's in the Sound desk, each in a row of its own as tall as the hand's 32 px (sound-desk.css),
      // Simple Mode's in alpha.28's 28 px row (SoundLevels.tsx MuteSwitch h-7).
      if (id !== 'music-steps-aside-switch') {
        const place = mode === 'pro' ? "Pro Mode's Sound desk" : 'its LIVE column';
        expect(got.desk, `${where}: ${id} in ${place}`).toBe(mode === 'pro');
      }
      expect(got.room, `${where}: ${id} takes the room it had`).toBe(
        id === 'music-steps-aside-switch'
          ? "the words under it start 24.0 px below the block's padding"
          : mode === 'pro'
            ? got.short
              ? 'its row 30.0 px tall, its Mute switch 26.0 px'
              : `its row 32.0 px tall, its Mute switch ${got.tall ? '32.0' : '28.0'} px`
            : 'its row 28.0 px tall, its Mute switch 28.0 px',
      );
    }
  });
  await app.close();
});

for (const tool of EXPECTED_LIVE_TOOLS)
  test(`the column splitters have 24 px targets on their 1 px lines with 24 px protected before them, take every pointer edge and overlap no controls or customized scrollbars, preserving circle isolation, with ${tool.name} selected, in Pro${tool.id === 'audio' ? ' and Simple' : ''}, following the computer and in the first dark colour, at all three sizes and both scrolled ends`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp();
    const win = await operatorPage(app);
    await operatorReady(win);
    await eachWay(
      app,
      win,
      async (where, mode) => {
        for (const end of [false, true]) {
          await scrollAll(win, end);
          const got = await readSplitters(win, mode === 'pro');
          expect(got.measured, `${where}, every list at its ${end ? 'end' : 'top'}: both splitters`).toBe(2);
          expect(got.faults, `${where}, every list at its ${end ? 'end' : 'top'}`).toEqual([]);
        }
      },
      tool.id,
      tool.id === 'audio',
    );
    await app.close();
  });
