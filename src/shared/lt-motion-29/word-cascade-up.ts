/**
 * word-cascade-up (lifecycle, sha256 c998e656…): the retained native entry raises the name word by word over the
 * native plate. The word grounds are one opaque step per measured word cell (ctx.box.lines[i].words), drawn in
 * the reading-ground ink; landed they coincide with the plate, so they rest hidden. This item owns
 * out / still / takeover:
 * - out, mergeStepsToStrip: the words fade together while the plate recedes to the separate word steps; the steps
 *   then contract (height, width and position) into one shallow strip at the foot of the stack, which clears whole.
 * - takeover, stepWidthMorph: each incoming step grows from the union of the outgoing word cells it replaces
 *   (ctx.from) to its own word-cell width; once connected the incoming plate fills in beneath while the stationary
 *   word runs exchange.
 * - loop, steppedEdgeRelay: a short light is relayed edge to edge along the lower edges of the landed steps; one
 *   edge holds it at a time and hands it on, dark, at the step joint.
 */
import { reviewedLowerThird } from '../lower-third-29';
import { ltDashNum29 } from '../lt-dash-29';
import {
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
  type LtRect29,
} from './contract';
import {
  clamp01,
  lerpRect,
  lineWords,
  lnaLanded,
  lnaLoopValue,
  lnaNative,
  lnaOutTime,
  lnaTakeoverWords,
  LNA_LOOP_MS,
  LNA_LOOP_OPACITY_MAX,
  LNA_OUT_MS,
  LNA_TAKEOVER_MS,
  num,
  unionRect,
} from './lifecycle-kit-lna';
import { ltGroundCut29 } from './ground-handover';
import { ltOutFromLoop29 } from './out-from-loop';

export const WORD_CASCADE_UP_ID = 'word-cascade-up';
export const WORD_CASCADE_UP_SHA256 = 'c998e656c3fa007d2971c4448f4c6e8c7a2fb4ef039177098128692749938aa3';
/** JSON out.tracks[0] wordGrounds mergeStepsToStrip. */
export const WORD_CASCADE_UP_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.7 },
  { atMs: 420, value: 1 },
];
/** JSON takeover.tracks[0] shared.wordGrounds stepWidthMorph. */
export const WORD_CASCADE_UP_TAKEOVER_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.76 },
  { atMs: 600, value: 1 },
];

/** Not in the JSON: each word step extends this far (authored px) beyond its measured word box, left and right. */
export const STEP_PAD_X_PX1080 = 10;
/** Not in the JSON: the step corner radius (authored px). */
export const STEP_RADIUS_PX1080 = 3;
/** Not in the JSON: by this mergeStepsToStrip value the words have faded and the plate has receded to the steps. */
export const STEP_WORDS_GONE_AT = 0.3;
/** The authored mergeStepsToStrip value at 189 ms: the steps have merged into the strip, which then clears. */
export const STEP_MERGED_AT = 0.7;
/** Not in the JSON: the merged strip's height (authored px). */
export const STRIP_HEIGHT_PX1080 = 6;
/** The authored stepWidthMorph value at 270 ms: the steps have connected to the incoming word-cell widths. */
export const STEP_CONNECTED_AT = 0.76;
/** Not in the JSON: the relay light's length, as a share of the edge that holds it. */
export const RELAY_LIGHT_LENGTH = 0.3;
/** Not in the JSON: the relay light dims to nothing within 1/4 of an edge at each hand-off. */
export const RELAY_TAPER = 4;
/** Not in the JSON: the relay light's stroke (authored px). */
export const RELAY_STROKE_PX1080 = 2;

const landed = lnaLanded(WORD_CASCADE_UP_ID);

export interface WordStep {
  readonly id: string;
  readonly line: number;
  readonly index: number;
  readonly rect: LtRect29;
}
const pad = (rect: LtRect29, box: LtBox29): LtRect29 => ({
  x: rect.x - STEP_PAD_X_PX1080 * box.px,
  y: rect.y,
  width: rect.width + 2 * STEP_PAD_X_PX1080 * box.px,
  height: rect.height,
});
/** One ground step per measured word, name words then role words, left to right. */
export function wordSteps(box: LtBox29): readonly WordStep[] {
  return box.lines.flatMap((line, l) =>
    line.words.map((word, i) => ({
      id: `${String(l)}-${String(i)}`,
      line: l,
      index: i,
      rect: pad(word, box),
    })),
  );
}
/** The shallow strip the steps merge into: their whole span, at the foot of the lowest step. */
export function mergedStrip(steps: readonly WordStep[], box: LtBox29): LtRect29 {
  const all = unionRect(steps.map((s) => s.rect)) ?? { x: 0, y: 0, width: 0, height: 0 };
  const height = Math.min(all.height, STRIP_HEIGHT_PX1080 * box.px);
  return { x: all.x, y: all.y + all.height - height, width: all.width, height };
}
/**
 * The outgoing ground a step grows from: the union of the outgoing word cells on the same line that this step
 * replaces (contiguous groups, so every outgoing cell is covered), or its own cell when there is nothing to remap.
 */
export function stepOrigin(step: WordStep, steps: readonly WordStep[], from: LtBox29 | undefined): LtRect29 {
  if (!from) return step.rect;
  const cells = lineWords(from.lines[step.line]).map((w) => pad(w, from));
  const count = steps.filter((s) => s.line === step.line).length;
  if (cells.length === 0 || count === 0) return step.rect;
  const a = Math.floor((step.index * cells.length) / count);
  const b = Math.max(a + 1, Math.floor(((step.index + 1) * cells.length) / count));
  return unionRect(cells.slice(a, b)) ?? step.rect;
}
const rectPaint = (rect: LtRect29) => ({
  x: Number(num(rect.x)),
  y: Number(num(rect.y)),
  width: Number(num(rect.width)),
  height: Number(num(rect.height)),
});
const edgeOf = (rect: LtRect29, box: LtBox29) => {
  const y = Number(num(rect.y + rect.height - (RELAY_STROKE_PX1080 * box.px) / 2));
  return { x1: Number(num(rect.x)), y1: y, x2: Number(num(rect.x + rect.width)), y2: y };
};
const RELAY_DASHES = `${num(RELAY_LIGHT_LENGTH)} 2`;

/** steppedEdgeRelay at loop value v over n edges: which edge holds the light, where on it, and how bright. */
export function steppedEdgeRelay(
  v: number,
  n: number,
): { edge: number; dashOffset: number; opacity: number } {
  if (n <= 0) return { edge: -1, dashOffset: 0, opacity: 0 };
  const pos = clamp01(v) * n;
  const edge = Math.min(n - 1, Math.floor(pos));
  const local = pos - edge;
  const taper = Math.min(1, local * RELAY_TAPER, (1 - local) * RELAY_TAPER);
  return {
    edge,
    dashOffset: Number(ltDashNum29(-local * (1 - RELAY_LIGHT_LENGTH))),
    opacity: LNA_LOOP_OPACITY_MAX * clamp01(taper),
  };
}

/**
 * One reading ground, never laid twice (sweep A116, A108): the steps are the ground's own ink. Whichever ground is
 * whole at full opacity carries it: the plate while it is (the steps cut away on it), else the steps (the plate cut
 * away under them). Where a step lies on one before it (both whole), it is cut away there; once they all lie on the
 * merged strip, the first stands for all of them (its opacity is theirs together). A translucent ground so reads as
 * it does at rest; an opaque one draws what it drew. Cuts stop short of a covering step's edges by its corner radius
 * and 1 px: it still reaches in under them.
 */
export const stepCutOverlap = (box: LtBox29): number => 1 + STEP_RADIUS_PX1080 * box.px;
const bandOf = (box: LtBox29): LtRect29 => ({ x: 0, y: 0, width: box.width, height: box.height });
/** Where the steps (painted rectangles, all at full opacity) already ground the native panel (the band): cut away. */
function panelUnderSteps(rects: readonly LtRect29[], box: LtBox29): string {
  return ltGroundCut29(bandOf(box), rects, stepCutOverlap(box));
}

function paintSteps(
  steps: readonly WordStep[],
  box: LtBox29,
  rect: (step: WordStep) => LtRect29,
  opacity: number,
  relay: { edge: number; dashOffset: number; opacity: number } | null,
  fromInk?: number,
  ground: 'one' | 'uncut' | 'as-before' = 'as-before',
  plate: LtRect29 | null = null,
): LtNodeFrame29[] {
  const rects = steps.map((step) => rectPaint(rect(step)));
  // All whole: each cut where a step before it lies (or the whole plate). On the strip: the first carries them all.
  const together = 1 - (1 - opacity) ** steps.length;
  const cutOf = (k: number): string => {
    const self = rects[k];
    const covers = plate ? [plate, ...rects.slice(0, k)] : rects.slice(0, k);
    return self ? ltGroundCut29(self, covers, stepCutOverlap(box)) : '';
  };
  const ownOf = (k: number) =>
    ground === 'one'
      ? { opacity: k === 0 ? together : opacity, clipPath: cutOf(k) }
      : ground === 'uncut'
        ? { opacity, clipPath: '' }
        : { opacity };
  return steps.flatMap((step, k) => {
    const holds = relay?.edge === k;
    const own = ownOf(k);
    return [
      {
        id: `step-${step.id}`,
        ...(rects[k] ?? rectPaint(rect(step))),
        ...own,
        ...(fromInk !== undefined && { fromInk }),
      },
      {
        id: `edge-${step.id}`,
        ...edgeOf(step.rect, box),
        opacity: holds ? relay.opacity : 0,
        dashArray: RELAY_DASHES,
        dashOffset: holds ? relay.dashOffset : 0,
      },
    ];
  });
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const box = ctx.box;
  const steps = wordSteps(box);
  const own = (s: WordStep) => s.rect;
  if (phase === 'out') {
    if (ctx.reduced)
      return { native: lnaNative(landed, 0, 0, 0), nodes: paintSteps(steps, box, own, 0, null) };
    const v = ltSample29(WORD_CASCADE_UP_OUT_KEYS, lnaOutTime(ms, ctx));
    const fade = clamp01(v / STEP_WORDS_GONE_AT);
    const merge = clamp01((v - STEP_WORDS_GONE_AT) / (STEP_MERGED_AT - STEP_WORDS_GONE_AT));
    const clear = clamp01((v - STEP_MERGED_AT) / (1 - STEP_MERGED_AT));
    const strip = mergedStrip(steps, box);
    const rect = (s: WordStep) => lerpRect(s.rect, strip, merge);
    const native = lnaNative(landed, 1 - fade, 1 - fade, 1 - fade);
    // Calm keeps its out as it was. Bold lays the ground once: on the whole plate at first, then on the whole steps.
    if (ctx.movement === 'calm') return { native, nodes: paintSteps(steps, box, rect, 1 - clear, null) };
    const plateWhole = fade <= 0;
    const rects = steps.map((s) => rectPaint(rect(s)));
    return {
      native: {
        ...native,
        panel: { ...native.panel, cl: plateWhole || clear > 0 ? '' : panelUnderSteps(rects, box) },
      },
      nodes: paintSteps(steps, box, rect, 1 - clear, null, undefined, 'one', plateWhole ? bandOf(box) : null),
    };
  }
  if (phase === 'takeover') {
    const words = lnaTakeoverWords(ms, ctx);
    if (ctx.reduced || ctx.movement === 'calm')
      return {
        native: lnaNative(landed, words.to, words.to, words.to),
        fromWords: words.from,
        nodes: paintSteps(steps, box, own, 0, null),
      };
    const v = ltSample29(WORD_CASCADE_UP_TAKEOVER_KEYS, ms);
    const connect = clamp01(v / STEP_CONNECTED_AT);
    const fill = clamp01((v - STEP_CONNECTED_AT) / (1 - STEP_CONNECTED_AT));
    const rect = (s: WordStep) => lerpRect(stepOrigin(s, steps, ctx.from), s.rect, connect);
    const native = lnaNative(landed, fill, words.to, words.to);
    // The incoming plate fills in beneath the whole steps (cut away under them) and, whole, takes the ground back.
    const plateWhole = fill >= 1;
    const rects = steps.map((s) => rectPaint(rect(s)));
    return {
      native: { ...native, panel: { ...native.panel, cl: plateWhole ? '' : panelUnderSteps(rects, box) } },
      fromWords: words.from,
      // The steps start as the outgoing word grounds: their colour goes from the outgoing look's ground with them.
      nodes: paintSteps(steps, box, rect, 1, null, 1 - connect, 'one', plateWhole ? bandOf(box) : null),
    };
  }
  // 'still': the landed native plate and words; only the relay light moves on the step edges.
  // Landed, the steps rest hidden and uncut (a Bold out or takeover's cuts end here).
  if (ctx.reduced || phase === 'in')
    return { nodes: paintSteps(steps, box, own, 0, null, undefined, 'uncut') };
  return {
    nodes: paintSteps(
      steps,
      box,
      own,
      0,
      steppedEdgeRelay(lnaLoopValue(ms, ctx), steps.length),
      undefined,
      'uncut',
    ),
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const box = ctx.box;
  return wordSteps(box).flatMap((step): LtNode29[] => [
    {
      id: `step-${step.id}`,
      part: 'wordGrounds',
      kind: 'rect',
      fill: 'ground',
      rest: { ...rectPaint(step.rect), rx: STEP_RADIUS_PX1080 * box.px, opacity: 0 },
    },
    {
      id: `edge-${step.id}`,
      part: 'wordGroundEdges',
      kind: 'line',
      stroke: 'text',
      strokeWidth: RELAY_STROKE_PX1080 * box.px,
      rest: { ...edgeOf(step.rect, box), opacity: 0, dashArray: RELAY_DASHES, dashOffset: 0 },
    },
  ]);
}

export const wordCascadeUpMotion: LtMotion29 = ltOutFromLoop29({
  id: WORD_CASCADE_UP_ID,
  kind: 'lifecycle',
  sha256: WORD_CASCADE_UP_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird(WORD_CASCADE_UP_ID)?.inMs ?? 900,
  outMs: LNA_OUT_MS,
  takeoverMs: LNA_TAKEOVER_MS,
  loopMs: LNA_LOOP_MS,
  scene,
  frame,
});
registerLtMotion29(wordCascadeUpMotion);
