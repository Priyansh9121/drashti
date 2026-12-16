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
 *
 * The stream's page's warm-up counts too (K15, sc-warm-2, the lead's ruling of 17 Dec: X21 the other way round). A hall
 * screen opened while the stream is live drew its own warm-up, and that drawing held the stream's picture (its frames
 * stopped while its sound ran on: 3 s on a Mac, ui29-stream-sound-under-load.spec.ts :336); with none of the hall's
 * own, nothing held. Both pages warm the same scenes up. So once the stream's page says it drew its warm-up whole (one
 * word, `streamSaid`), an output decided from then draws the show at once. Anything else it says, or nothing, changes
 * nothing: a hall screen then warms itself up as before, as it does after the GPU process stops.
 */

/** The log's line for an output page that draws the show with no warm-up of its own: its warm-up's end, once. */
export function outputNoWarmUpLine(name: string, by: 'hall' | 'stream' = 'hall'): string {
  return by === 'stream'
    ? `Warm-up of ${name}: none of its own, the stream’s page drew its warm-up whole at this start`
    : `Warm-up of ${name}: none of its own, a hall screen here drew its warm-up whole at this start`;
}

/** The stream's page's one word for its warm-up drawn whole (K15; preload's stream.page.reportWarmUp). */
export const STREAM_WARM_UP_WHOLE = 'whole';

export class OutputsWarmedHere {
  /**
   * What has drawn its warm-up whole here since the GPU process last started: a hall screen, else the stream's page
   * (K15), else nothing.
   */
  private drew: 'hall' | 'stream' | null = null;
  /** Each page's answer once decided, by its page's id: true, it draws the show with no warm-up of its own. */
  private readonly kept = new Map<number, boolean>();

  constructor(private readonly log: (line: string) => void) {}

  /**
   * A hall screen here said how its warm-up ended (Session 58, WU-2): drawn whole, or at its cap with the rest drawn at
   * once (every scene drawn, as sc-warm's cap rule does), counts; ended otherwise (unseen, a failed scene, cut short) not.
   */
  ended(end: Pick<OutputWarmUpEnd, 'how' | 'atOnce'>): void {
    if (end.how === 'drawn' || (end.how === 'cap' && end.atOnce === true)) this.drew = 'hall';
  }

  /**
   * The stream's page said how its warm-up ended (K15): only its one word for drawn whole counts; anything else is
   * nothing. A hall screen's own whole warm-up, if there was one, stays the one the log names.
   */
  streamSaid(word: unknown): void {
    if (word === STREAM_WARM_UP_WHOLE && this.drew === null) this.drew = 'stream';
  }

  /** The GPU process stopped: what the warm-ups made went with it (a page's answer stays its own). */
  gpuGone(): void {
    this.drew = null;
  }

  /**
   * Whether output page `pageId` (`name` for the log), showing as `role`, draws the show with no warm-up of its own.
   * Decided as its warm-up would begin, and kept: a stage screen's page is not decided until its role would warm up.
   */
  skips(pageId: number, name: string, role: ScreenRole): boolean {
    const kept = this.kept.get(pageId);
    if (kept !== undefined) return kept;
    if (role === 'stage') return false;
    const by = this.drew;
    const skip = by !== null;
    this.kept.set(pageId, skip);
    if (by) this.log(outputNoWarmUpLine(name, by));
    return skip;
  }

  /** An output window closed. */
  forget(pageId: number): void {
    this.kept.delete(pageId);
  }
}
