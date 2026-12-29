import type { BrowserWindow, Rectangle } from 'electron';

type Placed = Pick<BrowserWindow, 'getBounds' | 'setBounds'>;

/**
 * Has a window stand where it was put (alpha.31). On Windows, the system may size one again as it comes from a display of
 * another scaling (a laptop at 150 %, a projector at 100 %), after it was put there: the hall's picture too small or too
 * large, the controls' foot under the taskbar. Put there once more then; one that stands right is left, so nothing flickers.
 */
export function standAt(win: Placed, at: Rectangle, platform = process.platform): void {
  if (platform !== 'win32') return;
  const now = win.getBounds();
  if (now.x !== at.x || now.y !== at.y || now.width !== at.width || now.height !== at.height)
    win.setBounds(at);
}

/** Puts a window on a display, and has it stand there. */
export function placeWindow(win: Placed, at: Rectangle, platform = process.platform): void {
  win.setBounds(at);
  standAt(win, at, platform);
}

/**
 * Moves the controls to a free display. Full screen, a Mac's window takes no new place, and they stayed under the hall's
 * picture: out of full screen first, then `again` moves them, once it is left.
 */
export function moveControls(
  win: Placed & Pick<BrowserWindow, 'isFullScreen' | 'setFullScreen' | 'once'>,
  at: Rectangle,
  again: () => void,
): void {
  if (!win.isFullScreen()) {
    placeWindow(win, at);
    return;
  }
  win.once('leave-full-screen', again);
  win.setFullScreen(false);
}
