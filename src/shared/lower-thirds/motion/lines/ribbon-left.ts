/**
 * ribbon-left lifecycle (LT-ANIMATION-LIFECYCLES-29.json item sha256 d250226b...): keeps the native 'in'.
 * out tailCurlToStrip, takeover surfaceExchange, loop ribbonEdgeHighlight.
 */
import type { LtMotion29, LtNode29, LtNodeFrame29 } from '../kit/contract';
import {
  RIBBON_CURL_END,
  RIBBON_DASH_LENGTH,
  RIBBON_LEFT_LIFECYCLE,
  RIBBON_STRIP_PX,
} from '../../lifecycle/lower-third-lifecycle-ribbon-left';
import {
  LCB_TRACE_PX,
  clamp01,
  fromAt,
  keysOf,
  lineGround,
  pct,
  registerLcb,
  uncovered,
  type LcbDef,
} from '../kit/lcb-kit';
import { lerp } from '../../../lerp';

export const RIBBON_LEFT_SHA256 = 'd250226b960eb92d3793fb30b24092c2abdba12ddcfd8dd0a82b19d656b02998';
/** NOT AUTHORED: width of the rolled tail at the plate's free edge while it curls back (1080p px). */
export const RIBBON_ROLL_PX = 10;
/** NOT AUTHORED: width of the travelling seam line in the surface exchange (1080p px). */
export const RIBBON_SEAM_PX = 2;
/** The native accent line is 3 authored px tall and sits at the bottom of the name line. */
export const RIBBON_LINE_PX = 3;
const GROUND_IDS = ['nameGround', 'roleGround'] as const;

const def: LcbDef = {
  id: 'ribbon-left',
  sha256: RIBBON_LEFT_SHA256,
  out: keysOf(RIBBON_LEFT_LIFECYCLE.out),
  takeover: keysOf(RIBBON_LEFT_LIFECYCLE.takeover),
  loop: keysOf(RIBBON_LEFT_LIFECYCLE.loop),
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
      {
        id: 'seam',
        part: 'p0',
        kind: 'line',
        stroke: 'accent',
        strokeWidth: RIBBON_SEAM_PX * box.px,
        rest: { x1: 0, y1: 0, x2: 0, y2: box.height, opacity: 0 },
      },
      {
        id: 'roll',
        part: 'p1',
        kind: 'rect',
        fill: 'accent',
        rest: {
          x: box.width,
          y: 0,
          width: RIBBON_ROLL_PX * box.px,
          height: box.height,
          rx: (RIBBON_ROLL_PX / 2) * box.px,
          opacity: 0,
        },
      },
    ];
    [0, 1].forEach((i) => {
      const g = lineGround(box, i);
      if (g)
        nodes.push({
          id: GROUND_IDS[i] ?? `ground${String(i)}`,
          part: `p${String(i + 2)}`,
          kind: 'rect',
          fill: 'ground',
          rest: { ...g, opacity: 0 },
        });
    });
    const name = box.lines[0]?.rect;
    if (name) {
      const y = name.y + name.height + (RIBBON_LINE_PX / 2) * box.px;
      nodes.push({
        id: 'edgeLight',
        part: 'p4',
        kind: 'path',
        stroke: 'text',
        strokeWidth: LCB_TRACE_PX * box.px,
        rest: {
          d: `M ${name.x.toFixed(3)} ${y.toFixed(3)} L ${(name.x + name.width).toFixed(3)} ${y.toFixed(3)}`,
          opacity: 0,
          dashArray: '0 2',
          dashOffset: 0,
        },
      });
    }
    return nodes;
  },
  outGeom(value, wordOp, ctx, rest) {
    // tailCurlToStrip: the free (right) tail rolls back towards the fixed left edge until only a short edge strip
    // remains; the strip is the last thing to disappear.
    const { box } = ctx;
    const curl = clamp01(value / RIBBON_CURL_END);
    const strip = 1 - clamp01((value - RIBBON_CURL_END) / (1 - RIBBON_CURL_END));
    const panelRight = lerp(box.width, Math.min(box.width, RIBBON_STRIP_PX * box.px), curl);
    const restOp = rest.panel?.op ?? 1;
    const nodes: LtNodeFrame29[] = [];
    [0, 1].forEach((i) => {
      const g = lineGround(box, i);
      if (!g) return;
      const u = uncovered(g, panelRight);
      nodes.push({
        id: GROUND_IDS[i] ?? `ground${String(i)}`,
        x: u.x,
        y: g.y,
        width: u.width,
        height: g.height,
        opacity: restOp * wordOp,
      });
    });
    const roll = RIBBON_ROLL_PX * box.px;
    nodes.push({
      id: 'roll',
      x: panelRight - roll,
      opacity: strip * curl,
    });
    const name = box.lines[0]?.rect;
    const lineW = name?.width ?? 0;
    const hidden = name && lineW > 0 ? clamp01((name.x + lineW - panelRight) / lineW) : 0;
    return {
      panel: { sx: panelRight / box.width, org: '0% 50%', op: strip },
      accent: { op: strip, cl: `inset(0 ${pct(hidden)} 0 0)` },
      nodes,
    };
  },
  takeoverGeom(value, ctx, rest) {
    // surfaceExchange: one seam travels left to right; left of it the incoming surface, right of it the outgoing
    // one, so the visible plate is handed over without either moving.
    // The plate (both surfaces and the seam) starts where the outgoing band is drawn (ctx.from x, y) and is carried
    // home with the track; the kit moves the native faces by the same amount. The seam's y, which this phase does not
    // write otherwise, is written all through a takeover from a band drawn off this one vertically (the view keeps a
    // field's last paint), so it lands exactly home.
    const { box } = ctx;
    const seam = clamp01(value);
    const x = box.width * seam;
    const at = fromAt(ctx, value);
    const offY = (ctx.from?.y ?? 0) !== 0;
    return {
      panel: { cl: `inset(0 0 0 ${pct(seam)})` },
      // Right of the seam, the native plate is the outgoing surface: the outgoing look's ground until it is all
      // handed over (B107).
      inks: { panel: seam >= 1 ? 0 : 1 },
      nodes: [
        { id: 'toPanel', x: at.x, y: at.y, width: x, height: box.height, opacity: rest.panel?.op ?? 1 },
        {
          id: 'seam',
          x1: x + at.x,
          x2: x + at.x,
          ...(offY && { y1: at.y, y2: box.height + at.y }),
          opacity: seam > 0 && seam < 1 ? 1 : 0,
        },
      ],
    };
  },
  loopDashes(value, ctx) {
    // ribbonEdgeHighlight: a short highlight advances along the unrolled ribbon's edge and returns unseen.
    // The scene draws edgeLight under the name line only, so a band without one has no highlight to paint.
    if (!ctx.box.lines[0]) return [];
    const half = RIBBON_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return [{ id: 'edgeLight', from: at - half, to: at + half }];
  },
};

export const ribbonLeft29: LtMotion29 = registerLcb(def);
