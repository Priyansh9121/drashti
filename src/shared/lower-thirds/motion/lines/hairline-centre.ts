/**
 * hairline-centre (LT-ANIMATION-LIFECYCLES-29.json, item sha256 cace46a1…). Owns out / still / takeover.
 * out: scaleY (two colour halves close into the retained hairline); takeover: splitHeightMorph (the hairline
 * persists, the incoming plate halves grow above and below it); loop: bilateralDash (a tiny reflected dash).
 *
 * The takeover's halves are the incoming plate itself (A031): its native panel, clipped to the halves' outer edges, so
 * it ends as the landed plate with nothing to hand over. The overlay halves keep their geometry (the morph the tests
 * pin) and draw nothing then: drawn over the plate, a see-through ground would double, and they would leave a plate
 * the still has none of at the takeover's end.
 */
import { HAIRLINE_DASH_LENGTH } from '../../lifecycle/lower-third-lifecycle-hairline-centre';
import { ltSample29, type LtNode29, type LtNodePaint29 } from '../kit/contract';
import {
  keys,
  lcaDash,
  lcaDashFade,
  lcaFromAt,
  lcaLineMorph,
  lcaPoseAt,
  registerLca,
  LCA_GROUND_IN_KEYS,
  type LcaGeo,
  type LcaItem,
} from '../kit/lca-common';
import { lerp } from '../../../lerp';

export const HAIRLINE_CENTRE_SHA256 = 'cace46a15acdf9c906472f7db9412164fce386619dc4c770487c0898793c7d4e';
export const HAIRLINE_CENTRE_OUT = keys([
  [0, 1],
  [189, 0.28],
  [420, 0],
]);
export const HAIRLINE_CENTRE_TAKEOVER = keys([
  [0, 0],
  [270, 0.8],
  [600, 1],
]);
export const HAIRLINE_CENTRE_LOOP = keys([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);

const upper = (g: LcaGeo, top: number, bottom: number, x = 0): LtNodePaint29 => ({
  x,
  y: top,
  width: g.W,
  height: Math.max(0, bottom - top),
});

const item: LcaItem = {
  id: 'hairline-centre',
  outKeys: HAIRLINE_CENTRE_OUT,
  takeoverKeys: HAIRLINE_CENTRE_TAKEOVER,
  loopKeys: HAIRLINE_CENTRE_LOOP,
  scene: (g) => {
    const line = (id: string): LtNode29 => ({
      id,
      part: 'accent',
      kind: 'line',
      stroke: 'text',
      strokeWidth: g.t,
      rest: { x1: g.lineX0, y1: g.lineYc, x2: g.lineX1, y2: g.lineYc, opacity: 0 },
    });
    return [
      {
        id: 'upper',
        part: 'panel',
        kind: 'rect',
        fill: 'ground',
        rest: { ...upper(g, 0, g.lineY), opacity: 0 },
      },
      {
        id: 'lower',
        part: 'panel',
        kind: 'rect',
        fill: 'ground',
        rest: { ...upper(g, g.lineY + g.t, g.H), opacity: 0 },
      },
      line('dashA'),
      line('dashB'),
    ];
  },
  out: (v, t, _wo, g, landed) => {
    const org = `50% ${(100 * g.lineYc) / g.H}%`;
    const a = ltSample29(LCA_GROUND_IN_KEYS, t);
    // Two colour halves, each closing (scaleY) about the retained hairline.
    const up = g.lineY * v;
    const low = (g.H - g.lineY - g.t) * v;
    return {
      native: {
        panel: { sy: v, org, op: landed.panel },
        accent: { sx: 1, op: 1, kind: 'line' },
      },
      nodes: [
        { id: 'upper', ...upper(g, g.lineY - up, g.lineY), opacity: a },
        { id: 'lower', ...upper(g, g.lineY + g.t, g.lineY + g.t + low), opacity: a },
      ],
    };
  },
  takeover: ({ v, fade, cut }, g, from, landed) => {
    const m = lcaLineMorph(g, from, v);
    // The halves start where the outgoing band is drawn (ctx.from x, y; its hairline, ly, already stands there) and
    // are carried home with the hairline, kept inside this band as it travels.
    const at = lcaFromAt(from, v);
    const ly = lerp(from ? from.lineY : g.lineY, g.lineY, v);
    const topEdge = Math.max(at.y, ly - g.lineY * v);
    const bottomEdge = Math.min(g.H + at.y, ly + g.t + (g.H - g.lineY - g.t) * v);
    const accent = { x: m.x, y: m.y, sx: m.sx, org: m.org, op: 1, kind: 'line' } as const;
    // The hairline is the outgoing one at first and this look's once home (B107).
    const inks = { accent: 1 - v };
    if (cut) return { native: { accent }, inks, nodes: [] };
    // The plate grows from the hairline: shown between the halves' outer edges, whole once they reach the band's.
    // It travels with them (at), so its clip is taken in its own box.
    const pct = (px: number) => `${((100 * px) / g.H).toFixed(4)}%`;
    const top = topEdge - at.y;
    const bottom = bottomEdge - at.y;
    const whole = top <= 0 && bottom >= g.H;
    const plate = {
      op: landed.panel * fade,
      ...(whole ? {} : { cl: `inset(${pct(top)} 0 ${pct(g.H - bottom)} 0)` }),
    };
    return {
      native: { accent, panel: lcaPoseAt(plate, at, g.px) },
      inks,
      nodes: [
        { id: 'upper', ...upper(g, topEdge, ly, at.x), opacity: 0 },
        { id: 'lower', ...upper(g, ly + g.t, bottomEdge, at.x), opacity: 0 },
      ],
    };
  },
  loop: (v, dim) => {
    // bilateralDash: the dash leaves the centre (0.5) towards both ends and returns.
    const half = 0.5 * v;
    const o = lcaDashFade(v, dim);
    const len = HAIRLINE_DASH_LENGTH;
    return {
      nodes: [
        { id: 'dashA', ...lcaDash(0.5 - half - len / 2, 0.5 - half + len / 2, o) },
        { id: 'dashB', ...lcaDash(0.5 + half - len / 2, 0.5 + half + len / 2, o) },
      ],
    };
  },
};

export const hairlineCentreMotion = registerLca(item, HAIRLINE_CENTRE_SHA256);
