import type { OutputWarmUpEnd, ScreenRole } from '../../shared/screens';

/*
 * An output's own GPU warm-up once this GPU process has warmed one up (bh-outputs, the lead's ruling of 16 Dec 2026 for
 * the owner: X21's rule, stream/stream-warm.ts, extended to the outputs). Each output page warmed its graphics chip up
 * before it drew the show (render/WarmUp.tsx), black meanwhile, and with alpha.29's 48 transition kinds that is 3-7 s on
 * a Mac (alpha.28: about 1 s): a projector turned on again mid-show, a screen moved to another display, or a Stage
 * screen given the Audience job (its page never warmed up as a stage screen) showed the hall black that long. What a
 * warm-up makes the GPU process keeps, for every window, until it stops. So once a hall screen here has drawn its
 * warm-up whole since the GPU process last started (or drawn the rest of it at once at its cap: render/WarmUp.tsx), an
 * output page decided from then draws the show at once, with no warm-up of its own. The first output of a start, and
 * every one decided before then, warms up as before; after the GPU process stops (what it made went with it) the next
 * page warms up again. Where Chromium draws without a graphics chip nothing warms up anywhere (warm-up-choice.ts), as
 * before. A node's outputs are its own GPU's, and keep their warm-up.
 *
 * Each page's answer is decided once, as its warm-up would begin, and stays that page's (as the stream page's does): a
 * page warming itself up is never told later that it needs none, nor the log said so; a stage screen's page, which
 * draws no warm-up, is decided when it is first given a job that would (Audience, say); and a page that drew the show
 * at once goes on so after the GPU process stopped.
 */

/** The log's line for an output page that draws the show with no warm-up of its own: its warm-up's end, once. */
export function outputNoWarmUpLine(name: string): string {
  return `Warm-up of ${name}: none of its own, a hall screen here drew its warm-up whole at this start`;
}

export class OutputsWarmedHere {
  /** A hall screen here has drawn its warm-up whole since the GPU process last started. */
  private drew = false;
  /** Each page's answer once decided, by its page's id: true, it draws the show with no warm-up of its own. */
  private readonly kept = new Map<number, boolean>();

  constructor(private readonly log: (line: string) => void) {}

  /**
   * A hall screen here said how its warm-up ended (Session 58, WU-2): drawn whole, or at its cap with the rest drawn at
   * once (every scene drawn, as sc-warm's cap rule does), counts; ended otherwise (unseen, a failed scene, cut short) not.
   */
  ended(end: Pick<OutputWarmUpEnd, 'how' | 'atOnce'>): void {
    if (end.how === 'drawn' || (end.how === 'cap' && end.atOnce === true)) this.drew = true;
  }

  /** The GPU process stopped: what the warm-ups made went with it (a page's answer stays its own). */
  gpuGone(): void {
    this.drew = false;
  }

  /**
   * Whether output page `pageId` (`name` for the log), showing as `role`, draws the show with no warm-up of its own.
   * Decided as its warm-up would begin, and kept: a stage screen's page is not decided until its role would warm up.
   */
  skips(pageId: number, name: string, role: ScreenRole): boolean {
    const kept = this.kept.get(pageId);
    if (kept !== undefined) return kept;
    if (role === 'stage') return false;
    const skip = this.drew;
    this.kept.set(pageId, skip);
    if (skip) this.log(outputNoWarmUpLine(name));
    return skip;
  }

  /** An output window closed. */
  forget(pageId: number): void {
    this.kept.delete(pageId);
  }
}
