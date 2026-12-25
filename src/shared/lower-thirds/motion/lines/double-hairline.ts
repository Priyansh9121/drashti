/**
 * double-hairline (LT-ANIMATION-LIFECYCLES-29.json, item sha256 2c3b3d37…). Owns out / still / takeover.
 * out: zipToCorners; takeover: railBoundsMorph; loop: counterphaseHighlights.
 */
import {
  DOUBLE_HAIRLINE_DASH_LENGTH,
  DOUBLE_HAIRLINE_ZIP_END,
} from '../../lifecycle/lower-third-lifecycle-double-hairline';
import type { LtNode29 } from '../kit/contract';
import {
  clamp01,
  keys,
  lcaDash,
  lcaDashFade,
  lcaLineMorph,
  registerLca,
  type LcaGeo,
  type LcaItem,
} from '../kit/lca-common';
import { lerp } from '../../../lerp';

export const DOUBLE_HAIRLINE_SHA256 = '2c3b3d37c57cbd8d5327010848d93c32f93fb6384d8946ec65b67589c6ba47f1';
export const DOUBLE_HAIRLINE_OUT = keys([
  [0, 0],
  [189, 0.7],
  [420, 1],
]);
export const DOUBLE_HAIRLINE_TAKEOVER = keys([
  [0, 0],
  [270, 0.72],
  [600, 1],
]);
export const DOUBLE_HAIRLINE_LOOP = keys([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);
/** The retained entry's own rail offset from the line: authored 1080p px (reviewed pose y -46 / +46). */
export const DOUBLE_HAIRLINE_RAIL_PX = 46;
/** NOT IN THE JSON: radius of the end caps that remain at the corners once the rails have zipped (authored px). */
export const DOUBLE_HAIRLINE_CAP_RADIUS_PX = 2.5;

const rails = (g: LcaGeo) => ({
  up: g.lineYc - DOUBLE_HAIRLINE_RAIL_PX * g.px,
  low: g.lineYc + DOUBLE_HAIRLINE_RAIL_PX * g.px,
});

const item: LcaItem = {
  id: 'double-hairline',
  outKeys: DOUBLE_HAIRLINE_OUT,
  takeoverKeys: DOUBLE_HAIRLINE_TAKEOVER,
  loopKeys: DOUBLE_HAIRLINE_LOOP,
  scene: (g) => {
    const r = rails(g);
    const dash = (id: string, y: number, part: string): LtNode29 => ({
      id,
      part,
      kind: 'line',
      stroke: 'text',
      strokeWidth: g.t,
      rest: { x1: g.lineX0, y1: y, x2: g.lineX1, y2: y, opacity: 0 },
    });
    const cap = (id: string, x: number, y: number, part: string): LtNode29 => ({
      id,
      part,
      kind: 'dot',
      fill: 'accent',
      rest: { cx: x, cy: y, r: DOUBLE_HAIRLINE_CAP_RADIUS_PX * g.px, opacity: 0 },
    });
    return [
      dash('dashUpper', r.up, 'accent'),
      dash('dashLower', r.low, 'flare'),
      cap('capUpper', g.lineX0, r.up, 'accent'),
      cap('capLower', g.lineX1, r.low, 'flare'),
    ];
  },
  out: (v, _t, wo, _g, landed) => {
    // The upper rail zips to the left corner, the lower rail to the right corner (the track's 0.7 key ends the
    // zip); only afterwards do the end caps left at those corners fade.
    const zip = clamp01(v / DOUBLE_HAIRLINE_ZIP_END);
    const cap = 1 - clamp01((v - DOUBLE_HAIRLINE_ZIP_END) / (1 - DOUBLE_HAIRLINE_ZIP_END));
    return {
      native: {
        panel: { op: landed.panel * wo },
        accent: { y: -DOUBLE_HAIRLINE_RAIL_PX, sx: 1 - zip, org: '0% 50%', op: 1, kind: 'line' },
        flare: { y: DOUBLE_HAIRLINE_RAIL_PX, sx: 1 - zip, org: '100% 50%', op: 1, kind: 'line' },
      },
      nodes: [
        { id: 'capUpper', opacity: cap },
        { id: 'capLower', opacity: cap },
      ],
    };
  },
  takeover: ({ v }, g, from) => {
    // railBoundsMorph: both rails stay and move from the outgoing to the incoming upper/lower bounds.
    const own = rails(g);
    const was = from ? rails(from) : own;
    const m = lcaLineMorph(g, from, v);
    const up = lerp(was.up, own.up, v);
    const low = lerp(was.low, own.low, v);
    return {
      native: {
        accent: { x: m.x, y: (up - g.lineYc) / g.px, sx: m.sx, org: m.org, op: 1, kind: 'line' },
        flare: { x: m.x, y: (low - g.lineYc) / g.px, sx: m.sx, org: m.org, op: 1, kind: 'line' },
      },
      // Both rails are the outgoing ones at first and this look's once home (B107).
      inks: { accent: 1 - v, flare: 1 - v },
    };
  },
  loop: (v, dim) => {
    // counterphaseHighlights: one dim highlight per rail, travelling in opposite directions.
    const o = lcaDashFade(v, dim);
    const h = DOUBLE_HAIRLINE_DASH_LENGTH / 2;
    const a = lerp(h, 1 - h, v);
    const b = lerp(h, 1 - h, 1 - v);
    return {
      nodes: [
        { id: 'dashUpper', ...lcaDash(a - h, a + h, o) },
        { id: 'dashLower', ...lcaDash(b - h, b + h, o) },
      ],
    };
  },
};

export const doubleHairlineMotion = registerLca(item, DOUBLE_HAIRLINE_SHA256);
