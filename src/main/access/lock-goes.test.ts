import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeOnceShown,
  LIGHT_COMES_MS,
  LOCK_GOES_AFTER_MS,
  onceTheLightIsUp,
  SECOND_PRESS_MS,
} from './lock-goes';

/** A window as far as lock-goes.ts knows it: `close` ends it, as Electron's does, unless its page hangs. */
class FakeWindow extends EventEmitter {
  gone = false;
  shown = false;
  hangs = false;
  closes = 0;
  webContents = new EventEmitter();
  isDestroyed = () => this.gone;
  isVisible = () => this.shown;
  show() {
    this.shown = true;
    this.emit('show');
  }
  close() {
    this.closes += 1;
    if (!this.hangs) this.destroy();
  }
  destroy() {
    this.gone = true;
    this.emit('closed');
  }
}
const asWindow = (w: FakeWindow) => w as unknown as BrowserWindow;

function letIn(operator: FakeWindow | null) {
  const lock = new FakeWindow();
  const app = new EventEmitter();
  const follow = (name: string) => (run: () => void) => {
    app.on(name, run);
    return () => app.off(name, run);
  };
  closeOnceShown({
    lock: asWindow(lock),
    operator: operator && asWindow(operator),
    quits: follow('quits'),
    accessEnds: follow('ends'),
  });
  /** What still waits: timers, and what listens to the operator window and to the app. */
  const waiting = () =>
    vi.getTimerCount() +
    (operator?.listenerCount('show') ?? 0) +
    (operator?.listenerCount('closed') ?? 0) +
    app.listenerCount('quits') +
    app.listenerCount('ends');
  return { lock, app, waiting };
}

describe('the lock window, once this computer is let in', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stands until the operator window first shows, and goes then', () => {
    const operator = new FakeWindow();
    const { lock, waiting } = letIn(operator);
    vi.advanceTimersByTime(LOCK_GOES_AFTER_MS - 1);
    expect(lock.closes).toBe(0);
    operator.show();
    expect(lock.closes).toBe(1);
    expect(waiting()).toBe(0);
  });

  it('goes after 4 s when the operator window never shows', () => {
    const { lock, waiting } = letIn(new FakeWindow());
    vi.advanceTimersByTime(LOCK_GOES_AFTER_MS - 1);
    expect(lock.gone).toBe(false);
    vi.advanceTimersByTime(1);
    expect(LOCK_GOES_AFTER_MS).toBe(4000);
    expect(lock.gone).toBe(true);
    expect(waiting()).toBe(0);
  });

  it('is gone after 4 s though its page hangs and answers no close, whatever asked it to go', () => {
    for (const asks of ['show', 'quits', 'ends', 'nothing to wait for']) {
      const operator = asks === 'nothing to wait for' ? null : new FakeWindow();
      const { lock, app, waiting } = letIn(operator);
      lock.hangs = true;
      if (asks === 'show') operator?.show();
      else app.emit(asks);
      vi.advanceTimersByTime(LOCK_GOES_AFTER_MS - 1);
      expect([lock.closes, lock.gone], asks).toEqual([1, false]);
      vi.advanceTimersByTime(1);
      expect([lock.closes, lock.gone], asks).toEqual([1, true]);
      expect(waiting(), asks).toBe(0);
    }
  });

  it.each(['quits', 'ends'])(
    'goes at once in that moment as Drashti’s quit or its access says so: %s',
    (what) => {
      const { lock, app, waiting } = letIn(new FakeWindow());
      app.emit(what);
      expect(lock.closes).toBe(1);
      expect(waiting()).toBe(0);
    },
  );

  it('goes at once when the operator window is gone before it showed', () => {
    const operator = new FakeWindow();
    const { lock, waiting } = letIn(operator);
    operator.close();
    expect(lock.closes).toBe(1);
    expect(waiting()).toBe(0);
  });

  it('closed by hand in that moment, leaves nothing waiting and is not closed again', () => {
    const operator = new FakeWindow();
    const { lock, waiting } = letIn(operator);
    lock.close();
    expect(waiting()).toBe(0);
    operator.show();
    vi.advanceTimersByTime(LOCK_GOES_AFTER_MS);
    expect(lock.closes).toBe(1);
  });

  it('goes at the next turn with no operator window to wait for, or one in sight already', () => {
    const inSight = new FakeWindow();
    inSight.shown = true;
    for (const operator of [null, inSight]) {
      const { lock, waiting } = letIn(operator);
      expect(lock.closes).toBe(0);
      vi.advanceTimersByTime(0);
      expect(lock.closes).toBe(1);
      expect(waiting()).toBe(0);
    }
  });
});

describe('the operator window’s first show, as a token is taken', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Let in now; the operator window is ready `readyAfter` ms later. */
  function taken(readyAfter: number) {
    const lock = new FakeWindow();
    const show = vi.fn();
    const firstShow = onceTheLightIsUp(asWindow(lock), () => false);
    vi.advanceTimersByTime(readyAfter);
    firstShow(show);
    return { lock, show };
  }

  it('comes once the light is up, 0.75 s after the yes, however early the window was ready', () => {
    expect(LIGHT_COMES_MS).toBe(750);
    for (const ready of [0, 400, LIGHT_COMES_MS - 1]) {
      const { lock, show } = taken(ready);
      vi.advanceTimersByTime(LIGHT_COMES_MS - 1 - ready);
      expect(show, String(ready)).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(show, String(ready)).toHaveBeenCalledTimes(1);
      lock.close();
      vi.advanceTimersByTime(LOCK_GOES_AFTER_MS);
      expect(show, String(ready)).toHaveBeenCalledTimes(1);
    }
  });

  it('is at once for a slow operator window, ready only after the light', () => {
    for (const ready of [LIGHT_COMES_MS, LIGHT_COMES_MS + 1, 30_000])
      expect(taken(ready).show, String(ready)).toHaveBeenCalledTimes(1);
  });

  it.each([
    { type: 'rawKeyDown', modifiers: [] },
    { type: 'keyDown' },
    { type: 'mouseDown', modifiers: ['leftbuttondown'] },
    { type: 'touchStart' },
  ])('is hurried by a key or a press on the lock window, and a second one still lands there: %o', (input) => {
    const { lock, show } = taken(200);
    lock.webContents.emit('input-event', {}, input);
    vi.advanceTimersByTime(SECOND_PRESS_MS / 2);
    lock.webContents.emit('input-event', {}, input);
    vi.advanceTimersByTime(SECOND_PRESS_MS / 2 - 1);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LIGHT_COMES_MS);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('is never later for a press than without one', () => {
    const { lock, show } = taken(LIGHT_COMES_MS - 100);
    lock.webContents.emit('input-event', {}, { type: 'mouseDown' });
    vi.advanceTimersByTime(99);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('is at once where nothing is to move, and where that or the lock window cannot be asked: Drashti opens', () => {
    const fails = () => {
      throw new Error('cannot be asked');
    };
    const broken = new FakeWindow();
    broken.once = fails;
    for (const [lock, still] of [
      [new FakeWindow(), () => true],
      [new FakeWindow(), fails],
      [broken, () => false],
    ] as const) {
      const show = vi.fn();
      onceTheLightIsUp(asWindow(lock), still)(show);
      expect(show).toHaveBeenCalledTimes(1);
    }
  });

  it('is not hurried by the pointer passing, a key let go or the key still held that sent the token', () => {
    const { lock, show } = taken(400);
    for (const input of [
      { type: 'mouseMove' },
      { type: 'mouseUp', modifiers: [] },
      { type: 'mouseWheel' },
      { type: 'keyUp', modifiers: [] },
      { type: 'rawKeyDown', modifiers: ['isautorepeat'] },
    ])
      lock.webContents.emit('input-event', {}, input);
    expect(show).not.toHaveBeenCalled();
  });

  it('is at once as the lock window goes, by hand or by Drashti, so there is always a window', () => {
    const { lock, show } = taken(400);
    lock.close();
    expect(show).toHaveBeenCalledTimes(1);
  });
});
