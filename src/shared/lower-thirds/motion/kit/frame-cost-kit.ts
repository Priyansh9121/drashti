/**
 * What frame-cost.test.ts (the lower-third motions' gross-regression bound, SC-PERF) asks frames of. Pure helpers only:
 * no test runner import, and index.ts never imports it, so it never ships.
 */
import { sampleLtBox29, sampleLtContext29 } from './conformance';
import type { LtBox29, LtMotionContext29, LtRect29 } from './contract';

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

/** Where the sample's outgoing band sat, in the incoming band's pixels: 36 px higher, as a taller band would. */
const LT_COST_FROM_OFFSET_29 = { x: 0, y: -36 } as const;

/**
 * An outgoing band for a takeover, as the view's ltBoxIn29 gives it: the sample band, its rects translated by the
 * offset. A fresh object each call, as the view builds one each frame (ltTakeoverContext29).
 */
function ltCostFrom29(): LtBox29 {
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

/** One phase at 60 fps: 0, 1000/60, 2000/60, ... and the phase's last ms. */
export function ltCostTimes29(length: number): number[] {
  const out: number[] = [];
  for (let i = 0; (i * 1000) / 60 < length; i++) out.push((i * 1000) / 60);
  out.push(length);
  return out;
}
