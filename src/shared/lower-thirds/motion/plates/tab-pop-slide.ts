/**
 * tab-pop-slide (LT-ANIMATION-LIFECYCLES-29.json, item sha256 fd2de358…). Owns out / still / takeover.
 * out: contractIntoTab; takeover: tabConnectionMorph; loop: tabPerimeterRelay.
 * The retained tab is the reviewed 'tab' kind: authored x -46..-12, full band height (lower-third.css), so the
 * tab-bound overlay nodes (perimeter, seam) sit left of the band: the view's overlay must not clip there.
 */
import {
  TAB_CONTRACT_END,
  TAB_EDGE_SEGMENT,
  TAB_EDGES,
  TAB_SQUEEZE_DEPTH,
} from '../../lifecycle/lower-third-lifecycle-tab-pop-slide';
import type { LtNode29 } from '../kit/contract';
import {
  clamp01,
  keys,
  lcaDash,
  lcaDashFade,
  lcaFromAt,
  lcaPoseAt,
  registerLca,
  type LcaGeo,
  type LcaItem,
} from '../kit/lca-common';
import { lerp } from '../../../lerp';

export const TAB_POP_SLIDE_SHA256 = 'fd2de358a68b85455c482101ac061f87b293ba0ac7fdcb352fc8e85c3c8edb33';
export const TAB_POP_SLIDE_OUT = keys([
  [0, 0],
  [189, 0.72],
  [420, 1],
]);
export const TAB_POP_SLIDE_TAKEOVER = keys([
  [0, 0],
  [270, 0.75],
  [600, 1],
]);
export const TAB_POP_SLIDE_LOOP = keys([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);
/** The reviewed 'tab' kind (CSS): left -46, width 34 authored px, full band height. */
export const TAB_LEFT_PX = -46;
export const TAB_WIDTH_PX = 34;
/** NOT IN THE JSON: height of the connection seam bridge as a fraction of the tab height. */
export const TAB_SEAM_HEIGHT = 0.3;
/** NOT IN THE JSON: the bridge between tab and plate is 12 authored px wide (the gap -12..0). */
export const TAB_SEAM_WIDTH_PX = 12;

const tabRect = (g: LcaGeo) => ({ x: TAB_LEFT_PX * g.px, y: 0, w: TAB_WIDTH_PX * g.px, h: g.H });
/**
 * Fraction down the tab at which the plate joins it: the middle of the measured text block, from the band's own top
 * (an outgoing band's rects carry its oy).
 */
const seamAt = (g: LcaGeo) => {
  const last = Math.max(g.nameR.y + g.nameR.height, g.roleR.y + g.roleR.height);
  return clamp01(((g.nameR.y + last) / 2 - g.oy) / g.H);
};
const perimeter = (g: LcaGeo) => {
  const { x, y, w, h } = tabRect(g);
  const total = 2 * (w + h);
  return {
    d: `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`,
    // top, right, bottom, left as [start fraction, length fraction] of the closed stroke
    edges: [
      [0, w / total],
      [w / total, h / total],
      [(w + h) / total, w / total],
      [(2 * w + h) / total, h / total],
    ] as const,
  };
};

const item: LcaItem = {
  id: 'tab-pop-slide',
  outKeys: TAB_POP_SLIDE_OUT,
  takeoverKeys: TAB_POP_SLIDE_TAKEOVER,
  loopKeys: TAB_POP_SLIDE_LOOP,
  scene: (g) => {
    const seamH = TAB_SEAM_HEIGHT * g.H;
    const nodes: LtNode29[] = [
      {
        id: 'ground',
        part: 'toPanel',
        kind: 'rect',
        fill: 'ground',
        rest: { x: 0, y: 0, width: g.W, height: g.H, opacity: 0 },
      },
      {
        id: 'seam',
        part: 'accent',
        kind: 'rect',
        fill: 'accent',
        rest: {
          x: -TAB_SEAM_WIDTH_PX * g.px,
          y: (g.H - seamH) / 2,
          width: TAB_SEAM_WIDTH_PX * g.px,
          height: seamH,
          opacity: 0,
        },
      },
      {
        id: 'perimeter',
        part: 'accent',
        kind: 'path',
        stroke: 'text',
        strokeWidth: g.t,
        rest: { d: perimeter(g).d, opacity: 0 },
      },
    ];
    return nodes;
  },
  out: (v, _t, _wo, _g, landed) => {
    // The plate contracts towards the retained tab (left origin); the tab squeezes once, then dissolves.
    const z = clamp01(v / TAB_CONTRACT_END);
    const dissolve = 1 - clamp01((v - TAB_CONTRACT_END) / (1 - TAB_CONTRACT_END));
    return {
      native: {
        panel: { sx: 1 - z, org: '0% 50%', op: landed.panel },
        accent: {
          sx: 1 - TAB_SQUEEZE_DEPTH * Math.sin(Math.PI * z),
          org: '50% 50%',
          op: dissolve,
          kind: 'tab',
        },
      },
      nodes: [],
    };
  },
  takeover: ({ v, fade, cut }, g, from) => {
    // The tab keeps its place; the seam where it joins the plate slides to the incoming contour while the
    // incoming ground opens out of the tab, left to right.
    if (cut) return { native: { accent: { op: 1, kind: 'tab' } }, nodes: [] };
    // Tab, seam and ground start where the outgoing band is drawn (ctx.from x, y) and are carried home with the
    // morph. A field this phase does not write otherwise is written all through a takeover from a band drawn off
    // this one on that axis (the view keeps a field's last paint), so it lands exactly home.
    const at = lcaFromAt(from, v);
    const offX = from !== undefined && from.ox !== 0;
    const offY = from !== undefined && from.oy !== 0;
    const seamH = TAB_SEAM_HEIGHT * g.H;
    const frac = lerp(from ? seamAt(from) : seamAt(g), seamAt(g), v);
    const y = Math.min(g.H - seamH, Math.max(0, frac * g.H - seamH / 2)) + at.y;
    return {
      native: { panel: { op: 0 }, accent: lcaPoseAt({ op: 1, kind: 'tab' }, at, g.px) },
      // The tab and its seam are the outgoing ones at first and this look's once home (B107).
      inks: { accent: 1 - clamp01(v) },
      nodes: [
        {
          id: 'ground',
          ...(offX && { x: at.x }),
          ...(offY && { y: at.y }),
          opacity: fade,
          clipPath: `inset(0 ${(100 * (1 - clamp01(v))).toFixed(3)}% 0 0)`,
        },
        {
          id: 'seam',
          ...(offX && { x: -TAB_SEAM_WIDTH_PX * g.px + at.x }),
          y,
          opacity: Math.sin(Math.PI * clamp01(v)),
          fromInk: 1 - clamp01(v),
        },
      ],
    };
  },
  loop: (v, dim, g) => {
    // tabPerimeterRelay: one short segment at a time, top -> right -> bottom -> left.
    const s = clamp01(v) * TAB_EDGES.length;
    const edge = Math.min(TAB_EDGES.length - 1, Math.floor(s));
    const local = s - edge;
    const centre = lerp(TAB_EDGE_SEGMENT / 2, 1 - TAB_EDGE_SEGMENT / 2, local);
    const e = perimeter(g).edges[edge] ?? [0, 0];
    const from = e[0] + (centre - TAB_EDGE_SEGMENT / 2) * e[1];
    const to = e[0] + (centre + TAB_EDGE_SEGMENT / 2) * e[1];
    return { nodes: [{ id: 'perimeter', ...lcaDash(from, to, lcaDashFade(local, dim)) }] };
  },
};

export const tabPopSlideMotion = registerLca(item, TAB_POP_SLIDE_SHA256);
