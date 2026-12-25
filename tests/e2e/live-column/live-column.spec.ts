import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from '../helpers/seeing/live-tools';

/*
 * The live column (alpha.21, the owner's "this stays still everything else is scrollable in this window", 22 Nov
 * 2026): the LIVE block (the picture, Back and Next, what plays, the levels) stands still while what is under it
 * scrolls; a window too short to leave that any room scrolls the whole column, as before. Placeholder words only.
 */

/** The owner's own window (22 Nov 2026, alpha.20.1 on his Mac), in CSS pixels. */
const OWNERS_WINDOW = { width: 1410, height: 900 } as const;

/** Twelve real Audio playlists overflow their own list; Audio is kept selected while it is measured. */
async function fillUnderLive(win: Page): Promise<void> {
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (let i = 1; i <= 12; i++) {
      const made = await d.music.create(`Placeholder audio ${String(i)}`);
      if (!made.ok) throw new Error('Could not make an audio playlist');
    }
  });
  await openSection(win, 'audio');
  expect(
    await win.getByTestId('music-playlists').evaluate((el) => el.scrollHeight - el.clientHeight),
    'Audio has genuine list overflow',
  ).toBeGreaterThan(0);
}

/** Every part of the column that scrolls, scrolled to its end; how far the furthest went. */
const scrollToEnd = (live: Locator) =>
  live.evaluate((column) => {
    let most = 0;
    for (const el of [column, ...column.querySelectorAll('*')]) {
      if (!(el instanceof HTMLElement) || el.scrollHeight <= el.clientHeight + 1) continue;
      if (!['auto', 'scroll'].includes(getComputedStyle(el).overflowY)) continue;
      el.scrollTop = el.scrollHeight;
      most = Math.max(most, el.scrollTop);
    }
    return most;
  });

const OWNER_TOOL_VIEWS = [
  ...EXPECTED_LIVE_TOOLS.map((tool) => ({ mode: 'pro' as const, tool })),
  { mode: 'simple' as const, tool: EXPECTED_LIVE_TOOLS[0] },
];

/*
 * Pro Mode's LIVE stands (alpha.29; lead-approved, 16 Dec, under the owner's delegation: the "LIVE stands" equal for
 * Pro proposed in SC-SPECS2-REPORT.md's needs-owner rows for :56 and :115 and SC-SPECS2B-REPORT.md's for pip-panel).
 * Pro mounts no LiveColumn (d10581c36 "Mount native arrangement composition in operator App"; Simple Mode's
 * SimpleApp.tsx alone keeps it), so it has no `data-still`, `live-still` or `live-rest`. The Console arrangement keeps
 * LIVE, the open tool and the Sound desk in their own grid slots down the right column (2d2aa5976 "Build live monitor
 * and canonical arranged tool host"; ArrangementLive.tsx "the grid keeps the tool and fixed Sound desk in their own
 * slots"; BUILD-SPEC.md:189 "right: LIVE, open tool, Sound desk"): the live slot clipped (arrangement-grid.css
 * `.arrangement-slot { overflow: hidden }`), the open tool scrolling in its own `tool-drawer-scroll` in the tool slot,
 * and the desk "fixed at the foot of the LIVE column … It never scrolls and never moves", "the Sound desk stays still"
 * as a tool opens (BUILD-SPEC.md:359-372). So in Pro: the LIVE block is `arrangement-live` in the live slot; what is
 * under it that scrolls is the tool slot; LIVE stands (for `data-still="true"`) when the live slot is whole and
 * unscrolled and its picture whole in sight; LiveColumn's `live-rest` (the room under LIVE) is the tool slot's
 * clientHeight; and the boxes of the LIVE block, its picture, Back and Next, the levels and the desk stay equal.
 */
const LIVE_SLOT = '[data-arrangement-slot="live"]';
const TOOL_SLOT = '[data-arrangement-slot="tool"]';
const DESK_SLOT = '[data-arrangement-slot="desk"]';

/** Pro's LIVE block, its picture, Back and Next (in the live slot), the levels and the desk itself: each one's box. */
const proFixed = (win: Page) =>
  win.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const node = document.querySelector(selector);
        if (!node) throw new Error(`Missing ${selector}`);
        const box = node.getBoundingClientRect();
        return [selector, box.x, box.y, box.width, box.height];
      }),
    [
      `${LIVE_SLOT} [data-testid="arrangement-live"]`,
      `${LIVE_SLOT} [data-testid="live-preview"]`,
      `${LIVE_SLOT} [data-testid="show-back"]`,
      `${LIVE_SLOT} [data-testid="show-next"]`,
      `${DESK_SLOT} [data-testid="sound-levels"]`,
      DESK_SLOT,
    ],
  );

/**
 * Pro's LIVE stands (LiveColumn's `data-still="true"`): the live slot whole and unscrolled (scrollHeight ≤
 * clientHeight; its scrollTop and the LIVE block's 0), its picture whole in sight.
 */
async function expectProLiveStands(win: Page, why: string): Promise<void> {
  const slot = win.locator(LIVE_SLOT);
  expect(
    await slot.evaluate((el) => ({
      whole: el.scrollHeight <= el.clientHeight,
      slotTop: el.scrollTop,
      liveTop: el.querySelector('[data-testid="arrangement-live"]')?.scrollTop ?? null,
    })),
    why,
  ).toEqual({ whole: true, slotTop: 0, liveTop: 0 });
  await expect(slot.getByTestId('live-preview'), why).toBeInViewport({ ratio: 1 });
}

/**
 * The owner's 1410 × 900 in Pro Mode, as the Simple view below measures LiveColumn, each check on its Pro equal (see
 * above). At 1410 px all ten tools are the top bar's chips (QR, MIDI and OSC fold into More only below 1280 px,
 * 0f80bde1a; selectLiveTool reaches a folded one through More).
 */
async function ownersViewInPro(win: Page, tool: (typeof EXPECTED_LIVE_TOOLS)[number]): Promise<void> {
  const column = win.getByTestId('column-right');
  const live = win.locator(LIVE_SLOT).getByTestId('arrangement-live');
  const toolSlot = win.locator(TOOL_SLOT);
  await fillUnderLive(win);
  const levels = win.locator(DESK_SLOT).getByTestId('sound-levels');
  await expect(levels).toBeInViewport({ ratio: 1 });
  const before = await levels.boundingBox();
  // What is under LIVE that scrolls: the tool slot, the open tool's own room in it (the desk never scrolls).
  await expect(toolSlot.getByTestId('tool-drawer-scroll')).toBeVisible();
  expect(await scrollToEnd(toolSlot), 'something under LIVE scrolls').toBeGreaterThan(0);
  // Every view retains the real twelve-list Audio overflow proof before selecting its own drawer.
  await expect(toolSlot.getByTestId('audio-group')).toBeVisible();
  expect((await levels.boundingBox())?.y).toBe(before?.y);
  await expect(levels).toBeInViewport({ ratio: 1 });
  await expect(live.getByTestId('live-preview')).toBeInViewport({ ratio: 1 });
  await expect(live.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
  await expectProLiveStands(win, 'LIVE stands');
  await liveColumnToTop(column);
  const beforeSelection = await proFixed(win);
  await selectLiveTool(win, tool.id);
  expect(await proFixed(win), `${tool.name}: selection keeps the whole LIVE block fixed`).toEqual(
    beforeSelection,
  );
  const controls = toolSlot
    .getByTestId(`tool-slot-${tool.id}`)
    .locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible');
  expect(await controls.count(), `${tool.name}: real drawer controls`).toBeGreaterThan(0);
  // A short drawer need not overflow; its actual first and last controls must still be reachable.
  await scrollToEnd(toolSlot);
  for (const control of [controls.first(), controls.last()]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control, `${tool.name}: first and last controls reachable`).toBeInViewport();
  }
  expect(await proFixed(win), `${tool.name}: reaching its controls leaves LIVE and levels fixed`).toEqual(
    beforeSelection,
  );
  expect((await levels.boundingBox())?.y).toBe(before?.y);
  await expect(levels).toBeInViewport({ ratio: 1 });
  await expect(live.getByTestId('live-preview')).toBeInViewport({ ratio: 1 });
  await expect(live.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
  await expectProLiveStands(win, `${tool.name}: LIVE stands`);
}

for (const { mode, tool } of OWNER_TOOL_VIEWS)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode, ${tool.name} selected, at the owner's 1410 × 900: the LIVE block stands still while what is under it scrolls`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple')
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await sizeOperatorWindow(app, win, OWNERS_WINDOW);
      // Pro Mode (alpha.29): the same checks on the arranged LIVE, tool and desk slots (lead-approved, 16 Dec; see
      // ownersViewInPro). Simple Mode keeps LiveColumn, measured below as before.
      if (mode === 'pro') {
        await ownersViewInPro(win, tool);
        return;
      }
      const live = win.getByRole('complementary', { name: 'Live', exact: true });
      await fillUnderLive(win);
      const levels = live.getByTestId('sound-levels');
      await expect(levels).toBeInViewport({ ratio: 1 });
      const before = await levels.boundingBox();
      expect(await scrollToEnd(live), 'something under LIVE scrolls').toBeGreaterThan(0);
      // Every view retains the real twelve-list Audio overflow proof before selecting its own drawer.
      await expect(live.getByTestId('audio-group')).toBeVisible();
      expect((await levels.boundingBox())?.y).toBe(before?.y);
      await expect(levels).toBeInViewport({ ratio: 1 });
      await expect(live.getByTestId('live-preview')).toBeInViewport({ ratio: 1 });
      await expect(live.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
      await expect(live).toHaveAttribute('data-still', 'true');
      await liveColumnToTop(live);
      const fixed = () =>
        live.evaluate((column) =>
          ['live-still', 'live-preview', 'show-back', 'show-next', 'sound-levels'].map((id) => {
            const node = column.querySelector(`[data-testid="${id}"]`);
            if (!node) throw new Error(`Missing ${id}`);
            const box = node.getBoundingClientRect();
            return [id, box.x, box.y, box.width, box.height];
          }),
        );
      const beforeSelection = await fixed();
      await selectLiveTool(win, tool.id);
      expect(await fixed(), `${tool.name}: selection keeps the whole LIVE block fixed`).toEqual(
        beforeSelection,
      );
      const controls = live
        .getByTestId(`tool-slot-${tool.id}`)
        .locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible');
      expect(await controls.count(), `${tool.name}: real drawer controls`).toBeGreaterThan(0);
      // A short drawer need not overflow; its actual first and last controls must still be reachable.
      await scrollToEnd(live);
      for (const control of [controls.first(), controls.last()]) {
        await control.scrollIntoViewIfNeeded();
        await expect(control, `${tool.name}: first and last controls reachable`).toBeInViewport();
      }
      expect(await fixed(), `${tool.name}: reaching its controls leaves LIVE and levels fixed`).toEqual(
        beforeSelection,
      );
      expect((await levels.boundingBox())?.y).toBe(before?.y);
      await expect(levels).toBeInViewport({ ratio: 1 });
      await expect(live.getByTestId('live-preview')).toBeInViewport({ ratio: 1 });
      await expect(live.getByTestId('show-next')).toBeInViewport({ ratio: 1 });
      await expect(live).toHaveAttribute('data-still', 'true');
    } finally {
      await app.close();
    }
  });

test('in CI’s 1024 × 645 window, all of the column can be reached under a still LIVE block: at least 140 px scroll under it, and every tool’s panel scrolls in its own room while LIVE stands', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  // Pro Mode (alpha.29): the right column's arranged LIVE, tool and desk slots in place of LiveColumn (lead-approved,
  // 16 Dec; d10581c36, 2d2aa5976, BUILD-SPEC.md:359-372; see ownersViewInPro): the column is `column-right`, the LIVE
  // block `arrangement-live` in the live slot, what is under it that scrolls the tool slot, the levels the desk's.
  const column = win.getByTestId('column-right');
  const toolSlot = win.locator(TOOL_SLOT);
  await fillUnderLive(win);
  // alpha.28's compact LIVE block (ui29 P4e, the owner's "Compact LIVE block", 10 Dec): below 700 px tall its whole
  // picture stands, the levels on one row, where alpha.25-27 scrolled the whole column or squashed the picture.
  // alpha.29 Pro: the live slot whole and unscrolled, its picture whole in sight (for `data-still="true"`).
  await expectProLiveStands(win, 'LIVE stands');
  // The room under LIVE (LiveColumn's `live-rest`): the tool slot's, 156 px here (331-487, batch 2's probe).
  const room = await toolSlot.evaluate((el) => el.clientHeight);
  expect(room, 'the room under the still LIVE block').toBeGreaterThanOrEqual(140);
  expect(await scrollToEnd(toolSlot)).toBeGreaterThan(0);
  // Each real drawer is reachable independently; short tools need no fabricated overflow. LIVE's picture and the
  // desk's own box are measured too, as at the owner's size (proFixed).
  await liveColumnToTop(column);
  const before = await proFixed(win);
  // Below 1280 px QR, MIDI and OSC are More's items by design (0f80bde1a; BUILD-SPEC.md §2 "At 1024 px, QR, MIDI and
  // OSC fold into More"); selectLiveTool reaches them through More, and each panel opens in the same tool slot.
  for (const tool of EXPECTED_LIVE_TOOLS) {
    await liveColumnToTop(column);
    await selectLiveTool(win, tool.id);
    expect(await proFixed(win), `${tool.name}: selecting alone leaves LIVE and levels in place`).toEqual(
      before,
    );
    const controls = toolSlot
      .getByTestId(`tool-slot-${tool.id}`)
      .locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible');
    expect(await controls.count(), `${tool.name}: real controls`).toBeGreaterThan(0);
    for (const control of [controls.first(), controls.last()]) {
      await control.scrollIntoViewIfNeeded();
      await expect(control, `${tool.name}: first and last controls reachable`).toBeInViewport();
    }
    // Every tool's panel scrolls in its own room under the still LIVE block, what it must show whole
    // ([data-live-whole]: Chat's messages, Picture in Picture's first part) too: below 700 px tall nothing is judged
    // (live-stand.ts COMPACT_WINDOW; the lead's ruling under the owner's delegation, 10 Dec ~23:0x, and the owner's "LIVE
    // must stand still when a tool opens at 1024×645 and 1008×681"). Until alpha.28 Chat's (and, with the full picture,
    // PiP's) made the whole column scroll here; this measures the new design as strictly: LIVE stands and moves not at all.
    // alpha.29 Pro: its own room is the tool slot's `tool-drawer-scroll`, and LIVE's slot stands whole above it.
    await expectProLiveStands(win, `${tool.name}: LIVE still stands`);
    expect(
      await proFixed(win),
      `${tool.name}: standing LIVE and levels remain in place while its panel scrolls in its own room`,
    ).toEqual(before);
  }
  // OSC remains the final selected tool, with its actual last button in reach.
  await expect(toolSlot.getByTestId('section-osc').getByRole('button').last()).toBeInViewport();
  // The window's last row whole in sight: the show controls' strip since alpha.28.1 (the status bar until then).
  await expect(win.getByRole('region', { name: 'Show controls' })).toBeInViewport({ ratio: 1 });
  await app.close();
});

test('a paused video in the owner’s narrowest live column (1410 × 900, both columns at their least): its row says so by its Play button alone, its times show whole inside the column, and nothing of the LIVE block lies over the levels', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, OWNERS_WINDOW);
  // His columns (22 Nov 2026): each at its least, as Home on its splitter puts it.
  for (const name of ['Resize the playlists', 'Resize the live column']) {
    const splitter = win.getByRole('separator', { name, exact: true });
    await splitter.focus();
    await splitter.press('Home');
  }
  const dir = mkdtempSync(join(tmpdir(), 'drashti-live-column-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder paused talk.webm'), {
    seconds: 12,
    hue: 200,
    tone: 440,
  });
  const [mediaId = ''] = await importAndGetIds(win, [file]);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
      }),
    mediaId,
  );
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  const bg = live.locator('[data-testid="time-bar-row"][data-playing="background"]');
  await expect(bg.getByRole('button', { name: 'Pause' })).toBeEnabled({ timeout: 15_000 });
  await bg.getByRole('button', { name: 'Pause' }).click();
  await expect(bg).toHaveAttribute('data-paused', 'true');
  await expect(bg.getByRole('button', { name: 'Play' })).toBeVisible();
  // No word for it (his "remove where its written paused, it takes up much space"): the Play button says it.
  await expect(bg.getByText('Paused', { exact: true })).toHaveCount(0);
  await expect(bg.getByTestId('time-bar-left')).toHaveText(/^-\d+:\d\d$/u);
  const problems = await live.evaluate((column) => {
    const out: string[] = [];
    const edge = column.getBoundingClientRect();
    const row = column.querySelector('[data-testid="time-bar-row"][data-playing="background"]');
    const named = (el: Element) =>
      el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
    for (const el of row?.querySelectorAll('button, [role="slider"], [data-testid^="time-bar-"]') ?? []) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5)
        out.push(`${named(el)} sticks out of the column`);
    }
    for (const id of ['time-bar-elapsed', 'time-bar-left']) {
      const time = row?.querySelector(`[data-testid="${id}"]`);
      if (time instanceof HTMLElement && time.scrollWidth > time.clientWidth + 0.5) out.push(`${id} is cut`);
    }
    // Pro Mode (alpha.29): the levels are in the Sound desk's own slot under LIVE (CHANGES-29.md Layout §6;
    // ArrangementLive.tsx "the grid keeps the tool and fixed Sound desk in their own slots", 2d2aa5976), and the LIVE
    // block is the whole arranged LIVE in its slot, this aside (alpha.28: both in the live column's `live-still`).
    const levels = document.querySelector('[data-arrangement-slot="desk"] [data-testid="sound-levels"]');
    const under = levels?.getBoundingClientRect();
    if (!levels || !under) return [...out, 'no levels'];
    if (column.closest('[data-arrangement-slot="live"]') === null)
      out.push('the LIVE block is not in its slot');
    for (const el of column.querySelectorAll('*')) {
      if (el === levels || levels.contains(el) || el.contains(levels)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const across = r.right > under.left + 0.5 && r.left < under.right - 0.5;
      if (across && r.bottom > under.top + 0.5 && r.top < under.bottom - 0.5)
        out.push(`${named(el)} lies over the levels`);
    }
    return out;
  });
  expect(problems).toEqual([]);
  await app.close();
});
