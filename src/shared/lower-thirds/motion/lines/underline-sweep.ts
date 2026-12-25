/**
 * underline-sweep lifecycle (LT-R29-LIFECYCLE-underline-sweep, sha256 1af8c80e...). Keeps its native 'in'; owns out, still, takeover.
 * out: underlineToDash. takeover: baselineAnchorMorph. loop: underlineDashTravel.
 */
import { ltSample29, registerLtMotion29 } from '../kit/contract';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
} from '../kit/contract';
import {
  UNDERLINE_DASH_FRACTION,
  UNDERLINE_DIM_OPACITY,
  UNDERLINE_SHORTEN_END,
  UNDERLINE_SWEEP_LIFECYCLE,
  UNDERLINE_TRAVEL_LENGTH,
} from '../../lifecycle/lower-third-lifecycle-underline-sweep';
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
  lccReviewedInMs,
  lccShiftPose,
  lccTakeoverValue,
  lccTime,
} from '../kit/lcc-shared';

const ID = 'underline-sweep';
const OUT = lccKeys(UNDERLINE_SWEEP_LIFECYCLE.out.keys);
const TAKEOVER = lccKeys(UNDERLINE_SWEEP_LIFECYCLE.takeover.keys);
const LOOP = lccKeys(UNDERLINE_SWEEP_LIFECYCLE.loop.keys);
const OUT_WORDS_END_MS = OUT[1]?.atMs ?? 0;

/** The retained entry's underline thickness (lower-third.css data-lt29-kind^='under'), 1080p px. */
export const UNDERLINE_SWEEP_THICKNESS_PX = 5;

/** The underline as the native entry paints it: under the name line, as wide as the name line. */
export function underlineRect(box: LtBox29) {
  const line = box.lines[0]?.rect ?? { x: 0, y: 0, width: box.width, height: 0 };
  return {
    x: line.x,
    y: line.y + line.height,
    width: line.width,
    height: UNDERLINE_SWEEP_THICKNESS_PX * box.px,
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const u = underlineRect(ctx.box);
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'rect',
      fill: 'text',
      rest: { x: u.x, y: u.y, width: u.width * UNDERLINE_TRAVEL_LENGTH, height: u.height, opacity: 0 },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const base = lccLanded(ID);
  const t = lccTime(phase, ms, ctx);
  const u = underlineRect(ctx.box);

  if (phase === 'out') {
    // underlineToDash: shortens about its centre to one dim dash, then that dash fades; the glint stays off.
    const value = ltSample29(OUT, t);
    const z = lccClamp01(value / UNDERLINE_SHORTEN_END);
    const fade = 1 - lccClamp01((value - UNDERLINE_SHORTEN_END) / (1 - UNDERLINE_SHORTEN_END));
    const words = lccOutWords(t, OUT_WORDS_END_MS);
    return {
      native: {
        panel: base.panel,
        accent: {
          ...base.accent,
          sx: lccLerp(1, UNDERLINE_DASH_FRACTION, z),
          org: '50% 50%',
          op: lccLerp(1, UNDERLINE_DIM_OPACITY, z) * fade,
        },
        flare: { ...base.flare, op: 0 },
        name: { ...base.name, op: words },
        role: { ...base.role, op: words },
      },
      nodes: [{ id: 'p0', opacity: 0 }],
    };
  }

  if (phase === 'takeover') {
    // baselineAnchorMorph: one continuous line anchored at its left end, from the outgoing to the incoming length.
    const value = lccTakeoverValue(TAKEOVER, t, ctx);
    const fromLine = ctx.from ? underlineRect(ctx.from) : u;
    const length = lccLerp(fromLine.width, u.width, value);
    const toWords = ltSample29(LCC_WORDS_TO, t);
    // The line starts where the outgoing band is (ctx.from x, y) and eases to this band's place with the morph.
    const accent = { ...base.accent, sx: u.width > 0 ? length / u.width : 1, org: '0% 50%', op: 1 };
    return {
      native: {
        panel: base.panel,
        accent: lccShiftPose(accent, lccFromShift(ctx, value), ctx.box.px),
        flare: { ...base.flare, op: 0 },
        name: { ...base.name, op: toWords },
        role: { ...base.role, op: toWords },
      },
      fromWords: ltSample29(LCC_WORDS_FROM, t),
      // The line is the outgoing underline at first and this look's once home (B107; a calm crossfade: this look's).
      ...(!ctx.reduced && ctx.movement !== 'calm' && { nativeFromInk: { accent: 1 - value } }),
      nodes: [{ id: 'p0', opacity: 0 }],
    };
  }

  // underlineDashTravel: a narrow light dash travels along the static baseline. Reduced: landed, no loop.
  const value = ctx.reduced ? 0 : ltSample29(LOOP, t);
  const half = UNDERLINE_TRAVEL_LENGTH / 2;
  const at = lccLerp(half, 1 - half, value);
  return {
    native: {
      panel: base.panel,
      accent: { ...base.accent, sx: 1, op: 1 },
      flare: { ...base.flare, op: 0 },
      name: base.name,
      role: base.role,
    },
    nodes: [{ id: 'p0', x: u.x + (at - half) * u.width, opacity: ctx.reduced ? 0 : dashOpacity(value) }],
  };
}

export const underlineSweepMotion: LtMotion29 = {
  id: ID,
  kind: 'lifecycle',
  sha256: '1af8c80ee7e59b8f6f26a97dbc7339c50ecaf7074648e64098aea105f7f53a58',
  owns: ['out', 'still', 'takeover'],
  inMs: lccReviewedInMs(ID),
  outMs: LCC_BOLD_OUT_MS,
  takeoverMs: LCC_BOLD_TAKEOVER_MS,
  loopMs: LCC_BOLD_LOOP_MS,
  scene,
  frame,
};
registerLtMotion29(underlineSweepMotion);
