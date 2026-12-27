import type { BrowserWindow } from 'electron';

/*
 * How the lock window goes once this computer is let in (alpha.31): it stands, only looked at, until the operator window
 * first shows, so there is never a moment with nothing on the screen. The answer is given by then and Drashti is opening:
 * this waits for that window, and behind-the-lock.ts refuses whatever the lock's page still asks. Nothing holds Drashti
 * up; only as a token is taken does its window, loading meanwhile, let the lock's light come up before it shows.
 */

/** An operator window that never shows does not keep the lock's longer than this, nor does a page that hangs. */
export const LOCK_GOES_AFTER_MS = 4000;

/** From the yes until the light behind the lock's card has come up: its page's own times (access/access-world.css, access-doors.css). */
export const LIGHT_COMES_MS = 750;
/**
 * From a press until it shows: the second of a double click still lands on the lock's page. Only for a press in the first
 * 0.35 s after the yes: a later one hurries nothing, and the window can be there, slide and all, before its second.
 */
export const SECOND_PRESS_MS = 400;

/**
 * A token was taken: its tick and the light on the lock window are seen out before the operator window comes in front of
 * them. That window is made and loads as ever; what this returns is given its first `show`, and runs it LIGHT_COMES_MS
 * from now, or SECOND_PRESS_MS after a key or press on the lock window, or as that window goes; at once when it asks
 * later than that, where nothing is to move (`still`), and should anything here go wrong.
 */
export function onceTheLightIsUp(lock: BrowserWindow, still: () => boolean): (show: () => void) => void {
  let waits: (() => void) | null = null;
  let up = false;
  const now = () => {
    if (up) return;
    up = true;
    clearTimeout(latest);
    waits?.();
  };
  const latest = setTimeout(now, LIGHT_COMES_MS);
  try {
    if (still()) now();
    lock.once('closed', now);
    lock.webContents.on('input-event', (_event, { type, modifiers }) => {
      // Not the key still held from the press that sent the token.
      const key = (type === 'rawKeyDown' || type === 'keyDown') && !modifiers?.includes('isautorepeat');
      if (key || type === 'mouseDown' || type === 'touchStart') setTimeout(now, SECOND_PRESS_MS);
    });
  } catch {
    now();
  }
  return (show) => {
    if (up) show();
    else waits = show;
  };
}

/** Has `run` called at each of something's moments; what it returns ends that. */
type Follow = (run: () => void) => () => void;

/**
 * Close `lock` as `operator` first shows. At the next turn, as it always was, with no operator window to wait for: the
 * library is put in order first (library/backup/in-order.ts has a window of its own) or Drashti did not open. At once as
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
