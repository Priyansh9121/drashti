import type { BrowserWindow } from 'electron';
import { pageAlive } from './send';

/** Bring a window that has changes not saved to the front. */
export function bringForward(win: BrowserWindow): void {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** A page that answers nothing for this long hangs. */
const ANSWERS_WITHIN_MS = 5000;

/**
 * The question of a window with changes not saved, when Drashti is asked to quit with nothing on the screens, where
 * "Quit Drashti?" is not asked (alpha.31): that quit does not go ahead, and goes on by itself as the window closes. Kept
 * open, or gone on with, the quit is over. A page gone or hung never holds one.
 */
export class QuitQuestion {
  private hung = false;
  private waiting = false;

  /** `quit` asks Drashti to quit once more: anything else that has a question by then asks it. */
  constructor(private readonly quit: () => void) {}

  /** A new window of it. */
  opened(win: BrowserWindow): void {
    this.hung = false;
    this.waiting = false;
    win.on('unresponsive', () => {
      this.hung = true;
    });
    win.on('responsive', () => {
      this.hung = false;
    });
    win.webContents.on('render-process-gone', () => {
      this.over();
    });
  }

  /** Bring it forward and have its page ask. False: it can ask nothing, and the quit goes ahead. */
  asks(win: BrowserWindow | null, ask: () => void): boolean {
    if (this.hung || !pageAlive(win) || win.webContents.isCrashed()) return false;
    bringForward(win);
    ask();
    this.waiting = true;
    // Chromium says that a page hangs only once a click or a key in it goes unanswered (Reading 29): asked here.
    const silent = setTimeout(() => {
      this.hung = true;
    }, ANSWERS_WITHIN_MS);
    void win.webContents
      .executeJavaScript('0')
      .catch(() => undefined)
      .then(() => {
        clearTimeout(silent);
        this.hung = false;
      });
    return true;
  }

  /** The quit that asked is over: its window stays open, or closes for something else. */
  over(): void {
    this.waiting = false;
  }

  /** Its window closed: the quit that asked goes on. */
  closed(): void {
    if (this.waiting) this.quit();
    this.waiting = false;
  }
}
