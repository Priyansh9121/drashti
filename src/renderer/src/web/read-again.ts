import type { ApiAnswer } from './device';
import { useFeed } from './feed';

/** How long after a read that failed it is asked for again (ms). */
export const READ_AGAIN_MS = 3000;

/** A read that failed for now (Drashti busy, or not reached): never one it says no to, or that is gone. */
export const failedForNow = (answer: ApiAnswer<unknown>): boolean =>
  !answer.ok && ![401, 403, 404].includes(answer.status);

/**
 * A read this page needs, asked for again a little later when it failed for now. While the feed lives on nothing else asks
 * for it: a phone stayed at "Opening…", or with no playlists, until something changed. With the feed down nothing is asked:
 * a new connection reads everything afresh.
 */
export class ReadAgain {
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Nothing is asked for again: something else is read now, or the page is left. */
  stop(): void {
    clearTimeout(this.timer);
  }

  /** What came of the read: `read` does it again, if it is to be. */
  after(answer: ApiAnswer<unknown>, read: () => void): void {
    this.stop();
    if (!failedForNow(answer)) return;
    this.timer = setTimeout(() => {
      if (useFeed.getState().state === 'online') read();
    }, READ_AGAIN_MS);
  }
}
