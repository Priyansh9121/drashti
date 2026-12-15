import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item sidebar-rise (sha256 72b537fb…). */
export const SIDEBAR_RISE_LIFECYCLE: LifecycleSpec = {
  id: 'sidebar-rise',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'drainIntoRule',
    keys: [
      [0, 0],
      [189, 0.72],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.rule+to.panel',
    op: 'ruleHeightAndGroundMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'ruleFootTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.72 keyframe (189 ms) ends the drain of the ground into the rule. */
export const SIDEBAR_DRAIN_END = 0.72;
/** The reviewed 'bar' ornament is 12 px wide; its small lower foot is taken as one bar width long. */
export const SIDEBAR_FOOT_PX = 12;
export const SIDEBAR_DASH_LENGTH = 0.12;
/** Pixel height of the side rule (the band height) of the outgoing and incoming plates. */
export interface RuleHeights {
  from: number;
  to: number;
}

const ops: LifecycleOps<RuleHeights> = {
  // drainIntoRule: the ground drains sideways into the rule (shrinks towards the rule's left edge) while the
  // rule shortens from its top (origin at its foot), so the foot clears last, at the very end of the out.
  out: (value) => {
    const drain = clamp01(value / SIDEBAR_DRAIN_END);
    return {
      parts: {
        panel: { sx: 1 - drain, org: '0% 50%', op: 1 },
        accent: { sy: 1 - value, org: '50% 100%', op: 1, kind: 'bar' },
      },
      dashes: [],
      metrics: { drain, ruleLength: 1 - value },
    };
  },
  // ruleHeightAndGroundMorph: the retained rule keeps its foot and extends to the new band height; the
  // incoming plate grows out of it, following the same height and opening left to right.
  takeover: (value, h) => {
    const height = lerp(h.from, h.to, value);
    const open = clamp01(value);
    return {
      parts: {
        accent: { sy: height / h.to, org: '50% 100%', op: 1, kind: 'bar' },
        toPanel: {
          sy: height / h.to,
          org: '0% 100%',
          cl: `inset(0 ${(100 * (1 - open)).toFixed(3)}% 0 0)`,
          op: 1,
        },
      },
      dashes: [],
      metrics: { ruleHeight: height, ground: open },
    };
  },
  // ruleFootTrace: a short dash runs down the rule and round the small foot at its bottom, then returns.
  loop: (value, h) => {
    const total = h.to + SIDEBAR_FOOT_PX;
    const half = SIDEBAR_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: {},
      dashes: [{ part: 'accent.ruleAndFoot', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at, footStart: h.to / total, onFoot: at > h.to / total ? 1 : 0 },
    };
  },
};
export const sidebarRiseSnapshot = (phase: LifecyclePhase, tMs: number, heights: RuleHeights) =>
  buildLifecycleSnapshot(SIDEBAR_RISE_LIFECYCLE, ops, phase, tMs, heights);
