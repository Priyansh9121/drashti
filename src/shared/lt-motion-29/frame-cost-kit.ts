/**
 * The lower-third motions' cost probe (SC-PERF), shared by frame-cost.run.ts (the measuring run, through
 * scripts/lt-motion-29-cost.mjs) and frame-cost.test.ts (the gross-regression bound). Pure helpers only: no test
 * runner import, and index.ts never imports it, so it never ships.
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
import { sampleLtBox29, sampleLtContext29 } from './conformance';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtRect29,
} from './contract';

/** The three ways a frame is asked for: bold, calm, and reduced motion (bold movement, reduced on). */
export type LtCostMode29 = 'bold' | 'calm' | 'reduced';
export const LT_COST_MODES_29 = ['bold', 'calm', 'reduced'] as const satisfies readonly LtCostMode29[];

export function ltCostContext29(mode: LtCostMode29): LtMotionContext29 {
  return mode === 'reduced' ? sampleLtContext29({ reduced: true }) : sampleLtContext29({ movement: mode });
}

const round = (n: number) => Math.round(n * 100) / 100;
const shifted = (rect: LtRect29, x: number, y: number): LtRect29 => ({
  ...rect,
  x: round(rect.x + x),
  y: round(rect.y + y),
});

/**
 * A long band (the node-count probe only): a three-word name of 24 graphemes over a six-word role of 48, 1080p.
 * Items that draw one node per word or grapheme grow with it.
 */
export function ltCostLongBox29(): LtBox29 {
  const line = (y: number, height: number, words: number, graphemes: number, cell: number) => {
    const per = graphemes / words;
    const gap = cell / 2;
    const width = graphemes * cell + (words - 1) * gap;
    return {
      rect: { x: 48, y, width, height },
      words: Array.from({ length: words }, (_, w) => ({
        x: 48 + w * (per * cell + gap),
        y,
        width: per * cell,
        height,
      })),
      graphemes: Array.from({ length: graphemes }, (_, g) => ({
        x: 48 + g * cell + Math.floor(g / per) * gap,
        y,
        width: cell,
        height,
      })),
    };
  };
  return { width: 1500, height: 208, px: 1, lines: [line(24, 92, 3, 24, 40), line(128, 56, 6, 48, 22)] };
}

/** Where the sample's outgoing band sat, in the incoming band's pixels: 36 px higher, as a taller band would. */
export const LT_COST_FROM_OFFSET_29 = { x: 0, y: -36 } as const;

/**
 * An outgoing band for a takeover, as the view's ltBoxIn29 gives it: the sample band, its rects translated by the
 * offset. A fresh object each call, as the view builds one each frame (ltTakeoverContext29).
 */
export function ltCostFrom29(): LtBox29 {
  const box = sampleLtBox29();
  const { x, y } = LT_COST_FROM_OFFSET_29;
  return {
    ...box,
    x,
    y,
    lines: box.lines.map((line) => ({
      rect: shifted(line.rect, x, y),
      words: line.words.map((r) => shifted(r, x, y)),
      graphemes: line.graphemes.map((r) => shifted(r, x, y)),
    })),
  };
}

/** A takeover's context: the item's own with a freshly built ctx.from, a new object each call (as the view). */
export function ltCostTakeoverContext29(ctx: LtMotionContext29): LtMotionContext29 {
  return { ...ctx, from: ltCostFrom29() };
}

/** A phase's length as the probe walks it: in, out and takeover once; still for two loops (1 s with no loop). */
export function ltCostLength29(motion: LtMotion29, phase: LtMotionPhase29): number {
  switch (phase) {
    case 'in':
      return motion.inMs;
    case 'out':
      return motion.outMs;
    case 'takeover':
      return motion.takeoverMs;
    case 'still':
      return motion.loopMs > 0 ? 2 * motion.loopMs : 1000;
  }
}

/** One phase at 60 fps: 0, 1000/60, 2000/60, ... and the phase's last ms. */
export function ltCostTimes29(length: number, fps = 60): number[] {
  const out: number[] = [];
  for (let i = 0; (i * 1000) / fps < length; i++) out.push((i * 1000) / fps);
  out.push(length);
  return out;
}

const defined = (value: object) => Object.values(value).filter((v) => v !== undefined).length;

/** The fields one native pose frame writes: each pose's fields, a per-unit pose function as one field. */
export function ltNativeFields29(native: ReviewedPoseFrame | undefined): number {
  if (!native) return 0;
  let n = 0;
  for (const slot of Object.values(native) as unknown[]) {
    if (slot === undefined) continue;
    if (typeof slot === 'function' || typeof slot !== 'object' || slot === null) n += 1;
    else n += defined(slot);
  }
  return n;
}

/** The fields one frame writes: node paint fields (an id is not one) and native pose fields. */
export function ltFieldsWritten29(frame: LtMotionFrame29): { nodes: number; native: number } {
  let nodes = 0;
  for (const node of frame.nodes ?? []) nodes += defined(node) - 1;
  return { nodes, native: ltNativeFields29(frame.native) + (frame.fromWords === undefined ? 0 : 1) };
}
