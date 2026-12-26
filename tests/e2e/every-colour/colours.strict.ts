import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { join } from 'node:path';
import { APPROVED_COLOURS_30, VEIL31 } from '../../../src/shared/appearance/colours/approved-look';
import { contrastRatio, over } from '../../../src/shared/words/contrast';
import { launchApp, operatorPage, operatorReady, setUpScreen, type PageGlobals } from '../helpers/helpers';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { decodePng } from '../helpers/seeing/png-decode';

/*
 * alpha.31: each of the owner's 56 colours chosen in the real operator window, in Pro and in Simple Mode. Every word
 * drawn is read against what is really behind it, and no part of the window may be green, aqua, purple or pink (the jade
 * and the rose of the owner's own two palettes, s52 and s54, are the two named exceptions). Behind the glass of a colour
 * with moving light, the words are read a second time with the light at its strongest: every pool met behind that panel.
 *
 * What a word lies on is read from the style sheet where that says it. Where it does not (letters cut out of metal, the
 * word on the knob of Pro / Simple, all that stands on a picture), it is read from the window drawn without its words:
 * each paint of the letters against each pixel under them.
 */
const OWNERS_OWN = ['s52', 's54'];

/** The window's ground where the light is strongest: `wbg` is what the middle's veil (with five lights, its glass) makes
    of it. */
function strongest(t: (typeof APPROVED_COLOURS_30)[number]['t']): string | null {
  if (t.p1 === 'transparent') return null;
  const [over, much] = t.p4 === 'transparent' ? [t.bg, VEIL31 / 100] : [t.s1, Number.parseFloat(t.pa) / 100];
  const part = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  const back = [1, 3, 5].map((at) => (part(t.wbg, at) - part(over, at) * much) / (1 - much));
  return `rgb(${back.map((v) => String(Math.min(255, Math.max(0, Math.round(v))))).join(' ')})`;
}

/** A word whose ground no style says: the paints of its letters, and the places they stand in. */
interface Unsaid {
  what: string;
  needs: number;
  inks: { colour: string; alpha: number }[];
  places: { x: number; y: number; w: number; h: number }[];
}
interface Seen {
  hard: string[];
  banned: string[];
  words: number;
  unsaid: Unsaid[];
}

/** Every visible word's contrast with its ground, and every banned colour, in the window as drawn. */
const lookAt = (win: Page): Promise<Seen> =>
  win.evaluate(() => {
    type Rgba = [number, number, number, number];
    const one = document.createElement('canvas');
    one.width = one.height = 1;
    const dot = one.getContext('2d', { willReadFrequently: true });
    /** Any colour as CSS writes it: a mixed or an oklch one is said in its own space, never as rgb(). */
    const read = (css: string): Rgba | null => {
      const m = /^rgba?\(([^)]+)\)$/u.exec(css.trim());
      if (m) {
        const [r = 0, g = 0, b = 0, a = 1] = (m[1] ?? '').split(/[\s,/]+/u).map(Number);
        return [r, g, b, a];
      }
      const mixed = /^color\(srgb ([^)]+)\)$/u.exec(css.trim());
      if (mixed) {
        const [r = 0, g = 0, b = 0, a = 1] = (mixed[1] ?? '').split(/[\s/]+/u).map(Number);
        return [r * 255, g * 255, b * 255, a];
      }
      if (!css.trim() || !dot) return null;
      dot.clearRect(0, 0, 1, 1);
      dot.fillStyle = css;
      dot.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = dot.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: Rgba, under: Rgba): Rgba => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
      1,
    ];
    const light = (c: Rgba): number => {
      const [r = 0, g = 0, b = 0] = c.slice(0, 3).map((v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: Rgba, b: Rgba): number => {
      const [x, y] = [light(a), light(b)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const bannedHue = ([r, g, b, a]: Rgba): boolean => {
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      if (a < 0.2 || d < 51) return false;
      const h = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
      return (h >= 70 && h <= 195) || (h >= 255 && h <= 340);
    };
    const stopsOf = (css: string): Rgba[] =>
      [...css.matchAll(/(?:rgba?|color|oklch|oklab)\([^)]+\)/gu)].flatMap((m) => {
        const stop = read(m[0]);
        return stop ? [stop] : [];
      });
    /** What is behind an element: every ground it may be drawn on (a gradient gives each of its colours). */
    const grounds = (from: Element): Rgba[] | null => {
      const stack: Rgba[] = [];
      for (let el: Element | null = from; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.backgroundImage.includes('url(') || el.matches('video, canvas, img')) return null;
        const each = stopsOf(s.backgroundImage);
        const colour = read(s.backgroundColor);
        const solid = colour && colour[3] >= 0.99;
        if (each.length > 0 && each.every((c) => c[3] >= 0.99))
          return each.map((c) => stack.reduceRight((u, t) => over(t, u), c));
        if (solid) return [stack.reduceRight((u, t) => over(t, u), colour)];
        if (colour && colour[3] > 0) stack.push(colour);
      }
      return null;
    };
    /** The paints of letters that are cut out of a gradient, which goes in the picture without words; null: a plain ink. */
    const cutOutOf = (el: Element): Rgba[] | null => {
      if ((read(getComputedStyle(el).webkitTextFillColor)?.[3] ?? 1) >= 0.99) return null;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.backgroundClip !== 'text') continue;
        a.setAttribute('data-cut-out', '');
        return stopsOf(s.backgroundImage);
      }
      return null;
    };
    /** Drawn under a word and round none: the knob or the pill of a choice, the face of a switch. */
    const pieces = [...document.querySelectorAll('[data-console-choice-pill], [data-switch-face]')].map(
      (el) => el.getBoundingClientRect(),
    );
    const onAPiece = (b: DOMRect): boolean =>
      pieces.some((p) => p.left < b.right && p.right > b.left && p.top < b.bottom && p.bottom > b.top);
    /** Each line of the element's own words that is in sight: the letters' own height, for no letter meets an edge above it. */
    const placesOf = (el: Element, s: CSSStyleDeclaration): Unsaid['places'] => {
      const places: Unsaid['places'] = [];
      if (!dot) return places;
      dot.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      for (const node of el.childNodes) {
        const text = node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '').trim() : '';
        if (!text) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const m = dot.measureText(s.textTransform === 'uppercase' ? text.toUpperCase() : text);
        for (const line of range.getClientRects()) {
          const slack = (line.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
          const [x, w, h] = [line.left, line.width, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent];
          const y = line.top + slack + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent;
          if (w < 2 || x < 0 || y < 0 || x + w > innerWidth || y + h > innerHeight) continue;
          const inSight = [0.02, 0.5, 0.98].every((at) => {
            const hit = document.elementFromPoint(x + w * at, y + h / 2);
            return hit !== null && (hit.contains(el) || el.contains(hit));
          });
          if (inSight) places.push({ x, y, w, h });
        }
      }
      return places;
    };
    const nameOf = (el: Element): string =>
      el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName.toLowerCase();
    const hard = new Set<string>();
    const banned = new Set<string>();
    const unsaid: Unsaid[] = [];
    let words = 0;
    for (const el of document.body.querySelectorAll('*')) {
      if (
        el.closest(
          '[data-testid="scene"], [data-testid="appearance-dialog"], [data-testid="panel-warm-up"], video, img, canvas',
        )
      )
        continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const s = getComputedStyle(el);
      for (const [part, css] of [
        ['ground', s.backgroundColor],
        ['edge', Number.parseFloat(s.borderTopWidth) > 0 ? s.borderTopColor : ''],
        ['words', s.color],
      ] as const) {
        const c = read(css);
        if (c && bannedHue(c)) banned.add(`${nameOf(el)} ${part} ${css}`);
      }
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (!own || el.closest(':disabled, [aria-disabled="true"]')) continue;
      const ink = read(s.color);
      if (!ink) continue;
      const cut = cutOutOf(el);
      const places = placesOf(el, s);
      // Out of sight, no picture has it: then the style sheet's own ground is what there is to go by.
      const behind = places.length > 0 && (cut || onAPiece(box)) ? null : grounds(el);
      if (!behind && places.length === 0) continue;
      words++;
      const size = Number.parseFloat(s.fontSize);
      const needs = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
      const what = `${nameOf(el)} "${el.textContent.trim().slice(0, 24)}"`;
      if (!behind) {
        let through = 1;
        for (let a: Element | null = el; a; a = a.parentElement)
          through *= Number(getComputedStyle(a).opacity);
        const inks = (cut?.length ? cut : [ink]).map(([r, g, b, a]) => ({
          colour: `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`,
          alpha: a * through,
        }));
        unsaid.push({ what, needs, inks, places });
        continue;
      }
      const worst = Math.min(...behind.map((g) => contrast(over(ink, g), g)));
      if (worst < needs - 0.01) hard.add(`${what} ${worst.toFixed(2)} (needs ${String(needs)})`);
    }
    return { hard: [...hard], banned: [...banned], words, unsaid };
  });

/** Those of them that are too faint on the hardest pixel under their letters, in the window drawn without its words. */
async function tooFaint(win: Page, words: readonly Unsaid[]): Promise<string[]> {
  const sheet = await win.addStyleTag({
    content: `*, *::before, *::after { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }
      [data-cut-out] { background-image: none !important; }`,
  });
  const picture = decodePng(await win.screenshot({ scale: 'css', animations: 'disabled' }));
  await sheet.evaluate((el) => {
    (el as Element).remove();
  });
  const { width, height } = picture;
  const rgba = Buffer.from(picture.rgba);
  return words.flatMap(({ what, needs, inks, places }) => {
    const grounds = new Set<string>();
    for (const { x, y, w, h } of places)
      for (let down = Math.floor(y); down < Math.min(height, Math.ceil(y + h)); down++)
        for (let at = Math.floor(x); at < Math.min(width, Math.ceil(x + w)); at++)
          grounds.add(`#${rgba.toString('hex', (down * width + at) * 4, (down * width + at) * 4 + 3)}`);
    const [worst] = [...grounds]
      .flatMap((ground) =>
        inks.map(({ colour, alpha }) => ({
          ratio: contrastRatio(over(colour, alpha, ground), ground),
          on: `${colour} on ${ground}`,
        })),
      )
      .sort((a, b) => a.ratio - b.ratio);
    return worst && worst.ratio < needs - 0.01
      ? [`${what} ${worst.ratio.toFixed(2)}, ${worst.on} (needs ${String(needs)})`]
      : [];
  });
}

/** As a mode opens its knob slides and its words turn, whatever the page's transitions are: read once they have arrived. */
const arrived = (win: Page) =>
  win.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter(
        (a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)),
      );
    await Promise.all(ending.map((a) => a.finished.catch(() => null)));
  });

/** The switch each mode draws. */
const PRO = '[data-testid="simple-mode-switch"]';
const SIMPLE = '[data-testid="simple-leave"]';
let app: ElectronApplication;
let win: Page;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }, undefined, {}, PLAIN_COLOURS));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  // The samples that LIVE draws under its cover as Drashti opens are no one's words: they go by themselves.
  await expect(win.getByTestId('live-preview').locator('[data-warm-up]')).toHaveCount(0, { timeout: 60_000 });
  // Colours glide from one to the next: read once they have arrived.
  await win.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
});
test.afterAll(async () => {
  await app.close();
});

test('metal letters with one faint stop, and a faint word on the knob, are found in the picture', async () => {
  await win.getByTestId('drashti-home').evaluate((home) => {
    home.style.setProperty('--console-wms', '#000000, #ffffff');
    const chosen = document.querySelector<HTMLElement>('[data-console-mode-current]');
    chosen?.style.setProperty('color', 'rgb(255 255 255 / 10%)', 'important');
  });
  await arrived(win);
  const faint = await tooFaint(win, (await lookAt(win)).unsaid);
  await win.getByTestId('drashti-home').evaluate((home) => {
    home.style.removeProperty('--console-wms');
    document.querySelector<HTMLElement>('[data-console-mode-current]')?.style.removeProperty('color');
  });
  expect(faint).toEqual([
    expect.stringMatching(/^drashti-home "Drashti" /u),
    expect.stringMatching(/^app-header "Pro" /u),
  ]);
});

for (const c of APPROVED_COLOURS_30)
  test(`colour ${c.id} ${c.name}: readable everywhere, in Pro and Simple`, async () => {
    // Chosen in Pro Mode: Simple Mode rightly refuses a change of colour, and must draw the one chosen.
    if ((await win.locator(SIMPLE).count()) > 0) await win.locator(SIMPLE).dblclick();
    await expect(win.locator(PRO)).toBeVisible();
    const choose = () =>
      win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), c.id);
    expect(await choose()).toEqual({ ok: true });
    const ground = `rgb(${[1, 3, 5].map((i) => parseInt(c.t.bg.slice(i, i + 2), 16)).join(', ')})`;
    for (const mode of ['pro', 'simple'] as const) {
      if (mode === 'simple') {
        await win.locator(PRO).dblclick();
        await expect(win.locator(SIMPLE)).toBeVisible();
        expect((await choose()).ok, 'Simple Mode keeps the colour as it is').toBe(false);
      }
      await expect
        .poll(() => win.evaluate(() => getComputedStyle(document.body).backgroundColor), {
          message: `${mode}: the window's ground is the one chosen`,
        })
        .toBe(ground);
      if (mode === 'pro') {
        // The gold foil colours have a shaded Next; every other colour's is one flat colour.
        const face = await win
          .getByTestId('show-next')
          .evaluate((el) => getComputedStyle(el).backgroundImage);
        expect
          .soft(face.includes('gradient'), `Next is ${c.t.acbi === 'none' ? 'flat' : 'shiny'}: ${face}`)
          .toBe(c.t.acbi !== 'none');
      }
      await arrived(win);
      const seen = await lookAt(win);
      expect(seen.words, `${mode}: words were read`).toBeGreaterThan(10);
      const pictured = seen.unsaid.filter((word) => word.places.length > 0).map((word) => word.what);
      expect(pictured, `${mode}: the metal letters and the knob's word were read in the picture`).toEqual(
        expect.arrayContaining(
          mode === 'pro'
            ? ['drashti-home "Drashti"', 'app-header "Pro"']
            : ['simple-mode "Drashti"', 'simple-mode "Simple"'],
        ),
      );
      const faint = [...seen.hard, ...(await tooFaint(win, seen.unsaid))];
      expect.soft(faint, `${mode}: words too faint to read`).toEqual([]);
      if (!OWNERS_OWN.includes(c.id))
        expect.soft(seen.banned, `${mode}: green, aqua, purple or pink`).toEqual([]);
      const light = strongest(c.t);
      if (light) {
        const ground = win.locator('[data-light-ground]');
        await expect(ground, `${mode}: the moving light has its ground`).toHaveCount(1);
        const paint = (value: string) =>
          ground.evaluate((el, v) => {
            el.style.setProperty('background-color', v, 'important');
            return getComputedStyle(el).backgroundColor;
          }, value);
        const rest = await paint('');
        expect(await paint(light), `${mode}: the strongest light is behind the words`).not.toBe(rest);
        const lit = await lookAt(win);
        const faint = [...lit.hard, ...(await tooFaint(win, lit.unsaid))];
        await paint('');
        expect(lit.words).toBe(seen.words);
        expect.soft(faint, `${mode}: words too faint where the light ${light} is behind them`).toEqual([]);
      }
      // Kept, passed or not, for the owner to look through.
      await win.screenshot({ path: join('test-results', 'a31-colour-pictures', `${c.id}-${mode}.png`) });
    }
  });
