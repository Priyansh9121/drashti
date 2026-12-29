import type { BrowserWindow, Rectangle } from 'electron';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { fitControls, followFullScreen, moveControls } from './place-window';

const HALL: Rectangle = { x: 1440, y: 0, width: 1920, height: 1080 };
const FREE: Rectangle = { x: 0, y: 25, width: 1440, height: 875 };

/** A Mac's window, as Electron has it: full screen, it takes no new place, and it leaves full screen a moment later. */
class MacWindow extends EventEmitter {
  bounds = HALL;
  left: (() => void) | null = null;
  constructor(private full: boolean) {
    super();
  }
  setMinimumSize = () => undefined;
  isFullScreen = () => this.full;
  setFullScreen = () => {
    this.left = () => {
      this.full = false;
      this.emit('leave-full-screen');
    };
  };
  getBounds = () => this.bounds;
  setBounds = (at: Rectangle) => {
    if (!this.full) this.bounds = at;
  };
}
const controls = (full: boolean) => {
  const win = new MacWindow(full);
  const move = () => {
    moveControls(win as unknown as BrowserWindow, FREE, move);
  };
  return { win, move };
};

describe('the controls moved from under the hall’s picture', () => {
  it('to the free display at once', () => {
    const { win, move } = controls(false);
    move();
    expect(win.bounds).toEqual(FREE);
    expect(win.left).toBeNull();
  });

  it('full screen: out of it first, then there, however often it is asked meanwhile', () => {
    const { win, move } = controls(true);
    move();
    move();
    expect(win.bounds).toEqual(HALL);
    win.left?.();
    expect(win.bounds).toEqual(FREE);
    expect(win.listenerCount('leave-full-screen')).toBe(0);
  });
});

/** A window of Windows', which keeps it at its least size whoever sizes it. */
class WindowsWindow extends EventEmitter {
  least = { width: 1024, height: 640 };
  maximized = false;
  constructor(public bounds: Rectangle) {
    super();
  }
  isFullScreen = () => false;
  setFullScreen = () => undefined;
  isMinimized = () => false;
  isMaximized = () => this.maximized;
  setMinimumSize = (width: number, height: number) => {
    this.least = { width, height };
  };
  getBounds = () => this.bounds;
  setBounds = ({ x, y, width, height }: Rectangle) => {
    this.bounds = {
      x,
      y,
      width: Math.max(width, this.least.width),
      height: Math.max(height, this.least.height),
    };
  };
}
const as = (win: WindowsWindow) => win as unknown as BrowserWindow;

describe('the controls whole on their display', () => {
  // A 1366 × 768 laptop at 125 %, less the taskbar.
  const SMALL: Rectangle = { x: 0, y: 0, width: 1093, height: 566 };

  it('its size or scale changed: the window comes down to the room there is, and can again be as large as before', () => {
    const win = new WindowsWindow({ x: 200, y: 100, width: 1440, height: 900 });
    fitControls(as(win), SMALL);
    expect(win.bounds).toEqual(SMALL);
    fitControls(as(win), { ...SMALL, width: 1920, height: 1040 });
    expect(win.bounds).toEqual(SMALL);
    expect(win.least).toEqual({ width: 1024, height: 640 });
  });

  it('with room enough the window stays where a hand put it, and one maximized is the system’s to size', () => {
    const own = { x: 5, y: 6, width: 1050, height: 560 };
    const win = new WindowsWindow(own);
    fitControls(as(win), SMALL);
    expect(win.bounds).toEqual(own);
    const large = new WindowsWindow({ x: 0, y: 0, width: 1440, height: 900 });
    large.maximized = true;
    fitControls(as(large), SMALL);
    expect(large.bounds).toEqual({ x: 0, y: 0, width: 1440, height: 900 });
  });

  it('moved from a large display to a small one: its least size goes down with it', () => {
    const win = new WindowsWindow({ x: 2000, y: 0, width: 1440, height: 900 });
    moveControls(as(win), SMALL, () => undefined);
    expect(win.bounds).toEqual(SMALL);
  });
});

// alpha.33: a Mac's room changes as a window leaves full screen (its menu bar is back), and the system is still sizing it.
describe('the controls on their way out of full screen', () => {
  const ROOM: Rectangle = { x: 0, y: 25, width: 2048, height: 1127 };
  const WAS: Rectangle = { x: 60, y: 60, width: 1440, height: 900 };
  const leaving = () => {
    const win = Object.assign(new WindowsWindow({ x: 0, y: 0, width: 2048, height: 1152 }), {
      isFullScreen: () => false,
    });
    const placed: Rectangle[] = [];
    const set = win.setBounds;
    win.setBounds = (at: Rectangle) => {
      placed.push(at);
      set(at);
    };
    followFullScreen(as(win), () => ROOM);
    win.emit('enter-full-screen');
    return { win, placed };
  };

  it('are the system’s to size until they are out of it, and fitted then if they need it', () => {
    const { win, placed } = leaving();
    fitControls(as(win), ROOM);
    expect(placed).toEqual([]);
    win.bounds = WAS;
    win.emit('leave-full-screen');
    expect(placed).toEqual([]);
    expect(win.bounds).toEqual(WAS);
    // Out of it, they are fitted as ever.
    win.bounds = { x: 0, y: 0, width: 2048, height: 1152 };
    fitControls(as(win), ROOM);
    expect(win.bounds).toEqual(ROOM);
  });

  it('come out from under an output once they are out of it, not on the way', () => {
    const { win, placed } = leaving();
    const move = () => {
      moveControls(as(win), FREE, move);
    };
    move();
    expect(placed).toEqual([]);
    win.emit('leave-full-screen');
    expect(win.bounds).toEqual(FREE);
  });
});

/** Windows' own: filling its display, a window put elsewhere stays marked as filling, and goes back to its own size later. */
class FillingWindow extends WindowsWindow {
  own: Rectangle;
  minimized = false;
  constructor(own: Rectangle, filling: Rectangle) {
    super(filling);
    this.own = own;
    this.maximized = true;
  }
  override isMinimized = () => this.minimized;
  isDestroyed = () => false;
  unmaximize = () => {
    this.maximized = false;
    this.bounds = this.own;
    this.emit('unmaximize');
  };
  maximize = () => {
    this.own = this.bounds;
    this.maximized = true;
    this.emit('maximize');
  };
}
const turn = () => new Promise((resolve) => setImmediate(resolve));

// alpha.33: the controls come back filling their display, so on Windows they fill it as the hall's picture or a dock comes.
describe('the controls that fill their display, on Windows', () => {
  const SMALL: Rectangle = { x: 0, y: 0, width: 1280, height: 672 };

  it('moved from under the hall’s picture: filling the free display, their own size whole on it', () => {
    const win = new FillingWindow({ x: 1700, y: 90, width: 1440, height: 900 }, HALL);
    const filled: Rectangle[] = [];
    win.on('maximize', () => filled.push(win.own));
    moveControls(as(win), SMALL, () => undefined, 'win32');
    expect(win.maximized).toBe(true);
    expect(filled).toEqual([SMALL]);
  });

  it.each(['unmaximize', 'restore', 'leave-full-screen'])(
    'the scale went up meanwhile: %s has them whole on their display, never with their foot under the taskbar',
    async (how) => {
      const win = new FillingWindow({ x: 200, y: 60, width: 1440, height: 900 }, { ...SMALL });
      followFullScreen(as(win), () => SMALL, 'win32');
      fitControls(as(win), SMALL, 'win32');
      expect(win.maximized).toBe(true);
      win.maximized = false;
      win.bounds = win.own;
      win.emit(how);
      await turn();
      expect(win.bounds).toEqual(SMALL);
      // Once: afterwards a hand puts them where it likes.
      const own = { x: 700, y: 300, width: 1100, height: 660 };
      win.bounds = own;
      win.emit(how);
      await turn();
      expect(win.bounds).toEqual(own);
    },
  );

  it('pulled off by the title onto another display: left in the hand that has them', async () => {
    const own = { x: 1700, y: 400, width: 1440, height: 900 };
    const win = new FillingWindow(own, { ...SMALL });
    followFullScreen(as(win), () => HALL, 'win32');
    fitControls(as(win), SMALL, 'win32');
    win.unmaximize();
    await turn();
    expect(win.bounds).toEqual(own);
  });

  it('taken from the taskbar still filling: fitted when they go back to their own size', async () => {
    const win = new FillingWindow({ x: 200, y: 60, width: 1440, height: 900 }, { ...SMALL });
    followFullScreen(as(win), () => SMALL, 'win32');
    win.minimized = true;
    fitControls(as(win), SMALL, 'win32');
    win.minimized = false;
    win.emit('restore');
    await turn();
    win.unmaximize();
    await turn();
    expect(win.bounds).toEqual(SMALL);
  });

  it('small enough, but standing past the new room’s foot: moved up into it; a window snapped to the edge is left', () => {
    const win = new WindowsWindow({ x: 100, y: 200, width: 1100, height: 660 });
    fitControls(as(win), SMALL, 'win32');
    expect(win.bounds).toEqual({ x: 100, y: 12, width: 1100, height: 660 });
    // Windows counts a window's unseen edges: 7 points past the room at each side.
    const snapped = { x: -7, y: 0, width: 1034, height: 672 };
    const beside = new WindowsWindow(snapped);
    fitControls(as(beside), SMALL, 'win32');
    expect(beside.bounds).toEqual(snapped);
  });
});
