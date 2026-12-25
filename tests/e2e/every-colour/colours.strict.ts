import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { join } from 'node:path';
import { APPROVED_COLOURS_30, VEIL31 } from '../../../src/shared/appearance/colours/approved-look';
import { launchApp, operatorPage, operatorReady, setUpScreen, type PageGlobals } from '../helpers/helpers';

/*
 * alpha.31: each of the owner's 56 colours chosen in the real operator window, in Pro and in Simple Mode. Every word
 * drawn is read against what is really behind it, and no part of the window may be green, aqua, purple or pink (the jade
 * and the rose of the owner's own two palettes, s52 and s54, are the two named exceptions). Behind the glass of a colour
 * with moving light, the words are read a second time with the light at its strongest: every pool met behind that panel.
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

interface Seen {
  hard: string[];
  banned: string[];
  words: number;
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
    /** What is behind an element: every ground it may be drawn on (a gradient gives each of its colours). */
    const grounds = (from: Element): Rgba[] | null => {
      const stack: Rgba[] = [];
      for (let el: Element | null = from; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.backgroundImage.includes('url(') || el.matches('video, canvas, img')) return null;
        const stops = [...s.backgroundImage.matchAll(/(?:rgba?|color|oklch|oklab)\([^)]+\)/gu)].flatMap(
          (m) => read(m[0]) ?? [],
        );
        const colour = read(s.backgroundColor);
        const solid = colour && colour[3] >= 0.99;
        if (stops.length >= 4) {
          const each: Rgba[] = [];
          for (let i = 0; i < stops.length; i += 4) each.push(stops.slice(i, i + 4) as Rgba);
          if (each.every((c) => c[3] >= 0.99))
            return each.map((c) => stack.reduceRight((u, t) => over(t, u), c));
        }
        if (solid) return [stack.reduceRight((u, t) => over(t, u), colour)];
        if (colour && colour[3] > 0) stack.push(colour);
      }
      return null;
    };
    const nameOf = (el: Element): string =>
      el.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName.toLowerCase();
    const hard = new Set<string>();
    const banned = new Set<string>();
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
      const behind = grounds(el);
      if (!ink || !behind) continue;
      words++;
      const size = Number.parseFloat(s.fontSize);
      const needs = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
      const worst = Math.min(...behind.map((g) => contrast(over(ink, g), g)));
      if (worst < needs - 0.01)
        hard.add(
          `${nameOf(el)} "${el.textContent.trim().slice(0, 24)}" ${worst.toFixed(2)} (needs ${String(needs)})`,
        );
    }
    return { hard: [...hard], banned: [...banned], words };
  });

/** The switch each mode draws. */
const PRO = '[data-testid="simple-mode-switch"]';
const SIMPLE = '[data-testid="simple-leave"]';
let app: ElectronApplication;
let win: Page;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  // Colours glide from one to the next: read once they have arrived.
  await win.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
});
test.afterAll(async () => {
  await app.close();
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
      const seen = await lookAt(win);
      expect(seen.words, `${mode}: words were read`).toBeGreaterThan(10);
      expect.soft(seen.hard, `${mode}: words too faint to read`).toEqual([]);
      if (!OWNERS_OWN.includes(c.id))
        expect.soft(seen.banned, `${mode}: green, aqua, purple or pink`).toEqual([]);
      const light = strongest(c.t);
      if (light) {
        const ground = win.locator('[data-light-ground31]');
        await expect(ground, `${mode}: the moving light has its ground`).toHaveCount(1);
        const paint = (value: string) =>
          ground.evaluate((el, v) => {
            el.style.setProperty('background-color', v, 'important');
            return getComputedStyle(el).backgroundColor;
          }, value);
        const rest = await paint('');
        expect(await paint(light), `${mode}: the strongest light is behind the words`).not.toBe(rest);
        const lit = await lookAt(win);
        await paint('');
        expect(lit.words).toBe(seen.words);
        expect.soft(lit.hard, `${mode}: words too faint where the light ${light} is behind them`).toEqual([]);
      }
      // Kept, passed or not, for the owner to look through.
      await win.screenshot({ path: join('test-results', 'a31-colour-pictures', `${c.id}-${mode}.png`) });
    }
  });
