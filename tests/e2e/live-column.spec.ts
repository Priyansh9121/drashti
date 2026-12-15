import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from './helpers';
import { importAndGetIds, launchApp, openSection, operatorPage, operatorReady } from './helpers';
import { makeTestVideo } from './test-media';
import { CI_WINDOW, liveColumnToTop, sizeOperatorWindow } from './window-size';
import { EXPECTED_LIVE_TOOLS, selectLiveTool } from './live-tools';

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

for (const { mode, tool } of OWNER_TOOL_VIEWS)
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode, ${tool.name} selected, at the owner's 1410 × 900: the LIVE block stands still while what is under it scrolls`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple')
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await sizeOperatorWindow(app, win, OWNERS_WINDOW);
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
  const live = win.getByRole('complementary', { name: 'Live', exact: true });
  await fillUnderLive(win);
  // alpha.28's compact LIVE block (ui29 P4e, the owner's "Compact LIVE block", 10 Dec): below 700 px tall its whole
  // picture stands, the levels on one row, where alpha.25-27 scrolled the whole column or squashed the picture.
  await expect(live).toHaveAttribute('data-still', 'true');
  const rest = live.getByTestId('live-rest');
  const room = await rest.evaluate((el) => el.clientHeight);
  expect(room, 'the room under the still LIVE block').toBeGreaterThanOrEqual(140);
  expect(await scrollToEnd(live)).toBeGreaterThan(0);
  // Each real drawer is reachable independently; short tools need no fabricated overflow.
  const fixed = () =>
    live.evaluate((column) =>
      ['live-still', 'show-back', 'show-next', 'sound-levels'].map((id) => {
        const node = column.querySelector(`[data-testid="${id}"]`);
        if (!node) throw new Error(`Missing ${id}`);
        const b = node.getBoundingClientRect();
        return [id, b.x, b.y, b.width, b.height];
      }),
    );
  await liveColumnToTop(live);
  const before = await fixed();
  for (const tool of EXPECTED_LIVE_TOOLS) {
    await liveColumnToTop(live);
    await selectLiveTool(win, tool.id);
    expect(await fixed(), `${tool.name}: selecting alone leaves LIVE and levels in place`).toEqual(before);
    const controls = live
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
    await expect(live, `${tool.name}: LIVE still stands`).toHaveAttribute('data-still', 'true');
    expect(
      await fixed(),
      `${tool.name}: standing LIVE and levels remain in place while its panel scrolls in its own room`,
    ).toEqual(before);
  }
  // OSC remains the final selected tool, with its actual last button in reach.
  await expect(live.getByTestId('section-osc').getByRole('button').last()).toBeInViewport();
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
