/**
 * The lower-third motions' gross-regression bound (SC-PERF): never a speed test. On the sample band, no scene() has
 * more than 64 nodes, and no frame() costs over 2 ms, in bold, calm or reduced, over every owned phase at 60 fps
 * (still: one loop). The measured costs are about a hundred times under it (frame-cost.run.ts; SC-PERF-REPORT.md).
 *
 * An out taken mid-loop (ctx.loopMsAtOut, out-from-loop.ts) is in the bound too: its first frame works out the carry
 * from the live loop pose (0.6-2 ms on the heaviest items, SC-CONT-REPORT-2), so each try of it gets a band of its own,
 * as each new out does, and never a carry a try before it worked out; its later frames reuse the carry, as the view's do.
 *
 * Not flaky: a frame's cost is the least of its tries (a runner's stall or a collection is not its cost), and it is
 * over only when every try is. Each frame is timed once after a warm-up walk: one try under the bound settles it, as
 * the least of more tries could only be lower. A frame over it is timed TRIES times more, a first out from mid-loop on
 * a fresh band each time (the carry worked out again), and, while still over, again in later passes with a growing
 * pause between them (up to about 6 s): a shared runner that stalls (CI's do) never fails it, and a frame whose least
 * cost is over 2 ms never passes. That is real cost, and it is fixed in the item or the carry, never in this bound.
 */
import { describe, expect, it } from 'vitest';
import './index';
import {
  ltMotion29,
  ltMotionIds29,
  ltOutContext29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionPhase29,
} from './contract';
import {
  LT_COST_MODES_29,
  ltCostContext29,
  ltCostTakeoverContext29,
  ltCostTimes29,
  type LtCostMode29,
} from './frame-cost-kit';

const MAX_NODES = 64;
const MAX_FRAME_MS = 2;
const RETRY_PAUSES_MS = [25, 50, 100, 200, 400, 800, 1600, 3200];
/** Tries of a frame found over the bound, in each pass: the least of them is its cost. */
const TRIES = 5;

const motions = (): LtMotion29[] =>
  ltMotionIds29().map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`no motion ${id}`);
    return motion;
  });

interface Frame {
  motion: LtMotion29;
  mode: LtCostMode29;
  phase: LtMotionPhase29;
  ms: number;
  /** An out taken mid-loop: the still ms it began at (ctx.loopMsAtOut). */
  atOut?: number;
  /** Its first frame: a band of its own each try, so the carry is worked out every time, as for a new out. */
  fresh?: boolean;
}

function framesOf(motion: LtMotion29): Frame[] {
  const out: Frame[] = [];
  for (const mode of LT_COST_MODES_29)
    for (const phase of motion.owns) {
      const length =
        phase === 'in'
          ? motion.inMs
          : phase === 'out'
            ? motion.outMs
            : phase === 'takeover'
              ? motion.takeoverMs
              : Math.max(1, motion.loopMs);
      for (const ms of ltCostTimes29(length)) out.push({ motion, mode, phase, ms });
    }
  // An out taken mid-loop, in bold and calm (reduced runs no loop): its first frame at a quarter, half and three
  // quarters of the loop, each worked out afresh; and the whole out from half-way, on the carry its first frame made.
  if (motion.owns.includes('out') && motion.loopMs > 0)
    for (const mode of ['bold', 'calm'] as const) {
      const period = mode === 'calm' ? 24000 : motion.loopMs;
      for (const share of [0.25, 0.5, 0.75])
        out.push({ motion, mode, phase: 'out', ms: 0, atOut: period * share, fresh: true });
      for (const ms of ltCostTimes29(motion.outMs))
        out.push({ motion, mode, phase: 'out', ms, atOut: period / 2 });
    }
  return out;
}

const CONTEXTS: Readonly<Record<LtCostMode29, LtMotionContext29>> = {
  bold: ltCostContext29('bold'),
  calm: ltCostContext29('calm'),
  reduced: ltCostContext29('reduced'),
};

/** The mid-loop outs' contexts, one per mode and still ms (the view makes one per out). */
const OUTS = new Map<string, LtMotionContext29>();
const outOf = (mode: LtCostMode29, atOut: number) => {
  const key = `${mode} ${String(atOut)}`;
  const known = OUTS.get(key) ?? ltOutContext29(CONTEXTS[mode], atOut);
  OUTS.set(key, known);
  return known;
};

/**
 * One frame's cost in ms, asked as the view asks it (a takeover with a freshly built ctx.from; an out taken mid-loop
 * with its loopMsAtOut, its first frame on a band of its own).
 */
function cost({ motion, mode, phase, ms, atOut, fresh }: Frame): number {
  const own = CONTEXTS[mode];
  const ctx =
    phase === 'takeover'
      ? ltCostTakeoverContext29(own)
      : atOut === undefined
        ? own
        : fresh
          ? ltOutContext29({ ...own, box: { ...own.box } }, atOut)
          : outOf(mode, atOut);
  const from = performance.now();
  motion.frame(phase, ms, ctx);
  return performance.now() - from;
}

/** A frame's cost: the least of TRIES tries. */
function least(frame: Frame): number {
  let best = Infinity;
  for (let i = 0; i < TRIES; i++) best = Math.min(best, cost(frame));
  return best;
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

describe('lower-third motions: gross cost bound', () => {
  it('registers the 48', () => {
    expect(ltMotionIds29()).toHaveLength(48);
  });

  it(`draws no scene of more than ${String(MAX_NODES)} nodes on the sample band`, () => {
    const over = motions().flatMap((motion) =>
      LT_COST_MODES_29.flatMap((mode) => {
        const n = motion.scene(ltCostContext29(mode)).length;
        return n > MAX_NODES ? [`${motion.id} ${mode}: ${String(n)} nodes`] : [];
      }),
    );
    expect(over).toEqual([]);
  });

  it(`costs no frame over ${String(MAX_FRAME_MS)} ms`, async () => {
    const frames = motions().flatMap(framesOf);
    for (const frame of frames) cost(frame);
    let over = frames.filter((frame) => cost(frame) > MAX_FRAME_MS && least(frame) > MAX_FRAME_MS);
    for (const wait of RETRY_PAUSES_MS) {
      if (over.length === 0) break;
      await pause(wait);
      over = over.filter((frame) => least(frame) > MAX_FRAME_MS);
    }
    expect(
      over.map(
        ({ motion, mode, phase, ms, atOut, fresh }) =>
          `${motion.id} ${mode} ${phase}@${ms.toFixed(1)}${atOut === undefined ? '' : ` from still ${atOut.toFixed(0)}${fresh ? ' (first)' : ''}`}`,
      ),
    ).toEqual([]);
  });
});
