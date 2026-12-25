import { consoleColumn, consoleRailWidth } from '../helpers/seeing/console-columns';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import {
  chooseMenuItem,
  closeLibrary,
  closePlaylistIfOpen,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  OWN_APPEARANCE,
  type PageGlobals,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from '../helpers/seeing/live-tools';

// Item 34: real overflowing lists and customized scrollbar tracks, rather than an empty window's spacing proof.
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
  { width: 1410, height: 900 },
] as const;
const LABELS = ['Resize the playlists', 'Resize the live column'] as const;
const LISTS = ['playlist-tree', 'slide-list', 'playlist-items'] as const;
const PRESENTATION = 'Placeholder splitter slides';
const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"], [role="combobox"], [role="spinbutton"], [data-show-control], [data-testid="next-up"]';

async function laidOut(win: Page) {
  await win.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  await settled(win);
}

async function overflowing(win: Page) {
  if (process.platform !== 'win32') {
    // Mac normally overlays its scrollbar. Give these two fixture lists an explicit author-customized 11 px
    // scrollbar so local red/green runs exercise tracks and thumbs too; Windows retains the actual product style.
    await win.addStyleTag({
      content: `
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"]) { scrollbar-width: auto; scrollbar-color: auto; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar { width: 11px; }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar-track { background: var(--color-panel); }
      :is([data-testid="playlist-tree"], [data-testid="slide-list"], [data-testid="playlist-items"])::-webkit-scrollbar-thumb { background: var(--color-field); }
    `,
    });
  }
  await win.evaluate(async (name) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.library.newFromWords(
      name,
      Array.from({ length: 48 }, (_, i) => `Placeholder slide ${String(i + 1)}`).join('\n\n'),
    );
    if (!made.ok) throw new Error(made.message);
    for (let i = 0; i < 40; i++) {
      const list = await d.playlists.create(
        `Placeholder target ${String(i + 1).padStart(2, '0')}`,
        null,
        false,
      );
      if (!list.ok) throw new Error(list.message);
      if (i === 0) {
        const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
          { kind: 'presentation', presentationId: made.id },
        ]);
        if (!added.ok) throw new Error(added.message);
      }
    }
  }, PRESENTATION);
  await openLibrary(win);
  await win.getByTestId('presentation-row').filter({ hasText: PRESENTATION }).click();
  await closeLibrary(win);
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await expect(win.getByTestId('slide-list').getByTestId('slide-thumb')).toHaveCount(48);
}

async function look(app: ElectronApplication, win: Page, id: string, source: 'light' | 'dark' | null) {
  const simple = win.getByTestId('simple-mode');
  if (await simple.isVisible()) {
    await chooseMenuItem(app, 'switch-mode');
    await expect(simple).toBeHidden();
  }
  await closePlaylistIfOpen(win);
  await expect(win.getByTestId('slide-grid')).toBeVisible();
  await chooseMenuItem(app, `appearance-${id}`);
  // Choosing Follow restores system nativeTheme first; the test computer's source is set only after that.
  if (source) await app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), source);
  await expect(win.locator('html')).toHaveAttribute(
    'data-appearance',
    source === 'light' ? DEFAULT_LIGHT.id : source === 'dark' ? DEFAULT_DARK.id : id,
  );
}

/*
 * The columns' least widths and the room between them, by mode. Simple Mode keeps alpha.28's Layout.tsx (ui29
 * CHANGES-29.md Layout §9): two 1 px divider lines of room, the playlists at least 242. Pro Mode is the console
 * arrangement (alpha.29: 6883eeb92 grid, 96a5ae10b sizing; design-zones/BUILD-SPEC.md §2: 224 · 1fr · 300 at 1024,
 * 258 · 1fr · 340 at 1280, linear between, the 1280 endpoints held above): the playlists at least 224 (the 1024 width,
 * arrangement-columns.ts), and the splitters lie over the columns in their own layer, with no room of their own
 * (arrangement-grid.css `.arrangement-divider`; arrangement-columns.test.tsx "keeps every approved divider out of the
 * grid tracks").
 */
const leastPlaylists = (simple: boolean) => (simple ? 242 : consoleColumn(1024, 'list').min);
const dividerRoom = (simple: boolean) => (simple ? 2 : 0);

async function sizeColumns(
  app: ElectronApplication,
  win: Page,
  size: { width: number; height: number },
  simple: boolean,
) {
  await sizeOperatorWindow(app, win, size);
  await laidOut(win);
  // As in live-column-widths: a late native resize must not leave React judging the emulated viewport's old width.
  await win.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(win.getByRole('separator', { name: LABELS[1], exact: true })).toHaveAttribute(
    'aria-valuemax',
    String(
      simple
        ? Math.min(620, size.width - dividerRoom(simple) - 400 - leastPlaylists(simple))
        : consoleColumn(size.width, 'live').max,
    ),
  );
  await laidOut(win);
}

async function least(win: Page) {
  for (const label of LABELS) {
    const splitter = win.getByRole('separator', { name: label, exact: true });
    await splitter.press('Home');
    await expect(splitter).toHaveAttribute(
      'aria-valuenow',
      (await splitter.getAttribute('aria-valuemin')) ?? '',
    );
  }
  await laidOut(win);
}

async function scrollEnds(win: Page, end: boolean) {
  await win.evaluate((end) => {
    for (const el of document.querySelectorAll('*')) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      if (['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
        el.scrollTop = end ? el.scrollHeight : 0;
    }
  }, end);
  await laidOut(win);
}

async function geometry(win: Page, simple: boolean) {
  return win.evaluate(
    ({ controls, lists, simple, least, playlists, proMinima, railWidth }) => {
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
        let box: Box | null = meet(el.getBoundingClientRect(), {
          left: 0,
          top: 0,
          right: innerWidth,
          bottom: innerHeight,
        });
        for (let at = el.parentElement; at && box; at = at.parentElement) {
          const s = getComputedStyle(at);
          if (s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
          const r = at.getBoundingClientRect();
          if (s.overflowX !== 'visible')
            box = meet(box, {
              ...box,
              left: r.left + at.clientLeft,
              right: r.left + at.clientLeft + at.clientWidth,
            });
          if (box && s.overflowY !== 'visible')
            box = meet(box, {
              ...box,
              top: r.top + at.clientTop,
              bottom: r.top + at.clientTop + at.clientHeight,
            });
        }
        return box;
      };
      const named = (el: Element) =>
        el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName;
      const faults = new Set<string>();
      const columns = ['column-left', 'column-middle', 'column-right'].map((id) =>
        document.querySelector<HTMLElement>(`[data-testid="${id}"]`),
      );
      const widths = columns.map((el) => el?.getBoundingClientRect().width ?? 0);
      for (const [i, min] of (simple ? [least, 400, 300] : proMinima).entries())
        if ((widths[i] ?? 0) < min - 0.5)
          faults.add(`column ${String(i)} is below its ${String(min)} px minimum`);
      const separators = [
        ...document.querySelectorAll<HTMLElement>('[role="separator"][aria-orientation="vertical"]'),
      ];
      const allTargets = [...document.querySelectorAll(controls)].flatMap((el) => {
        const box = seen(el);
        return box ? [{ el, box }] : [];
      });
      const bars: { id: string; box: Box; width: number; overflow: number; custom: string }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('*')) {
        const s = getComputedStyle(el);
        if (!['auto', 'scroll'].includes(s.overflowY) || el.scrollHeight <= el.clientHeight + 1 || !seen(el))
          continue;
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        if (width <= 0) continue;
        const b = el.getBoundingClientRect();
        const right = b.right - parseFloat(s.borderRightWidth);
        // The full track bounds every position of its thumb, including the thumb at both scrolled ends.
        const box = meet(
          {
            left: right - width,
            right,
            top: b.top + el.clientTop,
            bottom: b.top + el.clientTop + el.clientHeight,
          },
          { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
        );
        if (box)
          bars.push({
            id: named(el),
            box,
            width,
            overflow: el.scrollHeight - el.clientHeight,
            custom: s.scrollbarWidth,
          });
      }
      const fixture = lists.flatMap((id) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        return el && el.getClientRects().length > 0
          ? [
              {
                id,
                overflow: el.scrollHeight - el.clientHeight,
                bar: bars.find((b) => b.id === id)?.width ?? 0,
              },
            ]
          : [];
      });
      for (const s of separators) {
        const name = named(s);
        const r = s.getBoundingClientRect();
        if (r.width < 24 || r.height < 24)
          faults.add(`${name}: target ${r.width.toFixed(1)} x ${r.height.toFixed(1)} is below 24 x 24`);
        // Simple Mode (alpha.28's Layout): the columns either side are its own neighbours, 1 px apart, the line's room,
        // and its target ends where the next column starts. Pro Mode (the arrangement grid): it lies over the two
        // columns it divides (the playlists | the middle, the middle | LIVE), which touch, and its 1 px line is the next
        // column's first pixel (ArrangementGrid.tsx: its 1 px layer at the columns' boundary, arrangement-grid.css).
        const pair: readonly [number, number] | null = simple
          ? null
          : s.getAttribute('aria-label') === playlists
            ? [0, 1]
            : [1, 2];
        const before = (pair ? columns[pair[0]] : s.previousElementSibling)?.getBoundingClientRect();
        const after = (pair ? columns[pair[1]] : s.nextElementSibling)?.getBoundingClientRect();
        const line = simple ? { room: 1, over: 0 } : { room: 0, over: 1 };
        if (!simple && name === playlists) {
          // Lead-approved re-pin (16 Dec 2026): Pro Mode's playlists column keeps 8 px either side (the approved mock's
          // value), so this target straddles its line, 8 px of the list, the line, then the next column's. It is at
          // least 24 px (above), one unbroken target (every pixel across it hit-tests to it, below), holds the 1 px line
          // (the divider's own 1 px layer at the columns' boundary, ArrangementGrid.tsx `.arrangement-divider`), and
          // covers no control nor scrollbar (below); the two columns touch.
          const host = s.closest('[data-arrangement-divider]')?.getBoundingClientRect();
          if (
            !before ||
            !after ||
            !host ||
            Math.abs(host.width - 1) > 0.5 ||
            host.left < before.right - 1.5 ||
            host.right > after.left + 1.5 ||
            r.left > host.left + 0.5 ||
            r.right < host.right - 0.5 ||
            Math.abs(after.left - before.right - line.room) > 0.5
          )
            faults.add(
              `${name}: target must be one 24 px target holding its 1 px line at the columns' boundary`,
            );
          for (let y = r.top + 4; y <= r.bottom - 4; y += 8)
            for (let x = Math.ceil(r.left) + 0.5; x < r.right; x += 1) {
              const hit = document.elementFromPoint(x, y);
              if (!hit || !(hit === s || s.contains(hit)))
                faults.add(
                  `${name}: target broken at ${x.toFixed(1)},${y.toFixed(1)}: lands on ${hit ? named(hit) : 'nothing'}`,
                );
            }
        } else if (
          !before ||
          !after ||
          Math.abs(r.left - (before.right - 24)) > 0.5 ||
          Math.abs(r.right - (after.left + line.over)) > 0.5 ||
          Math.abs(after.left - before.right - line.room) > 0.5
        )
          faults.add(`${name}: target must take its 1 px line plus the preceding protected 24 px`);
        for (let y = r.top + 4; y <= r.bottom - 4; y += 8)
          for (const x of [r.left + 0.5, (r.left + r.right) / 2, r.right - 0.5]) {
            const hit = document.elementFromPoint(x, y);
            if (!hit || !(hit === s || s.contains(hit)))
              faults.add(
                `${name}: pointer edge at ${x.toFixed(1)},${y.toFixed(1)} lands on ${hit ? named(hit) : 'nothing'}`,
              );
          }
        for (const { el, box } of allTargets)
          if (el !== s && !s.contains(el) && meet(r, box))
            faults.add(`${name}: target overlaps ${named(el)}`);
        for (const bar of bars)
          if (meet(r, bar.box))
            faults.add(
              `${name}: target overlaps customized ${bar.id} track/thumb (${bar.width.toFixed(1)} px)`,
            );
      }
      const netGaps = separators.reduce(
        (sum, el) =>
          sum +
          el.getBoundingClientRect().width +
          parseFloat(getComputedStyle(el).marginLeft) +
          parseFloat(getComputedStyle(el).marginRight),
        0,
      );
      // Simple Mode: the columns and the splitters' own room (their 1 px lines) fill the window. Pro Mode: the columns
      // alone do, the splitters lying over them in their own layer.
      const room = simple ? netGaps : railWidth;
      if (Math.abs(widths.reduce((sum, width) => sum + width, 0) + room - innerWidth) > 1)
        faults.add('columns and splitter lines do not fill the window');
      for (const el of columns)
        if (el && el.scrollWidth > el.clientWidth + 1) faults.add(`${named(el)} scrolls sideways`);
      return { faults: [...faults], fixture, bars, measured: separators.length, widths, netGaps };
    },
    {
      controls: CONTROLS,
      lists: LISTS,
      simple,
      least: leastPlaylists(simple),
      playlists: LABELS[0],
      proMinima: [
        consoleColumn(1024, 'list').min,
        arrangementGrid('console', 1024).flexMinimum,
        consoleColumn(1024, 'live').min,
      ],
      railWidth: consoleRailWidth(await win.evaluate(() => innerWidth)),
    },
  );
}

async function scrollbarClicks(win: Page, where: string) {
  const ids = await win.evaluate(
    (ids) =>
      ids.filter((id) => (document.querySelector(`[data-testid="${id}"]`)?.getClientRects().length ?? 0) > 0),
    LISTS,
  );
  expect(ids, 'one overflowing left list and one overflowing middle list').toHaveLength(2);
  for (const id of ids) {
    const list = win.getByTestId(id);
    const before = await Promise.all(
      LABELS.map((name) => win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow')),
    );
    const track = await list.evaluate((el) => {
      if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
      el.scrollTo({ top: 0, behavior: 'instant' });
      const s = getComputedStyle(el);
      const width =
        el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
      const b = el.getBoundingClientRect();
      return width > 0
        ? {
            x: b.right - parseFloat(s.borderRightWidth) - width / 2,
            y: b.top + el.clientTop + el.clientHeight * 0.8,
          }
        : null;
    });
    if (track) {
      await laidOut(win);
      const atTrack = await win.evaluate(({ x, y }) => {
        const hit = document.elementFromPoint(x, y);
        return {
          hit: hit?.getAttribute('data-testid') ?? hit?.tagName,
          width: innerWidth,
          height: innerHeight,
          ratio: devicePixelRatio,
          scale: visualViewport?.scale,
        };
      }, track);
      await list.evaluate((el) => {
        (el as HTMLElement).dataset['ui1ScrollEnded'] = 'false';
        el.addEventListener(
          'scrollend',
          () => {
            (el as HTMLElement).dataset['ui1ScrollEnded'] = 'true';
          },
          { once: true },
        );
      });
      await win.mouse.move(track.x, track.y);
      await win.mouse.click(track.x, track.y);
      await expect
        .poll(
          () => list.evaluate((el) => el.scrollTop),
          `${where}: ${id}: track click scrolls its own list at ${JSON.stringify({ track, atTrack })}`,
        )
        .toBeGreaterThan(0);
      await expect(
        list,
        `${where}: native track scroll has finished before measuring its thumb`,
      ).toHaveAttribute('data-ui1-scroll-ended', 'true');
      // Mac's test-only ::-webkit-scrollbar (overflowing()) pages this list by 0.875 of its height: 178.5 px for
      // playlist-tree at 1024 x 645. The page is told 179 and the compositor keeps the half pixel, which a jump made
      // from script then brought back as 1 px 33 to 92 ms later, with no script writing the list (macOS probe
      // 47031749829: 17 of 17). The wheel is the compositor's own scroll and stops at exactly 0, leaving nothing over;
      // after it the same jump held in 17 of 17. So back to the top with the wheel, then the quiet window and the jump.
      await win.mouse.wheel(0, -(await list.evaluate((el) => el.scrollHeight)));
      await expect
        .poll(
          () => list.evaluate((el) => el.scrollTop),
          `${where}: ${id}: the wheel takes the list to its top`,
        )
        .toBe(0);
      // scrollend can come before the track scroll's last update reaches the list. gate4's macOS run 46978121290 left
      // playlist-tree at 1 px after a jump made then. So jump only once the list's own scroll is quiet: three drawn
      // frames in a row with no scroll event and the same scrollTop. Then the one jump must hold at 0.
      const quiet = await list.evaluate(
        (el) =>
          new Promise<{ still: boolean; frames: number; seen: string[] }>((resolve) => {
            const start = performance.now();
            const seen: string[] = [];
            const onScroll = () =>
              seen.push(`${String(Math.round(performance.now() - start))} ms: ${String(el.scrollTop)}`);
            el.addEventListener('scroll', onScroll);
            let last = el.scrollTop;
            let events = 0;
            let still = 0;
            let frames = 0;
            let done = false;
            const end = () => {
              if (done) return;
              done = true;
              el.removeEventListener('scroll', onScroll);
              resolve({ still: still >= 3, frames, seen });
            };
            // 5 s at most, by a timer: a window that draws no frames ends it too (T12, g4macfix item 12).
            const cap = setTimeout(() => {
              end();
            }, 5_000);
            const frame = () => {
              if (done) return;
              frames++;
              if (el.scrollTop === last && seen.length === events) still++;
              else [last, events, still] = [el.scrollTop, seen.length, 0];
              if (still < 3) {
                requestAnimationFrame(frame);
                return;
              }
              clearTimeout(cap);
              end();
            };
            requestAnimationFrame(frame);
          }),
      );
      expect(
        quiet.still,
        `${where}: ${id}: the track scroll goes quiet (frames: ${String(quiet.frames)}, scrolls: ${quiet.seen.join(', ')})`,
      ).toBe(true);
      // The one jump, then every drawn frame read: 0 on each of 10 frames in a row, or it fails at the first frame that is
      // not 0 (the lead, W22: a poll that stops at its first 0 let a creep 76 ms later pass, and the thumb drag next
      // measures from there). Bounded by a timer, not by frames: a window that draws none fails it at 5 s.
      const hold = await list.evaluate(
        (el) =>
          new Promise<{ held: boolean; frames: string[]; seen: string[] }>((resolve) => {
            const start = performance.now();
            const ms = () => String(Math.round(performance.now() - start));
            const seen: string[] = [];
            const frames: string[] = [];
            const onScroll = () => seen.push(`${ms()} ms: ${String(el.scrollTop)}`);
            el.addEventListener('scroll', onScroll);
            let zeros = 0;
            let done = false;
            const end = (held: boolean) => {
              if (done) return;
              done = true;
              clearTimeout(cap);
              el.removeEventListener('scroll', onScroll);
              resolve({ held, frames, seen });
            };
            const cap = setTimeout(() => {
              end(false);
            }, 5_000);
            el.scrollTo({ top: 0, behavior: 'instant' });
            const frame = () => {
              if (done) return;
              frames.push(`${ms()} ms: ${String(el.scrollTop)}`);
              if (el.scrollTop !== 0) end(false);
              else if (++zeros >= 10) end(true);
              else requestAnimationFrame(frame);
            };
            requestAnimationFrame(frame);
          }),
      );
      expect(
        hold.held,
        `${where}: ${id}: one jump to the top holds, 0 on each of 10 drawn frames (frames: ${hold.frames.join(', ')}; scrolls since the jump: ${hold.seen.join(', ') || 'none'}; before it: ${quiet.seen.join(', ') || 'none'})`,
      ).toBe(true);
      await laidOut(win);
      const thumb = await list.evaluate((el) => {
        if (!(el instanceof HTMLElement)) throw new Error('No HTML scrollbar host');
        const s = getComputedStyle(el);
        const width =
          el.offsetWidth - el.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        const b = el.getBoundingClientRect();
        return {
          x: b.right - parseFloat(s.borderRightWidth) - width / 2,
          y:
            b.top +
            el.clientTop +
            Math.max(width * 1.5, Math.min(40, (el.clientHeight * el.clientHeight) / el.scrollHeight / 2)),
          top: el.scrollTop,
          height: el.clientHeight,
          total: el.scrollHeight,
          to: b.top + el.clientTop + el.clientHeight * 0.7,
        };
      });
      // The thumb drag proves itself by scrollTop > 0, so it must start from exactly 0 (reviewer27, g4macfix).
      expect(thumb.top, `${where}: ${id}: the list is at its top as the thumb drag starts`).toBe(0);
      await win.mouse.move(thumb.x, thumb.y);
      await win.mouse.down();
      await win.mouse.move(thumb.x, thumb.to, { steps: 6 });
      await win.mouse.up();
      await expect
        .poll(
          () => list.evaluate((el) => el.scrollTop),
          `${where}: ${id}: thumb drag scrolls its own list ${JSON.stringify(thumb)}`,
        )
        .toBeGreaterThan(0);
      expect(
        await Promise.all(
          LABELS.map((name) =>
            win.getByRole('separator', { name, exact: true }).getAttribute('aria-valuenow'),
          ),
        ),
        `${id}: track/thumb must not resize a column`,
      ).toEqual(before);
    }
  }
}

for (const simple of [false, true]) {
  for (const tool of simple ? [EXPECTED_LIVE_TOOLS[0]] : EXPECTED_LIVE_TOOLS)
    test(`${simple ? 'Simple' : 'Pro'}, ${tool.name} selected: overflowing columns retain 24 px splitters and separate row, scrollbar track and thumb targets at all three sizes`, async () => {
      const info = test.info();
      test.setTimeout(240_000);
      const { app } = await launchApp(OWN_APPEARANCE);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await overflowing(win);
        const measurements: unknown[] = [];
        // alpha.29's colour sets (ui29 CHANGES-29.md Colour §1–2: the old appearances are gone; the console catalogue's
        // ten defaults, combination-manifest.ts CORE_COMBINATIONS): Follow both ways, Black, White, and in alpha.28's
        // dark Dhaja's and light Tiranga's places a dark and a light set of the catalogue's own, Plum and Saffron.
        for (const [id, source] of [
          ['follow', 'light'],
          ['follow', 'dark'],
          ['s76', null],
          ['s75', null],
          ['s58', null],
          ['s37', null],
        ] as const) {
          await look(app, win, id, source);
          if (simple) {
            await chooseMenuItem(app, 'switch-mode');
            await expect(win.getByTestId('simple-mode')).toBeVisible();
            await win
              .getByTestId('playlist-node')
              .filter({ hasText: /^Placeholder target 01/u })
              .click();
            await expect(win.getByTestId('playlist-items').getByTestId('slide-thumb')).toHaveCount(48);
          }
          await selectLiveTool(win, tool.id);
          for (const size of SIZES) {
            await sizeColumns(app, win, size, simple);
            for (const preference of ['normal', 'reduced-off', 'forced'] as const) {
              await win.emulateMedia({
                forcedColors: preference === 'forced' ? 'active' : 'none',
                reducedMotion: preference === 'reduced-off' ? 'reduce' : 'no-preference',
              });
              await win.evaluate(
                (off) => (globalThis as PageGlobals).drashti.appearance.setMotion(off ? 'off' : 'calm'),
                preference === 'reduced-off',
              );
              for (const end of [false, true]) {
                await scrollEnds(win, end);
                const got = await geometry(win, simple);
                const where = `${id}/${source ?? 'named'} ${String(size.width)}x${String(size.height)} ${preference} ${end ? 'end' : 'top'}`;
                measurements.push({ where, ...got });
                expect(got.fixture, `${where}: exactly two fixture lists`).toHaveLength(2);
                expect(
                  got.fixture.every((f) => f.overflow > 0),
                  `${where}: both lists genuinely overflow`,
                ).toBe(true);
                expect(
                  got.fixture.every((f) => f.bar > 0),
                  `${where}: customized scrollbar tracks/thumbs are visible (native product style on Windows): ${JSON.stringify(got.fixture)}`,
                ).toBe(true);
                expect(got.measured, `${where}: both separators`).toBe(2);
                expect(got.faults, `${where}: ${JSON.stringify(got)}`).toEqual([]);
              }
              await scrollbarClicks(
                win,
                `${id}/${source ?? 'named'} ${String(size.width)}x${String(size.height)} ${preference}`,
              );
            }
          }
        }
        await info.attach('splitter-scrollbar-geometry', {
          body: JSON.stringify(measurements, null, 2),
          contentType: 'application/json',
        });
        await win.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
        await win
          .locator('[data-testid=slide-list], [data-testid=playlist-items]')
          .evaluate((el) => (el.scrollTop = 0));
        await laidOut(win);
        const row = win
          .locator('[data-testid=slide-list], [data-testid=playlist-items]')
          .getByTestId('slide-thumb')
          .first();
        const box = await row.boundingBox();
        if (!box) throw new Error('No slide row');
        // Locator click positions start inside the border; a DOMRect starts outside it. Use the actual border edge.
        await win.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
        await expect(row).toHaveAttribute('aria-current', 'true');
      } finally {
        await app.close();
      }
    });
}

test('both column splitters retain edge drag, arrows, Shift, Home/End and Enter/double-click reset with their original minima and maximum LIVE width', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const size of SIZES) {
      await sizeColumns(app, win, size, false);
      // alpha.29, Pro Mode's console arrangement (6883eeb92, 96a5ae10b; ui29 design-zones/BUILD-SPEC.md §2: 224 · 1fr ·
      // 300 at 1024, 258 · 1fr · 340 at 1280, linear between, the 1280 endpoints held above; arrangement-grid.ts
      // DEFINITIONS.console): the splitters lie over the columns with no room of their own, the playlists' default 224
      // at 1024 and 258 from 1280 and at least 224 (the 1024 width), the live column's default 300 at 1024 and 340 from
      // 1280 (arrangement-columns.ts). alpha.28 (Direction A, P1, P3, P3b): 1 px lines between the columns, the
      // playlists 316 and at least 242, the live column 420 from 1400 px wide and 380 below (Layout.tsx).
      const [defaultList, defaultLive] = [
        consoleColumn(size.width, 'list').defaultValue,
        consoleColumn(size.width, 'live').defaultValue,
      ];
      for (const [index, name] of LABELS.entries()) {
        const splitter = win.getByRole('separator', { name, exact: true });
        await least(win);
        const min = Number(await splitter.getAttribute('aria-valuemin'));
        const max = consoleColumn(size.width, index === 0 ? 'list' : 'live', {
          list: consoleColumn(1024, 'list').min,
          live: consoleColumn(1024, 'live').min,
        }).max;
        await expect(splitter).toHaveAttribute('aria-valuemax', String(max));
        const more = index === 0 ? 'ArrowRight' : 'ArrowLeft';
        await splitter.press(more);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 16)));
        await splitter.press(`Shift+${more}`);
        await expect(splitter).toHaveAttribute('aria-valuenow', String(Math.min(max, min + 80)));
        await splitter.press('End');
        await expect(splitter).toHaveAttribute('aria-valuenow', String(max));
        await splitter.press('Enter');
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? defaultList : defaultLive)),
        );
        for (const edge of [0.5, 23.5]) {
          await least(win);
          const box = await splitter.boundingBox();
          if (!box) throw new Error(`No ${name}`);
          await win.mouse.move(box.x + edge, box.y + box.height / 2);
          await win.mouse.down();
          await win.mouse.move(box.x + edge + (index === 0 ? 16 : -16), box.y + box.height / 2, { steps: 4 });
          await win.mouse.up();
          await expect(splitter, `${name}: drag from its ${String(edge)} px edge`).toHaveAttribute(
            'aria-valuenow',
            String(Math.min(max, min + 16)),
          );
        }
        await splitter.press('Home');
        await splitter.dblclick();
        await expect(splitter).toHaveAttribute(
          'aria-valuenow',
          String(Math.min(max, index === 0 ? defaultList : defaultLive)),
        );
      }
      if (size.width >= 1280)
        await expect(win.getByRole('separator', { name: LABELS[1], exact: true })).toHaveAttribute(
          'aria-valuemax',
          String(consoleColumn(size.width, 'live').max),
        );
    }
  } finally {
    await app.close();
  }
});
