import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeOnceShown, LOCK_GOES_AFTER_MS } from './lock-goes';

/** A window as far as lock-goes.ts knows it: `close` ends it, as Electron's does, unless its page hangs. */
class FakeWindow extends EventEmitter {
  gone = false;
  shown = false;
  hangs = false;
  closes = 0;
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
