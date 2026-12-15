/**
 * The lower-third motions' gross-regression bound (SC-PERF): never a speed test. On the sample band, no scene() has
 * more than 64 nodes, and no frame() costs over 2 ms, in bold, calm or reduced, over every owned phase at 60 fps
 * (still: one loop). The measured costs are about a hundred times under it (frame-cost.run.ts; SC-PERF-REPORT.md).
 *
 * Not flaky: a frame counts as over only when every one of its tries is over. It is timed once after a warm-up
 * walk; only a frame over the bound is tried again, in later passes with a growing pause between them (up to about
 * 6 s), so a runner that stalls for a while (CI's do) never fails it, and a frame that really costs 2 ms never passes.
 */
import { describe, expect, it } from 'vitest';
import './index';
import {
  ltMotion29,
  ltMotionIds29,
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
  return out;
}

const CONTEXTS: Readonly<Record<LtCostMode29, LtMotionContext29>> = {
  bold: ltCostContext29('bold'),
  calm: ltCostContext29('calm'),
  reduced: ltCostContext29('reduced'),
};

/** One frame's cost in ms, asked as the view asks it (a takeover with a freshly built ctx.from). */
function cost({ motion, mode, phase, ms }: Frame): number {
  const own = CONTEXTS[mode];
  const ctx = phase === 'takeover' ? ltCostTakeoverContext29(own) : own;
  const from = performance.now();
  motion.frame(phase, ms, ctx);
  return performance.now() - from;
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
    let over = frames.filter((frame) => cost(frame) > MAX_FRAME_MS);
    for (const wait of RETRY_PAUSES_MS) {
      if (over.length === 0) break;
      await pause(wait);
      over = over.filter((frame) => cost(frame) > MAX_FRAME_MS);
    }
    expect(
      over.map(({ motion, mode, phase, ms }) => `${motion.id} ${mode} ${phase}@${ms.toFixed(1)}`),
    ).toEqual([]);
  });
});
