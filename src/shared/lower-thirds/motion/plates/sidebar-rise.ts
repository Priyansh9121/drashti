/**
 * sidebar-rise lifecycle (LT-ANIMATION-LIFECYCLES-29.json item sha256 72b537fb...): keeps the native 'in'.
 * out drainIntoRule, takeover ruleHeightAndGroundMorph, loop ruleFootTrace.
 */
import type { LtMotion29, LtMotionContext29, LtNode29, LtNodeFrame29 } from '../kit/contract';
import {
  SIDEBAR_DASH_LENGTH,
  SIDEBAR_DRAIN_END,
  SIDEBAR_FOOT_PX,
  SIDEBAR_RISE_LIFECYCLE,
} from '../../lifecycle/lower-third-lifecycle-sidebar-rise';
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

export const SIDEBAR_RISE_SHA256 = '72b537fb9f5fe12fd09d43e97553404bf85fc29c2cd287b19f593f00fd030c79';
/** The native bar is 12 authored px wide (lower-third.css, data-lt29-kind='bar'); its rule runs down its centre. */
export const SIDEBAR_BAR_PX = 12;
/** NOT AUTHORED: the lit foot reaches right along the band's bottom edge by this many authored px (rw5: one bar width). */
export const SIDEBAR_FOOT_REACH_PX = SIDEBAR_FOOT_PX;
const LINES = [0, 1] as const;
const GROUND_IDS = ['nameGround', 'roleGround'] as const;

/** The rule down the bar's centre, then the small foot along the bottom edge. */
function tracePath(ctx: LtMotionContext29): string {
  const { px, height } = ctx.box;
  const cx = (SIDEBAR_BAR_PX / 2) * px;
  const y = height - (LCB_TRACE_PX / 2) * px;
  return `M ${cx.toFixed(3)} 0 L ${cx.toFixed(3)} ${y.toFixed(3)} L ${(cx + SIDEBAR_FOOT_REACH_PX * px).toFixed(3)} ${y.toFixed(3)}`;
}

const def: LcbDef = {
  id: 'sidebar-rise',
  sha256: SIDEBAR_RISE_SHA256,
  out: keysOf(SIDEBAR_RISE_LIFECYCLE.out),
  takeover: keysOf(SIDEBAR_RISE_LIFECYCLE.takeover),
  loop: keysOf(SIDEBAR_RISE_LIFECYCLE.loop),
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
    LINES.forEach((i) => {
      const g = lineGround(box, i);
      if (g)
        nodes.push({
          id: GROUND_IDS[i],
          part: `p${String(i + 1)}`,
          kind: 'rect',
          fill: 'ground',
          rest: { ...g, opacity: 0 },
        });
    });
    nodes.push({
      id: 'trace',
      part: 'p3',
      kind: 'path',
      stroke: 'text',
      strokeWidth: LCB_TRACE_PX * box.px,
      rest: { d: tracePath(ctx), opacity: 0, dashArray: '0 2', dashOffset: 0 },
    });
    return nodes;
  },
  outGeom(value, wordOp, ctx, rest) {
    // drainIntoRule: the ground drains sideways into the rule while the rule shortens from its top (foot last).
    const drain = clamp01(value / SIDEBAR_DRAIN_END);
    const panelRight = ctx.box.width * (1 - drain);
    const restOp = rest.panel?.op ?? 1;
    const nodes: LtNodeFrame29[] = [];
    LINES.forEach((i) => {
      const g = lineGround(ctx.box, i);
      if (!g) return;
      const u = uncovered(g, panelRight);
      nodes.push({
        id: GROUND_IDS[i],
        x: u.x,
        y: g.y,
        width: u.width,
        height: g.height,
        opacity: restOp * wordOp,
      });
    });
    return {
      panel: { sx: 1 - drain, org: '0% 50%' },
      accent: { sy: 1 - value, org: '50% 100%', op: 1, kind: 'bar' },
      nodes,
    };
  },
  takeoverGeom(value, ctx, rest) {
    // ruleHeightAndGroundMorph: the rule keeps its foot and goes to the new band height; the incoming ground
    // grows out of it, left to right; the outgoing native ground keeps only what the new one does not cover.
    const { width, height } = ctx.box;
    const fromH = ctx.from?.height ?? height;
    const ruleH = lerp(fromH, height, value);
    const hr = Math.min(1, ruleH / height);
    const open = clamp01(value);
    const restOp = rest.panel?.op ?? 1;
    // Rule and grounds start where the outgoing band is drawn (ctx.from x, y) and are carried home with the track;
    // the kit moves the native faces by the same amount.
    const at = fromAt(ctx, value);
    return {
      accent: { sy: ruleH / height, org: '50% 100%', op: 1, kind: 'bar' },
      // The native ground is the outgoing one (what the new one does not cover yet): the outgoing look's ground until
      // it is covered; the rule is the outgoing one at first and this look's once it has its height (B107).
      inks: { panel: open >= 1 ? 0 : 1, accent: 1 - open },
      panel: {
        cl: `polygon(0% 0%, 100% 0%, 100% 100%, ${pct(open)} 100%, ${pct(open)} ${pct(1 - hr)}, 0% ${pct(1 - hr)})`,
      },
      nodes: [
        {
          id: 'toPanel',
          x: at.x,
          y: height * (1 - hr) + at.y,
          width: width * open,
          height: height * hr,
          opacity: restOp,
        },
      ],
    };
  },
  loopDashes(value) {
    // ruleFootTrace: a short section runs down the rule, round the foot, and back.
    const half = SIDEBAR_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return [{ id: 'trace', from: at - half, to: at + half }];
  },
};

export const sidebarRise29: LtMotion29 = registerLcb(def);
