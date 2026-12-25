/**
 * Edge bands for the blanket gate (all-items.test.ts): the measured shapes a band (LtBox29) can take that the one
 * sample band in conformance.ts does not, and the sweep every registered item runs over them.
 * Pure helpers only (no test runner import), like conformance.ts.
 */
import type {
  LtBox29,
  LtLineBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionPhase29,
  LtRect29,
} from '../kit/contract';
import { ltValueProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';

const rect = (x: number, y: number, width: number, height: number): LtRect29 => ({ x, y, width, height });

/** A space is narrower than a letter, as in the real faces. */
const SPACE_ADVANCE = 0.4;

/**
 * One line measured from its text, as the view measures it (measureLtBox29): whole grapheme clusters and the
 * word-like words, at a fixed advance per cluster (a space takes SPACE_ADVANCE of one). The spaces stay in as
 * graphemes here, the harder band: the view leaves them out (SC-GUJ2 P1), and every item must also take a band
 * measured before that.
 */
export function ltLineBox29(
  text: string,
  x: number,
  y: number,
  height: number,
  advance: number,
  locale = 'gu',
): LtLineBox29 {
  const graphemes: LtRect29[] = [];
  const at: number[] = [];
  let left = x;
  for (const { segment, index } of new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)) {
    const width = segment.trim() === '' ? advance * SPACE_ADVANCE : advance;
    at[index] = graphemes.length;
    graphemes.push(rect(left, y, width, height));
    left += width;
  }
  const words: LtRect29[] = [];
  for (const { segment, index, isWordLike } of new Intl.Segmenter(locale, { granularity: 'word' }).segment(
    text,
  )) {
    if (isWordLike !== true) continue;
    const first = graphemes[at[index] ?? -1];
    const last = graphemes[(at[index + segment.length] ?? graphemes.length) - 1];
    if (first && last) words.push(rect(first.x, y, last.x + last.width - first.x, height));
  }
  return { rect: rect(x, y, left - x, height), words, graphemes };
}

/** The sample band's layout: 48 px in from the left, a 92 px name 24 px down, a 56 px role 12 px under it. */
const LEFT = 48;
const NAME_Y = 24;
const NAME_H = 92;
const ROLE_Y = 128;
const ROLE_H = 56;
const ONE_LINE_H = NAME_Y + NAME_H + NAME_Y;
const TWO_LINE_H = 208;

/** A band laid out to fit its lines: as wide as its widest line plus the left margin on both sides. */
function fitted(lines: readonly LtLineBox29[], height: number, minWidth = 0): LtBox29 {
  const right = Math.max(0, ...lines.map((line) => line.rect.x + line.rect.width));
  return { width: Math.max(minWidth, right + LEFT), height, px: 1, lines };
}

/** Name only: the sample's Gujarati name and no role line. */
export function nameOnlyLtBox29(): LtBox29 {
  const sample = sampleLtBox29();
  return { ...sample, height: ONE_LINE_H, lines: sample.lines.slice(0, 1) };
}

/** No lines at all: the sample band with nothing measured in it (no [data-lt-line] found). */
export function noLinesLtBox29(): LtBox29 {
  return { ...sampleLtBox29(), lines: [] };
}

/** One short word ('સભા', two clusters) in a band fitted to it; with role, one short role word under it too. */
export function oneWordLtBox29(withRole = false): LtBox29 {
  const name = ltLineBox29('સભા', LEFT, NAME_Y, NAME_H, 38);
  if (!withRole) return fitted([name], ONE_LINE_H);
  return fitted([name, ltLineBox29('Hall', LEFT, ROLE_Y, ROLE_H, 24, 'en')], TWO_LINE_H);
}

/** A long ten-word Gujarati name over the sample's English role, in a band widened to fit it. */
export const LT_LONG_GUJARATI_NAME_29 = 'શ્રી સ્વામિનારાયણ મંદિર ના વાર્ષિક પાટોત્સવ પ્રસંગે સંધ્યા આરતી સભા';
export function longGujaratiLtBox29(): LtBox29 {
  const role = sampleLtBox29().lines[1];
  const name = ltLineBox29(LT_LONG_GUJARATI_NAME_29, LEFT, NAME_Y, NAME_H, 34);
  return fitted(role ? [name, role] : [name], TWO_LINE_H, sampleLtBox29().width);
}

/** Latin only: an English name over an English role. */
export function latinLtBox29(): LtBox29 {
  return fitted(
    [
      ltLineBox29('Evening Assembly', LEFT, NAME_Y, NAME_H, 40, 'en'),
      ltLineBox29('Main Hall, Ahmedabad', LEFT, ROLE_Y, ROLE_H, 22.5, 'en'),
    ],
    TWO_LINE_H,
    sampleLtBox29().width,
  );
}

const scaleRect = (r: LtRect29, k: number, x = 0, y = 0): LtRect29 =>
  rect(r.x * k + x, r.y * k + y, r.width * k, r.height * k);
const scaleLine = (line: LtLineBox29, k: number, x = 0, y = 0): LtLineBox29 => ({
  rect: scaleRect(line.rect, k, x, y),
  words: line.words.map((r) => scaleRect(r, k, x, y)),
  graphemes: line.graphemes.map((r) => scaleRect(r, k, x, y)),
});

/** The sample band on another canvas: px band pixels per authored 1080p pixel (0.5 = 540p, 2 = 2160p). */
export function pxLtBox29(px: number): LtBox29 {
  const sample = sampleLtBox29();
  return {
    width: sample.width * px,
    height: sample.height * px,
    px,
    lines: sample.lines.map((line) => scaleLine(line, px)),
  };
}

/**
 * A takeover's outgoing band (ctx.from) as the view hands it over (ltBoxIn29): the sample band scaled by k on the
 * same canvas, its top-left at (x, y) in the incoming band's pixels, its line, word and grapheme rects translated.
 */
export function fromLtBox29(k: number, x: number, y: number): LtBox29 {
  const sample = sampleLtBox29();
  return {
    x,
    y,
    width: sample.width * k,
    height: sample.height * k,
    px: sample.px,
    lines: sample.lines.map((line) => scaleLine(line, k, x, y)),
  };
}

export interface LtEdgeCase29 {
  readonly name: string;
  readonly box: LtBox29;
  readonly from?: LtBox29;
}

/** Every edge band the gate sweeps. The two takeover cases keep the sample band and set ctx.from. */
export function ltEdgeCases29(): readonly LtEdgeCase29[] {
  return [
    { name: 'name only', box: nameOnlyLtBox29() },
    { name: 'no lines', box: noLinesLtBox29() },
    { name: 'one short word', box: oneWordLtBox29() },
    { name: 'one short word on each line', box: oneWordLtBox29(true) },
    { name: 'long ten-word Gujarati name', box: longGujaratiLtBox29() },
    { name: 'Latin only', box: latinLtBox29() },
    { name: 'px 0.5', box: pxLtBox29(0.5) },
    { name: 'px 2', box: pxLtBox29(2) },
    { name: 'from a bigger band', box: sampleLtBox29(), from: fromLtBox29(1.4, -60, -40) },
    { name: 'from a smaller band', box: sampleLtBox29(), from: fromLtBox29(0.6, 120, 30) },
  ];
}

/** The gate's sample points, as fractions of a phase (and of each of two loops of 'still'). */
export const LT_EDGE_FRACTIONS_29 = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1] as const;
/** Calm's approved lengths (the reviewed 250/180), sampled too when the context is calm. */
const CALM_IN_MS = 250;
const CALM_OUT_MS = 180;
/** A 'still' with no loop is still sampled over two of these. */
const NO_LOOP_MS = 1000;

/** The ms the gate samples a phase at: the fractions of its length; 'still' over two whole loops. */
export function ltEdgeTimes29(motion: LtMotion29, phase: LtMotionPhase29, ctx: LtMotionContext29): number[] {
  const calm = ctx.movement === 'calm';
  const lengths =
    phase === 'in'
      ? [motion.inMs, ...(calm ? [CALM_IN_MS] : [])]
      : phase === 'out'
        ? [motion.outMs, ...(calm ? [CALM_OUT_MS] : [])]
        : phase === 'takeover'
          ? [motion.takeoverMs]
          : [motion.loopMs > 0 ? motion.loopMs : NO_LOOP_MS];
  const times = lengths.flatMap((length) =>
    phase === 'still'
      ? LT_EDGE_FRACTIONS_29.flatMap((f) => [f * length, length + f * length])
      : LT_EDGE_FRACTIONS_29.map((f) => f * length),
  );
  return [...new Set(times)].sort((a, b) => a - b);
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The gate for one item in one context: scene() and every owned phase at ltEdgeTimes29 never throw, every value
 * is finite, scene ids are unique, and frames name only ids of the scene the view draws. The view draws scene()
 * with the item's own context (no ctx.from), so a takeover context's frames are held to that scene.
 */
export function ltEdgeProblems29(motion: LtMotion29, ctx: LtMotionContext29): string[] {
  const out: string[] = [];
  const { from, ...own } = ctx;
  const ids = new Set<string>();
  try {
    for (const node of motion.scene(own)) {
      if (ids.has(node.id)) out.push(`duplicate node id ${node.id}`);
      ids.add(node.id);
      out.push(...ltValueProblems29(node.rest, `scene.${node.id}.rest`));
    }
  } catch (error) {
    out.push(`scene() throws: ${messageOf(error)}`);
    return out;
  }
  if (from)
    try {
      motion.scene(ctx);
    } catch (error) {
      out.push(`scene() with ctx.from throws: ${messageOf(error)}`);
    }
  for (const phase of motion.owns)
    for (const ms of ltEdgeTimes29(motion, phase, ctx)) {
      const at = `${phase}@${String(ms)}`;
      try {
        const frame = motion.frame(phase, ms, ctx);
        out.push(...ltValueProblems29(frame, at));
        for (const node of frame.nodes ?? [])
          if (!ids.has(node.id)) out.push(`${at} paints unknown node ${node.id}`);
      } catch (error) {
        out.push(`${at} throws: ${messageOf(error)}`);
      }
    }
  return out;
}

/** The gate's contexts for one edge case: bold, calm and reduced. */
export function ltEdgeContexts29(edge: LtEdgeCase29): readonly LtMotionContext29[] {
  const base = sampleLtContext29({ box: edge.box, ...(edge.from && { from: edge.from }) });
  return [base, { ...base, movement: 'calm' }, { ...base, reduced: true }];
}
