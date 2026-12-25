/**
 * ticker-band (lifecycle, Pro): keeps its native 'in' (the band runs in under the name; the role lands on it);
 * owns out, still and takeover. LT-ANIMATION-LIFECYCLES-29.json item sha256 ca8c4412…
 *
 * The native role band lives inside the role's own face (it fades with the role), so this item carries an
 * overlay copy of it (p0, accent, exactly the native band's measured geometry) that stays opaque on its own.
 * - out roleBandToSeam: the role words fade first (to value ROLE_CLEAR) over the still opaque band; the band
 *   then narrows onto its lower edge into a thin seam by the authored 0.8 key while the name holds; after it the
 *   seam, the name and the ground clear together.
 * - takeover roleBandContourMorph: the opaque band's rectangle (x, y, width, height, radius) changes from the
 *   outgoing role's measured contour to the incoming one's, under the fixed faces crossfading above it.
 * - loop dottedBandPath: a dim dotted path, the band's reflection, lies under the static role band and its
 *   dots travel along it and back. The role words never scroll.
 */
import {
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
} from '../kit/contract';
import type { LtMotionFrame29, LtMotionPhase29, LtNode29, LtNodeFrame29, LtRect29 } from '../kit/contract';
import {
  calmOrReduced,
  emOf,
  fromPlacePose,
  keys29,
  landedNative,
  lerp,
  lerpRect,
  lineRect,
  LNB_LOOP_OPACITY_MAX,
  loopValue,
  nameRect,
  outFade,
  reviewedInMs,
  stage,
  takeoverWords,
} from '../kit/lnb-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

export const TICKER_BAND_ID = 'ticker-band';
export const TICKER_BAND_SHA256 = 'ca8c44122aa6407393008fc45eb79fa60880920dbdce67677fbbdd93024995fa';
/** JSON out: roleGround roleBandToSeam. */
export const TICKER_BAND_OUT_KEYS = keys29([0, 0], [189, 0.8], [420, 1]);
/** JSON takeover: shared.roleGround roleBandContourMorph. */
export const TICKER_BAND_TAKEOVER_KEYS = keys29([0, 0], [270, 0.78], [600, 1]);
/** JSON loop: roleGround.edge dottedBandPath (period 12000, continuous). */
export const TICKER_BAND_LOOP_KEYS = keys29([0, 0], [6000, 1], [12000, 0]);
export const TICKER_BAND_OUT_MS = 420;
export const TICKER_BAND_TAKEOVER_MS = 600;
export const TICKER_BAND_LOOP_MS = 12000;
/** The out track's 0.8 key (189 ms): the band has become its seam; the name holds until here. */
export const TICKER_BAND_SEAM_COMPLETE = 0.8;

/** The native role band (LowerThirdView, role bar): inset -0.08em -0.25em around the role words, radius 0.07em. */
export const TICKER_BAND_PAD_X_EM = 0.25;
export const TICKER_BAND_PAD_Y_EM = 0.08;
export const TICKER_BAND_RADIUS_EM = 0.07;
/**
 * NOT IN THE JSON: the out value by which the role words have cleared off the band. The lead's ruling for the
 * owner (16 Dec): 0.7, so on the eased out track the role clears at about 63 ms (0.5 cleared it in about 33 ms).
 * The JSON's order still holds: the band narrows only after the role has gone, into its seam by the 0.8 key.
 */
export const TICKER_BAND_ROLE_CLEAR = 0.7;
/** NOT IN THE JSON: the seam's height, 1080p px. */
export const TICKER_BAND_SEAM_PX = 3;
/** NOT IN THE JSON: the dotted path's dot size (stroke width and dash), 1080p px. */
export const TICKER_BAND_DOT_PX = 3;
/** NOT IN THE JSON: the dotted path's dot pitch, 1080p px. */
export const TICKER_BAND_DOT_PITCH_PX = 12;
/** NOT IN THE JSON: the dotted path's distance under the band, 1080p px. */
export const TICKER_BAND_DOT_BELOW_PX = 6;
/** NOT IN THE JSON: how far the dots travel at the loop's peak, 1080p px. */
export const TICKER_BAND_DOT_TRAVEL_PX = 120;

export interface TickerBandRect extends LtRect29 {
  readonly rx: number;
}

/** The role band as the native view draws it, from the measured role line; a zero band when there is no role. */
export function tickerBandRect(box: LtBox29): TickerBandRect {
  const role = lineRect(box, 1);
  if (!role) {
    const name = nameRect(box);
    return { x: name.x, y: name.y + name.height, width: 0, height: 0, rx: 0 };
  }
  const em = emOf(role);
  return {
    x: role.x - TICKER_BAND_PAD_X_EM * em,
    y: role.y - TICKER_BAND_PAD_Y_EM * em,
    width: role.width + 2 * TICKER_BAND_PAD_X_EM * em,
    height: role.height + 2 * TICKER_BAND_PAD_Y_EM * em,
    rx: TICKER_BAND_RADIUS_EM * em,
  };
}

/** roleBandToSeam at an out value: role opacity, the band narrowed onto its lower edge, the final clear. */
export function tickerBandOutGeometry(box: LtBox29, value: number) {
  const band = tickerBandRect(box);
  const roleGone = stage(value, 0, TICKER_BAND_ROLE_CLEAR);
  const narrow = stage(value, TICKER_BAND_ROLE_CLEAR, TICKER_BAND_SEAM_COMPLETE);
  const clear = stage(value, TICKER_BAND_SEAM_COMPLETE, 1);
  const seam = Math.min(band.height, TICKER_BAND_SEAM_PX * box.px);
  const height = lerp(band.height, seam, narrow);
  return {
    role: 1 - roleGone,
    name: 1 - clear,
    band: {
      x: band.x,
      y: band.y + band.height - height,
      width: band.width,
      height,
      rx: Math.min(band.rx, height / 2),
      opacity: band.width > 0 ? 1 - clear : 0,
    },
  };
}

/**
 * roleBandContourMorph at a takeover value: the band between the two measured role contours. The outgoing one stands
 * where the outgoing band is drawn (its measured role line does); an outgoing band with no role starts the band as
 * this one's contour at its place (from x, y).
 */
export function tickerBandMorph(box: LtBox29, from: LtBox29 | undefined, value: number): TickerBandRect {
  const to = tickerBandRect(box);
  const start = !from
    ? to
    : lineRect(from, 1)
      ? tickerBandRect(from)
      : { ...to, x: to.x + (from.x ?? 0), y: to.y + (from.y ?? 0) };
  return { ...lerpRect(start, to, value), rx: lerp(start.rx, to.rx, value) };
}

/** dottedBandPath at a loop value: the dotted line under the band and its dash pattern and travel. */
export function tickerBandDots(box: LtBox29, value: number) {
  const band = tickerBandRect(box);
  const dot = TICKER_BAND_DOT_PX * box.px;
  const y = Math.min(
    band.y + band.height + TICKER_BAND_DOT_BELOW_PX * box.px + dot / 2,
    box.height - dot / 2,
  );
  const x1 = band.x + band.rx;
  const x2 = band.x + band.width - band.rx;
  const length = Math.max(1, x2 - x1);
  const pitch = TICKER_BAND_DOT_PITCH_PX * box.px;
  const f = (n: number) => (n / length).toFixed(5);
  return {
    x1,
    y1: y,
    x2,
    y2: y,
    dashArray: `${f(dot)} ${f(Math.max(0, pitch - dot))}`,
    dashOffset: -(value * TICKER_BAND_DOT_TRAVEL_PX * box.px) / length,
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const box = ctx.box;
  return [
    { id: 'p0', part: 'p0', kind: 'rect', fill: 'accent', rest: { ...tickerBandRect(box), opacity: 0 } },
    {
      id: 'p1',
      part: 'p1',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: TICKER_BAND_DOT_PX * box.px,
      rest: { ...tickerBandDots(box, 0), opacity: 0 },
    },
  ];
}

const NATIVE = landedNative(TICKER_BAND_ID);
const HIDE_BAND: LtNodeFrame29 = { id: 'p0', opacity: 0 };
const HIDE_DOTS: LtNodeFrame29 = { id: 'p1', opacity: 0 };
const hasRole = (box: LtBox29) => lineRect(box, 1) !== null;

function out(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (calmOrReduced(ctx)) {
    const op = outFade(ms);
    return {
      native: { ...NATIVE, panel: { op }, name: { op }, role: { ...NATIVE.role, op } },
      nodes: [HIDE_BAND, HIDE_DOTS],
    };
  }
  const g = tickerBandOutGeometry(ctx.box, ltSample29(TICKER_BAND_OUT_KEYS, ms));
  return {
    native: {
      ...NATIVE,
      panel: { op: g.name },
      name: { op: g.name },
      role: { ...NATIVE.role, op: g.role },
    },
    nodes: [{ id: 'p0', ...g.band }, HIDE_DOTS],
  };
}

function takeover(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const words = takeoverWords(ms, ctx);
  const value = calmOrReduced(ctx) ? 1 : ltSample29(TICKER_BAND_TAKEOVER_KEYS, ms);
  const band = tickerBandMorph(ctx.box, ctx.from, value);
  return {
    // The ground is shared by both bands: it starts where the outgoing band is drawn (ctx.from x, y) and comes to its
    // own place with the band's contour (Calm and Reduced cut to it).
    native: {
      ...NATIVE,
      panel: { op: 1, ...fromPlacePose(ctx, value) },
      name: { op: words.to },
      role: { ...NATIVE.role, op: words.to },
    },
    // The overlay band stays opaque under both word runs (the native band fades with the incoming role face). It
    // starts as the outgoing role's band: its colour goes from the outgoing look's with the contour (Calm and
    // Reduced cut to this item's own, colour too).
    nodes: [{ id: 'p0', ...band, opacity: hasRole(ctx.box) ? 1 : 0, fromInk: 1 - value }, HIDE_DOTS],
    fromWords: words.from,
  };
}

function still(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced || !hasRole(ctx.box)) return { native: NATIVE, nodes: [HIDE_BAND, HIDE_DOTS] };
  const value = loopValue(TICKER_BAND_LOOP_KEYS, TICKER_BAND_LOOP_MS, ms, ctx);
  return {
    native: NATIVE,
    nodes: [HIDE_BAND, { id: 'p1', ...tickerBandDots(ctx.box, value), opacity: LNB_LOOP_OPACITY_MAX }],
  };
}

export const TICKER_BAND_MOTION: LtMotion29 = ltOutFromLoop29({
  id: TICKER_BAND_ID,
  kind: 'lifecycle',
  sha256: TICKER_BAND_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedInMs(TICKER_BAND_ID),
  outMs: TICKER_BAND_OUT_MS,
  takeoverMs: TICKER_BAND_TAKEOVER_MS,
  loopMs: TICKER_BAND_LOOP_MS,
  scene,
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
    if (phase === 'out') return out(ms, ctx);
    if (phase === 'takeover') return takeover(ms, ctx);
    if (phase === 'still') return still(ms, ctx);
    return {};
  },
});
registerLtMotion29(TICKER_BAND_MOTION);
