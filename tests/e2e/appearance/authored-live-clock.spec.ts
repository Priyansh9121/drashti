import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { engineState, holdClock } from '../helpers/shows/placeholder-slides';
import { dispatch, streamWatched, wallpaperAndPicture } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

// The computer's own January midnight, on the shared native show clock.
let start: number;
let year: number;
let app: ElectronApplication;
let win: Page;
let hall: Page;
let stream: Page;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  const mediaId = await wallpaperAndPicture(win, mkdtempSync(join(tmpdir(), 'drashti-a30-clock-')));
  expect(
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
    }),
  ).toMatchObject({ ok: true });
  stream = await streamWatched(app, win);
  ({ start, year } = await hall.evaluate(() => {
    const year = new Date().getFullYear() + 1;
    return { start: new Date(year, 0, 31, 23, 58).getTime(), year };
  }));
  const zone = await hall.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(await stream.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(zone);
  if (process.env['A30_CLOCK_ZONE']) expect(zone).toBe(process.env['A30_CLOCK_ZONE']);
});
test.afterAll(async () => {
  await holdClock(app, null);
  await app.close();
});

/** Read actual authored date ink, not its invisible accessibility reading plane or DOM text alone. */
async function dateInk(page: Page, id: string, text: string) {
  const run = await page.locator(`[data-lt30='${id}']`).evaluate((root, expected) => {
    for (const old of root.querySelectorAll('[data-a30-clock-ink]'))
      old.removeAttribute('data-a30-clock-ink');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      if (
        !element ||
        node.textContent !== expected ||
        !element.closest('[data-lt30-face]') ||
        element.closest('[data-lt-reading-plane]')
      )
        continue;
      let opacity = 1;
      for (
        let parent: Element | null = element;
        parent && parent !== root.parentElement;
        parent = parent.parentElement
      )
        opacity *= Number(getComputedStyle(parent).opacity);
      if (opacity < 0.5) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const colour = getComputedStyle(element)
        .color.match(/[\d.]+/gu)
        ?.slice(0, 3)
        .map(Number);
      if (colour?.length !== 3) throw new Error('No authored clock RGB ink');
      element.setAttribute('data-a30-clock-ink', '');
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, colour, viewport: innerWidth };
    }
    return null;
  }, text);
  expect(run, `${id}: native visible face contains ${text}`).not.toBeNull();
  if (!run) throw new Error(`No authored clock range: ${text}`);
  const screenshot = await page.screenshot();
  const hide = await page.addStyleTag({
    content: '[data-a30-clock-ink] { color: transparent !important; text-shadow: none !important; }',
  });
  const without = decodePng(await page.screenshot());
  await hide.evaluate((node) => node.parentNode?.removeChild(node));
  const shown = decodePng(screenshot);
  const scale = shown.width / run.viewport;
  let pixels = 0;
  for (
    let y = Math.max(0, Math.floor(run.y * scale));
    y < Math.min(shown.height, Math.ceil((run.y + run.height) * scale));
    y++
  )
    for (
      let x = Math.max(0, Math.floor(run.x * scale));
      x < Math.min(shown.width, Math.ceil((run.x + run.width) * scale));
      x++
    ) {
      const at = (y * shown.width + x) * 4;
      const delta = Math.max(
        ...[0, 1, 2].map((c) => Math.abs((shown.rgba[at + c] ?? 0) - (without.rgba[at + c] ?? 0))),
      );
      const distance = Math.max(
        ...[0, 1, 2].map((c) => Math.abs((shown.rgba[at + c] ?? 0) - (run.colour[c] ?? 0))),
      );
      if (delta >= 24 && distance <= 48) pixels++;
    }
  expect(pixels, `${id}: ${text} contributes actual foreground pixels`).toBeGreaterThanOrEqual(
    Math.max(8, Math.floor(run.width * run.height * scale * scale * 0.02)),
  );
  return screenshot;
}

for (const id of ['PR-09', 'MX-08', 'MX-09'])
  test(`${id}: native clock advances across the computer own midnight while the same lower third stays live`, async () => {
    const info = test.info();
    await holdClock(app, null);
    await dispatch(win, { type: 'hideLowerThird' });
    await holdClock(app, Date.now() + 10_000);
    for (const page of [hall, stream])
      await expect(page.locator('[data-lt30]')).toHaveCount(0, { timeout: 15_000 });
    await holdClock(app, null);
    const layerId = `a30-live-clock-${id}`;
    expect(
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: {
          id: layerId,
          lines: ['Clock Person', 'Supplied role', ''],
          look: {
            text: '#ffffff',
            band: '#101828',
            bandOpacity: 1,
            font: 'Noto Sans',
            weight: 700,
            size: 5,
            align: 'left',
            bottom: 8,
            style: `lt30-${id}`,
          },
          where: 'both',
          animation: 'slide-left-steady',
        },
      }),
    ).toMatchObject({ ok: true });
    const shownAt = (await engineState(win)).layers.lowerThird?.shownAt;
    expect(shownAt).toBeGreaterThan(0);
    expect(start).toBeGreaterThan((shownAt ?? 0) + 10_000);
    await holdClock(app, start);
    for (const page of [hall, stream]) {
      await expect(page.locator(`[data-lt30='${id}']`)).toHaveAttribute('data-lt-template-phase', 'hold');
      await page.evaluate(() => document.fonts.ready);
    }
    for (const [tick, day, month, time] of [
      [0, '31', `January ${year}`, '11:58'],
      [1, '31', `January ${year}`, '11:59'],
      [2, '1', `February ${year}`, '12:00'],
    ] as const) {
      if (tick) await holdClock(app, start + tick * 60_000);
      for (const [name, page] of [
        ['hall', hall],
        ['stream', stream],
      ] as const) {
        await expect(page.locator(`[data-lt30='${id}']`)).toHaveAttribute('data-lt-id', layerId);
        const expected = id === 'MX-08' ? time : day;
        const picture = await dateInk(page, id, expected);
        await dateInk(page, id, month);
        await info.attach(`${id}-${name}-minute-${tick}`, { body: picture, contentType: 'image/png' });
      }
    }
  });
