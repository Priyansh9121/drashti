import type { BrowserWindow, Rectangle } from 'electron';
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { moveControls } from './place-window';

const HALL: Rectangle = { x: 1440, y: 0, width: 1920, height: 1080 };
const FREE: Rectangle = { x: 0, y: 25, width: 1440, height: 875 };

/** A Mac's window, as Electron has it: full screen, it takes no new place, and it leaves full screen a moment later. */
class MacWindow extends EventEmitter {
  bounds = HALL;
  left: (() => void) | null = null;
  constructor(private full: boolean) {
    super();
  }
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
