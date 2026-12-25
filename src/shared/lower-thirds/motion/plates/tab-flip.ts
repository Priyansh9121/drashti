/**
 * tab-flip lifecycle (LT-R29-LIFECYCLE-tab-flip, sha256 22bd9170...). Keeps its native 'in'; owns out, still, takeover.
 * out: peelThenHinge. takeover: hingeFaceExchange. loop: hingeFaceReflection.
 */
import {
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
} from '../kit/contract';
import type { LtMotionFrame29, LtMotionPhase29, LtNode29, LtNodeFrame29 } from '../kit/contract';
import {
  TAB_FLIP_HINGE_DEG,
  TAB_FLIP_HINGE_ORIGIN,
  TAB_FLIP_LIFECYCLE,
  TAB_FLIP_PEEL_END,
  TAB_FLIP_REFLECTION_TILT_DEG,
  TAB_FLIP_REFLECTION_WIDTH,
} from '../../lifecycle/lower-third-lifecycle-tab-flip';
import {
  LCC_BOLD_LOOP_MS,
  LCC_BOLD_OUT_MS,
  LCC_BOLD_TAKEOVER_MS,
  LCC_WORDS_FROM,
  LCC_WORDS_TO,
  dashOpacity,
  lccClamp01,
  lccFromShift,
  lccKeys,
  lccLanded,
  lccLerp,
  lccOutWords,
  lccPlate,
  lccPoints,
  lccReviewedInMs,
  lccShiftPose,
  lccTakeoverValue,
  lccTime,
} from '../kit/lcc-shared';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

const ID = 'tab-flip';
const OUT = lccKeys(TAB_FLIP_LIFECYCLE.out.keys);
const TAKEOVER = lccKeys(TAB_FLIP_LIFECYCLE.takeover.keys);
const LOOP = lccKeys(TAB_FLIP_LIFECYCLE.loop.keys);
const OUT_WORDS_END_MS = OUT[1]?.atMs ?? 0;

/** The retained entry's tab (lower-third.css data-lt29-kind='tab'), 1080p px relative to the plate. */
export const TAB_FLIP_TAB_LEFT_PX = -46;
export const TAB_FLIP_TAB_WIDTH_PX = 34;
/** NOT IN THE JSON: perspective distance (1080p px) for the projected takeover face turn. */
export const TAB_FLIP_PERSPECTIVE_PX = 900;
/** NOT IN THE JSON: radius (1080p px) of the hinge point that stays visible. */
export const TAB_FLIP_HINGE_DOT_PX = 4;
/**
 * NOT IN THE JSON: the takeover value at which the turning face becomes the incoming tab (its outgoing look's accent
 * gives way to this one's). The JSON shows the new face from 0.5; the full turn's first edge-on moment (theta pi/2)
 * is the last one before it where the exchange cannot be seen.
 */
export const TAB_FLIP_FACE_EXCHANGE = 0.25;

interface TabGeometry {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const tabOf = (box: LtBox29): TabGeometry => ({
  x: TAB_FLIP_TAB_LEFT_PX * box.px,
  y: 0,
  w: TAB_FLIP_TAB_WIDTH_PX * box.px,
  h: box.height,
});

/** The tab face turned once about its vertical hinge edge (theta 0..2pi), projected with perspective. */
function turnedTab(tab: TabGeometry, theta: number, perspective: number): string {
  const cy = tab.y + tab.h / 2;
  const pt = (u: number, y: number) => {
    const z = u * Math.sin(theta);
    const s = perspective / Math.max(1, perspective + z);
    return { x: tab.x + u * Math.cos(theta) * s, y: cy + (y - cy) * s };
  };
  return lccPoints([pt(0, tab.y), pt(tab.w, tab.y), pt(tab.w, tab.y + tab.h), pt(0, tab.y + tab.h)]);
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const tab = tabOf(ctx.box);
  const plate = lccPlate(ctx.box);
  const dot = TAB_FLIP_HINGE_DOT_PX * ctx.box.px;
  const reflect = TAB_FLIP_REFLECTION_WIDTH;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'polygon',
      fill: 'accent',
      rest: { points: turnedTab(tab, 0, TAB_FLIP_PERSPECTIVE_PX * ctx.box.px), opacity: 0 },
    },
    { id: 'p1', part: 'p1', kind: 'dot', fill: 'accent', rest: { cx: tab.x, cy: tab.y, r: dot, opacity: 0 } },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: 'ground',
      rest: { x: plate.x, y: plate.y, width: plate.width, height: plate.height, opacity: 0 },
    },
    {
      id: 'p3',
      part: 'p3',
      kind: 'rect',
      fill: 'text',
      rest: { x: tab.x, y: 0, width: tab.w, height: tab.h * reflect, opacity: 0 },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const base = lccLanded(ID);
  const t = lccTime(phase, ms, ctx);
  const tab = tabOf(ctx.box);
  const plate = lccPlate(ctx.box);
  const perspective = TAB_FLIP_PERSPECTIVE_PX * ctx.box.px;
  const hidden = (id: string): LtNodeFrame29 => ({ id, opacity: 0 });

  if (phase === 'out') {
    const value = ltSample29(OUT, t);
    const peel = lccClamp01(value / TAB_FLIP_PEEL_END);
    const hinge = lccClamp01((value - TAB_FLIP_PEEL_END) / (1 - TAB_FLIP_PEEL_END));
    const words = lccOutWords(t, OUT_WORDS_END_MS);
    return {
      native: {
        panel: { ...base.panel, cl: `inset(0 ${(100 * peel).toFixed(3)}% 0 0)`, op: 1 },
        accent: { ...base.accent, r: TAB_FLIP_HINGE_DEG * hinge, org: TAB_FLIP_HINGE_ORIGIN, op: 1 - hinge },
        name: { ...base.name, op: words },
        role: { ...base.role, op: words },
      },
      nodes: [hidden('p0'), { id: 'p1', opacity: hinge > 0 ? 1 - hinge : 0 }, hidden('p2'), hidden('p3')],
    };
  }

  if (phase === 'takeover') {
    const value = lccTakeoverValue(TAKEOVER, t, ctx);
    const from = ctx.from ?? ctx.box;
    const done = value >= 1;
    const toWords = ltSample29(LCC_WORDS_TO, t);
    // The turning face and the plate start where the outgoing band is (ctx.from x, y) and ease to this band's place
    // with the exchange; the native plate comes along with them.
    const shift = lccFromShift(ctx, value);
    return {
      native: {
        panel: lccShiftPose({ ...base.panel, op: 1 }, shift, ctx.box.px),
        accent: { ...base.accent, op: done ? 1 : 0 },
        name: { ...base.name, op: toWords },
        role: { ...base.role, op: toWords },
      },
      fromWords: ltSample29(LCC_WORDS_FROM, t),
      nodes: [
        {
          id: 'p0',
          points: turnedTab(
            { ...tab, x: tab.x + shift.x, y: tab.y + shift.y },
            2 * Math.PI * value,
            perspective,
          ),
          opacity: done ? 0 : 1,
          // The turning face is the outgoing tab, in the outgoing look's accent, until it is first edge-on.
          fromInk: value < TAB_FLIP_FACE_EXCHANGE ? 1 : 0,
        },
        {
          id: 'p1',
          opacity: done ? 0 : 1,
          // The hinge point the face turns about rides with it (its place is the scene's rest until it moves).
          ...(shift.x !== 0 && { cx: tab.x + shift.x }),
          ...(shift.y !== 0 && { cy: tab.y + shift.y }),
        },
        {
          id: 'p2',
          x: plate.x + shift.x,
          y: plate.y + shift.y,
          width: lccLerp(from.width, plate.width, value),
          height: lccLerp(from.height, plate.height, value),
          opacity: value,
        },
        hidden('p3'),
      ],
    };
  }

  // still: the reflected face's apparent tilt (< 1 degree) and a narrow face on the tab. Reduced: landed, no loop.
  const value = ctx.reduced ? 0 : ltSample29(LOOP, t);
  const half = TAB_FLIP_REFLECTION_WIDTH / 2;
  const at = lccLerp(half, 1 - half, value);
  return {
    native: {
      panel: base.panel,
      accent: { ...base.accent, r: TAB_FLIP_REFLECTION_TILT_DEG * value, org: TAB_FLIP_HINGE_ORIGIN },
      name: base.name,
      role: base.role,
    },
    nodes: [
      hidden('p0'),
      hidden('p1'),
      hidden('p2'),
      {
        id: 'p3',
        y: (at - half) * tab.h,
        opacity: ctx.reduced ? 0 : dashOpacity(value),
      },
    ],
  };
}

export const tabFlipMotion: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'lifecycle',
  sha256: '22bd91703293cc855271d971593097bbfddbfa9872003fda7c39620dd1b53036',
  owns: ['out', 'still', 'takeover'],
  inMs: lccReviewedInMs(ID),
  outMs: LCC_BOLD_OUT_MS,
  takeoverMs: LCC_BOLD_TAKEOVER_MS,
  loopMs: LCC_BOLD_LOOP_MS,
  scene,
  frame,
});
registerLtMotion29(tabFlipMotion);
