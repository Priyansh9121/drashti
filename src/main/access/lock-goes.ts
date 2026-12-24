import type { BrowserWindow } from 'electron';

/*
 * How the lock window goes once this computer is let in (alpha.31): it stands, only looked at, until the operator window
 * first shows, so there is never a moment with nothing on the screen. The answer is given by then and Drashti is opening:
 * this waits for that window and holds nothing up, and behind-the-lock.ts refuses whatever the lock's page still asks.
 */

/** An operator window that never shows does not keep the lock's longer than this, nor does a page that hangs. */
export const LOCK_GOES_AFTER_MS = 4000;

/** Has `run` called at each of something's moments; what it returns ends that. */
type Follow = (run: () => void) => () => void;

/**
 * Close `lock` as `operator` first shows. At the next turn, as it always was, with no operator window to wait for: the
 * library is put in order first (library/in-order.ts has a window of its own) or Drashti did not open. At once as
 * Drashti quits, its access is taken away or the operator window is gone. LOCK_GOES_AFTER_MS from now it is gone for
 * sure: a page that hangs does not answer a close, and nothing on it needs keeping.
 */
export function closeOnceShown(o: {
  lock: BrowserWindow;
  operator: BrowserWindow | null;
  quits: Follow;
  accessEnds: Follow;
}): void {
  const { lock, operator } = o;
  const ends: (() => void)[] = [];
  const over = () => {
    for (const end of ends.splice(0)) end();
  };
  const close = () => {
    over();
    if (!lock.isDestroyed()) lock.close();
  };
  const last = setTimeout(() => {
    over();
    if (!lock.isDestroyed()) lock.destroy();
  }, LOCK_GOES_AFTER_MS);
  // Closed by hand meanwhile: Drashti opens all the same, and nothing waits any more.
  lock.once('closed', () => {
    clearTimeout(last);
    over();
  });
  if (operator === null || operator.isDestroyed() || operator.isVisible()) {
    const next = setTimeout(close, 0);
    ends.push(() => {
      clearTimeout(next);
    });
    return;
  }
  ends.push(o.quits(close), o.accessEnds(close));
  operator.once('show', close);
  operator.once('closed', close);
  ends.push(() => {
    operator.off('show', close);
    operator.off('closed', close);
  });
}
