/**
 * The band's measure for the alpha.29 lower-third motions (contract LtBox29), and the words' real ink (E119, E158).
 * Pure DOM, no React: LtMotionOverlay29's module re-exports measureLtBox29, and LowerThirdView can ask any element for
 * the ink of its words (measureTextInk29).
 *
 * A cluster is measured twice: its advance box (the Range rect over it: its advance, and the height of the line's own
 * first font) and its real ink (canvas measureText of the cluster in its element's computed font, so a fallback face
 * draws it there as it does on the page). shared/lower-thirds/motion/ground/ink-box.ts turns the two into the contract's ink boxes.
 * The ink is the outline with the raster's fringe (a pixel) round it. Where a canvas cannot be had (the unit project's
 * fake layout), the ink is not measured and the rects are the advance boxes, as before.
 */
import type { LtBox29, LtLineBox29, LtRect29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import {
  inkBoxes29,
  inkUnion29,
  wordInkBoxes29,
  type LtClusterMeasure29,
} from '../../../../../shared/lower-thirds/motion/ground/ink-box';
import { joinConjuncts } from '../../../../../shared/words/text';

const round = (n: number) => Math.round(n * 100) / 100;
const roundRect = (r: LtRect29): LtRect29 => ({
  x: round(r.x),
  y: round(r.y),
  width: round(r.width),
  height: round(r.height),
});

interface Segment {
  index: number;
  segment: string;
  isWordLike?: boolean;
}
function segmentsOf(text: string, granularity: 'word' | 'grapheme', locale?: string): Segment[] {
  if (typeof Intl.Segmenter !== 'function') return [];
  const all = new Intl.Segmenter(locale === '' ? undefined : locale, { granularity }).segment(text);
  // Conjuncts whole on an engine before Unicode 15.1 too, as the view's letter units (cutIntoUnits).
  return granularity === 'grapheme' ? joinConjuncts(all) : Array.from(all);
}

/** A rect on the screen in the frame's own pixels (see measureLtBox29). */
type Local = (rect: DOMRectReadOnly) => LtRect29;

/** The frame's own pixels: relative to its padding box and free of any scale on the way to the screen. */
function localTo(frame: HTMLElement): Local {
  const drawn = frame.getBoundingClientRect();
  const sx = frame.offsetWidth > 0 && drawn.width > 0 ? drawn.width / frame.offsetWidth : 1;
  const sy = frame.offsetHeight > 0 && drawn.height > 0 ? drawn.height / frame.offsetHeight : 1;
  return (rect) => ({
    x: round((rect.left - drawn.left) / sx - frame.clientLeft),
    y: round((rect.top - drawn.top) / sy - frame.clientTop),
    width: round(rect.width / sx),
    height: round(rect.height / sy),
  });
}

// ---- ink ----------------------------------------------------------------------------------------------------------

/** One cluster's ink in band pixels, from its element (whose computed font draws it) and its advance box. */
type InkMeter = (element: Element, segment: string, advance: LtRect29) => LtRect29 | null;

const contexts = new WeakMap<Document, CanvasRenderingContext2D | null>();
/** A 2D canvas of the page's own document (its @font-face faces are the page's), or null where there is none. */
function contextOf(document: Document): CanvasRenderingContext2D | null {
  if (contexts.has(document)) return contexts.get(document) ?? null;
  let context: CanvasRenderingContext2D | null;
  try {
    context = document.createElement('canvas').getContext('2d');
  } catch {
    // no canvas here (the unit project's fake layout)
    context = null;
  }
  contexts.set(document, context);
  return context;
}

/**
 * The line's own ascent as layout sets it: a text box's top is this far above its baseline. Chromium lays a line's
 * font out at whole-pixel ascent and descent (measured: lt-measure-29 probe, SC-GUJ2-INK-REPORT.md).
 */
const layoutAscent = (ascent: number) => Math.round(ascent);

/**
 * The raster's fringe past a glyph's outline, band px. measureText gives the outline; the page draws it on a
 * whole-pixel baseline and antialiases its edges, so its drawn pixels reach past that outline (probe: pixels darker
 * than mid-grey against the canvas outline, median 0.5 px, p95 1.0 px, SC-GUJ2-INK-REPORT.md). The ink takes it in.
 */
const RASTER_FRINGE = 1;

/** The page's ink meter: canvas measureText in each element's computed font. Null without a canvas or styles. */
function inkMeterOf(document: Document): InkMeter | null {
  const view = document.defaultView;
  const context = contextOf(document);
  if (!view || !context) return null;
  const fonts = new Map<Element, { font: string; lang: string } | null>();
  const fontOf = (element: Element) => {
    if (!fonts.has(element)) {
      const style = view.getComputedStyle(element);
      const caps = style.fontVariantCaps === 'small-caps' ? 'small-caps ' : '';
      const font = `${style.fontStyle} ${caps}${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const lang = (element.closest('[lang]')?.getAttribute('lang') ?? '').trim();
      fonts.set(element, style.fontSize && style.fontFamily ? { font, lang } : null);
    }
    return fonts.get(element) ?? null;
  };
  return (element, segment, advance) => {
    const font = fontOf(element);
    if (!font) return null;
    context.font = font.font;
    // The canvas's own language (Chromium 135+), so a face's language forms are the ones the page draws.
    if ('lang' in context) Object.assign(context, { lang: font.lang || 'inherit' });
    const m = context.measureText(segment);
    const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    if (!(width > 0) || !(height > 0)) return null;
    // The canvas is in the element's CSS pixels; a box drawn at another scale (a transform between it and the band)
    // shows in the advance box's height against the font's own.
    const fontHeight = layoutAscent(m.fontBoundingBoxAscent) + Math.round(m.fontBoundingBoxDescent);
    const ratio = fontHeight > 0 ? advance.height / fontHeight : 1;
    const k = Math.abs(ratio - 1) > 0.03 && ratio > 0.25 && ratio < 4 ? ratio : 1;
    const baseline = advance.y + k * layoutAscent(m.fontBoundingBoxAscent);
    return {
      x: advance.x - k * m.actualBoundingBoxLeft - RASTER_FRINGE,
      y: baseline - k * m.actualBoundingBoxAscent - RASTER_FRINGE,
      width: k * width + 2 * RASTER_FRINGE,
      height: k * height + 2 * RASTER_FRINGE,
    };
  };
}

// ---- one line -----------------------------------------------------------------------------------------------------

interface TextPiece {
  readonly node: Text;
  readonly start: number;
}

/** A line's text, its clusters (no spaces) with their advance boxes and ink, and a Range rect over any of its runs. */
function clustersIn(
  element: HTMLElement,
  local: Local,
  meter: InkMeter | null,
): {
  text: string;
  clusters: (LtClusterMeasure29 & { segment: string })[];
  rectOf: (from: number, to: number) => LtRect29 | null;
} {
  const document = element.ownerDocument;
  const texts: TextPiece[] = [];
  let text = '';
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const own = node as Text;
    texts.push({ node: own, start: text.length });
    text += own.data;
  }
  const locate = (offset: number, start: boolean): { node: Text; offset: number } | null => {
    for (const piece of texts) {
      const end = piece.start + piece.node.data.length;
      if (offset >= piece.start && (start ? offset < end : offset <= end))
        return { node: piece.node, offset: offset - piece.start };
    }
    return null;
  };
  const range = document.createRange();
  const rectOf = (from: number, to: number): LtRect29 | null => {
    const a = locate(from, true);
    const b = locate(to, false);
    if (!a || !b) return null;
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    return local(range.getBoundingClientRect());
  };
  const clusters = segmentsOf(text, 'grapheme', element.lang)
    .filter((s) => s.segment.trim() !== '')
    .flatMap((s) => {
      const advance = rectOf(s.index, s.index + s.segment.length);
      if (!advance) return [];
      const owner = locate(s.index, true)?.node.parentElement ?? null;
      const ink = meter && owner ? meter(owner, s.segment, advance) : null;
      return [{ segment: s.segment, advance, ink }];
    });
  return { text, clusters, rectOf };
}

/**
 * One line's box, whole words and whole grapheme clusters (Gujarati clusters stay whole), in band pixels. A space is
 * no letter: grapheme n is the view's letter unit n (cutIntoUnits), with no cell or dash in a word gap. Graphemes and
 * words are ink boxes (ink-box.ts): a ground laid under them holds every glyph, fallback faces' tails and tops too.
 */
function measureLine(line: HTMLElement, local: Local, meter: InkMeter | null): LtLineBox29 {
  const { text, clusters, rectOf } = clustersIn(line, local, meter);
  const boxes = inkBoxes29(clusters);
  const words = segmentsOf(text, 'word', line.lang)
    .filter((s) => s.isWordLike === true)
    .flatMap((s) => rectOf(s.index, s.index + s.segment.length) ?? []);
  return {
    rect: local(line.getBoundingClientRect()),
    words: wordInkBoxes29(words, clusters, boxes).map(roundRect),
    graphemes: boxes.map(roundRect),
  };
}

/** The words' per-frame paint (moves, scales), lifted for the measurement only: words are measured where they land. */
const MOVING = '[data-lt-reviewed-words], [data-lt-unit], [data-lt-word-face]';

/** Runs `measure` with the words' per-frame transforms lifted, and puts them back. */
function landed<T>(band: HTMLElement, measure: () => T): T {
  const moved = Array.from(band.querySelectorAll<HTMLElement>(MOVING)).filter(
    (element) => element.style.transform !== '',
  );
  const kept = moved.map((element) => element.style.transform);
  for (const element of moved) element.style.transform = 'none';
  try {
    return measure();
  } finally {
    moved.forEach((element, i) => {
      element.style.transform = kept[i] ?? '';
    });
  }
}

/**
 * The band as measured at commit (and on resize): its client size, one authored 1080p pixel, and per
 * [data-lt-line] its rect, whole words and whole graphemes (their ink boxes), relative to the band and free of any
 * scale on the way to the screen (the ratio of its drawn to its laid-out size).
 */
export function measureLtBox29(band: HTMLElement, px: number): LtBox29 {
  return landed(band, () => {
    const local = localTo(band);
    const meters = new Map<Document, InkMeter | null>();
    const meterOf = (document: Document) => {
      if (!meters.has(document)) meters.set(document, inkMeterOf(document));
      return meters.get(document) ?? null;
    };
    return {
      width: band.clientWidth,
      height: band.clientHeight,
      px,
      lines: Array.from(band.querySelectorAll<HTMLElement>('[data-lt-line]'), (line) =>
        measureLine(line, local, meterOf(line.ownerDocument)),
      ),
    };
  });
}

/**
 * E158: where the words under `root` are actually drawn, in `frame`'s own pixels (its padding box, free of any scale
 * on the way to the screen, as measureLtBox29's): the union of every cluster's real ink, the tops and tails of
 * Gujarati and Hindi vowel signs that pass the line box included. Null where nothing was measured (no canvas, no
 * text). Measure at commit and on resize, as the band is; the words' per-frame paint is lifted for it.
 */
export function measureTextInk29(root: HTMLElement, frame: HTMLElement = root): LtRect29 | null {
  return landed(root, () => {
    const meter = inkMeterOf(root.ownerDocument);
    if (!meter) return null;
    const ink = inkUnion29(clustersIn(root, localTo(frame), meter).clusters);
    return ink ? roundRect(ink) : null;
  });
}
