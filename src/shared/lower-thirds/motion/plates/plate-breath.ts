/**
 * plate-breath: lifecycle (keeps the native 'in'; owns out / still / takeover).
 * LT-ANIMATION-LIFECYCLES-29.json item plate-breath, sha256 18ac8ce5ccf545db6535cc892610d5e60b4811eae16cd44b1e832de8b63b07de.
 *
 * The retained entry breathes the plate in and lands a full-height accent bar on its leading (left) edge. Here:
 * - out centreAccentRelease: the accent bar draws in along its length towards its own centre while the ground's
 *   outer edge (top, far end, foot: the sides away from the accent) fades ahead of its interior.
 * - takeover singleContourBreath: one ground contour travels from the old plate's bounds to the new plate's bounds
 *   with one shallow outward swell on the way, under the stationary, crossfading words.
 * - still accentOpacitySwell: only the accent's opacity moves (within loopOpacityMax); ground and words hold.
 */
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
} from '../kit/contract';
import { ltSample29, registerLtMotion29 } from '../kit/contract';
import {
  clamp01,
  lncFromBox,
  lncLoopValue,
  lncNodePaints,
  lncOutMs,
  lncTakeoverWords,
  LNC_LOOP_OPACITY_MAX,
  LNC_OUT_WORD_KEYS,
  ltKeys29,
  n2,
} from '../kit/lifecycle-lnc-kit';
import { reviewedLowerThird } from '../../lower-third';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

export const PLATE_BREATH_SHA256 = '18ac8ce5ccf545db6535cc892610d5e60b4811eae16cd44b1e832de8b63b07de';
export const PLATE_BREATH_OUT_MS = 420;
export const PLATE_BREATH_TAKEOVER_MS = 600;
export const PLATE_BREATH_LOOP_MS = 12000;
/** out: accent+panel.edge centreAccentRelease. */
export const PLATE_BREATH_OUT_KEYS = ltKeys29([
  [0, 0],
  [189, 0.72],
  [420, 1],
]);
/** takeover: shared.contour singleContourBreath. */
export const PLATE_BREATH_TAKEOVER_KEYS = ltKeys29([
  [0, 0],
  [270, 0.76],
  [600, 1],
]);
/** loop: accent accentOpacitySwell. */
export const PLATE_BREATH_LOOP_KEYS = ltKeys29([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);

// NOT IN THE JSON (named for the owner's look):
/** How deep (authored 1080p px) the fading outer edge band of the ground reaches by the end of the out. */
export const PLATE_BREATH_EDGE_PX1080 = 24;
/** The outer edge band fades as (1 - v)^POWER while the interior fades as (1 - v): the edge leads. */
export const PLATE_BREATH_EDGE_FADE_POWER = 2;
/** The single shallow swell of the takeover contour beyond the straight bounds path, authored 1080p px. */
export const PLATE_BREATH_SWELL_PX1080 = 10;
/** Corner radius of the overlay takeover contour, authored 1080p px. */
export const PLATE_BREATH_RADIUS_PX1080 = 6;

const NODE_IDS = ['edge-ring', 'contour'] as const;

const cssPx = (authored: number) => `calc(var(--lt29-pixel, 1px) * ${n2(authored)})`;

/**
 * centreAccentRelease(v): the bar's length scale about its centre, the depth of the faded outer edge band
 * (band px), and the opacities of the band and of the interior ground.
 */
export function plateBreathRelease(box: LtBox29, v: number) {
  const depth1080 = PLATE_BREATH_EDGE_PX1080 * clamp01(v);
  return {
    accentScaleY: 1 - clamp01(v),
    depth1080,
    depth: depth1080 * box.px,
    edgeOpacity: (1 - clamp01(v)) ** PLATE_BREATH_EDGE_FADE_POWER,
    groundOpacity: 1 - clamp01(v),
  };
}

/** The outer edge band: the plate minus its inner rect (inset on top, far end and foot; open on the accent side). */
export function plateBreathRingPath(box: LtBox29, depth: number): string {
  const w = box.width;
  const h = box.height;
  const d = Math.min(depth, h / 2, w);
  // Outer clockwise, inner counter-clockwise: the nonzero rule leaves the band.
  return `M0 0 H${n2(w)} V${n2(h)} H0 Z M0 ${n2(d)} V${n2(h - d)} H${n2(w - d)} V${n2(d)} Z`;
}

/**
 * singleContourBreath(v): the bounds go straight from old to new, swollen outward by sin(pi v) on every side. The
 * old bounds stand at the outgoing band's place (ctx.from x, y), the new at 0, 0.
 */
export function plateBreathContour(from: LtBox29, to: LtBox29, v: number, px: number) {
  const swell = PLATE_BREATH_SWELL_PX1080 * px * Math.sin(Math.PI * clamp01(v));
  return {
    swell,
    x: lerp(from.x ?? 0, to.x ?? 0, v) - swell,
    y: lerp(from.y ?? 0, to.y ?? 0, v) - swell,
    width: lerp(from.width, to.width, v) + 2 * swell,
    height: lerp(from.height, to.height, v) + 2 * swell,
    rx: PLATE_BREATH_RADIUS_PX1080 * px + swell,
  };
}

export function plateBreathValue(
  phase: 'out' | 'takeover' | 'still',
  ms: number,
  ctx: LtMotionContext29,
): number {
  if (phase === 'out') return ltSample29(PLATE_BREATH_OUT_KEYS, lncOutMs(ms, ctx, PLATE_BREATH_OUT_MS));
  if (phase === 'takeover') return ltSample29(PLATE_BREATH_TAKEOVER_KEYS, ms);
  return lncLoopValue(PLATE_BREATH_LOOP_KEYS, ms, ctx, PLATE_BREATH_LOOP_MS);
}

/** accentOpacitySwell(v): the accent eases down by at most loopOpacityMax and swells back to full. */
export const plateBreathAccentOpacity = (v: number) => 1 - LNC_LOOP_OPACITY_MAX * clamp01(v);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const c = plateBreathContour(box, box, 1, box.px);
  return [
    {
      id: 'edge-ring',
      part: 'panel.edge',
      kind: 'path',
      fill: 'ground',
      rest: { opacity: 0, d: plateBreathRingPath(box, 0) },
    },
    {
      id: 'contour',
      part: 'shared.contour',
      kind: 'rect',
      fill: 'ground',
      rest: { opacity: 0, x: c.x, y: c.y, width: c.width, height: c.height, rx: c.rx },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (phase === 'in') return {};
  const { box } = ctx;
  const nodes = lncNodePaints(NODE_IDS);
  if (phase === 'out') {
    if (ctx.reduced)
      return {
        native: { panel: { op: 0 }, accent: { op: 0, kind: 'bar' }, name: { op: 0 }, role: { op: 0 } },
        nodes: nodes.list(),
      };
    const g = plateBreathRelease(box, plateBreathValue('out', ms, ctx));
    const words = ltSample29(LNC_OUT_WORD_KEYS, lncOutMs(ms, ctx, PLATE_BREATH_OUT_MS));
    const d = cssPx(g.depth1080);
    nodes.set('edge-ring', { opacity: g.edgeOpacity, d: plateBreathRingPath(box, g.depth) });
    return {
      native: {
        panel: { op: g.groundOpacity, cl: `inset(${d} ${d} ${d} 0)` },
        accent: { op: 1, kind: 'bar', sy: g.accentScaleY, org: '50% 50%' },
        name: { op: words },
        role: { op: words },
      },
      nodes: nodes.list(),
    };
  }
  if (phase === 'takeover') {
    if (ctx.reduced || ctx.movement === 'calm') {
      const words = ctx.reduced ? { from: 0, to: 1 } : lncTakeoverWords(ms, ctx);
      return {
        native: {
          panel: { op: 1 },
          accent: { op: 1, kind: 'bar' },
          name: { op: words.to },
          role: { op: words.to },
        },
        nodes: nodes.list(),
        fromWords: words.from,
      };
    }
    const v = plateBreathValue('takeover', ms, ctx);
    const words = lncTakeoverWords(ms, ctx);
    const c = plateBreathContour(lncFromBox(ctx), box, v, box.px);
    // The contour is the ground while it travels; at v 1 it lies exactly on the new plate, which takes over. It starts
    // as the outgoing plate: its colour goes from the outgoing look's ground with it.
    const landed = v >= 1;
    nodes.set('contour', {
      opacity: landed ? 0 : 1,
      fromInk: 1 - clamp01(v),
      x: c.x,
      y: c.y,
      width: c.width,
      height: c.height,
      rx: c.rx,
    });
    return {
      native: {
        panel: { op: landed ? 1 : 0 },
        accent: { op: clamp01(v), kind: 'bar' },
        name: { op: words.to },
        role: { op: words.to },
      },
      nodes: nodes.list(),
      fromWords: words.from,
    };
  }
  const accent = ctx.reduced ? 1 : plateBreathAccentOpacity(plateBreathValue('still', ms, ctx));
  return {
    native: { panel: { op: 1 }, accent: { op: accent, kind: 'bar' }, name: { op: 1 }, role: { op: 1 } },
    nodes: nodes.list(),
  };
}

export const PLATE_BREATH_MOTION: LtMotion29 = ltOutFromLoop29({
  id: 'plate-breath',
  kind: 'lifecycle',
  sha256: PLATE_BREATH_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird('plate-breath')?.inMs ?? 900,
  outMs: PLATE_BREATH_OUT_MS,
  takeoverMs: PLATE_BREATH_TAKEOVER_MS,
  loopMs: PLATE_BREATH_LOOP_MS,
  scene,
  frame,
});

registerLtMotion29(PLATE_BREATH_MOTION);
