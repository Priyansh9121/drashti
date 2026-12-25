import type { ApiAnswer } from './device';
import { onOnline, useFeed } from './feed';

/** How long after a read that failed it is asked for again (ms): twice as long each time, up to the most. */
export const READ_AGAIN_MS = 3000;
export const READ_AGAIN_MOST_MS = 60_000;

/** A read that failed for now (Drashti busy, or not reached): never one it says no to, or that is gone. */
export const failedForNow = (answer: ApiAnswer<unknown>): boolean =>
  !answer.ok && ![401, 403, 404].includes(answer.status);

let connection = 0;
onOnline(() => {
  connection += 1;
});

/**
 * A read this page needs, asked for again a little later when it failed for now. While the feed lives on nothing else asks
 * for it: a phone stayed at "Opening…", or with no playlists, until something changed. With the feed down nothing is asked:
 * a new connection reads everything afresh.
 *
 * The same thing failing on is asked for less and less often: every phone may be asking for one broken presentation, for a
 * whole sabha. A good read or a new connection starts it over.
 */
export class ReadAgain {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private wait = READ_AGAIN_MS;
  private during = connection;

  /** Nothing is asked for again: something else is read now, or the page is left. */
  stop(): void {
    clearTimeout(this.timer);
    this.wait = READ_AGAIN_MS;
  }

  /** What came of the read: `read` does it again, if it is to be. */
  after(answer: ApiAnswer<unknown>, read: () => void): void {
    clearTimeout(this.timer);
    if (!failedForNow(answer) || this.during !== connection) this.stop();
    this.during = connection;
    if (!failedForNow(answer)) return;
    this.timer = setTimeout(() => {
      this.wait = Math.min(this.wait * 2, READ_AGAIN_MOST_MS);
      if (useFeed.getState().state === 'online') read();
    }, this.wait);
  }
}
