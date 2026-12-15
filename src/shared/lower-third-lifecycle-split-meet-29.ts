import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item split-meet (sha256 338d33b7…). */
export const SPLIT_MEET_LIFECYCLE: LifecycleSpec = {
  id: 'split-meet',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'nameGround+roleGround',
    op: 'thinToParallelRules',
    keys: [
      [0, 0],
      [189, 0.7],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.junction+to.grounds',
    op: 'pairedGroundMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'outerGroundEdges',
    op: 'pairedEdgeDashes',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.7 keyframe (189 ms) ends the thinning; the two rules fade over the remainder. */
export const SPLIT_MEET_THIN_END = 0.7;
/** Thickness of the retained rule: the reviewed 'line' ornament's own 3 px. */
export const SPLIT_MEET_RULE_PX = 3;
export const SPLIT_MEET_DASH_LENGTH = 0.08;
/** Pixel geometry of the two reading grounds; the junction is the right edge of the name ground. */
export interface SplitMeetGeometry {
  groundHeight: number;
  from: { nameW: number; roleW: number };
  to: { nameW: number; roleW: number };
}

const ops: LifecycleOps<SplitMeetGeometry> = {
  // thinToParallelRules: each ground thins vertically towards its own outer edge, the name ground into an
  // upper rule (top edge) and the role ground into a lower rule (bottom edge), leaving two parallel rules.
  out: (value, _t, g) => {
    const z = clamp01(value / SPLIT_MEET_THIN_END);
    const sy = lerp(1, Math.min(1, SPLIT_MEET_RULE_PX / g.groundHeight), z);
    const rule = 1 - clamp01((value - SPLIT_MEET_THIN_END) / (1 - SPLIT_MEET_THIN_END));
    return {
      parts: {
        nameGround: { sy, org: '50% 0%', op: rule },
        roleGround: { sy, org: '50% 100%', op: rule },
      },
      dashes: [],
      metrics: { thin: z, groundThickness: sy * g.groundHeight, ruleOpacity: rule },
    };
  },
  // pairedGroundMorph: the junction (the shared middle seam) slides with the name ground's right edge while the
  // two grounds resize independently from the outgoing to the incoming widths.
  takeover: (value, g) => {
    const nameW = lerp(g.from.nameW, g.to.nameW, value);
    const roleW = lerp(g.from.roleW, g.to.roleW, value);
    return {
      parts: {
        nameGround: { sx: nameW / g.to.nameW, org: '0% 50%', op: 1 },
        roleGround: { sx: roleW / g.to.roleW, x: nameW - g.to.nameW, org: '0% 50%', op: 1 },
      },
      dashes: [],
      metrics: { nameW, roleW, junctionX: nameW, total: nameW + roleW },
    };
  },
  // pairedEdgeDashes: one short dash on each ground's outer edge, travelling in opposite directions,
  // never entering the words (the dashes live on the outer edge lines only).
  loop: (value) => {
    const half = SPLIT_MEET_DASH_LENGTH / 2;
    const name = lerp(half, 1 - half, value);
    const role = lerp(half, 1 - half, 1 - value);
    const o = dashOpacity(value);
    return {
      parts: {},
      dashes: [
        { part: 'nameGround.outerEdge', from: name - half, to: name + half, opacity: o },
        { part: 'roleGround.outerEdge', from: role - half, to: role + half, opacity: o },
      ],
      metrics: { nameAt: name, roleAt: role },
    };
  },
};
export const splitMeetSnapshot = (phase: LifecyclePhase, tMs: number, geometry: SplitMeetGeometry) =>
  buildLifecycleSnapshot(SPLIT_MEET_LIFECYCLE, ops, phase, tMs, geometry);
