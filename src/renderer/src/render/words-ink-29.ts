import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';
import type { LtRect29 } from '../../../shared/lt-motion-29/contract';
import { onFontArrival } from './font-arrivals';
import { ltFontArrivals29, ltLogoSquare29 } from './lt-motion-overlay-29';

/*
 * Where a lower third's words are inked (alpha.29, E158): an ornament passing behind them is capped over their glyphs'
 * own ink, not their line box. A line box is the Latin font's: the tops and tails of Gujarati and Hindi vowel signs
 * (and a fallback font's glyphs under a Latin face) reach past it. Each run of text is measured in its own computed
 * font (canvas measureText: its glyphs' ink about the baseline) and placed on its laid-out rect, whose top is the
 * baseline less the primary font's ascent, as CSS lays a line out. Measured where the words land: their per-frame
 * moves are lifted for the measurement, as the alpha.29 overlay's own measure does (measureLtBox29).
 */

/** One line of words, band pixels: its laid-out box, and where its glyphs are inked (null: no glyph). */
export interface WordsInkLine29 {
  readonly box: LtRect29;
  readonly ink: LtRect29 | null;
}
/**
 * The band's words as measured: the band's own size, each [data-lt-line] in order, and where the logo's square and an
 * alpha.29 item's two native faces are laid out (band pixels, free of their per-frame poses; null: none).
 */
export interface WordsInk29 {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly WordsInkLine29[];
  readonly logo: LtRect29 | null;
  readonly accent: LtRect29 | null;
  readonly flare: LtRect29 | null;
}

/** A run of text's ink about its baseline, and its advance, in layout pixels (canvas TextMetrics). */
export interface TextInk29 {
  /** The primary font's ascent: from the top of a laid-out run's rect to its baseline. */
  readonly fontAscent: number;
  readonly ascent: number;
  readonly descent: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}
export type MeasureTextInk29 = (text: string, style: CSSStyleDeclaration) => TextInk29 | null;

/** The ink of text in a computed style, on a 2D canvas; null where there is none to draw on (a test's DOM). */
export function canvasTextInk29(): MeasureTextInk29 | null {
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : null;
  const context = canvas?.getContext('2d') ?? null;
  if (!context) return null;
  const known = new Map<string, TextInk29>();
  return (text, style) => {
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const spacing =
      style.letterSpacing === 'normal' || style.letterSpacing === '' ? '0px' : style.letterSpacing;
    const key = `${font}|${spacing}|${text}`;
    const seen = known.get(key);
    if (seen) return seen;
    context.font = font;
    context.letterSpacing = spacing;
    const m = context.measureText(text);
    const ink: TextInk29 = {
      // Chromium lays a run out on a whole pixel's ascent (sc-guj2's probe against drawn pixels).
      fontAscent: Math.round(m.fontBoundingBoxAscent),
      ascent: m.actualBoundingBoxAscent,
      descent: m.actualBoundingBoxDescent,
      left: m.actualBoundingBoxLeft,
      right: m.actualBoundingBoxRight,
      width: m.width,
    };
    if (known.size >= 256) known.clear();
    known.set(key, ink);
    return ink;
  };
}

/** The words' per-frame paint (moves, scales), lifted for the measurement only (as measureLtBox29's). */
const MOVING = '[data-lt-reviewed-words], [data-lt-unit], [data-lt-word-face]';

const round = (n: number) => Math.round(n * 100) / 100;

/** Where an element is laid out in its offset parent (the band), free of its per-frame pose; null: not laid out. */
const laidOut = (element: HTMLElement | null): LtRect29 | null =>
  element && (element.offsetWidth > 0 || element.offsetHeight > 0)
    ? {
        x: element.offsetLeft,
        y: element.offsetTop,
        width: element.offsetWidth,
        height: element.offsetHeight,
      }
    : null;

function union(a: LtRect29 | null, b: LtRect29): LtRect29 {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * Each [data-lt-line]'s box and its glyphs' ink in `band`, band pixels (its padding box, free of any scale on the way to
 * the screen). null where text cannot be measured (`ink` null: no canvas).
 */
export function measureWordsInk29(
  band: HTMLElement,
  ink: MeasureTextInk29 | null = canvasTextInk29(),
): WordsInk29 | null {
  if (!ink) return null;
  const view = band.ownerDocument.defaultView;
  if (!view) return null;
  const moved = Array.from(band.querySelectorAll<HTMLElement>(MOVING)).filter(
    (element) => element.style.transform !== '',
  );
  const kept = moved.map((element) => element.style.transform);
  for (const element of moved) element.style.transform = 'none';
  try {
    const frame = band.getBoundingClientRect();
    const sx = band.offsetWidth > 0 && frame.width > 0 ? frame.width / band.offsetWidth : 1;
    const sy = band.offsetHeight > 0 && frame.height > 0 ? frame.height / band.offsetHeight : 1;
    const local = (rect: DOMRectReadOnly): LtRect29 => ({
      x: (rect.left - frame.left) / sx - band.clientLeft,
      y: (rect.top - frame.top) / sy - band.clientTop,
      width: rect.width / sx,
      height: rect.height / sy,
    });
    const range = band.ownerDocument.createRange();
    const lines = Array.from(band.querySelectorAll<HTMLElement>('[data-lt-line]'), (line): WordsInkLine29 => {
      let inked: LtRect29 | null = null;
      const walker = band.ownerDocument.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = (node as Text).data;
        const parent = node.parentElement;
        if (text.trim() === '' || !parent) continue;
        const metrics = ink(text, view.getComputedStyle(parent));
        if (!metrics) continue;
        range.selectNodeContents(node);
        for (const fragment of Array.from(range.getClientRects())) {
          const r = local(fragment);
          if (!(r.width > 0) && !(r.height > 0)) continue;
          const baseline = r.y + metrics.fontAscent;
          const x = r.x - Math.max(0, metrics.left);
          const right = r.x + r.width + Math.max(0, metrics.right - metrics.width);
          const y = baseline - metrics.ascent;
          inked = union(inked, { x, y, width: right - x, height: baseline + metrics.descent - y });
        }
      }
      const box = local(line.getBoundingClientRect());
      return {
        box: { x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height) },
        ink: inked && {
          x: round(inked.x),
          y: round(inked.y),
          width: round(inked.width),
          height: round(inked.height),
        },
      };
    });
    return {
      width: band.clientWidth,
      height: band.clientHeight,
      lines,
      logo: ltLogoSquare29(band),
      accent: laidOut(band.querySelector<HTMLElement>('[data-lt-reviewed-accent]')),
      flare: laidOut(band.querySelector<HTMLElement>('[data-lt-reviewed-flare]')),
    };
  } finally {
    moved.forEach((element, i) => {
      element.style.transform = kept[i] ?? '';
    });
  }
}

const sameRect = (a: LtRect29 | null, b: LtRect29 | null) =>
  a === b ||
  (a !== null && b !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export function sameWordsInk29(a: WordsInk29 | null, b: WordsInk29 | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.width === b.width &&
      a.height === b.height &&
      sameRect(a.logo, b.logo) &&
      sameRect(a.accent, b.accent) &&
      sameRect(a.flare, b.flare) &&
      a.lines.length === b.lines.length &&
      a.lines.every(
        (line, i) =>
          sameRect(line.box, b.lines[i]?.box ?? null) && sameRect(line.ink, b.lines[i]?.ink ?? null),
      ))
  );
}

/**
 * The band's words' ink while `enabled`, measured after each drawing whose `key` changed, when the band resizes and when
 * a face of `font` arrives; null before, while not enabled, and where text cannot be measured.
 */
export function useWordsInk29(
  band: RefObject<HTMLElement | null>,
  enabled: boolean,
  key: string,
  font: string | null,
): WordsInk29 | null {
  const [ink, setInk] = useState<WordsInk29 | null>(null);
  useLayoutEffect(() => {
    const element = band.current;
    if (!enabled || !element) return;
    const measure = () => {
      const next = measureWordsInk29(element);
      setInk((previous) => (sameWordsInk29(previous, next) ? previous : next));
    };
    measure();
    const unheard = onFontArrival(ltFontArrivals29(font), measure);
    if (typeof ResizeObserver !== 'function') return unheard;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      unheard();
      observer.disconnect();
    };
  }, [band, enabled, key, font]);
  return enabled ? ink : null;
}

/** How far a line's ink reaches past each edge of `inner` (top, right, bottom, left; 0 where it stays inside). */
export function inkReach29(
  ink: readonly (LtRect29 | null)[],
  inner: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number },
): readonly [number, number, number, number] {
  const drawn = ink.filter((r): r is LtRect29 => r !== null);
  const reach = (n: number) => Math.max(0, Math.ceil(n * 100) / 100);
  return [
    reach(Math.max(0, ...drawn.map((r) => inner.top - r.y))),
    reach(Math.max(0, ...drawn.map((r) => r.x + r.width - inner.right))),
    reach(Math.max(0, ...drawn.map((r) => r.y + r.height - inner.bottom))),
    reach(Math.max(0, ...drawn.map((r) => inner.left - r.x))),
  ];
}

/** One line's ink grown by `pad` on every side (a step of rounding: a laid-out ascent is whole pixels). */
export function paddedInk29(ink: LtRect29, pad: number): LtRect29 {
  return { x: ink.x - pad, y: ink.y - pad, width: ink.width + 2 * pad, height: ink.height + 2 * pad };
}

/** Rects in an element's own pixels, from band pixels: the element laid out at `at` in the band. */
export function inkFrom29(rects: readonly LtRect29[], at: LtRect29 | null): LtRect29[] {
  return at ? rects.map((r) => ({ ...r, x: r.x - at.x, y: r.y - at.y })) : [...rects];
}

const cssPx = (n: number): string => `${String(Math.round(n * 100) / 100)}px`;

/**
 * An ornament's mask: the whole of it, less `1 - share` of it over each of `rects` (its own pixels, from its top-left),
 * as one layer so pieces meeting there never add up past it; with `cut`, none of it over that rect (a logo's square).
 * Undefined where it keeps all its strength (share 1, or no rect): then nothing is added.
 */
export function wordsInkMask29(
  rects: readonly LtRect29[],
  share: number,
  cut: LtRect29 | null = null,
): CSSProperties | undefined {
  const veiled = share < 1 ? rects : [];
  if (veiled.length === 0 && !cut) return undefined;
  const alpha = String(Math.round((1 - Math.max(0, share)) * 10000) / 10000);
  const layers = [
    ...veiled.map((r) => ({ r, veil: `rgba(0, 0, 0, ${alpha})` })),
    ...(cut ? [{ r: cut, veil: '#000' }] : []),
  ];
  return {
    maskImage: [
      'linear-gradient(#000, #000)',
      ...layers.map(({ veil }) => `linear-gradient(${veil}, ${veil})`),
    ].join(', '),
    maskSize: ['100% 100%', ...layers.map(({ r }) => `${cssPx(r.width)} ${cssPx(r.height)}`)].join(', '),
    maskPosition: ['0 0', ...layers.map(({ r }) => `${cssPx(r.x)} ${cssPx(r.y)}`)].join(', '),
    maskRepeat: 'no-repeat',
    maskComposite: ['subtract', ...layers.map(() => 'add')].join(', '),
  };
}
