import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { VEIL31 } from '../../../../src/shared/appearance/colours/approved-look';
import { activePaint } from './approved-appearance-axis';
import { cssPaint30 } from './css-paint';

/*
 * The window's panels in alpha.31's colours (the owner's "rich movable colours", 23 Dec 2026). A colour with moving light
 * draws each panel in one glass over the ground the light is on, as clear as its own list says (`pa`), and never one
 * glass on another, which would hide the light and change the words' contrast; the middle is glass only over the five
 * strong lights, else a thin veil of the ground's own colour (VEIL31). A colour with no light has solid panels.
 *
 * A colour of glass (the owner's recordings, 25 Dec 2026; styles/glass-material.css) has still silk on that ground: its
 * bar, its columns and the show bar are panes over it, the list's of the ground's own colour, and the middle is the silk
 * itself, with a thin veil over it while something is open, and a close one where panes stand on it: between them the silk
 * is one soft light, never a bright bar.
 */
/** That close veil: the two of the recording let a little more of the silk through. */
const between31 = (id: string) => (id === 's82' || id === 's83' ? '82%' : '88%');

/** The parts read: each column, and the show bar. */
const PANELS = {
  left: '[data-testid="column-left"]',
  middle: '[data-testid="column-middle"]',
  right: '[data-testid="column-right"] > [data-arrangement-slot="live"]',
  bar: '[data-testid="layer-bar"]',
} as const;

/** A fill as the page draws it (a mix, a relative colour, a custom property), from a throwaway element in its body. */
export const filledAs = (win: Page, fill: string) =>
  win.evaluate((f) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = f;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, fill);

/** What is painted behind a part, from it outwards: every fill that is not clear, up to the first solid one. */
export const paintsBehind = (win: Page, selector: string) =>
  win.evaluate((sel) => {
    const fills: string[] = [];
    const part = document.querySelector(sel);
    if (!part) throw new Error(`Missing ${sel}`);
    for (let el: Element | null = part; el; el = el.parentElement) {
      const fill = getComputedStyle(el).backgroundColor;
      if (fill === 'rgba(0, 0, 0, 0)') continue;
      fills.push(fill);
      if (!/^rgba|\//u.test(fill)) break;
    }
    return fills;
  }, selector);

/** Several fills, each as "#rrggbb": outermost first, one painted over the last, as the page would show them. */
export const seenOver = (win: Page, fills: readonly string[]) =>
  win.evaluate(
    (layers) => {
      const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      if (!pixel) throw new Error('No canvas to paint on');
      for (const layer of layers) {
        pixel.fillStyle = layer;
        pixel.fillRect(0, 0, 1, 1);
      }
      const seen = [...pixel.getImageData(0, 0, 1, 1).data];
      if (seen[3] !== 255) throw new Error(`Nothing opaque under ${layers.join(' | ')}`);
      return `#${seen
        .slice(0, 3)
        .map((c) => c.toString(16).padStart(2, '0'))
        .join('')}`;
    },
    [...fills],
  );

/** A key's face, as the window's own light and colour draw it (buttons.css). */
export const keyFace = (win: Page) =>
  win.evaluate(() => {
    const probe = document.createElement('div');
    // The key's own drawing is worked out on a key.
    probe.dataset['variant'] = 'probe';
    probe.style.backgroundImage = 'var(--k3-face)';
    document.body.append(probe);
    const face = getComputedStyle(probe).backgroundImage;
    probe.remove();
    return face;
  });

/**
 * A colour's top bar as the page says it: plain (the two simple ones), one picture of brushed metal
 * (`bar-gold-….webp`), with the colour's own band of light over it where it has one, exactly; or a still colour's own
 * three shades, exactly. One of glass is a pane whose shades are seen through, or solid ones, or its own small picture.
 */
export function barDrawn(id: string): RegExp {
  const paint = activePaint(id);
  const { hdi } = paint;
  if ('mat' in paint) {
    if (hdi.startsWith('var(--silk-'))
      return /^url\("(?:[^"]*\/amber-bar-[^"]+\.webp|data:image\/webp;base64,[^"]+)"\)$/u;
    const drawn = hdi.replace(/#\w{6}|rgba\([^)]*\)/gu, cssPaint30).replace(/,(?! )/gu, ', ');
    return new RegExp(`^${drawn.replace(/[().]/gu, '\\$&')}$`, 'u');
  }
  if (hdi === 'none') return /^none$/u;
  const metal = /--metal31-([a-z]+)/u.exec(hdi)?.[1];
  if (metal !== undefined) {
    const light = hdi
      .slice(0, hdi.indexOf('var(--metal31-'))
      .replace(/rgba\([^)]*\)/gu, cssPaint30)
      .replace(/,(?! )/gu, ', ')
      .replace(/[().]/gu, '\\$&');
    return new RegExp(`^${light}url\\("[^"]*/bar-${metal}-[^"]+\\.webp"\\)$`, 'u');
  }
  const shades = /^linear-gradient\(180deg,(#\w{6}) 0%,(#\w{6}) 46%,(#\w{6}) 100%\)$/u.exec(hdi)?.slice(1);
  if (!shades) throw new Error(`${id}: a top bar of no known kind: ${hdi}`);
  const [top, middle, foot] = shades.map((shade) => cssPaint30(shade).replace(/[()]/gu, '\\$&'));
  return new RegExp(`^linear-gradient\\(${top ?? ''} 0%, ${middle ?? ''} 46%, ${foot ?? ''} 100%\\)$`, 'u');
}

/** What lies under a top bar's picture: the bar's own colour, or nothing in a colour of glass, whose bar is a pane. */
export const barGround = (id: string) => {
  const paint = activePaint(id);
  return 'mat' in paint ? 'rgba(0, 0, 0, 0)' : cssPaint30(paint.hd);
};

/** Every panel's paints, as paintsBehind reads them. */
export async function panelsDrawn(win: Page): Promise<Record<keyof typeof PANELS, string[]>> {
  const [left, middle, right, bar] = await Promise.all(
    [PANELS.left, PANELS.middle, PANELS.right, PANELS.bar].map((part) => paintsBehind(win, part)),
  );
  return { left: left ?? [], middle: middle ?? [], right: right ?? [], bar: bar ?? [] };
}

/** What a panel of this colour is, and its middle: one glass and the ground, or one solid paint. */
export async function panelsOf(win: Page, id: string) {
  const paint = activePaint(id);
  const looks = (await win.locator('html').getAttribute('data-look-motion'))?.split(' ') ?? [];
  const light = looks.includes('light');
  const glass = 'mat' in paint;
  expect(light, `${id}: the light and the smoked glass go together`).toBe(!glass && paint.pa !== '100%');
  const ground = cssPaint30(paint.bg);
  const pane = async (colour: string, share: string) => [
    await filledAs(win, `color-mix(in srgb, ${colour} ${share}, transparent)`),
    ground,
  ];
  const panel = light || glass ? await pane(paint.s1, paint.pa) : [cssPaint30(paint.s1)];
  if (glass) {
    const open = await win
      .locator('[data-testid="column-middle"] > main > [data-today-under]:not(.hidden)')
      .count();
    const shown = '> main > :is([data-today-under]:not(.hidden), [data-testid="centre-playlist"])';
    const panes = await win
      .locator(
        ['[data-testid="playlist-items"]', '> [data-testid="slide-grid"]']
          .map((what) => `[data-testid="column-middle"] ${shown} ${what}`)
          .join(', '),
      )
      .count();
    const middle =
      panes > 0
        ? await pane(paint.bg, between31(id))
        : open > 0
          ? await pane(paint.bg, `max(0%, ${String(VEIL31)}% - ${paint.hp})`)
          : [ground];
    const left = await pane(paint.bg, paint.pa);
    return { light, glass, panel, zones: { left, middle, right: panel, bar: panel } };
  }
  const veil = await filledAs(win, `color-mix(in srgb, ${paint.bg} ${String(VEIL31)}%, transparent)`);
  const middle = !light ? [ground] : looks.includes('blaze') ? panel : [veil, ground];
  return { light, glass, panel, zones: { left: panel, middle, right: panel, bar: panel } };
}
