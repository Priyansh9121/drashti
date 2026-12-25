import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';

const fakes = vi.hoisted(() => {
  const windows: FakeWindow[] = [];
  class FakeWindow {
    destroyed = false;
    events = new Map<string, () => void>();
    webContents = {
      id: windows.length + 1,
      isDestroyed: () => this.destroyed,
      on: vi.fn<(name: string, listener: (...said: unknown[]) => void) => void>(),
      reload: vi.fn(),
      forcefullyCrashRenderer: vi.fn(),
    };
    setAspectRatio = vi.fn();
    setContentBounds = vi.fn();
    once = vi.fn();
    constructor() {
      windows.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    on(name: string, callback: () => void) {
      this.events.set(name, callback);
    }
    pageSays(name: string, ...said: unknown[]) {
      for (const [to, listener] of this.webContents.on.mock.calls) if (to === name) listener({}, ...said);
    }
    destroy() {
      this.destroyed = true;
      this.pageSays('destroyed');
      this.events.get('closed')?.();
    }
  }
  return { windows, FakeWindow };
});
vi.mock('electron', () => ({ BrowserWindow: fakes.FakeWindow }));
vi.mock('../../windows/renderer', () => ({ loadPage: vi.fn() }));
vi.mock('../../windows/app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('../../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('./zoom-place', () => ({ placeFor: () => ({}), readPlace: () => null, writePlace: vi.fn() }));
import { RendererWatchdog } from '../../app/selftest/watchdog';
import { ZoomWindow } from './zoom-window';

beforeEach(() => {
  vi.useFakeTimers();
  fakes.windows.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

const setup = () => {
  const held: boolean[] = [];
  const zoom = new ZoomWindow({
    program: () => null,
    holdProgram: (on) => held.push(on),
    workAreas: () => ({ all: [], controls: { x: 0, y: 0, width: 1280, height: 720 } }),
    placeFile: '',
    log: () => undefined,
    watchdog: new RendererWatchdog(),
  });
  zoom.open();
  const [win] = fakes.windows;
  if (!win) throw new Error('No window');
  const dies = () => {
    win.pageSays('render-process-gone', { reason: 'killed', exitCode: 9 });
  };
  return { zoom, win, held, dies };
};

// alpha.31: until then what Zoom shared stayed black until somebody closed the window; its button only brought the black
// one forward.
it('the window for Zoom whose process dies is loaded again in its window, the Program held open meanwhile', () => {
  const { zoom, win, held, dies } = setup();
  dies();
  vi.advanceTimersByTime(200);
  expect(win.webContents.reload).toHaveBeenCalledOnce();
  expect(fakes.windows).toHaveLength(1);
  expect(held).toEqual([true]);
  expect(zoom.isZoomPage(win.webContents as unknown as WebContents)).toBe(true);
});

it('closed before it is loaded again, it stays closed, and the Program is let go', () => {
  const { win, held, dies } = setup();
  dies();
  win.destroy();
  vi.advanceTimersByTime(60 * 60_000);
  expect(win.webContents.reload).not.toHaveBeenCalled();
  expect(fakes.windows).toHaveLength(1);
  expect(held).toEqual([true, false]);
});

it('that only hangs is not ended: Main would write its crash file while every slide change waits', () => {
  const { win } = setup();
  win.pageSays('unresponsive');
  vi.advanceTimersByTime(60_000);
  expect(win.webContents.forcefullyCrashRenderer).not.toHaveBeenCalled();
});
