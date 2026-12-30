import type { OutputWarmUpEnd } from '../../shared/screens/screens';
import { drewEveryScene } from '../outputs/warm-up/warm-up-choice';

/*
 * The stream's page's own GPU warm-up as it opens (Session 60, X21; C19's finding; the owner's answer A to Q60-1).
 * Opened mid-show (the Stream panel's preview, or going live or recording while a show plays), the stream's page warmed
 * its graphics chip up as every page does (render/warm-up/WarmUp.tsx), and that drawing held the hall's frames: a trace on CI's
 * Mac showed the GPU process's main thread 94-98% busy for the 5.5-7.8 s of its warm-up, the hall's longest frame 1-3
 * s, while the new drawing pipelines it made were few and quick (5-25, 13-72 ms in all, even on a new CI Mac): the
 * hall's screens' own warm-ups had made them. So once a hall screen on this computer has drawn its warm-up whole at
 * this start (since the GPU process last started: what it made goes with it) and the opening is over (or does not
 * play), the stream's page draws the show at once, with no warm-up of its own: what it draws with is made. Before then
 * (no hall screen here, or none whose warm-up drew everything; the opening still playing or not yet decided; the GPU
 * process started again since) it warms itself up as before. Where Chromium draws without a graphics chip nothing warms
 * up anywhere, as before. A node never has the stream's page.
 *
 * Nor while a hall screen's is still to be drawn (alpha.33). It goes on beside the hall's show since then, a few scenes
 * at a time, minutes on a slow computer or for as long as a film plays: a stream begun meanwhile warmed itself up first,
 * with no picture of its own for 4-6 s on a Mac, a Go waiting on it, beside the hall's show and with every scene held on
 * the graphics chip a second time. It draws the show at once now, as the hall does.
 *
 * A page's answer is decided once the page can act on it, and stays that page's: "none" as soon as it is given (the
 * page then never begins a warm-up), "as before" once the page draws a picture (its warm-up begins only then; a page
 * open for sound alone, live captions, draws nothing). So a page warming itself up is never told later that it needs
 * none (nor the log said so), a page open first for sound alone is decided when its picture is wanted, and a page that
 * drew the show at once goes on so after the GPU process stopped (a page warms up at most once, as it opens).
 */

/** The log's line for a stream's page that draws the show without a warm-up of its own. */
export const STREAM_PAGE_NO_WARM_UP =
  'Warm-up: none of its own, the hall’s screens drew theirs at this start, for the stream’s page';

/** The same while a hall screen's warm-up goes on beside its show (alpha.33). */
export const STREAM_PAGE_HALL_WARMS =
  'Warm-up: none of its own, the hall’s screens draw theirs beside the show, for the stream’s page';

export class StreamPageWarmUp {
  /** A hall screen here has drawn its warm-up whole since the GPU process last started. */
  private hallDrew = false;
  /** The opening at this start: not yet decided (the operator window has not asked), playing, or over (or none). */
  private opening: 'undecided' | 'playing' | 'over' = 'undecided';
  /** The answer kept for the stream's page (there is one at a time, stream-service.ts), by its page's id. */
  private kept: { pageId: number; skip: boolean } | null = null;

  constructor(
    private readonly log: (line: string) => void,
    /** Whether a hall screen here draws its warm-up beside its show now, or waits to. */
    private readonly hallWarms: () => boolean = () => false,
  ) {}

  /** A hall screen on this computer said how its warm-up ended (Session 58, WU-2): counted as for the outputs. */
  hallEnded(end: Pick<OutputWarmUpEnd, 'how' | 'atOnce' | 'whole'>): void {
    if (drewEveryScene(end)) this.hallDrew = true;
  }

  /** The GPU process stopped: the pipelines the warm-ups made went with it (a page's answer stays its own). */
  gpuGone(): void {
    this.hallDrew = false;
  }

  /** The opening plays at this start, from its plan until it ends. */
  openingPlays(): void {
    this.opening = 'playing';
  }

  /** The opening is over, or does not play at this start. */
  openingOver(): void {
    this.opening = 'over';
  }

  /**
   * Whether the stream's page `pageId` draws the show without a warm-up of its own, `picture` saying whether it draws a
   * picture now. Kept for that page once it is "none" (said in the log then) or once the page draws a picture.
   */
  skips(pageId: number, picture: boolean): boolean {
    if (this.kept?.pageId === pageId) return this.kept.skip;
    const skip = (this.hallDrew || this.hallWarms()) && this.opening === 'over';
    if (skip || picture) {
      this.kept = { pageId, skip };
      if (skip) this.log(this.hallDrew ? STREAM_PAGE_NO_WARM_UP : STREAM_PAGE_HALL_WARMS);
    }
    return skip;
  }
}
