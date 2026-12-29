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
/** Windows: the room that changed while a window filled its display or was in the taskbar, until it has a size of its own. */
const toFit = new WeakMap<object, Rectangle>();
/** How far a window snapped to an edge of Windows' stands past it, unseen. */
const UNSEEN_EDGE = 8;

type Controls = Placed &
  Pick<
    BrowserWindow,
    'isDestroyed' | 'isFullScreen' | 'isMaximized' | 'isMinimized' | 'setMinimumSize' | 'once'
  >;

/**
 * Hears a window go into full screen and out of it, from its making. On a Mac it says it is out of it (isFullScreen) as
 * its way out begins, while the system still makes it smaller: sized by us then, it was pulled two ways and shook.
 * On Windows, one that goes back to its own size after its display changed is fitted then: that size was for the room
 * before, and its foot came to lie under the taskbar (alpha.33).
 */
export function followFullScreen(
  win: Controls & Pick<BrowserWindow, 'on'>,
  /** The room on the display it is on now. */
  roomNow: () => Rectangle,
  platform = process.platform,
): void {
  win.on('enter-full-screen', () => full.add(win));
  win.on('leave-full-screen', () => full.delete(win));
  if (platform !== 'win32') return;
  // Once the system has sized it.
  const fit = () =>
    setImmediate(() => {
      const room = toFit.get(win);
      if (!room || win.isDestroyed()) return;
      toFit.delete(win);
      // Pulled off to another display by its title, it is in the person's hand.
      const now = roomNow();
      if (now.x === room.x && now.y === room.y) fitControls(win, now, platform);
    });
  win.on('unmaximize', fit);
  win.on('restore', fit);
  win.on('leave-full-screen', fit);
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
export function fitControls(win: Controls, room: Rectangle, platform = process.platform): void {
  if (full.has(win) && !win.isFullScreen()) {
    win.once('leave-full-screen', () => {
      fitControls(win, room, platform);
    });
    return;
  }
  const least = leastSize(room);
  win.setMinimumSize(least.width, least.height);
  // The system sizes those itself.
  if (win.isFullScreen() || win.isMaximized() || win.isMinimized()) {
    if (platform === 'win32') toFit.set(win, room);
    return;
  }
  toFit.delete(win);
  const { x, y, width, height } = win.getBounds();
  const size = { width: Math.min(width, room.width), height: Math.min(height, room.height) };
  const at = {
    ...size,
    x: Math.max(room.x, Math.min(x, room.x + room.width - size.width)),
    y: Math.max(room.y, Math.min(y, room.y + room.height - size.height)),
  };
  // A Mac moves a window into the room itself; Windows leaves its foot where it was.
  const out = platform === 'win32' && Math.max(Math.abs(at.x - x), Math.abs(at.y - y)) > UNSEEN_EDGE;
  if (size.width === width && size.height === height && !out) return;
  placeWindow(win, at, platform);
}

/**
 * Moves the controls to a free display. Full screen, a Mac's window takes no new place, and they stayed under the hall's
 * picture: out of full screen first, then `again` moves them, once it is left. Filling its display on Windows, a window
 * put elsewhere is still marked as filling and goes back to a size on the display it left (alpha.33): given its own size
 * first, moved, and filled there.
 */
export function moveControls(
  win: Placed &
    Pick<
      BrowserWindow,
      'isFullScreen' | 'isMaximized' | 'maximize' | 'once' | 'setFullScreen' | 'setMinimumSize' | 'unmaximize'
    >,
  at: Rectangle,
  again: () => void,
  platform = process.platform,
): void {
  if (!win.isFullScreen() && !full.has(win)) {
    // `at` is no larger than the room there: a least size from a larger display never holds the window past it.
    const least = leastSize(at);
    win.setMinimumSize(least.width, least.height);
    const fills = platform === 'win32' && win.isMaximized();
    if (fills) win.unmaximize();
    const own = fills ? win.getBounds() : at;
    const width = Math.min(own.width, at.width);
    const height = Math.min(own.height, at.height);
    placeWindow(
      win,
      {
        x: at.x + Math.round((at.width - width) / 2),
        y: at.y + Math.round((at.height - height) / 2),
        width,
        height,
      },
      platform,
    );
    toFit.delete(win);
    if (fills) win.maximize();
    return;
  }
  win.once('leave-full-screen', again);
  if (win.isFullScreen()) win.setFullScreen(false);
}
