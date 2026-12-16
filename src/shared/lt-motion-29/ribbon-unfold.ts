/**
 * ribbon-unfold lifecycle (LT-ANIMATION-LIFECYCLES-29.json item sha256 203a6a74...): keeps the native 'in'.
 * out foldToLeadingEdge, takeover edgeUnfold, loop thicknessHighlight.
 */
import type { LtMotion29, LtNode29, LtNodeFrame29 } from './contract';
import {
  RIBBON_EDGE_LOW_OPACITY,
  RIBBON_EDGE_SX,
  RIBBON_FOLD_END,
  RIBBON_UNFOLD_DASH_LENGTH,
  RIBBON_UNFOLD_LIFECYCLE,
} from '../lower-third-lifecycle-ribbon-unfold-29';
import {
  LCB_TRACE_PX,
  clamp01,
  fromAt,
  keysOf,
  lerp,
  lineGround,
  registerLcb,
  uncovered,
  type LcbDef,
} from './lcb-kit';
import { ltGroundCut29 } from './ground-handover';

export const RIBBON_UNFOLD_SHA256 = '203a6a7420cd7a3c6d72ced45f61455b266af18708e01ed752899b671a2600fc';
/** The native bar (the ribbon's thickness edge) is 12 authored px wide. */
export const RIBBON_UNFOLD_BAR_PX = 12;
/** NOT AUTHORED: the unfolding plane's leading fold edge is drawn as an accent line of this opacity and width (1080p px). */
export const RIBBON_UNFOLD_EDGE_OPACITY = 0.5;
export const RIBBON_UNFOLD_EDGE_PX = 2;
const GROUND_IDS = ['nameGround', 'roleGround'] as const;

const def: LcbDef = {
  id: 'ribbon-unfold',
  sha256: RIBBON_UNFOLD_SHA256,
  out: keysOf(RIBBON_UNFOLD_LIFECYCLE.out),
  takeover: keysOf(RIBBON_UNFOLD_LIFECYCLE.takeover),
  loop: keysOf(RIBBON_UNFOLD_LIFECYCLE.loop),
  scene(ctx) {
    const { box } = ctx;
    const nodes: LtNode29[] = [
      {
        id: 'toPanel',
        part: 'p0',
        kind: 'rect',
        fill: 'ground',
        rest: { x: 0, y: 0, width: box.width, height: box.height, opacity: 0 },
      },
    ];
    [0, 1].forEach((i) => {
      const g = lineGround(box, i);
      if (g)
        nodes.push({
          id: GROUND_IDS[i] ?? `ground${String(i)}`,
          part: `p${String(i + 1)}`,
          kind: 'rect',
          fill: 'ground',
          rest: { ...g, opacity: 0 },
        });
    });
    const cx = (RIBBON_UNFOLD_BAR_PX / 2) * box.px;
    nodes.push({
      id: 'edge',
      part: 'p0',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: RIBBON_UNFOLD_EDGE_PX * box.px,
      rest: { x1: box.width, y1: 0, x2: box.width, y2: box.height, opacity: 0 },
    });
    nodes.push({
      id: 'thickness',
      part: 'p3',
      kind: 'path',
      stroke: 'text',
      strokeWidth: LCB_TRACE_PX * box.px,
      rest: {
        d: `M ${cx.toFixed(3)} ${box.height.toFixed(3)} L ${cx.toFixed(3)} 0`,
        opacity: 0,
        dashArray: '0 2',
        dashOffset: 0,
      },
    });
    return nodes;
  },
  outGeom(value, wordOp, ctx, rest) {
    // foldToLeadingEdge: the plane folds towards its leading (left) edge down to the entry's narrow edge width; that
    // edge is a single low-opacity line, which then fades with the thickness bar.
    const fold = clamp01(value / RIBBON_FOLD_END);
    const fade = 1 - clamp01((value - RIBBON_FOLD_END) / (1 - RIBBON_FOLD_END));
    const op = lerp(1, RIBBON_EDGE_LOW_OPACITY, fold) * fade;
    const sx = lerp(1, RIBBON_EDGE_SX, fold);
    const restOp = rest.panel?.op ?? 1;
    const nodes: LtNodeFrame29[] = [];
    [0, 1].forEach((i) => {
      const g = lineGround(ctx.box, i);
      if (!g) return;
      const u = uncovered(g, ctx.box.width * sx);
      nodes.push({
        id: GROUND_IDS[i] ?? `ground${String(i)}`,
        x: u.x,
        y: g.y,
        width: u.width,
        height: g.height,
        opacity: restOp * wordOp,
      });
    });
    return {
      panel: { sx, org: '0% 50%', op },
      accent: { op, kind: 'bar' },
      nodes,
    };
  },
  takeoverGeom(value, ctx, rest) {
    // edgeUnfold: the leading edge (the native bar) stays fixed; the incoming plane unfolds from the narrow edge
    // width to full width over the old ground, which already sits under both word runs.
    // Bar, old ground, plane and fold edge start where the outgoing band is drawn (ctx.from x, y) and are carried
    // home with the track; the kit moves the native faces by the same amount. The edge's y, which this phase does not
    // write otherwise, is written all through a takeover from a band drawn off this one vertically (the view keeps a
    // field's last paint), so it lands exactly home.
    const { width, height } = ctx.box;
    const at = fromAt(ctx, value);
    const offY = (ctx.from?.y ?? 0) !== 0;
    const plane = width * lerp(RIBBON_EDGE_SX, 1, value);
    const planeOp = rest.panel?.op ?? 1;
    // One reading ground (sweep A108): the plane takes the old ground's place as it unfolds over it, so the old
    // ground is cut away under it (reaching 1 px in under the plane's edge). Only under a whole plane: what it covers
    // was hidden there already. Unfolded, the plane lies exactly on the native plate, now in this look: it hands the
    // ground back to it.
    const handover = planeOp >= 1;
    const unfolded = handover && value >= 1;
    return {
      accent: { op: 1, kind: 'bar' },
      ...(handover && {
        panel: {
          cl: unfolded
            ? ''
            : ltGroundCut29({ x: 0, y: 0, width, height }, [{ x: 0, y: 0, width: plane, height }]),
        },
      }),
      // The native ground is the old one, the plane unfolding over it: the outgoing look's ground until the plane
      // covers it; the leading edge is the outgoing one at first, this look's at the end (B107).
      inks: { panel: value >= 1 ? 0 : 1, accent: 1 - clamp01(value) },
      nodes: [
        {
          id: 'toPanel',
          x: at.x,
          y: at.y,
          width: plane,
          height,
          opacity: unfolded ? 0 : planeOp,
        },
        {
          id: 'edge',
          x1: plane + at.x,
          x2: plane + at.x,
          ...(offY && { y1: at.y, y2: height + at.y }),
          opacity: value >= 1 ? 0 : RIBBON_UNFOLD_EDGE_OPACITY,
        },
      ],
    };
  },
  loopDashes(value) {
    // thicknessHighlight: a reflection runs up the thickness edge; the text ground does not move.
    const half = RIBBON_UNFOLD_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return [{ id: 'thickness', from: at - half, to: at + half }];
  },
};

export const ribbonUnfold29: LtMotion29 = registerLcb(def);
