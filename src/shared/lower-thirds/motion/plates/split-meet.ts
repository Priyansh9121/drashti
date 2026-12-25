/**
 * split-meet (LT-ANIMATION-LIFECYCLES-29.json, item sha256 338d33b7…). Owns out / still / takeover.
 * out: thinToParallelRules; takeover: pairedGroundMorph; loop: pairedEdgeDashes.
 * The two reading grounds (name row, role row) are overlay grounds that stand in for the one native panel while
 * the item is thinning or morphing; the native panel is hidden for those phases.
 */
import {
  SPLIT_MEET_DASH_LENGTH,
  SPLIT_MEET_THIN_END,
} from '../../lifecycle/lower-third-lifecycle-split-meet';
import type { LtNode29 } from '../kit/contract';
import {
  clamp01,
  keys,
  lcaDash,
  lcaDashFade,
  lcaFromAt,
  registerLca,
  LCA_HOME,
  type LcaAt,
  type LcaGeo,
  type LcaItem,
} from '../kit/lca-common';
import { lerp } from '../../../lerp';

export const SPLIT_MEET_SHA256 = '338d33b7458442024b320c75a0194d7b4a99c30f1b54750d49dc332e221522ff';
export const SPLIT_MEET_OUT = keys([
  [0, 0],
  [189, 0.7],
  [420, 1],
]);
export const SPLIT_MEET_TAKEOVER = keys([
  [0, 0],
  [270, 0.8],
  [600, 1],
]);
export const SPLIT_MEET_LOOP = keys([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);

/** `at`: how far the grounds stand off this band's own place (a takeover from an outgoing band drawn elsewhere). */
const nameGround = (_g: LcaGeo, w: number, height: number, at: LcaAt = LCA_HOME) => ({
  x: at.x,
  y: at.y,
  width: w,
  height,
});
const roleGround = (g: LcaGeo, w: number, height: number, at: LcaAt = LCA_HOME) => ({
  x: at.x,
  y: g.H - height + at.y,
  width: w,
  height,
});

const item: LcaItem = {
  id: 'split-meet',
  outKeys: SPLIT_MEET_OUT,
  takeoverKeys: SPLIT_MEET_TAKEOVER,
  loopKeys: SPLIT_MEET_LOOP,
  scene: (g) => {
    const edge = (id: string, part: string, y: number, w: number): LtNode29 => ({
      id,
      part,
      kind: 'line',
      stroke: 'text',
      strokeWidth: g.t,
      rest: { x1: 0, y1: y, x2: w, y2: y, opacity: 0 },
    });
    return [
      {
        id: 'nameGround',
        part: 'nameGround',
        kind: 'rect',
        fill: 'ground',
        rest: { ...nameGround(g, g.nameW, g.split), opacity: 0 },
      },
      {
        id: 'roleGround',
        part: 'roleGround',
        kind: 'rect',
        fill: 'ground',
        rest: { ...roleGround(g, g.roleW, g.H - g.split), opacity: 0 },
      },
      edge('edgeName', 'nameGround.outerEdge', g.t / 2, g.nameW),
      edge('edgeRole', 'roleGround.outerEdge', g.H - g.t / 2, g.roleW),
    ];
  },
  out: (v, _t, _wo, g) => {
    // thinToParallelRules: each ground thins towards its own outer edge (name to the top, role to the
    // bottom), leaving two parallel rules (the reviewed line's 3 px); only then do the rules fade.
    const z = clamp01(v / SPLIT_MEET_THIN_END);

    const rule = 1 - clamp01((v - SPLIT_MEET_THIN_END) / (1 - SPLIT_MEET_THIN_END));
    const nameH = lerp(g.split, Math.min(g.split, g.t), z);
    const roleH = lerp(g.H - g.split, Math.min(g.H - g.split, g.t), z);
    return {
      native: { panel: { op: 0 } },
      nodes: [
        { id: 'nameGround', ...nameGround(g, g.nameW, nameH), opacity: rule },
        { id: 'roleGround', ...roleGround(g, g.roleW, roleH), opacity: rule },
      ],
    };
  },
  takeover: ({ v, fade, cut }, g, from) => {
    // pairedGroundMorph: the two grounds share the middle junction and resize independently from the
    // outgoing widths to this item's own; their colour goes from the outgoing look's ground with them (fromInk).
    // They start where the outgoing band is drawn (ctx.from x, y) and are carried home with the morph.
    if (cut) return {};
    const nameW = lerp(from ? from.nameW : g.nameW, g.nameW, v);
    const roleW = lerp(from ? from.roleW : g.roleW, g.roleW, v);
    const at = lcaFromAt(from, v);
    return {
      native: { panel: { op: 0 } },
      nodes: [
        { id: 'nameGround', ...nameGround(g, nameW, g.split, at), opacity: fade, fromInk: clamp01(1 - v) },
        {
          id: 'roleGround',
          ...roleGround(g, roleW, g.H - g.split, at),
          opacity: fade,
          fromInk: clamp01(1 - v),
        },
      ],
    };
  },
  loop: (v, dim) => {
    // pairedEdgeDashes: a short dash on each ground's outer edge, travelling in opposite directions.
    const h = SPLIT_MEET_DASH_LENGTH / 2;
    const a = lerp(h, 1 - h, v);
    const b = lerp(h, 1 - h, 1 - v);
    const o = lcaDashFade(v, dim);
    return {
      nodes: [
        { id: 'edgeName', ...lcaDash(a - h, a + h, o) },
        { id: 'edgeRole', ...lcaDash(b - h, b + h, o) },
      ],
    };
  },
};

export const splitMeetMotion = registerLca(item, SPLIT_MEET_SHA256);
