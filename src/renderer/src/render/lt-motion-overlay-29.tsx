import { createElement, type CSSProperties, type ReactElement } from 'react';
import { joinConjuncts } from '../../../shared/lower-third-animations';
import type {
  LtBox29,
  LtInk29,
  LtLineBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
  LtNodePaint29,
  LtRect29,
} from '../../../shared/lt-motion-29/contract';
import type { ArrivalFilter } from './font-arrivals';
import { facesChange, familiesIn, fontFamilyFor } from './fonts';

/*
 * The view side of the alpha.29 lower-third motions (shared/lt-motion-29/contract.ts), used by LowerThirdView:
 * - LtMotionOverlay29 draws an item's scene(ctx) once, as one <svg> over the band: above the native reading grounds,
 *   below the words and the user's logo (BASICS point 12; the view stacks them);
 * - measureLtBox29 measures the band at commit and on resize only, never per frame;
 * - paintLtFrame29 writes one frame() to the retained nodes: paint only (geometry attributes, opacity, transform,
 *   dashes, clip), from the view's one frame loop.
 */

/** The look's colours, as custom properties the view sets on the lower third (an item never names a colour). */
export const LT_MOTION_INKS_29: Readonly<Record<Exclude<LtInk29, 'none'>, string>> = {
  accent: 'var(--lt29-accent)',
  ground: 'var(--lt29-ground)',
  text: 'var(--lt29-text)',
};
const ink = (value: LtInk29 | undefined) => (!value || value === 'none' ? 'none' : LT_MOTION_INKS_29[value]);

const TAG: Readonly<Record<LtNode29['kind'], string>> = {
  rect: 'rect',
  line: 'line',
  path: 'path',
  ellipse: 'ellipse',
  polygon: 'polygon',
  dot: 'circle',
};
const GEOMETRY = [
  'x',
  'y',
  'width',
  'height',
  'rx',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'ry',
  'd',
  'points',
] as const satisfies readonly (keyof LtNodePaint29)[];

const OVERLAY: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '100%',
  height: '100%',
  overflow: 'visible',
  pointerEvents: 'none',
  zIndex: 1,
};

const stroked = (node: LtNode29) => node.stroke !== undefined && node.stroke !== 'none';

function restStyle(node: LtNode29): CSSProperties {
  const { rest } = node;
  return {
    fill: ink(node.fill),
    stroke: ink(node.stroke),
    transformBox: 'fill-box',
    transformOrigin: rest.origin ?? 'center',
    ...(rest.opacity !== undefined && { opacity: rest.opacity }),
    ...(rest.transform !== undefined && { transform: rest.transform }),
    ...(rest.dashArray !== undefined && { strokeDasharray: rest.dashArray }),
    ...(rest.dashOffset !== undefined && { strokeDashoffset: rest.dashOffset }),
    ...(rest.clipPath !== undefined && { clipPath: rest.clipPath }),
  };
}

/** One scene node as its SVG element, at its rest paint (the view paints its frame before it is shown). */
function NodeElement({ node }: { node: LtNode29 }): ReactElement {
  const geometry: Record<string, string | number> = {};
  for (const key of GEOMETRY) {
    const value = node.rest[key];
    if (value !== undefined) geometry[key] = value;
  }
  return createElement(TAG[node.kind], {
    'data-lt29-node': node.id,
    'data-lt29-part': node.part,
    ...geometry,
    ...(stroked(node) && {
      pathLength: 1,
      vectorEffect: 'non-scaling-stroke',
      strokeLinecap: 'butt',
      ...(node.strokeWidth !== undefined && { strokeWidth: node.strokeWidth }),
    }),
    style: restStyle(node),
  });
}

/**
 * An item's overlay: one <svg> over the band in band pixels (no viewBox: one user unit is one band pixel), with
 * exactly the scene's nodes once the band is measured (none before: never a default box).
 */
export function LtMotionOverlay29({ id, nodes }: { id: string; nodes: readonly LtNode29[] | null }) {
  return (
    <svg data-lt-motion29={id} aria-hidden="true" focusable="false" style={OVERLAY}>
      {nodes?.map((node) => (
        <NodeElement key={node.id} node={node} />
      ))}
    </svg>
  );
}

/** Only what a frame writes; a real SVG element has it, and so does a test's stand-in. */
export interface LtPaintStyle29 {
  opacity: string;
  transform: string;
  transformOrigin: string;
  strokeDasharray: string;
  strokeDashoffset: string;
  clipPath: string;
}
export interface LtPaintable29 {
  readonly style: LtPaintStyle29;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
}
export interface LtMotionTargets29 {
  readonly svg: Element & { readonly style: { opacity: string; transform: string } };
  readonly nodes: ReadonlyMap<string, LtPaintable29>;
}

/** Read once at commit, with the band's other paint targets. */
export function readLtMotionTargets29(band: ParentNode): LtMotionTargets29 | null {
  const svg = band.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
  if (!svg) return null;
  const nodes = new Map<string, LtPaintable29>();
  for (const element of svg.querySelectorAll<SVGElement>('[data-lt29-node]'))
    nodes.set(element.getAttribute('data-lt29-node') ?? '', element);
  return { svg, nodes };
}

const STYLE: readonly (readonly [keyof LtNodePaint29, keyof LtPaintStyle29])[] = [
  ['opacity', 'opacity'],
  ['transform', 'transform'],
  ['origin', 'transformOrigin'],
  ['dashArray', 'strokeDasharray'],
  ['dashOffset', 'strokeDashoffset'],
  ['clipPath', 'clipPath'],
];

/**
 * What a node was last painted with, field by field (sc-pout): a frame compares with it instead of reading the page's
 * attributes and styles back (a read of each field, every frame: particles-gl writes 229 a frame). Only a field never
 * written yet is read back once. Kept per set of targets: every drawing of the view reads new ones, and so starts anew
 * after anything React itself drew on the nodes.
 */
type LtWritten29 = Map<string, string | number>;
const writtenBy = new WeakMap<LtMotionTargets29, Map<LtPaintable29, LtWritten29>>();

/** Write one node's paint: only the fields the frame gives; the rest keep their last paint. */
export function paintLtNode29(element: LtPaintable29, paint: LtNodePaint29, written?: LtWritten29): void {
  for (const key of GEOMETRY) {
    const value = paint[key];
    if (value === undefined) continue;
    const was = written?.get(key);
    if (was === value) continue;
    const text = String(value);
    if (was !== undefined || element.getAttribute(key) !== text) element.setAttribute(key, text);
    written?.set(key, value);
  }
  for (const [key, property] of STYLE) {
    const value = paint[key];
    if (value === undefined) continue;
    const was = written?.get(property);
    if (was === value) continue;
    const text = String(value);
    if (was !== undefined || element.style[property] !== text) element.style[property] = text;
    written?.set(property, value);
  }
}

/** Write one frame() to the retained nodes. An absent node keeps its last paint. */
export function paintLtFrame29(targets: LtMotionTargets29, frame: LtMotionFrame29): void {
  let written = writtenBy.get(targets);
  if (!written) {
    written = new Map();
    writtenBy.set(targets, written);
  }
  for (const node of frame.nodes ?? []) {
    const element = targets.nodes.get(node.id);
    if (!element) continue;
    let mine = written.get(element);
    if (!mine) {
      mine = new Map();
      written.set(element, mine);
    }
    paintLtNode29(element, node, mine);
  }
}

/** Where the view is: its phase, ms into an in or out, ms since landing, and ms into a takeover it is the incoming of. */
export interface LtMotionClock29 {
  readonly phase: 'in' | 'still' | 'out' | 'gone';
  readonly t: number;
  readonly sinceLanding: number;
  readonly takeover?: number | undefined;
}

/** The item's phase and ms for this view moment, or null where it owns none (the reviewed item's own pose then). */
export function ltMotionAt29(
  motion: LtMotion29,
  clock: LtMotionClock29,
): { phase: LtMotionPhase29; ms: number } | null {
  const phase: LtMotionPhase29 | null =
    clock.takeover !== undefined ? 'takeover' : clock.phase === 'gone' ? null : clock.phase;
  if (!phase || !motion.owns.includes(phase)) return null;
  const ms = phase === 'takeover' ? (clock.takeover ?? 0) : phase === 'still' ? clock.sinceLanding : clock.t;
  return { phase, ms: Math.max(0, ms) };
}

const round = (n: number) => Math.round(n * 100) / 100;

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

/**
 * One line's box, whole words and whole grapheme clusters (Gujarati clusters stay whole), in band pixels. A space is
 * no letter: grapheme n is the view's letter unit n (cutIntoUnits), with no cell or dash in a word gap.
 */
function measureLine(line: HTMLElement, local: (rect: DOMRectReadOnly) => LtRect29): LtLineBox29 {
  const document = line.ownerDocument;
  const texts: { node: Text; start: number }[] = [];
  let text = '';
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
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
  const rects = (segments: Segment[]) =>
    segments.flatMap((s) => rectOf(s.index, s.index + s.segment.length) ?? []);
  return {
    rect: local(line.getBoundingClientRect()),
    words: rects(segmentsOf(text, 'word', line.lang).filter((s) => s.isWordLike === true)),
    graphemes: rects(segmentsOf(text, 'grapheme', line.lang).filter((s) => s.segment.trim() !== '')),
  };
}

/** The words' per-frame paint (moves, scales), lifted for the measurement only: words are measured where they land. */
const MOVING = '[data-lt-reviewed-words], [data-lt-unit], [data-lt-word-face]';

/**
 * The band as measured at commit (and on resize): its client size, one authored 1080p pixel, and per
 * [data-lt-line] its rect, whole words and whole graphemes, relative to the band and free of any scale on the way
 * to the screen (the ratio of its drawn to its laid-out size).
 */
export function measureLtBox29(band: HTMLElement, px: number): LtBox29 {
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
      x: round((rect.left - frame.left) / sx - band.clientLeft),
      y: round((rect.top - frame.top) / sy - band.clientTop),
      width: round(rect.width / sx),
      height: round(rect.height / sy),
    });
    return {
      width: band.clientWidth,
      height: band.clientHeight,
      px,
      lines: Array.from(band.querySelectorAll<HTMLElement>('[data-lt-line]'), (line) =>
        measureLine(line, local),
      ),
    };
  } finally {
    moved.forEach((element, i) => {
      element.style.transform = kept[i] ?? '';
    });
  }
}

/**
 * R03 (render/font-arrivals.ts) for the band's measure: the arrivals that can move its words, a face of the look's font
 * (fontFamilyFor's list with no language's, which has every bundled font it ends in) or one that names no face. A
 * studio face that lands after the commit moves the words, and a band across the slide or words that keep their wrap
 * resize nothing the ResizeObserver sees: the scene would stay built on the fallback's rects.
 */
export function ltFontArrivals29(font: string | null): ArrivalFilter {
  const families = familiesIn([fontFamilyFor(font, null)]);
  return (faces) => facesChange(families, faces);
}

/** Two measurements alike (a resize that changed nothing redraws nothing). */
export function sameLtBox29(a: LtBox29 | null, b: LtBox29 | null): boolean {
  return a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));
}

/**
 * One takeover's shared state, held by LowerThirdView for its two pictures: the incoming item (it owns 'takeover'),
 * its context (written by the incoming picture) and the outgoing band (measured by the outgoing picture).
 */
export interface LtOrigin29 {
  readonly x: number;
  readonly y: number;
}
export interface LtTakeoverShare29 {
  readonly motion: LtMotion29;
  /** The outgoing band as measured by the outgoing picture at its commit, and where it is laid out. */
  readonly setFrom: (box: LtBox29 | null, origin: LtOrigin29) => void;
  /** Where the incoming band is laid out (the incoming picture, at its commit). */
  readonly setTo: (origin: LtOrigin29) => void;
  /** The incoming item's own context (the incoming picture, at its commit). */
  readonly setCtx: (ctx: LtMotionContext29 | null) => void;
  /** The incoming item's takeover context: its own, with ctx.from in the incoming band's pixels once measured. */
  readonly context: () => LtMotionContext29 | null;
}

const shift = (rect: LtRect29, x: number, y: number): LtRect29 => ({
  ...rect,
  x: round(rect.x + x),
  y: round(rect.y + y),
});

/** The outgoing band in the incoming band's pixels: its rects translated by the offset between the two bands. */
export function ltBoxIn29(box: LtBox29, from: LtOrigin29, to: LtOrigin29): LtBox29 {
  const x = round(from.x - to.x);
  const y = round(from.y - to.y);
  return {
    ...box,
    x,
    y,
    lines: box.lines.map((line) => ({
      rect: shift(line.rect, x, y),
      words: line.words.map((r) => shift(r, x, y)),
      graphemes: line.graphemes.map((r) => shift(r, x, y)),
    })),
  };
}

export function createLtTakeoverShare29(motion: LtMotion29): LtTakeoverShare29 {
  let from: { box: LtBox29; origin: LtOrigin29 } | null = null;
  let to: LtOrigin29 | null = null;
  let ctx: LtMotionContext29 | null = null;
  return {
    motion,
    setFrom: (box, origin) => {
      from = box ? { box, origin } : null;
    },
    setTo: (origin) => {
      to = origin;
    },
    setCtx: (next) => {
      ctx = next;
    },
    context: () => {
      if (!ctx) return null;
      return from ? { ...ctx, from: ltBoxIn29(from.box, from.origin, to ?? from.origin) } : ctx;
    },
  };
}

/** The incoming item's context for its takeover (see LtTakeoverShare29.context). */
export function ltTakeoverContext29(share: LtTakeoverShare29): LtMotionContext29 | null {
  return share.context();
}

/** Where a band is laid out, free of every transform: its offsets summed up to the page. */
export function ltBandOrigin29(band: HTMLElement): LtOrigin29 {
  let x = 0;
  let y = 0;
  for (
    let part: HTMLElement | null = band;
    part;
    part = part.offsetParent instanceof HTMLElement ? part.offsetParent : null
  ) {
    x += part.offsetLeft;
    y += part.offsetTop;
  }
  return { x, y };
}

/** The outgoing words' opacity at ms into the takeover, as the incoming item says (undefined: it says nothing). */
export function ltTakeoverFromWords29(share: LtTakeoverShare29, ms: number): number | undefined {
  const ctx = ltTakeoverContext29(share);
  return ctx ? share.motion.frame('takeover', Math.max(0, ms), ctx).fromWords : undefined;
}
