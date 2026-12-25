import { expect, test, type Page } from '@playwright/test';
import { appendFileSync } from 'node:fs';
import { APPROVED_COLOURS_30 } from '../../../src/shared/appearance/colours/approved-look';
import {
  closePlaylistIfOpen,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { decodePng } from '../helpers/seeing/png-decode';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Every word of the window in a colour of glass, against every pixel that lies under it: the ground is a picture there, so
 * what the style sheet says of a word's ground is not what the eye has. The same place is drawn with its words and without
 * them; a word is judged by the pixel that is hardest on it.
 *   WS_PART=1/3  a third of the colours (all of them hold the window lane for more than ten minutes)
 *   WS_IDS=s82,…  WS_STATES=new,passing,today,open,empty,slides  WS_OUT=<a file for every reading>
 */
// Every colour that has a sheet of silk, as the list stands: one that is added is read too.
const SILK = APPROVED_COLOURS_30.filter(({ t }) => 'rib' in t).map(({ id }) => id);
const [part = 1, parts = 1] = (process.env['WS_PART'] ?? '1/1').split('/').map(Number);
const ids = process.env['WS_IDS']?.split(',') ?? SILK.filter((_, i) => i % parts === part - 1);
const states = (process.env['WS_STATES'] ?? 'new,passing,today,open,empty,slides').split(',');
const sizes = [
  { width: 1024, height: 645 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
].filter(({ width }) => (process.env['WS_SIZES'] ?? '1024,1440,1920').includes(String(width)));
const out = process.env['WS_OUT'];

interface Word {
  text: string;
  where: string;
  inks: number[][];
  x: number;
  y: number;
  w: number;
  h: number;
  needs: number;
}

const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const light = (c: number[]) =>
  0.2126 * linear(c[0] ?? 0) + 0.7152 * linear(c[1] ?? 0) + 0.0722 * linear(c[2] ?? 0);
const between = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Every line of words that is whole in sight, its paint or paints as the page mixes them, and what is asked of it. */
const wordsOn = (win: Page): Promise<Word[]> =>
  win.evaluate(() => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
      willReadFrequently: true,
    });
    const paint = (colour: string): number[] => {
      if (!ctx) return [];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const found: Word[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!el || !/[\p{L}\p{N}]/u.test(text)) continue;
      if (
        el.closest(
          'script, style, option, [inert], [aria-hidden="true"], .sr-only, [data-testid="scene"], [data-show-picture], [data-a11y-picture], :disabled, [aria-disabled="true"]',
        ) ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const s = getComputedStyle(el);
      let through = 1;
      for (let a: Element | null = el; a; a = a.parentElement) through *= Number(getComputedStyle(a).opacity);
      if (through < 0.05) continue;
      const clipped = [el, ...(el.parentElement ? [el.parentElement] : [])]
        .map((e) => getComputedStyle(e))
        .find((e) => e.backgroundClip === 'text');
      const inks = (
        clipped ? (clipped.backgroundImage.match(/(?:rgba?|oklch|oklab|color)\([^()]*\)/gu) ?? []) : [s.color]
      ).map((c) => {
        const [r = 0, g = 0, b = 0, a = 0] = paint(c);
        return [r, g, b, (a / 255) * through];
      });
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const key = el.closest('button, [role="tab"], [role="radio"], [data-variant], select');
      const row = el.closest('[data-testid="playlist-node"], [data-testid="slide-thumb"], .today-tile');
      if (!ctx) continue;
      // The letters' own height, not the line's: above and below them stand edges that no letter meets.
      ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const m = ctx.measureText(s.textTransform === 'uppercase' ? text.toUpperCase() : text);
      const masks: Element[] = [];
      for (let a: Element | null = el; a; a = a.parentElement)
        if (getComputedStyle(a).maskImage.includes('gradient')) masks.push(a);
      for (const line of range.getClientRects()) {
        const slack = (line.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
        const r = new DOMRect(
          line.left,
          line.top + slack + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent,
          line.width,
          m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        );
        if (r.width < 4 || r.height < 4 || r.left < 0 || r.top < 0) continue;
        if (r.right > innerWidth || r.bottom > innerHeight) continue;
        // A list's words fade at its ends, with all that is under them.
        if (
          masks.some((a) => {
            const b = a.getBoundingClientRect();
            return r.top < b.top + 40 || r.bottom > b.bottom - 40;
          })
        )
          continue;
        const seen = [0.02, 0.5, 0.98].every((at) =>
          [0.15, 0.85].every((down) => {
            const hit = document.elementFromPoint(r.left + r.width * at, r.top + r.height * down);
            return hit !== null && (hit === el || hit.contains(el) || el.contains(hit));
          }),
        );
        if (!seen) continue;
        found.push({
          text: text.slice(0, 32),
          where: `${el.closest('[data-testid]')?.getAttribute('data-testid') ?? ''} ${(el.getAttribute('class') ?? '').split(' ').slice(0, 2).join('.')}`,
          inks,
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
          needs: large ? 4.5 : key && !row ? 4.5 : 7,
        });
      }
    }
    return found;
  });

/** Nothing on its way from one paint to another any more; what goes on for longer by itself is not waited for. */
async function settled(win: Page): Promise<void> {
  await expect
    .poll(
      () =>
        win.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) < 4000,
              ).length,
        ),
      { message: 'what the colour, the size or the press started has ended' },
    )
    .toBe(0);
  await win.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
}

/** The same window with no words in it. */
const bare = async (win: Page) => {
  const sheet = await win.addStyleTag({
    content: `*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important;
      transition: none !important; }
      .today-greeting, h1, h1 *, h2, h2 * { background-image: none !important; }`,
  });
  const png = await win.screenshot({ scale: 'css', animations: 'disabled' });
  await sheet.evaluate((el) => (el as Element).remove());
  return { png, ...decodePng(png) };
};

test('every word of a colour of glass reads on every pixel under it', async () => {
  test.setTimeout(1_500_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    DRASHTI_TEST_APPEARANCE: 's82',
  });
  const low: string[] = [];
  const least = new Map<string, { at: number; what: string }>();
  let read = 0;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // WS_CSS: a fault put in by hand, to see that it is found.
    if (process.env['WS_CSS']) await win.addStyleTag({ content: process.env['WS_CSS'] });
    const judge = async (state: string) => {
      for (const size of sizes) {
        await sizeOperatorWindow(app, win, size);
        // The mouse away from all: where it rests after a press a tip may come, over words that are not read then.
        await win.mouse.move(size.width - 1, size.height - 1);
        await expect(win.locator('[role="tooltip"]:visible')).toHaveCount(0);
        for (const id of ids) {
          await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);
          await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
          for (const end of [false, true]) {
            const moved = await win.evaluate((end) => {
              let moved = false;
              for (const el of document.querySelectorAll('[data-zone="middle"] *, [data-zone="right"] *')) {
                const room = el.scrollHeight - el.clientHeight;
                if (room < 2 || !/auto|scroll/u.test(getComputedStyle(el).overflowY)) continue;
                el.scrollTop = end ? room : 0;
                moved = true;
              }
              return moved;
            }, end);
            if (end && !moved) continue;
            await letTimePass(
              win,
              end ? 80 : 160,
              'what the colour, the size or the scroll starts has begun',
            );
            await settled(win);
            const words = await wordsOn(win);
            const { png, width, height, rgba } = await bare(win);
            const before = low.length;
            for (const word of words) {
              let worst = 99;
              let pixel: number[] = [];
              for (let y = Math.floor(word.y); y < Math.min(height, Math.ceil(word.y + word.h)); y++)
                for (let x = Math.floor(word.x); x < Math.min(width, Math.ceil(word.x + word.w)); x++) {
                  const at = (y * width + x) * 4;
                  const under = [rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0];
                  if (pixel.length && under.every((v, i) => v === pixel[i])) continue;
                  for (const ink of word.inks) {
                    const a = ink[3] ?? 1;
                    const mixed = under.map((v, i) => v * (1 - a) + (ink[i] ?? 0) * a);
                    const far = between(light(mixed), light(under));
                    if (far < worst) [worst, pixel] = [far, under];
                  }
                }
              read++;
              const line = `${id} ${state}${end ? ' end' : ''} ${String(size.width)} ${worst.toFixed(2)} of ${String(word.needs)} "${word.text}" ${word.where} @${String(Math.round(word.x))},${String(Math.round(word.y))} on ${pixel.join(',')}`;
              if (out) appendFileSync(out, `${line}\n`);
              const key = `${id} ${String(word.needs)}`;
              if (worst < (least.get(key)?.at ?? 99)) least.set(key, { at: worst, what: line });
              if (worst < word.needs) low.push(line);
            }
            // The window as it was then, without its words: what lay under the one that does not read.
            if (low.length > before)
              await test
                .info()
                .attach(`${id} ${state} ${String(size.width)}`, { body: png, contentType: 'image/png' });
          }
        }
      }
    };
    if (states.includes('new')) await judge('new');
    if (states.includes('passing')) {
      // Today as it is scrolled past every light of the silk, in a window as low as may be.
      for (const down of [90, 180, 270, 360, 450]) {
        const sheet = await win.addStyleTag({ content: `.today { translate: 0 ${String(down)}px; }` });
        await judge(`passing${String(down)}`);
        await sheet.evaluate((el) => (el as Element).remove());
      }
    }
    if (states.some((s) => s !== 'new' && s !== 'passing')) {
      await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
      await setUpScreen(win, 'Main Hall', 0);
      await setUpPlaceholderShow(win, { video: false, scenes: true });
      if (states.includes('empty')) {
        await win.evaluate(async () => {
          await (globalThis as PageGlobals).drashti.playlists.create('Placeholder empty', null, false);
        });
        await win.getByText('Placeholder empty').first().click();
        await judge('empty');
      }
      if (states.includes('open')) {
        await win.getByText('Placeholder Ravi Sabha').first().click();
        await judge('open');
      }
      await closePlaylistIfOpen(win);
      if (states.includes('today')) await judge('today');
      if (states.includes('slides')) {
        await openLibrary(win);
        await win.getByTestId('presentation-row').filter({ hasText: 'Kirtan' }).first().click();
        await expect(win.getByTestId('slide-grid')).toBeVisible();
        await judge('slides');
      }
    }
  } finally {
    await app.close();
  }
  console.log(`${String(read)} words read`);
  for (const [, l] of [...least].sort()) console.log(l.what);
  expect(ids.length).toBeGreaterThan(0);
  expect(read).toBeGreaterThan(100);
  expect(low).toEqual([]);
});

test('between the panes the silk is one soft light, never a bright bar, and a pane keeps its edge', async () => {
  test.setTimeout(400_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    DRASHTI_TEST_APPEARANCE: 's82',
  });
  const bars: string[] = [];
  const edges: string[] = [];
  const said: string[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win, { video: false, scenes: true });
    await closePlaylistIfOpen(win);
    await openLibrary(win);
    await win.getByTestId('presentation-row').filter({ hasText: 'Kirtan' }).first().click();
    const pane = win.getByTestId('slide-grid');
    await expect(pane).toBeVisible();
    for (const size of sizes) {
      await sizeOperatorWindow(app, win, size);
      await win.mouse.move(size.width - 1, size.height - 1);
      const box = await pane.boundingBox();
      const fold = await win.getByTestId('left-fold').boundingBox();
      if (!box || !fold) throw new Error('no pane');
      for (const id of SILK) {
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), id);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
        await letTimePass(win, 160, 'what the colour starts has begun');
        await settled(win);
        const { width, rgba } = decodePng(await win.screenshot({ scale: 'css', animations: 'disabled' }));
        const at = (x: number, y: number) => {
          const i = (Math.round(y) * width + Math.round(x)) * 4;
          return light([rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0]);
        };
        const lightest = (x: number, y: number) =>
          Math.max(...Array.from({ length: 21 }, (_, i) => at(x, y + i - 10)));
        let [bar, rows, unseen] = [1, 0, 0];
        // Down both sides, off the round corners and below the keys that fold the columns, which lie in the gap at its
        // top: four px out in the gap, three px in on the pane, and its own line.
        for (const [out, line, inside] of [
          [box.x - 4, box.x, box.x + 3],
          [box.x + box.width + 3, box.x + box.width - 1, box.x + box.width - 4],
        ] as const)
          for (let y = fold.y + fold.height + 20; y < box.y + box.height - 16; y++) {
            // A fold runs aslant and its upper edge is steep, so seven px on it is a few px higher or lower: its crest in
            // the gap against its crest on the pane, within ten. Where nothing runs through, every px is its own crest.
            if (at(out, y) >= lightest(out, y)) bar = Math.max(bar, between(at(out, y), lightest(inside, y)));
            rows++;
            if (Math.max(between(at(line, y), at(inside, y)), between(at(out, y), at(inside, y))) < 1.03)
              unseen++;
          }
        const edge = 1 - unseen / rows;
        // A shade is drawn in whole steps of 255: 1.25, and what that rounding makes of it.
        if (bar > 1.27)
          bars.push(`${id} ${String(size.width)}: the gap ${bar.toFixed(2)} to 1 against the pane`);
        // A light of the silk may cross the line and be as light as it for a few px.
        if (edge < 0.95)
          edges.push(`${id} ${String(size.width)}: the pane's edge seen on ${edge.toFixed(3)} of it`);
        said.push(`${id} ${String(size.width)} gap ${bar.toFixed(2)} edge seen ${edge.toFixed(3)}`);
      }
    }
  } finally {
    await app.close();
  }
  console.log(said.join('\n'));
  expect(said).toHaveLength(SILK.length * sizes.length);
  expect(bars).toEqual([]);
  expect(edges).toEqual([]);
});
