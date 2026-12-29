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

const full = new WeakSet<object>();
/**
 * Hears a window go into full screen and out of it, from its making. On a Mac it says it is out of it (isFullScreen) as
 * its way out begins, while the system still makes it smaller: sized by us then, it was pulled two ways and shook.
 */
export function followFullScreen(win: Pick<BrowserWindow, 'on'>): void {
  win.on('enter-full-screen', () => full.add(win));
  win.on('leave-full-screen', () => full.delete(win));
}

/** What is wanted, or all the room there is; never under 400, whatever a remote session with no screen says it has. */
export const within = (wanted: number, room: number): number => Math.max(400, Math.min(wanted, room));

/** The least size the controls' window goes down to, on a display with this room. */
export const leastSize = (room: Rectangle): { width: number; height: number } => ({
  width: within(1024, room.width),
  height: within(640, room.height),
});

/**
 * The controls' display changed its size or its scale (a laptop often does as a projector is plugged in): they stand
 * whole in the room there is now, their least size too. Too large, their foot, with Black-out and Clear all, lay under
 * the taskbar, and no hand could make the window shorter.
 */
export function fitControls(
  win: Placed &
    Pick<BrowserWindow, 'isFullScreen' | 'isMaximized' | 'isMinimized' | 'setMinimumSize' | 'once'>,
  room: Rectangle,
): void {
  if (full.has(win) && !win.isFullScreen()) {
    win.once('leave-full-screen', () => {
      fitControls(win, room);
    });
    return;
  }
  const least = leastSize(room);
  win.setMinimumSize(least.width, least.height);
  // The system sizes those itself.
  if (win.isFullScreen() || win.isMaximized() || win.isMinimized()) return;
  const { x, y, width, height } = win.getBounds();
  const at = { width: Math.min(width, room.width), height: Math.min(height, room.height) };
  if (at.width === width && at.height === height) return;
  placeWindow(win, {
    ...at,
    x: Math.max(room.x, Math.min(x, room.x + room.width - at.width)),
    y: Math.max(room.y, Math.min(y, room.y + room.height - at.height)),
  });
}

/**
 * Moves the controls to a free display. Full screen, a Mac's window takes no new place, and they stayed under the hall's
 * picture: out of full screen first, then `again` moves them, once it is left.
 */
export function moveControls(
  win: Placed & Pick<BrowserWindow, 'isFullScreen' | 'setFullScreen' | 'setMinimumSize' | 'once'>,
  at: Rectangle,
  again: () => void,
): void {
  if (!win.isFullScreen() && !full.has(win)) {
    // `at` is no larger than the room there: a least size from a larger display never holds the window past it.
    const least = leastSize(at);
    win.setMinimumSize(least.width, least.height);
    placeWindow(win, at);
    return;
  }
  win.once('leave-full-screen', again);
  if (win.isFullScreen()) win.setFullScreen(false);
}
