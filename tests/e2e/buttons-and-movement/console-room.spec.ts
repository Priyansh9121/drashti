import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  closeLibrary,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import { settled } from '../helpers/a11y';
import { EXPECTED_LIVE_TOOLS, expectProToolInventory, selectLiveTool } from '../helpers/seeing/live-tools';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { nativeSpacingRoom30 } from './spacing-room-oracle';
import { decodePng } from '../helpers/seeing/png-decode';
const SIZES = [
  { width: 1024, height: 700 },
  { width: 1440, height: 860 },
] as const;
const CASES = ['simple', 'pro-audio', 'pro-playlist', 'pro-today'] as const;
async function pixelIdentity(page: Page) {
  const image = decodePng(await page.screenshot());
  return {
    width: image.width,
    height: image.height,
    sha256: createHash('sha256').update(image.rgba).digest('hex'),
  };
}
async function nativeMode(win: Page, mode: 'simple' | 'pro') {
  if ((await win.evaluate(() => (globalThis as PageGlobals).drashti.app.getMode())) !== mode) {
    await win.getByTestId(mode === 'simple' ? 'simple-mode-switch' : 'simple-leave').dblclick();
    await expect.poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.app.getMode())).toBe(mode);
  }
  await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', mode);
}
async function closeTool(win: Page) {
  const active = win.locator('.placed-tool-trigger[aria-expanded="true"]');
  if (await active.count()) await active.click();
  await expect(win.locator('[data-tool-body]')).toHaveCount(0);
}
async function railRoom(win: Page) {
  await expectProToolInventory(win);
  const rail = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect.soft(rail).toHaveAttribute('aria-orientation', 'vertical');
  const tools = rail.locator('.placed-tool-trigger');
  await expect.soft(tools).toHaveCount(10);
  // An icon just pressed springs back first: each is measured at rest.
  await settled(win);
  const seen = await rail.evaluate((bar) => {
    const area = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll<HTMLElement>('.placed-tool-trigger')].map((button) => {
      const target = button.getBoundingClientRect(),
        icon = button.querySelector('[data-tool-icon] svg'),
        caption = button.querySelector('.placed-tool-name');
      if (!icon || !caption) throw new Error('Native rail icon or caption missing');
      const shape = icon.getBoundingClientRect(),
        range = document.createRange();
      range.selectNodeContents(caption);
      const text = range.getBoundingClientRect();
      return {
        id: button.getAttribute('data-testid'),
        words: caption.textContent.replace(/\s+/gu, ''),
        insideViewport:
          target.left >= 0 && target.top >= 0 && target.right <= innerWidth && target.bottom <= innerHeight,
        insideRail:
          target.left >= area.left &&
          target.top >= area.top &&
          target.right <= area.right &&
          target.bottom <= area.bottom,
        above: shape.top - target.top,
        below: target.bottom - text.bottom,
        left: text.left - target.left,
        right: target.right - text.right,
        svg: [shape.width, shape.height],
        shapeInside: shape.top >= target.top + 3 && shape.bottom <= target.bottom - 3,
        wordRects: [...range.getClientRects()].map((r) => ({
          inside:
            r.left >= target.left + 3 &&
            r.right <= target.right - 3 &&
            r.top >= target.top &&
            r.bottom <= target.bottom,
          width: r.width,
          height: r.height,
        })),
      };
    });
    return {
      sideways: bar.scrollWidth - bar.clientWidth,
      vertical: bar.scrollHeight - bar.clientHeight,
      buttons,
    };
  });
  expect.soft(seen.sideways, 'rail has no horizontal scroll').toBeLessThanOrEqual(0);
  expect.soft(seen.vertical, 'all ten tools fit without vertical scroll').toBeLessThanOrEqual(0);
  expect.soft(seen.buttons.map((b) => b.id)).toEqual(EXPECTED_LIVE_TOOLS.map((t) => `tool-rail-${t.id}`));
  for (const tool of seen.buttons) {
    expect.soft(tool.insideViewport, `${tool.id} wholly in viewport`).toBe(true);
    expect.soft(tool.insideRail, `${tool.id} wholly in rail`).toBe(true);
    expect.soft(tool.svg, `${tool.id} actual Fourth-look SVG size`).toEqual([20, 20]);
    expect.soft(tool.shapeInside).toBe(true);
    expect.soft(tool.below, 'caption descenders clear tile edge').toBeGreaterThan(3);
    expect.soft(tool.left).toBeGreaterThanOrEqual(3);
    expect.soft(tool.right).toBeGreaterThanOrEqual(3);
    expect
      .soft(Math.abs(tool.above - tool.below), `${tool.id} icon/caption vertical balance`)
      .toBeLessThanOrEqual(2);
    if (tool.id === 'tool-rail-messages' || tool.id === 'tool-rail-lower-thirds') {
      expect.soft(tool.words).toBe(tool.id === 'tool-rail-messages' ? 'Messages' : 'Lower3rds');
      expect.soft(tool.wordRects.length).toBeGreaterThan(0);
      expect
        .soft(
          tool.wordRects.every((r) => r.inside && r.width > 0 && r.height > 0),
          'every full caption word Range stays inside its tile',
        )
        .toBe(true);
    }
  }
  return seen;
}
for (const id of ['s58', 's76', 's75', 's37'])
  for (const size of SIZES)
    test(`${id} ${size.width}×${size.height}: native room in Simple, Audio, playlist and Today preserves LIVE`, async () => {
      test.setTimeout(180_000);
      const info = test.info();
      const { app } = await launchApp({
        DRASHTI_WINDOWED_OUTPUTS: '1',
        DRASHTI_TEST_MOTION_AT_START: 'off',
        DRASHTI_TEST_SEED_PLACEHOLDERS: '',
      });
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await nativeMode(win, 'pro');
        expect(
          await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id),
        ).toEqual({ ok: true });
        await setUpScreen(win, 'Room proof hall', 0);
        const hall = await outputPage(app);
        await outputReady(hall);
        await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
        const stream = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
        await expect(stream.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready');
        await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
        await expect(stream.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
        const fixture = await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          const deck = await d.library.newFromWords(
            'Room proof · જય સ્વામિનારાયણ',
            'જય સ્વામિનારાયણ\n\nઅગામી સ્લાઇડ',
          );
          if (!deck.ok) throw new Error(deck.message);
          const list = await d.playlists.create('Room proof Sabha', null, false);
          if (!list.ok || !list.ids[0]) throw new Error('Fixture playlist missing');
          const add = await d.playlists.addItems(list.ids[0], null, [
            { kind: 'presentation', presentationId: deck.id },
          ]);
          if (!add.ok) throw new Error(add.message);
          return { deck: deck.id, list: list.ids[0] };
        });
        const playlist = win.locator(`[data-testid="playlist-node"][data-node-id="${fixture.list}"]`);
        await playlist.click();
        const sheet = await openLibrary(win);
        await sheet
          .getByTestId('presentation-row')
          .filter({ hasText: 'Room proof · જય સ્વામિનારાયણ' })
          .click();
        await win.getByTestId('slide-thumb').first().click();
        await closeLibrary(win);
        await win.getByTestId('drashti-home').click();
        await expect(hall.getByTestId('scene')).toContainText('જય સ્વામિનારાયણ');
        await expect(stream.getByTestId('scene')).toContainText('જય સ્વામિનારાયણ');
        await letTimePass(win, 400, 'the native static slide has settled before the room proof');
        const engine = async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers;
        const layers = await engine();
        expect(layers.slide).toMatchObject({ presentationId: fixture.deck, slideIndex: 0 });
        const pixels = { hall: await pixelIdentity(hall), stream: await pixelIdentity(stream) };
        const evidence = [];
        const folder = process.env['A30_ROOM_PICTURES'] ?? info.outputPath('native-room');
        mkdirSync(folder, { recursive: true });
        for (const kind of CASES) {
          await nativeMode(win, kind === 'simple' ? 'simple' : 'pro');
          if (kind !== 'simple') {
            await closeTool(win);
            if (kind === 'pro-audio') await selectLiveTool(win, 'audio');
            if (kind === 'pro-playlist') {
              await playlist.click();
              await expect(win.getByTestId('open-playlist')).toBeVisible();
            } else {
              await win.getByTestId('drashti-home').click();
              await expect(win.getByRole('region', { name: 'Today', exact: true })).toBeVisible();
            }
          }
          await win.evaluate(() => document.fonts.ready);
          await win.mouse.move(0, 0);
          await expect(win.getByTestId('show-next')).toBeEnabled();
          await expect(win.locator('#live-preview-title')).toHaveAttribute('data-lit', 'true');
          expect(await engine(), `${kind}: UI action leaves actual engine layers unchanged`).toEqual(layers);
          const name = `${id}-${size.width}x${size.height}-${kind}`;
          const image = join(folder, `${name}.png`);
          await win.screenshot({ path: image });
          await info.attach(name, { path: image, contentType: 'image/png' });
          const spacing = await nativeSpacingRoom30(win, size.width);
          for (const [what, faults] of Object.entries(spacing))
            expect.soft(faults, `${name}: unchanged alpha31 ${what}`).toEqual([]);
          if (kind === 'pro-today') {
            // Off-scroll tiles are clipped, not painted over the bottom bar. Prove every target can
            // become wholly visible and receive a press, and retain the same room floors at each stop.
            for (const button of await win
              .getByRole('region', { name: 'Today', exact: true })
              .locator('button')
              .all()) {
              await button.scrollIntoViewIfNeeded();
              const target = await button.evaluate((el) => {
                const r = el.getBoundingClientRect();
                const scroller = el.closest('[data-today-place]');
                if (!scroller) throw new Error('Today scroller missing');
                const clip = scroller.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                return {
                  words: el.textContent,
                  whollyVisible: r.top >= clip.top && r.bottom <= clip.bottom,
                  hit: hit === el || (hit !== null && el.contains(hit)),
                };
              });
              expect(target.whollyVisible, `${name}: ${target.words} wholly scrolls into view`).toBe(true);
              expect(target.hit, `${name}: ${target.words} receives the native hit`).toBe(true);
              const atTarget = await nativeSpacingRoom30(win, size.width);
              for (const [what, faults] of Object.entries(atTarget))
                expect.soft(faults, `${name}: room after scrolling ${target.words}: ${what}`).toEqual([]);
            }
          }
          const rail = kind === 'simple' ? null : await railRoom(win);
          expect(await pixelIdentity(hall), `${name}: native hall pixels unchanged`).toEqual(pixels.hall);
          expect(await pixelIdentity(stream), `${name}: native stream pixels unchanged`).toEqual(
            pixels.stream,
          );
          evidence.push({ name, spacing, rail, layers: await engine(), pixels });
        }
        await info.attach('native-room-measurements', {
          body: JSON.stringify(evidence, null, 2),
          contentType: 'application/json',
        });
      } finally {
        await app.close();
      }
    });
