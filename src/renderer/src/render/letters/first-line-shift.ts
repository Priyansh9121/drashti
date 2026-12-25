import { useMemo, useSyncExternalStore } from 'react';
import {
  chromiumFirstBaseline,
  deckFirstLineShift,
  type FontHeights,
  type LineLook,
} from '../../../../shared/messages-and-timers/first-line';
import type { TextElement, TextRun } from '../../../../shared/slides/model';
import {
  cutLineHeight,
  sourceFitScale,
  sourceLineCut,
  sourceRunScale,
} from '../../../../shared/decks/source-fit';
import { type DrawnLine, drawnLines } from '../../../../shared/words/text-lists';
import { boxArrivals, useFontArrivals } from './font-arrivals';
import { fontFamilyFor } from './fonts';

/*
 * X20 (h-run6, Session 59): a deck's own box draws its first line where PowerPoint puts it (shared/messages-and-timers/first-line.ts, from
 * real-PowerPoint run 6), on the screens and in the slide editor alike. CSS lays a box's lines out with half their
 * leading above each font's own heights; PowerPoint does not (4-5 pt apart under 150%, 80% or exact spacing, 1-2 pt
 * single spaced). Its words are moved, all together, by the difference: drawn moved, laid out as before, so the lines'
 * gaps, the words' sizes and the box's fit (render/letters/shrink-to-fit.ts measures the layout) stay as they are. A box made in
 * Drashti draws as it always has.
 */

/** A run's size in the box as the screens draw it (SlideView's ownSize: PowerPoint's own shrink, run by run). */
function drawnSize(px: number, el: TextElement): number {
  const share = sourceRunScale(el, px);
  return share === 1 ? px : Math.round(px * share * 10_000) / 10_000;
}

/** A drawn line as CSS lays it out: its first words' font, the line's size and its height (slide px at `fit`). */
function lineLook(
  line: DrawnLine,
  el: TextElement,
  heightsOf: (family: string) => FontHeights | null,
  fit: number,
): LineLook | null {
  const first: Omit<TextRun, 'text'> = line.pieces[0]?.run ?? line.end ?? {};
  // As ListedRuns sizes the line: its largest run's size where every run on it has one, else the box's.
  const sized = line.pieces.length > 0 ? line.pieces.map((p) => p.run.size) : [line.end?.size];
  const sizes = sized.filter((px): px is number => px !== undefined);
  const lineSize = sizes.length > 0 && sizes.length === sized.length ? Math.max(...sizes) : undefined;
  const size = drawnSize(lineSize ?? el.style.fontSize, el);
  const paragraph = first.paragraph;
  const multiple = cutLineHeight(paragraph?.lineHeight ?? el.style.lineHeight, sourceLineCut(el.style));
  const height = paragraph?.lineHeightPx ?? multiple * size;
  const font = heightsOf(fontFamilyFor(first.font ?? el.style.fontFamily, first.lang ?? el.lang));
  if (!font || !(size > 0) || !(height > 0)) return null;
  return { font, size: size * fit, line: height * fit };
}

/**
 * How many of the screen's own pixels there are to each of the page's, where the page lays its lines out in whole ones
 * of the screen's: Chromium. A browser on another engine (an iPad's Safari) rounds in the page's own: one to each.
 */
export function layoutDensity(): number {
  const page = globalThis as { navigator?: { userAgent?: string }; devicePixelRatio?: number };
  const chromium = /\bChrom(?:e|ium)\//u.test(page.navigator?.userAgent ?? '');
  const density = (chromium ? page.devicePixelRatio : undefined) ?? 0;
  return density > 0 ? density : 1;
}

/** The deck's boxes to draw again when the density changes: Windows' scaling, or a screen of another one. */
const boxes = new Set<() => void>();
let asked = false;
/** One question for all of them, asked anew of each density: a page is only told that it no longer is the one asked of. */
function askDensity(): void {
  asked = true;
  const is = matchMedia(`(resolution: ${String(devicePixelRatio)}dppx)`);
  const changed = () => {
    askDensity();
    for (const draw of boxes) draw();
  };
  is.addEventListener('change', changed, { once: true });
}
function hearDensity(draw: () => void): () => void {
  if (!asked) askDensity();
  boxes.add(draw);
  return () => boxes.delete(draw);
}
const hearNothing = () => () => undefined;

/**
 * How far a deck box's words move down from where CSS lays them out (unfitted slide px; up when negative), or
 * undefined for a box that draws as it always has: one made in Drashti, one without a deck's paragraphs, one set
 * vertically. `density`: layoutDensity's.
 */
export function deckWordsShift(
  el: TextElement,
  heightsOf: (family: string) => FontHeights | null,
  density = 1,
): number | undefined {
  if (el.sourceShapeId === undefined || !el.runs?.some((run) => run.paragraph)) return undefined;
  if (el.style.writingMode) return undefined;
  const lines = drawnLines(el.runs);
  // A deck's empty last paragraph draws as a line (SlideView's ListedRuns), in the look of the line before it.
  const tail = lines.at(-1);
  const before = lines.at(-2);
  if (lines.length > 1 && tail?.pieces.length === 0) {
    if (before?.end?.paragraph) tail.end = before.end;
    else lines.pop();
  }
  const firstLine = lines[0];
  const lastLine = lines.at(-1);
  if (!firstLine || !lastLine) return undefined;
  // Worked out at the size the box is drawn (Chromium rounds a font's heights to whole pixels there): PowerPoint's own
  // shrink where the box fits at it (render/letters/shrink-to-fit.ts starts from it), else its full size; then given back
  // unfitted, as the box's fit (--fit) scales it.
  const fit = el.style.shrinkToFit === true ? (sourceFitScale(el) ?? 1) : 1;
  const first = lineLook(firstLine, el, heightsOf, fit);
  const last = lineLook(lastLine, el, heightsOf, fit);
  if (!first || !last) return undefined;
  const laidOut = (font: FontHeights, size: number, line: number) =>
    chromiumFirstBaseline(font, size, line, density);
  const shift = deckFirstLineShift(el.style.verticalAlign, first, last, laidOut) / fit;
  return Number.isFinite(shift) ? Math.round(shift * 1000) / 1000 : undefined;
}

const measured = new Map<string, FontHeights>();
let canvas: CanvasRenderingContext2D | null | undefined;

/**
 * A CSS font list's own heights above and below its baseline, as shares of its size, as this page draws it: its first
 * font this computer has (the one CSS sizes a line by). Kept once that font is ready; a bundled font still on its way
 * is measured again later.
 */
export function fontHeightsOf(family: string): FontHeights | null {
  const kept = measured.get(family);
  if (kept) return kept;
  // A page without a document (words drawn to markup in a test) measures nothing: its boxes draw as they always have.
  if (typeof document === 'undefined') return null;
  if (canvas === undefined) canvas = document.createElement('canvas').getContext('2d');
  if (!canvas) return null;
  const font = `1000px ${family}`;
  canvas.font = font;
  const metrics = canvas.measureText('H');
  const heights = {
    ascent: metrics.fontBoundingBoxAscent / 1000,
    descent: metrics.fontBoundingBoxDescent / 1000,
  };
  if (!(heights.ascent > 0) || !(heights.descent >= 0)) return null;
  if (document.fonts.check(font)) measured.set(family, heights);
  return heights;
}

/** A deck box's words' move (unfitted slide px), worked out again as a font they are drawn in arrives. */
export function useDeckWordsShift(el: TextElement): number | undefined {
  const deck = el.sourceShapeId !== undefined;
  // Only a face of one of the box's own fonts (R03, render/letters/font-arrivals.ts): not each of the Lower Thirds studio's
  // faces, which load in every window once it has drawn and drew every deck box again.
  const fonts = useFontArrivals(boxArrivals(el), deck);
  const density = useSyncExternalStore(deck ? hearDensity : hearNothing, layoutDensity, layoutDensity);
  // Again whenever such a font has arrived (`fonts` counts them), as one still on its way measures as its fallback.
  return useMemo(
    () => (deck && fonts >= 0 ? deckWordsShift(el, fontHeightsOf, density) : undefined),
    [el, deck, fonts, density],
  );
}
