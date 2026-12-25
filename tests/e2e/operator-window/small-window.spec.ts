import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectFits } from '../helpers/seeing/fit';
import type { PageGlobals } from '../helpers/helpers';
import { helpOn } from '../helpers/help';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { headingProblems, layoutPicture, liveRowProblems } from '../helpers/seeing/operator-layout';
import { makeTestImage, makeTestTone } from '../helpers/shows/test-media';
import { EXPECTED_LIVE_TOOLS } from '../helpers/seeing/live-tools';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';

/*
 * The operator window as CI's displays leave it, about 1024 × 645 (Session 51). Start here's three steps had been
 * centred in a place that could neither shrink nor scroll, so they ran on under the layer bar and the status bar,
 * and step 3's Show on could not be clicked (show-on.spec:81 failed on every job); and the layer bar scrolled
 * sideways, only Clear all showing its key. Now the middle's empty places are centred while they fit and scroll
 * from their top when they do not (a video input item's view too, Session 51's B1, under the open playlist); every
 * button of the layer bar shows its words and its key, the clears in the order of their keys, from the smallest
 * window Drashti allows (1008 px wide on Windows) to a full HD display's, in every state; and so do Simple Mode's
 * big buttons, each with its keys too. The open playlist's and the slides' "What is this?" shrink and scroll in
 * their places, their buttons in reach. The displays are Drashti's pretend ones.
 */

/** A first start as a person meets it, a display connected: the welcome, then Start here behind it. */
const FIRST_START = {
  DRASHTI_TEST_NO_WIZARD: '0',
  DRASHTI_TEST_SEED_PLACEHOLDERS: '',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_EXTRA_DISPLAYS: '1',
};

/** From the smallest operator window (Windows' 1008 px of content at its least) to a full HD display's. */
const WIDTHS = [1008, 1024, 1280, 1366, 1440, 1600, 1920];

/** The selected body's real layout must satisfy every original LIVE guard as well. */
async function expectSelectedColumnsAndLive(win: Page, columnWidth: number): Promise<void> {
  const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
  await expect(splitter).toHaveAttribute('aria-valuenow', String(columnWidth));
  await expect(win.getByTestId('show-back')).toBeInViewport({ ratio: 1 });
  await expect(win.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
  await expect(win.getByTestId('next-up')).toHaveAccessibleName(/^Next up: .+/u);
  const soft = expect.configure({ soft: true });
  await soft.poll(() => liveRowProblems(win)).toEqual([]);
  await soft.poll(() => headingProblems(win)).toEqual([]);
}

const fixedLiveRects = (win: Page) =>
  win.evaluate(() =>
    ['live-preview', 'show-back', 'show-next', 'next-up', 'sound-levels'].map((id) => {
      const node = document.querySelector(`[data-testid="${id}"]`);
      if (!node) throw new Error(`Missing fixed LIVE part ${id}`);
      const box = node.getBoundingClientRect();
      return [id, box.x, box.y, box.width, box.height];
    }),
  );

/*
 * alpha.30: the owner's Console has three content columns and a side tool rail. Its authoritative widths/minima come
 * from arrangementGrid and arrangementColumns; the rail participates in the viewport sum. Splitters still lie over
 * the columns: LIVE's25px target is24px over the preceding column, while the playlists'24px target is8px before and
 *16px after its line (the16Dec owner ruling). Simple Mode retains its own unchanged Layout dimensions and dividers.
 */
for (const mode of ['pro', 'simple'] as const) {
  for (const size of [
    { width: 1024, height: 645, resetWidth: 380, liveMax: 380 },
    { width: 1280, height: 720, resetWidth: 380, liveMax: 620 },
    // P3b: the live column's default is 420 from 1400 px wide (Layout.tsx).
    { width: 1440, height: 820, resetWidth: 420, liveMax: 620 },
  ]) {
    for (const tool of mode === 'pro' ? EXPECTED_LIVE_TOOLS : [EXPECTED_LIVE_TOOLS[0]])
      test(`${mode}: LIVE controls, keys and panel headings fit at ${String(size.width)} × ${String(size.height)}, ${tool.name} selected`, async () => {
        const { app } = await launchApp();
        const win = await operatorPage(app);
        await operatorReady(win);
        await helpOn(win);
        await sizeOperatorWindow(app, win, { width: size.width, height: size.height });
        if (mode === 'simple') {
          await chooseMenuItem(app, 'switch-mode');
          await expect(win.getByTestId('simple-mode')).toBeVisible();
        }
        await win.evaluate(() => document.fonts.ready.then(() => undefined));
        // Soft assertions retain every distinct fault and the open sections' picture on the old layout.
        const soft = expect.configure({ soft: true });
        const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
        const pro = mode === 'pro';
        // Owner-approved Console includes the side rail. Read its normative
        // geometry, not alpha.29's removed three-column numbers; Simple is unchanged.
        const grid = arrangementGrid('console', size.width),
          columns = arrangementColumns(grid, size.width),
          bounds = columns.dividers.find((divider) => divider.column === 'live');
        if (!bounds) throw new Error('Missing Console live bounds');
        const railWidth = grid.railIndex === null ? 0 : grid.columns[grid.railIndex];
        if (typeof railWidth !== 'number') throw new Error('Console rail needs a fixed width');
        const live = pro ? { resetWidth: bounds.defaultValue, liveMax: bounds.max } : size;
        const narrow = arrangementGrid('console', 1024);
        await expect(splitter).toHaveAttribute('aria-valuemax', String(live.liveMax));
        for (const [key, columnWidth] of [
          ['Enter', live.resetWidth],
          ['Home', pro ? bounds.min : 300],
        ] as const) {
          // Check a fresh layout and the narrowest remembered column, at each window size and in both modes.
          await splitter.press(key);
          await expect(splitter).toHaveAttribute('aria-valuenow', String(columnWidth));
          // Fixed size fixtures also check real rectangles; ARIA alone cannot certify the available layout room.
          await expect
            .poll(() =>
              win.evaluate(
                ({ pro, minimums, railWidth }) => {
                  const columns = ['column-left', 'column-middle', 'column-right'].map((id) => {
                    const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
                    if (!el) throw new Error(`Missing ${id}`);
                    return el;
                  });
                  const boxes = columns.map((el) => el.getBoundingClientRect());
                  const splitters = [
                    ...document.querySelectorAll<HTMLElement>(
                      '[role="separator"][aria-orientation="vertical"]',
                    ),
                  ];
                  return {
                    rightWidth: boxes[2]?.width,
                    columnMinima: [...boxes.map((box, i) => box.width >= (minimums[i] ?? Infinity) - 0.5)],
                    targets: splitters.map((el) => {
                      const box = el.getBoundingClientRect();
                      // Pro Mode: the two columns it divides (the playlists | the middle, the middle | LIVE), not its
                      // own neighbours in the page, since it lies over them (above).
                      const at = el.getAttribute('aria-label') === 'Resize the playlists' ? 0 : 1;
                      const before =
                        (pro ? boxes[at] : el.previousElementSibling?.getBoundingClientRect()) ?? null;
                      const after =
                        (pro ? boxes[at + 1] : el.nextElementSibling?.getBoundingClientRect()) ?? null;
                      return [
                        box.width,
                        before ? before.right - box.left : null,
                        after && before ? after.left - before.right : null,
                      ];
                    }),
                    fillsViewport:
                      // Two column dividers of 1 px each (alpha.28 UI, Direction A: ui/panels/Splitter.tsx COLUMN_SPLITTER_SPACE).
                      // Pro Mode: the rail, with both dividers lying over content columns.
                      Math.abs(
                        boxes.reduce((sum, box) => sum + box.width, (pro ? railWidth : 2) - innerWidth),
                      ) <= 1,
                    noSidewaysScroll: columns.every((el) => el.scrollWidth <= el.clientWidth + 1),
                  };
                },
                {
                  pro,
                  minimums: pro ? [narrow.listColumn, grid.flexMinimum, bounds.min] : [242, 400, 300],
                  railWidth,
                },
              ),
            )
            .toEqual({
              rightWidth: columnWidth,
              columnMinima: [true, true, true],
              // Each divider: a 25 px grab area, 24 px over the column before it, 1 px of its own (ui/panels/splitter-targets.css).
              // Pro Mode: the same 25 and 24, its 1 px line over the next column, which touches the one before (above);
              // but the playlists' divider is 24 px across its line, 8 px over the playlists, whose body ends 8 px
              // short of it, and 16 px on (the lead's ruling of 16 Dec, option 2: arrangement-grid.css, a29-left-even).
              targets: [pro ? [24, 8, 0] : [25, 24, 1], [25, 24, pro ? 0 : 1]],
              fillsViewport: true,
              noSidewaysScroll: true,
            });
          // The column from its top (since alpha.21 what scrolls is inside it: LiveColumn).
          await liveColumnToTop(win.getByRole('complementary', { name: 'Live', exact: true }));
          await expect(win.getByTestId('show-back')).toBeInViewport({ ratio: 1 });
          await expect(win.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
          await expect(win.getByTestId('next-up')).toHaveAccessibleName(/^Next up: .+/u);
          const picture = `${mode}-${String(size.width)}-${String(columnWidth)}-${tool.id}`;
          await layoutPicture(win, `${picture}-live`);
          await soft.poll(() => liveRowProblems(win)).toEqual([]);
          const beforeSelection = await fixedLiveRects(win);
          await openSection(win, tool.id);
          await expectSelectedColumnsAndLive(win, columnWidth);
          soft(
            await fixedLiveRects(win),
            `${picture}: selecting a real body leaves every fixed LIVE rectangle unchanged`,
          ).toEqual(beforeSelection);
          if (mode === 'pro') {
            // Every original pre-selection check remains above; the actual selected body was checked again.
            await layoutPicture(win, `${picture}-tools`);
            if (tool.id === 'lower-thirds') {
              const lowerThirds = win.getByTestId('lower-thirds-panel');
              await lowerThirds.scrollIntoViewIfNeeded();
              const note = win.getByText(
                'A lower third shows a name, a title or a place across the bottom of the picture.',
                { exact: true },
              );
              // The panel's own heading by its exact name: the empty state's title is a heading too ("No lower
              // thirds yet", ui/panels/States.tsx EmptyState), which a name matched as a part would also find.
              const heading = await lowerThirds
                .getByRole('heading', { name: 'Lower Thirds', exact: true })
                .boundingBox();
              const explanation = await note.boundingBox();
              expect.soft(heading).not.toBeNull();
              expect.soft(explanation).not.toBeNull();
              if (heading && explanation)
                expect.soft(explanation.y).toBeGreaterThanOrEqual(heading.y + heading.height);
              await expect.soft(lowerThirds).toContainText(await note.innerText());
            }
          }
          await soft.poll(() => headingProblems(win)).toEqual([]);
          if (mode === 'pro') {
            const trigger = win.getByTestId(`tool-rail-${tool.id}`);
            // Owner-approved rail keeps the tile visible instead of folding it
            // into More. The original selected-body close behaviour is unchanged.
            await expect(trigger).toBeVisible();
            await trigger.click();
            await expect(trigger).toHaveAttribute('aria-expanded', 'false');
            await expect(win.locator('[data-tool-slot]:not([hidden])')).toHaveCount(0);
          }
        }
        await app.close();
      });
  }
}

/*
 * alpha.29: Pro Mode has no live column (d10581c36 "Mount native arrangement composition in operator App"; the lead's
 * LIVE monitor ruling). LIVE stands in its own grid slot and the open tool lies in the slot under it, which scrolls in
 * its own room (`tool-drawer-scroll`; ArrangementLive.tsx: "the grid keeps the tool and fixed Sound desk in their own
 * slots"; design-zones/BUILD-SPEC.md §2, `right`); its trigger is the top bar's chip (2d2aa5976, eb8aa9072). So Audio
 * stays inside that slot, where alpha.28's stayed inside the live column.
 */
test('Pro Mode at 1024 × 645: Audio stays inside the open tool’s slot under LIVE when it scrolls', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.evaluate(async () => {
    for (let i = 1; i <= 12; i++) {
      const list = await (globalThis as PageGlobals).drashti.music.create(`Placeholder audio ${String(i)}`);
      if (!list.ok) throw new Error('Could not create the audio playlist');
    }
  });

  // The open tool's slot, under LIVE's (alpha.29, above).
  const live = win.getByTestId('arrangement-grid').locator('[data-arrangement-slot="tool"]');
  // A genuinely overflowing Audio body stays selected while its own drawer scrolls.
  await openSection(win, 'audio');
  const announcement = live.getByTestId('audio-group').getByTestId('chosen-said');
  await expect(announcement).toHaveCount(1);
  const scrolling = live.getByTestId('tool-drawer-scroll');
  expect(await scrolling.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  // Scrolled as the operator scrolls it, by the wheel over it (bh-opui, GA29f's Mac 4/5): until the operator's first act
  // (a wheel, a press, a key) the opened tool is brought back into view, its room to its top (ToolDock.tsx's reveal),
  // at each size change as it settles. A scroll set by script is no act: on CI's virtual Mac Audio's list settled after
  // it, and its scroll was back at 0 by the check below. Over a part of it with no scroller of its own: Audio's playlists
  // list scrolls inside it (12 here), and a wheel over that list turns the list, not the drawer.
  const over = await scrolling.evaluate((el) => {
    const box = el.getBoundingClientRect();
    for (let y = box.top + 2; y < box.bottom - 2; y += 4) {
      let at = document.elementFromPoint(box.left + box.width / 2, y);
      while (at && at !== el) {
        const scrolls =
          /auto|scroll/u.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight;
        if (scrolls) break;
        at = at.parentElement;
      }
      if (at === el) return { x: box.width / 2, y: y - box.top };
    }
    return null;
  });
  expect(over, 'a part of the drawer with no scroller of its own').not.toBeNull();
  await scrolling.hover({ position: over ?? undefined });
  await win.mouse.wheel(0, 4000);
  await expect.poll(() => scrolling.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(win.getByTestId('tool-rail-audio')).toHaveAttribute('aria-expanded', 'true');
  await expect(live.locator('[data-tool-slot]:not([hidden])')).toHaveCount(1);

  // A screen-reader announcement below the visible part of the column used to escape its scroll area.
  const staysInColumn = await announcement.evaluate(
    (el) =>
      el instanceof HTMLElement &&
      el.closest('[data-arrangement-slot="tool"]')?.contains(el.offsetParent) === true,
  );
  expect(staysInColumn).toBe(true);
  // What scrolls has scrolled: the open tool's room under LIVE (alpha.29, above; the part under a still LIVE block in
  // alpha.21's LiveColumn).
  expect(await scrolling.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await win.evaluate(() => document.scrollingElement?.scrollHeight)).toBe(CI_WINDOW.height);
  // The window's last row whole in sight: the show controls' strip since alpha.28.1 (the status bar until then).
  await expect(win.getByRole('region', { name: 'Show controls' })).toBeInViewport({ ratio: 1 });
  await app.close();
});

/**
 * A bar along the bottom as it is laid out now: what does not fit (it scrolls sideways, a button sticks out of it
 * or lies over another, a button's words or key cut off), and its buttons left to right (the higher first where
 * two start at the same place), each as its name and the keys it shows ("Clear slide F2").
 */
const barNow = (win: Page, testId: string) =>
  win.evaluate((id) => {
    const problems: string[] = [];
    const bar = document.querySelector(`[data-testid="${id}"]`);
    if (!(bar instanceof HTMLElement)) return { problems: [`there is no ${id}`], buttons: [] };
    if (bar.scrollWidth > bar.clientWidth)
      problems.push(`it scrolls sideways (${String(bar.scrollWidth)} > ${String(bar.clientWidth)} px)`);
    const edge = bar.getBoundingClientRect();
    const words = (el: Element): string => {
      const label = el.getAttribute('aria-label');
      if (label !== null) return label;
      let text = '';
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        if (!n.parentElement?.closest('kbd, [data-keys]')) text += n.textContent ?? '';
      return text.trim();
    };
    const boxes = [...bar.querySelectorAll('button')]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter((b) => b.r.width > 0)
      .sort((a, b) => Math.round(a.r.left) - Math.round(b.r.left) || a.r.top - b.r.top);
    for (const { el, r } of boxes) {
      if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5 || r.right > window.innerWidth + 0.5)
        problems.push(`${words(el)} sticks out of the bar`);
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        problems.push(`${words(el)}: its words do not fit`);
      for (const k of el.querySelectorAll('kbd')) {
        const kr = k.getBoundingClientRect();
        if (
          kr.width === 0 ||
          kr.left < r.left - 0.5 ||
          kr.right > r.right + 0.5 ||
          kr.top < r.top - 0.5 ||
          kr.bottom > r.bottom + 0.5
        )
          problems.push(`${words(el)}: its key ${k.textContent} is not shown whole`);
      }
    }
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        const across = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const down = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (across > 1 && down > 1) problems.push(`${words(a.el)} overlaps ${words(b.el)}`);
      }
    });
    const buttons = boxes.map(({ el }) =>
      [words(el), ...[...el.querySelectorAll('kbd')].map((k) => k.textContent.trim())].join(' '),
    );
    return { problems, buttons };
  }, testId);

/** The bar at each of WIDTHS (the height as CI's): nothing of it cut off, and these buttons in this order. */
async function expectBarAtEveryWidth(win: Page, testId: string, buttons: string[], state: string) {
  for (const width of WIDTHS) {
    await win.setViewportSize({ width, height: CI_WINDOW.height });
    await expect
      .poll(() => barNow(win, testId), { message: `${testId}, ${state}, at ${String(width)} px wide` })
      .toEqual({ problems: [], buttons });
  }
  await win.setViewportSize(CI_WINDOW);
}

/** Each of these buttons can be clicked as they are (nothing over them; scrolled to where needed), unpressed. */
async function expectClickable(buttons: Locator, what: string) {
  const count = await buttons.count();
  expect(count, what).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) await buttons.nth(i).click({ trial: true, timeout: 10_000 });
}

/**
 * A place in the middle as laid out now (Start here; a video input item's view, Session 51), by its test id: any of
 * it outside the middle or under the bars, a button sticking out of the middle, and whether it is centred while it
 * fits, or shown from its top, scrolling, when it does not.
 */
const placeNow = (win: Page, testId: string) =>
  win.evaluate((id) => {
    const out: string[] = [];
    const place = document.querySelector(`[data-testid="${id}"]`);
    const middle = document.querySelector('[data-testid="column-middle"]');
    const bar = document.querySelector('[data-testid="layer-bar"]');
    const content = place?.firstElementChild;
    if (!(place instanceof HTMLElement) || !middle || !bar || !content)
      return [`${id}, the middle or the layer bar is missing`];
    place.scrollTop = 0;
    const p = place.getBoundingClientRect();
    const m = middle.getBoundingClientRect();
    const floor = Math.min(m.bottom, bar.getBoundingClientRect().top);
    const at = (n: number) => String(Math.round(n));
    if (p.top < m.top - 0.5 || p.bottom > floor + 0.5)
      out.push(
        `it runs from ${at(p.top)} to ${at(p.bottom)} px, the middle from ${at(m.top)} to ${at(floor)}`,
      );
    for (const b of place.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      if (r.left < m.left - 0.5 || r.right > m.right + 0.5)
        out.push(`“${b.textContent.trim()}” sticks out of the middle`);
    }
    const c = content.getBoundingClientRect();
    const scrolls = place.scrollHeight > place.clientHeight + 1;
    if (!scrolls && Math.abs(c.top - p.top - (p.bottom - c.bottom)) > 1.5)
      out.push('it fits, but is not centred');
    if (scrolls && c.top < p.top - 0.5) out.push('it does not fit, and its top is cut off');
    return out;
  }, testId);

/** The open playlist's first row as laid out now (Session 55): inside the middle, above the layer bar. */
const rowPlaced = (win: Page) =>
  win.evaluate(() => {
    const out: string[] = [];
    const row = document.querySelector('[data-testid="open-playlist"] [data-testid="playlist-item"]');
    const middle = document.querySelector('[data-testid="column-middle"]');
    const bar = document.querySelector('[data-testid="layer-bar"]');
    if (!row || !middle || !bar) return ['the row, the middle or the layer bar is missing'];
    const r = row.getBoundingClientRect();
    const m = middle.getBoundingClientRect();
    const floor = Math.min(m.bottom, bar.getBoundingClientRect().top);
    if (r.top < m.top - 0.5 || r.bottom > floor + 0.5)
      out.push('it runs out of the middle, or under the bars');
    if (r.left < m.left - 0.5 || r.right > m.right + 0.5) out.push('it sticks out of the middle');
    return out;
  });

/** Simple Mode's clears beside its Clear all (Session 56), in the order of their keys. */
const SIMPLE_CLEARS = [
  ['slide', 'F2'],
  ['background', 'F3'],
  ['audio', 'F5'],
] as const;

/**
 * The layer bar's clears, in the order of their keys (Session 55: F4 and F8 went with Props and Masks; F7 with the
 * ticker after alpha.25).
 */
const CLEARS = [
  ['slide', 'F2'],
  ['background', 'F3'],
  ['audio', 'F5'],
  ['messages', 'F6'],
] as const;

/**
 * The layer bar's buttons left to right (single-letter keys on): the clears in the order of their keys, each lit one
 * with its key, each with nothing up dimmed, its icon and its word (alpha.27; its icon alone before; its key in its
 * tooltip).
 */
const proBar = (first: string, lit: string[], wallpaper: string, blackout: string): string[] => [
  first,
  ...CLEARS.map(([layer, key]) => {
    if (lit.includes(layer)) return `Clear ${layer} (on screen) ${key}`;
    return `Clear ${layer}`;
  }),
  // Pro Mode's since alpha.27 (the owner's review of 8 Dec, item 12); Picture in Picture left the bar in alpha.28
  // (P7: the top bar's alone, opening its own window).
  'Lower Thirds',
  // The bar's end cell since alpha.29 (c9ec06fb0 "Keep Help beside Black-out in the bottom end cell", its
  // arrangement-bottom.test.tsx case { simple: false, arranged: false }, the practice show's bar, which is not the
  // arrangement's (App.tsx `arranged={!practising}`): the Wallpaper, then ? and Help, then Black-out;
  // design-zones/PARITY-PHOTOS.md item 6, "Bottom strip, far end, before Black-out, in one cell with it").
  wallpaper,
  'What is this? Show controls',
  // Help's switch, just after the strip's ?, since alpha.28.1 (the status bar's until then: the owner's "also remove
  // this line from bottom"): its ? and its word.
  '?Help',
  blackout,
];

test('Start here at 1024 × 645 and 1024 × 768 in an empty library: centred or scrolling from its top, never under the bars, every step’s button clickable', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp(FIRST_START);
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  await win.getByTestId('welcome-skip').click();
  await helpOn(win);
  const startHere = win.getByTestId('start-here');
  await expect(startHere.getByTestId('start-step')).toHaveCount(3);
  // Step 3 says the screens set themselves (Session 55), with Set Up Screens… (the case CI could not click).
  await expect(startHere.getByTestId('start-step').nth(2)).toContainText('The screens set themselves');
  await expect(startHere.getByTestId('start-step').nth(2).getByRole('button')).toHaveText([
    'Set Up Screens…',
  ]);
  for (const size of [CI_WINDOW, { width: 1024, height: 768 }]) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, win, size);
    // Since the alpha.28 UI pass (P8) the steps stand in Today, the place that scrolls in the middle.
    await expect.poll(() => placeNow(win, 'today'), { message: `Start here at ${where}` }).toEqual([]);
    await expectClickable(startHere.getByRole('button'), `Start here’s buttons at ${where}`);
    await expect
      .poll(async () => (await barNow(win, 'layer-bar')).problems, { message: `the layer bar at ${where}` })
      .toEqual([]);
  }
  await app.close();
});

test('a video input item’s row at 1024 × 645 and 1024 × 768, on this computer and not: never under the bars, clickable, and saying why when it is not here', async () => {
  test.setTimeout(90_000);
  // Chromium's fake camera (a moving test pattern) stands in for the input: never a real camera's picture.
  const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // A playlist of one video input item (Session 51): its row in the playlist, which has the whole middle (Session 55).
  const inputId = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const added = await d.videoInputs.add({ name: 'Placeholder input', device: 'fake_device_0', fit: 'fit' });
    if (!added.ok) throw new Error(added.message);
    const made = await d.playlists.create('Placeholder Sunday', null, false);
    if (!made.ok) throw new Error(made.message);
    const items = await d.playlists.addItems(made.ids[0] ?? '', null, [
      { kind: 'input', name: 'Placeholder input' },
    ]);
    if (!items.ok) throw new Error(items.message);
    return added.view.inputs[0]?.id ?? '';
  });
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Sunday' }).click();
  const row = win.getByTestId('open-playlist').getByTestId('playlist-item');
  await expect(row).toHaveCount(1);
  const sizes = [CI_WINDOW, { width: 1024, height: 768 }];
  for (const size of sizes) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, win, size);
    await expect.poll(() => rowPlaced(win), { message: `the input item’s row at ${where}` }).toEqual([]);
    await expectClickable(row, `the input item’s row at ${where}`);
  }
  // Not on this computer (removed from Media): its row says so, in the same place.
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.videoInputs.remove(id), inputId);
  await expect(row.getByTestId('item-input-missing')).toHaveText('Not on this computer');
  for (const size of sizes) {
    const where = `${String(size.width)} × ${String(size.height)}`;
    await sizeOperatorWindow(app, win, size);
    await expect
      .poll(() => rowPlaced(win), { message: `the missing input item’s row at ${where}` })
      .toEqual([]);
    await expectClickable(row, `the missing input item’s row at ${where}`);
  }
  await app.close();
});

test('the open playlist’s and the slides’ “What is this?” at 1024 × 645 and 1024 × 768: each shrinks and scrolls in its place, its buttons clickable', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // A playlist of one placeholder presentation, open in the middle, its slides as rows under its name (Session 55);
  // the slides' own card is the library's chosen presentation's, with no playlist open.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [first] = await d.library.listPresentations();
    if (!first) throw new Error('no placeholder presentation');
    const made = await d.playlists.create('Placeholder Sunday', null, false);
    if (!made.ok) throw new Error(made.message);
    const added = await d.playlists.addItems(made.ids[0] ?? '', null, [
      { kind: 'presentation', presentationId: first.id },
    ]);
    if (!added.ok) throw new Error(added.message);
  });
  const card = win.getByTestId('what-is-this');
  for (const topic of ['playlist', 'slides']) {
    if (topic === 'playlist')
      await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder Sunday' }).click();
    else await win.getByTestId('open-playlist').getByTestId('playlist-close').click();
    await expect(win.getByTestId(topic === 'playlist' ? 'open-playlist' : 'slide-grid')).toBeVisible();
    for (const size of [CI_WINDOW, { width: 1024, height: 768 }]) {
      const where = `${String(size.width)} × ${String(size.height)}`;
      await sizeOperatorWindow(app, win, size);
      // In a 1024 × 645 window the open playlist's once ran under the slides' strip, and the slides' under the layer
      // bar.
      await win.getByTestId(`what-is-this-${topic}`).click();
      await expect(card).toBeVisible();
      await expectClickable(card.getByRole('button'), `the ${topic}’s What is this? at ${where}`);
      await card.getByRole('button', { name: 'Got it' }).click();
      await expect(card).toHaveCount(0);
    }
  }
  await app.close();
});

test('the welcome and the practice show at 1024 × 645, every button clickable; the layer bar from 1008 px wide in every state, each button’s words and key, the clears in the order of their keys', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp(FIRST_START);
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const welcome = win.getByTestId('welcome');
  await expectFits(welcome, 'the welcome at 1024 × 645');
  await expectClickable(welcome.getByRole('button'), 'the welcome’s buttons');

  await welcome.getByTestId('welcome-practice').click();
  await expect(win.getByTestId('practice-banner')).toBeVisible();
  await expectClickable(win.getByTestId('practice-leave'), 'Leave the practice show');
  await expectClickable(win.getByTestId('practice-thumb'), 'the practice slides');
  await expectClickable(win.getByTestId('show-next'), 'Next');
  // The keys to try, the last of them too, in their column (it scrolls in a window too short for them).
  const lastKey = win.getByTestId('practice-keys').getByRole('listitem').last();
  await lastKey.scrollIntoViewIfNeeded();
  await expect(lastKey).toBeInViewport();

  // The practice show works the layer bar as a show does: nothing up; then a slide and Black-out on, then the
  // Wallpaper (the Logo until Session 55) in Black-out's place, one cover at a time as in a show (Session 57); then
  // Clear all, Put it back offered with the Wallpaper on, then with Black-out back in its place.
  await expectBarAtEveryWidth(
    win,
    'layer-bar',
    proBar('Clear all F1', [], 'Wallpaper F12', 'Black-out B'),
    'as it opens',
  );
  await win.keyboard.press('ArrowRight');
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveText(/Black-out is on/u);
  await expectBarAtEveryWidth(
    win,
    'layer-bar',
    proBar('Clear all F1', ['slide'], 'Wallpaper F12', 'Black-out is on B'),
    'a slide up, Black-out on',
  );
  await win.keyboard.press('F12');
  await expect(win.getByTestId('wallpaper-button')).toHaveText(/Wallpaper is on/u);
  await expect(win.getByTestId('blackout-button')).not.toHaveText(/Black-out is on/u);
  await expectBarAtEveryWidth(
    win,
    'layer-bar',
    proBar('Clear all F1', ['slide'], 'Wallpaper is on F12', 'Black-out B'),
    'a slide up, the Wallpaper on in Black-out’s place',
  );
  await win.keyboard.press('F1');
  await expect(win.getByTestId('put-back')).toBeVisible();
  await expectBarAtEveryWidth(
    win,
    'layer-bar',
    proBar('Put it back', [], 'Wallpaper is on F12', 'Black-out B'),
    'Put it back offered, the Wallpaper on',
  );
  await win.keyboard.press('b');
  await expect(win.getByTestId('blackout-button')).toHaveText(/Black-out is on/u);
  await expect(win.getByTestId('wallpaper-button')).not.toHaveText(/Wallpaper is on/u);
  await expectBarAtEveryWidth(
    win,
    'layer-bar',
    proBar('Put it back', [], 'Wallpaper F12', 'Black-out is on B'),
    'Put it back offered, Black-out on in the Wallpaper’s place',
  );
  await app.close();
});

test('Simple Mode’s bar fits from 1008 px wide, its Slide, Background and Audio too, with Black-out on, then the Wallpaper in its place, and Put it back offered with each; its Next and Back in sight', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // A picture and a sound for its Background and Audio to light up, imported in Pro Mode.
  const dir = mkdtempSync(join(tmpdir(), 'drashti-small-window-'));
  const [pictureId = '', soundId = ''] = await importAndGetIds(win, [
    await makeTestImage(win, join(dir, 'Placeholder backdrop.png'), { color: '#1d4e89' }),
    makeTestTone(join(dir, 'Placeholder bell.wav'), { seconds: 30 }),
  ]);
  expect([pictureId, soundId].every((id) => id !== '')).toBe(true);
  // A slide up for Clear all to take down, put up in Pro Mode (Simple Mode chooses none).
  const problem = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [first] = await d.library.listPresentations();
    if (!first) return 'no placeholder presentation';
    await d.engine.dispatch({ type: 'goLive', presentationId: first.id, slideIndex: 0 });
    return '';
  });
  expect(problem).toBe('');
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  // Pro Mode's bar since Session 55 (Part 18), with Clear all, Slide, Background and Audio beside it (Session 56), the
  // Wallpaper and Black-out, each with its key (a clear with nothing up dimmed, its icon and its word: alpha.27); Put
  // it back in Clear all's place after it. Next and Back are under LIVE, as in Pro Mode.
  const simpleBar = (clear: string, lit: readonly string[], wallpaper: string, blackout: string) => [
    clear,
    ...SIMPLE_CLEARS.map(([layer, key]) => {
      if (lit.includes(layer)) return `Clear ${layer} (on screen) ${key}`;
      return `Clear ${layer}`;
    }),
    // Help's switch in the bar since alpha.28.1, as in Pro Mode's (the status bar's until then); since alpha.29 in the
    // end cell after the Wallpaper, beside Black-out (c9ec06fb0, its arrangement-bottom.test.tsx case { simple: true };
    // design-zones/PARITY-PHOTOS.md item 6).
    wallpaper,
    '?Help',
    blackout,
  ];
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Clear all F1', ['slide'], 'Wallpaper F12', 'Black-out B'),
    'as it opens',
  );
  // Its three clears lit at once (the picture behind the slide, the sound going round): each with its words and key,
  // whole at every width; then those two taken off again by their own buttons.
  for (const command of [
    {
      type: 'setBackground',
      background: { kind: 'media', mediaId: pictureId, media: 'image', fit: 'fit', loop: false },
    },
    {
      type: 'playAudio',
      audio: { id: soundId, title: 'Placeholder bell', mediaId: soundId, volume: 1, loop: true },
    },
  ])
    await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Clear all F1', ['slide', 'background', 'audio'], 'Wallpaper F12', 'Black-out B'),
    'a slide, a picture behind it and a sound up',
  );
  for (const layer of ['background', 'audio']) {
    await win.getByTestId(`simple-clear-${layer}`).click();
    await expect(win.getByTestId(`simple-clear-${layer}`), layer).toHaveAttribute('data-dimmed', 'true');
  }
  await win.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  // One cover at a time (Session 57: the Wallpaper and Black-out take each other off), so the bar is checked with
  // each of them on: Black-out, then the Wallpaper in its place; then Put it back offered with each.
  await win.keyboard.press('b');
  await expect(win.getByTestId('simple-blackout')).toHaveText(/Black-out is on/u);
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Clear all F1', ['slide'], 'Wallpaper F12', 'Black-out is on B'),
    'Black-out on',
  );
  await win.keyboard.press('F12');
  await expect(win.getByTestId('simple-wallpaper')).toHaveText(/Wallpaper is on/u);
  await expect(win.getByTestId('simple-blackout')).not.toHaveText(/Black-out is on/u);
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Clear all F1', ['slide'], 'Wallpaper is on F12', 'Black-out B'),
    'the Wallpaper on in Black-out’s place',
  );
  await win.keyboard.press('F1');
  await expect(win.getByTestId('simple-put-back')).toBeVisible();
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Put it back', [], 'Wallpaper is on F12', 'Black-out B'),
    'Put it back offered, the Wallpaper on',
  );
  await win.keyboard.press('b');
  await expect(win.getByTestId('simple-blackout')).toHaveText(/Black-out is on/u);
  await expect(win.getByTestId('simple-wallpaper')).not.toHaveText(/Wallpaper is on/u);
  await expectBarAtEveryWidth(
    win,
    'simple-buttons',
    simpleBar('Put it back', [], 'Wallpaper F12', 'Black-out is on B'),
    'Put it back offered, Black-out on in the Wallpaper’s place',
  );
  // Next and Back whole and in sight, at the narrowest as at CI's.
  for (const width of [1008, CI_WINDOW.width]) {
    await win.setViewportSize({ width, height: CI_WINDOW.height });
    for (const id of ['show-back', 'show-next'])
      await expect(win.getByTestId(id), `${id} at ${String(width)} px`).toBeInViewport({ ratio: 1 });
  }
  await app.close();
});
