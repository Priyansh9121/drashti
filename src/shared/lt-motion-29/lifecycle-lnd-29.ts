/**
 * Shared pure geometry for the lnd lifecycle items (card-lift, name-first): the JSON's shared word crossfade and
 * calm block, the measured reading regions, and the outgoing band mapped into this band. No DOM, clock or random.
 */
import type { LtBox29, LtKey29, LtMotionContext29, LtRect29 } from './contract';
import { ltLoopMs29 } from './contract';

/** LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a…), every item's wordCrossfade.from (outgoing words). */
export const LND_WORDS_FROM_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 300, value: 1 },
  { atMs: 600, value: 0 },
];
/** The same item's wordCrossfade.to (incoming words; readable by the entry's wordDeadlineMs 560). */
export const LND_WORDS_TO_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 300, value: 0 },
  { atMs: 560, value: 1 },
];
/** wordCrossfade.matraPaddingEm: the independent opaque word ground reaches this far round each line. */
export const LND_MATRA_PADDING_EM = 0.35;
/** calm block of both items: takeover is a crossfade of this length; loop period and its opacity ceiling. */
export const LND_CALM_TAKEOVER_MS = 250;
export const LND_CALM_LOOP_PERIOD_MS = 24000;
export const LND_LOOP_OPACITY_MAX = 0.1;
/** Bold takeover length both items author (takeover.durationMs); the calm crossfade rescales its word keys. */
export const LND_TAKEOVER_MS = 600;
/** NOT in the JSON: the approved calm out length (lower-third-live.ts lowerThirdLiveLength, calm = 180). */
export const LND_CALM_OUT_MS = 180;
/** NOT in the JSON: the band's CSS line-height (LowerThirdView), so one em = a measured line box height / 1.25. */
export const LND_LINE_HEIGHT = 1.25;

export const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Tidy numbers for strings: three decimals, never -0. */
export const num = (n: number): string => String(Math.round(n * 1000) / 1000 || 0);

export const rect = (x: number, y: number, width: number, height: number): LtRect29 => ({
  x,
  y,
  width,
  height,
});
export const bandRect = (box: LtBox29): LtRect29 => rect(0, 0, box.width, box.height);
export const lerpRect = (a: LtRect29, b: LtRect29, t: number): LtRect29 =>
  rect(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.width, b.width, t), lerp(a.height, b.height, t));

/** The name line's box (a band without measured lines reads as one whole-band name). */
export const nameRect = (box: LtBox29): LtRect29 => box.lines[0]?.rect ?? bandRect(box);
export const roleRect = (box: LtBox29): LtRect29 | undefined => box.lines[1]?.rect;

/** A line's independent opaque ground: the line box padded by matraPaddingEm on every side, kept in the band. */
export function wordGround(line: LtRect29, box: LtBox29): LtRect29 {
  const pad = (LND_MATRA_PADDING_EM * line.height) / LND_LINE_HEIGHT;
  const x = Math.max(0, line.x - pad);
  const y = Math.max(0, line.y - pad);
  const right = Math.min(box.width, line.x + line.width + pad);
  const bottom = Math.min(box.height, line.y + line.height + pad);
  return rect(x, y, Math.max(0, right - x), Math.max(0, bottom - y));
}

/**
 * The outgoing band in this band's pixels: `band` and `name` where it is drawn, `box` in its own pixels (its lines
 * from its own top-left, as a measured band's are). The view hands it over placed (ltBoxIn29: from.x/from.y, its
 * rects already moved there), so it is placed once, there (sweep A107). A band given with no place stands on this
 * band's bottom-left (lower thirds stand on one bottom edge and start at one left edge).
 */
export interface LndFrom {
  readonly band: LtRect29;
  readonly name: LtRect29;
  readonly box: LtBox29;
}
export function outgoing(ctx: LtMotionContext29): LndFrom {
  const from = ctx.from ?? ctx.box;
  const placed = from.x !== undefined || from.y !== undefined;
  const x = placed ? (from.x ?? 0) : 0;
  const y = placed ? (from.y ?? 0) : ctx.box.height - from.height;
  const box = placed ? ownPixels(from, x, y) : from;
  const name = nameRect(box);
  return {
    band: rect(x, y, box.width, box.height),
    name: rect(name.x + x, name.y + y, name.width, name.height),
    box,
  };
}

/** A placed band in its own pixels: its rects moved back by its place, and no place of its own. */
function ownPixels(box: LtBox29, x: number, y: number): LtBox29 {
  const back = (r: LtRect29): LtRect29 => rect(r.x - x, r.y - y, r.width, r.height);
  return {
    width: box.width,
    height: box.height,
    px: box.px,
    lines: box.lines.map((line) => ({
      rect: back(line.rect),
      words: line.words.map(back),
      graphemes: line.graphemes.map(back),
    })),
  };
}

/** A closed rectangular contour path, starting at the bottom centre and running clockwise (pathLength 1). */
export function rectPath(r: LtRect29): string {
  const x0 = r.x;
  const y0 = r.y;
  const x1 = r.x + r.width;
  const y1 = r.y + r.height;
  const cx = r.x + r.width / 2;
  return `M${num(cx)} ${num(y1)}H${num(x0)}V${num(y0)}H${num(x1)}V${num(y1)}Z`;
}
export const polygon = (points: readonly (readonly [number, number])[]): string =>
  points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');

/** ms since landing -> ms on the bold 12 s loop track; calm runs the same track over its 24 s period. */
export function loopTrackMs(ms: number, ctx: LtMotionContext29, boldPeriodMs: number): number {
  if (ctx.movement !== 'calm') return ltLoopMs29(ms, boldPeriodMs);
  return (ltLoopMs29(ms, LND_CALM_LOOP_PERIOD_MS) * boldPeriodMs) / LND_CALM_LOOP_PERIOD_MS;
}

/** Calm takeover crossfade: the JSON word keys rescaled from the bold 600 ms onto the calm 250 ms. */
export const calmKeys = (keys: readonly LtKey29[]): readonly LtKey29[] =>
  keys.map((k) => ({ atMs: (k.atMs * LND_CALM_TAKEOVER_MS) / LND_TAKEOVER_MS, value: k.value }));
/** Calm out: the landed frame fades whole over the calm out length. */
export const LND_CALM_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: LND_CALM_OUT_MS, value: 0 },
];
