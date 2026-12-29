import type { BrowserWindow, Rectangle } from 'electron';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { fitControls, moveControls } from './place-window';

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
