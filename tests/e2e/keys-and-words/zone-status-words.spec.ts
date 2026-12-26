import { DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';
import { makeTestVideo } from '../helpers/shows/test-media';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * A warning's, a danger's and a success's words (text-warning-fg, -danger-fg, -success-fg) outside the left column,
 * in a colour set (styles/app.css). Windows' and GitHub's Macs' White runs found a warning's words at 1.16:1 in LIVE's
 * column, #14171c on its #000000: the import's line (operator-ui:175), the background video's times in its last
 * seconds (skips:124), LIVE's lines for a missing font and a missing background file (fonts-missing:53,
 * missing-background-file:57), and Simple Mode at 1280 × 720 (simple-sabha:55). A set makes those words the left
 * zone's, for its wash and the left zone; now in every other zone they are the zone's own, on its title strip its
 * band's, and on the window's washes the window's.
 *
 * Here, in White and in Black, in Pro Mode and in Simple Mode at 1280 × 720, with a background video held in its last
 * seconds (its times in the warning's words under LIVE): every such word in sight reads at 4.5:1 or more on what is
 * drawn under it, every pixel of it in a picture of the window without those words (a key's face and a pane may be a
 * gradient, which no style says at a point), and axe finds nothing serious in the window.
 */

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Drawn {
  where: string;
  words: string;
  /** Where its letters are. */
  boxes: { x: number; y: number; width: number; height: number }[];
  /** Its ground at the silk's brightest light, in a colour of glass. */
  lit: string;
}

const STATUS = '.text-warning-fg, .text-danger-fg, .text-success-fg';

/** Every warning's, danger's and success's words in sight: their colour, and where they are. */
const statusWords = (win: Page): Promise<Drawn[]> =>
  win.evaluate((status) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No colour resolver');
    const read = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return { rgb: [r, g, b], alpha: a / 255 };
    };
    const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    const out: Drawn[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(status)) {
      // Words, not an icon alone (an icon's 3:1 is measured with its control's).
      if (!el.textContent.trim()) continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (
        box.width === 0 ||
        box.height === 0 ||
        style.visibility !== 'visible' ||
        Number(style.opacity) === 0
      )
        continue;
      // Words hidden from a screen reader are still read by eye (the time bar's times): only what is not drawn is left out.
      if (el.closest('[hidden], [inert]')) continue;
      let lit = '';
      for (let at: HTMLElement | null = el; at; at = at.parentElement) {
        const s = getComputedStyle(at);
        // The still silk of a colour of glass is read twice: as it lies there, and at its brightest light.
        if (document.documentElement.dataset['material'] === 'glass' && at.matches('[data-light-ground]'))
          lit = getComputedStyle(document.documentElement).getPropertyValue('--console-w1').trim();
        if (read(s.backgroundColor).alpha === 1) break;
      }
      const boxes: Drawn['boxes'] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let text = walk.nextNode(); text; text = walk.nextNode()) {
        // Words for a screen reader alone (the name of a key with a picture on it) lie in one pixel: they are not drawn.
        const room = text.parentElement?.getBoundingClientRect();
        if (!text.textContent?.trim() || !room || room.width <= 1 || room.height <= 1) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const { x, y, width, height } of range.getClientRects()) boxes.push({ x, y, width, height });
      }
      if (boxes.length === 0) continue;
      const zone = el.closest<HTMLElement>('[data-zone]')?.dataset['zone'] ?? 'no zone';
      out.push({
        where: `${zone}: ${el.dataset['testid'] ?? el.tagName.toLowerCase()} “${el.textContent.trim().slice(0, 40)}”`,
        words: hex(read(style.color).rgb),
        boxes,
        lit: lit === '' ? '' : hex(read(lit).rgb),
      });
    }
    return out;
  }, STATUS);

/** The faintest each of them is on any pixel under its letters, in a picture of the window without them. */
async function faintest(
  win: Page,
  drawn: readonly Drawn[],
): Promise<{ where: string; words: string; ground: string; ratio: number }[]> {
  const { width, height, rgba } = decodePng(
    await win.screenshot({
      scale: 'css',
      animations: 'disabled',
      style: `:is(${STATUS}), :is(${STATUS}) * { color: transparent !important; text-shadow: none !important; }`,
    }),
  );
  return drawn.map(({ where, words, boxes, lit }) => {
    const grounds = new Set(lit === '' ? [] : [lit]);
    for (const box of boxes)
      for (let y = Math.max(0, Math.ceil(box.y)); y < Math.min(height, Math.floor(box.y + box.height)); y++)
        for (let x = Math.max(0, Math.ceil(box.x)); x < Math.min(width, Math.floor(box.x + box.width)); x++)
          grounds.add(
            `#${[...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
          );
    const [worst] = [...grounds]
      .map((ground) => ({ where, words, ground, ratio: contrastRatio(words, ground) }))
      .sort((a, b) => a.ratio - b.ratio);
    return worst ?? { where, words, ground: 'nothing read', ratio: 0 };
  });
}

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id] as const)
  for (const mode of ['pro', 'simple'] as const)
    test(`${appearance}, ${mode === 'pro' ? 'Pro' : 'Simple'} Mode at 1280 × 720: a warning's, a danger's and a success's words read wherever they are drawn`, async () => {
      test.setTimeout(120_000);
      const { app } = await launchApp({}, undefined, {}, PLAIN_COLOURS);
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
        expect(
          await win.evaluate(
            (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
            appearance,
          ),
        ).toEqual({ ok: true });
        await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance);
        // A background video held in its last seconds: its times under LIVE in the warning's words.
        const dir = mkdtempSync(join(tmpdir(), 'drashti-zone-words-'));
        const file = await makeTestVideo(win, join(dir, 'Placeholder ending clip.webm'), {
          seconds: 14,
          hue: 120,
        });
        const [mediaId = ''] = await importAndGetIds(win, [file]);
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: false },
        });
        if (mode === 'simple') {
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          await expect(win.getByTestId('simple-mode')).toBeVisible();
        }
        const left = win.locator('[data-testid="time-bar-left"]:visible').first();
        await expect(left).toBeVisible({ timeout: 15_000 });
        await dispatch(win, { type: 'pausePlaying', playing: { layer: 'background' } });
        await dispatch(win, { type: 'moveTo', playing: { layer: 'background' }, toMs: 9000 });
        await expect(left).toHaveClass(/text-warning-fg/u);
        await win.evaluate(
          () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
        );
        const drawn = await statusWords(win);
        expect(
          drawn.some((d) => d.where.includes('time-bar-left')),
          `${appearance} ${mode}: the video's time left is read`,
        ).toBe(true);
        const under = (await faintest(win, drawn))
          .filter((d) => d.ratio < 4.5)
          .map((d) => `${d.where}: ${d.words} on ${d.ground} ${d.ratio.toFixed(2)}:1`);
        expect(under, `${appearance} ${mode}: status words under 4.5:1`).toEqual([]);
        await expectNoSeriousA11yIssues(
          win,
          `${appearance}, ${mode} at 1280 × 720, a video in its last seconds`,
        );
      } finally {
        await app.close();
      }
    });
