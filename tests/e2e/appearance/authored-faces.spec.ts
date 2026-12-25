import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOWER_THIRD_DESIGNS_30 } from '../../../src/shared/lower-thirds/lifecycle/lower-third-clock';
import { dispatch, streamWatched, wallpaperAndPicture } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';

// The real hall/stream fixture used by a31 strict. No reading-plane text counts as visible ink.
const NAME = 'Visible Person';
let app: ElectronApplication;
let win: Page;
let hall: Page;
let stream: Page;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  hall = await outputPage(app);
  await outputReady(hall);
  const mediaId = await wallpaperAndPicture(win, mkdtempSync(join(tmpdir(), 'drashti-a30-faces-')));
  expect(
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'image', fit: 'fill', loop: false },
    }),
  ).toMatchObject({ ok: true });
  stream = await streamWatched(app, win);
});
test.afterAll(async () => {
  await app.close();
});

async function show(id: string, opacity = 1) {
  await dispatch(win, { type: 'hideLowerThird' });
  for (const page of [hall, stream])
    await expect(page.locator('[data-lt30]')).toHaveCount(0, { timeout: 15_000 });
  expect(
    await dispatch(win, {
      type: 'showLowerThird',
      lowerThird: {
        id: `a30-face-${id}`,
        lines: [NAME, 'Supplied role', ''],
        look: {
          text: '#ffffff',
          band: '#101828',
          bandOpacity: opacity,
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
  const design = LOWER_THIRD_DESIGNS_30.find((entry) => entry.id === id);
  if (!design) throw new Error(`Missing design ${id}`);
  await letTimePass(win, design.inMs + 500, 'authored entrance settles');
  for (const page of [hall, stream]) {
    await expect(page.locator(`[data-lt30='${id}']`)).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
  }
}

async function visibleNameInk(page: Page, id: string) {
  const letters = await page.locator(`[data-lt30='${id}']`).evaluate((root, name) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const result: {
      x: number;
      y: number;
      width: number;
      height: number;
      colour: number[];
      letter: string;
    }[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      if (!element || element.closest('[data-lt-reading-plane]') || !element.closest('[data-lt30-face]'))
        continue;
      if (node.textContent !== name) continue;
      let opacity = 1;
      for (
        let parent: Element | null = element;
        parent && parent !== root.parentElement;
        parent = parent.parentElement
      )
        opacity *= Number(getComputedStyle(parent).opacity);
      if (opacity < 0.99) continue;
      const colour = getComputedStyle(element)
        .color.match(/[\d.]+/gu)
        ?.slice(0, 3)
        .map(Number);
      if (colour?.length !== 3) throw new Error('Name has no computed RGB ink');
      element.setAttribute('data-a30-name-ink', '');
      for (let at = 0; at < name.length; at++) {
        if (name[at] === ' ') continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getBoundingClientRect();
        result.push({
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          colour,
          letter: name[at] ?? '',
        });
      }
    }
    return { letters: result, viewport: innerWidth };
  }, NAME);
  expect(letters.letters.length, `${id}: actual front-face name ranges`).toBe(
    NAME.replaceAll(' ', '').length,
  );
  const shown = await page.screenshot();
  const hide = await page.addStyleTag({
    content: '[data-a30-name-ink] { color: transparent !important; text-shadow: none !important; }',
  });
  const without = decodePng(await page.screenshot());
  await hide.evaluate((node) => node.parentNode?.removeChild(node));
  const ink = decodePng(shown);
  const scale = ink.width / letters.viewport;
  for (const letter of letters.letters) {
    let changedInk = 0;
    for (
      let y = Math.max(0, Math.floor(letter.y * scale));
      y < Math.min(ink.height, Math.ceil((letter.y + letter.height) * scale));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(letter.x * scale));
        x < Math.min(ink.width, Math.ceil((letter.x + letter.width) * scale));
        x++
      ) {
        const at = (y * ink.width + x) * 4;
        const delta = Math.max(
          ...[0, 1, 2].map((c) => Math.abs((ink.rgba[at + c] ?? 0) - (without.rgba[at + c] ?? 0))),
        );
        const distance = Math.max(
          ...[0, 1, 2].map((c) => Math.abs((ink.rgba[at + c] ?? 0) - (letter.colour[c] ?? 0))),
        );
        if (delta >= 24 && distance <= 48) changedInk++;
      }
    // Every individual glyph must contribute real foreground-colour pixels in its own actual Range.
    expect(changedInk, `${id}: visible ink for ${letter.letter}`).toBeGreaterThanOrEqual(
      Math.max(3, Math.floor(letter.width * letter.height * scale * scale * 0.02)),
    );
  }
  return shown;
}

for (const id of Array.from({ length: 8 }, (_, index) => `CD-0${index + 1}`))
  test(`${id}: front name ink is above the card on hall and stream`, async () => {
    const info = test.info();
    await show(id);
    for (const [name, page] of [
      ['hall', hall],
      ['stream', stream],
    ] as const)
      await info.attach(`${id}-${name}`, { body: await visibleNameInk(page, id), contentType: 'image/png' });
  });

for (const id of ['NW-01', 'PR-08', 'RP-01'])
  test(`${id}: authored faces cull backward words on translucent hall and stream bands`, async () => {
    const info = test.info();
    await show(id, 0.65);
    for (const [name, page] of [
      ['hall', hall],
      ['stream', stream],
    ] as const) {
      const faces = page.locator(`[data-lt30='${id}'] [data-lt30-face]`);
      expect(await faces.count()).toBeGreaterThan(1);
      const visibility = await faces.evaluateAll((nodes) =>
        nodes
          .filter((node) => /[\p{L}\p{N}]/u.test(node.textContent))
          .map((node) => ({ text: node.textContent, backface: getComputedStyle(node).backfaceVisibility })),
      );
      expect(visibility.length, 'actual text-bearing authored faces').toBeGreaterThan(0);
      expect(
        visibility.filter((value) => value.backface !== 'hidden'),
        `${id} ${name}: actual text-bearing faces cull reverse words; decorative faces retain their authored treatment`,
      ).toEqual([]);
      await info.attach(`${id}-${name}-translucent`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  });
