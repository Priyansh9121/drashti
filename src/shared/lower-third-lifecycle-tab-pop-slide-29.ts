import {
  buildLifecycleSnapshot,
  clamp01,
  lerp,
  WORD_CROSSFADE_29,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item tab-pop-slide (sha256 fd2de358…). */
export const TAB_POP_SLIDE_LIFECYCLE: LifecycleSpec = {
  id: 'tab-pop-slide',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'contractIntoTab',
    keys: [
      [0, 0],
      [189, 0.72],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.tab+to.panel',
    op: 'tabConnectionMorph',
    keys: [
      [0, 0],
      [270, 0.75],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'tabPerimeterRelay',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.72 keyframe (189 ms) ends the contraction; the tab dissolves over the remainder. */
export const TAB_CONTRACT_END = 0.72;
/**
 * The "one shallow squeeze" depth is described only in words in the approved item, with no number.
 * This is the single non-authored constant of the item (fraction of tab width); owner look decides it.
 */
export const TAB_SQUEEZE_DEPTH = 0.08;
export const TAB_EDGES = ['top', 'right', 'bottom', 'left'] as const;
export const TAB_EDGE_SEGMENT = 0.3;
/** Seam position (fraction down the tab's right edge) where the plate joins the tab. */
export interface TabSeams {
  from: number;
  to: number;
}

const ops: LifecycleOps<TabSeams> = {
  // contractIntoTab: the plate contracts horizontally towards the retained tab (left edge origin); the tab
  // makes one shallow squeeze while that happens and dissolves only after the contraction is complete.
  out: (value) => {
    const z = clamp01(value / TAB_CONTRACT_END);
    const dissolve = 1 - clamp01((value - TAB_CONTRACT_END) / (1 - TAB_CONTRACT_END));
    return {
      parts: {
        panel: { sx: 1 - z, org: '0% 50%', op: 1 },
        accent: {
          sx: 1 - TAB_SQUEEZE_DEPTH * Math.sin(Math.PI * z),
          org: '50% 50%',
          op: dissolve,
          kind: 'tab',
        },
      },
      dashes: [],
      metrics: { contract: z, squeeze: TAB_SQUEEZE_DEPTH * Math.sin(Math.PI * z), tabOpacity: dissolve },
    };
  },
  // tabConnectionMorph: the tab does not move; the seam where it joins the plate slides to the incoming
  // plate's contour, and the incoming ground opens out of the tab (left to right) as the value rises.
  takeover: (value, seams) => {
    const open = clamp01(value);
    return {
      parts: {
        accent: { op: 1, kind: 'tab' },
        toPanel: { cl: `inset(0 ${(100 * (1 - open)).toFixed(3)}% 0 0)`, op: 1 },
      },
      dashes: [],
      metrics: {
        seam: lerp(seams.from, seams.to, value),
        ground: open,
        wordsStartAtMs: WORD_CROSSFADE_29.from[1][0],
      },
    };
  },
  // tabPerimeterRelay: one short segment at a time, top -> right -> bottom -> left, closing the cycle.
  loop: (value) => {
    const s = clamp01(value) * TAB_EDGES.length;
    const edge = Math.min(TAB_EDGES.length - 1, Math.floor(s));
    const local = s - edge;
    const centre = lerp(TAB_EDGE_SEGMENT / 2, 1 - TAB_EDGE_SEGMENT / 2, local);
    return {
      parts: {},
      dashes: [
        {
          part: `accent.${TAB_EDGES[edge] ?? 'top'}`,
          from: centre - TAB_EDGE_SEGMENT / 2,
          to: centre + TAB_EDGE_SEGMENT / 2,
          opacity: WORD_CROSSFADE_29.loopOpacityMax * Math.min(1, local * 8, (1 - local) * 8),
        },
      ],
      metrics: { edge, local },
    };
  },
};
export const tabPopSlideSnapshot = (phase: LifecyclePhase, tMs: number, seams?: TabSeams) =>
  buildLifecycleSnapshot(TAB_POP_SLIDE_LIFECYCLE, ops, phase, tMs, seams ?? { from: 0.5, to: 0.5 });
