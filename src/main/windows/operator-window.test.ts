import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The operator window is never larger than the desktop it opens on, and neither is its least size (alpha.31, windowscheck
 * finding 2): on a 1366 × 768 laptop at 125 % its foot, with Black-out and Clear all, lay under Windows' taskbar and the
 * window could not be made shorter.
 */

const fakes = vi.hoisted(() => {
  const windows: Record<string, unknown>[] = [];
  const made: FakeWindow[] = [];
  class FakeWindow {
    webContents = { on: vi.fn() };
    once = vi.fn<(event: string, run: () => void) => void>();
    on = vi.fn();
    show = vi.fn();
    maximize = vi.fn();
    setBounds = vi.fn();
    getBounds = vi.fn(() => ({ x: 0, y: 0, width: 0, height: 0 }));
    gone = false;
    isDestroyed = () => this.gone;
    constructor(options: Record<string, unknown>) {
      windows.push(options);
      made.push(this);
    }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  return { windows, made, FakeWindow, area, free: { ...area, x: 1920 } };
});
vi.mock('electron', () => ({
  BrowserWindow: fakes.FakeWindow,
  screen: {
    getPrimaryDisplay: () => ({ workArea: fakes.area }),
    getDisplayMatching: ({ x }: { x: number }) => ({ workArea: x < fakes.free.x ? fakes.area : fakes.free }),
  },
}));
vi.mock('./renderer', () => ({ loadPage: vi.fn() }));
vi.mock('./app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('./diagnostics-mark', () => ({ diagnosticsMarked: () => false, keepTitleMarked: vi.fn() }));
vi.mock('./web-preferences', () => ({
  secureWebPreferences: () => ({ sandbox: true, nodeIntegration: false }),
}));
import { createOperatorWindow, operatorDrawn, SHOWN_BY_MS } from './operator-window';

beforeEach(() => {
  fakes.windows.length = 0;
});
function sizesOn(width: number, height: number) {
  fakes.area = { x: 0, y: 0, width, height };
  createOperatorWindow('#000000');
  const { width: wide, height: high, minWidth, minHeight } = fakes.windows.at(-1) ?? {};
  return { opens: [wide, high], least: [minWidth, minHeight] };
}

describe('the operator window on the desktop it opens on', () => {
  it('opens at 1440 × 900 and goes down to 1024 × 640 where there is room', () => {
    expect(sizesOn(1920, 1040)).toEqual({ opens: [1440, 900], least: [1024, 640] });
    // A 1920 × 1080 laptop at 150 %: it opens in the room there is, its least as ever.
    expect(sizesOn(1280, 672)).toEqual({ opens: [1280, 672], least: [1024, 640] });
  });

  it('is never larger than a small desktop, so its foot is never under the taskbar', () => {
    // 1366 × 768 at 125 %, and 1920 × 1080 at 175 %, less the taskbar.
    expect(sizesOn(1093, 566)).toEqual({ opens: [1093, 566], least: [1024, 566] });
    expect(sizesOn(1097, 569)).toEqual({ opens: [1097, 569], least: [1024, 569] });
    // 1366 × 768 at 150 %.
    expect(sizesOn(911, 464)).toEqual({ opens: [911, 464], least: [911, 464] });
  });

  it('opens as a window even where the display says it has no room (a remote session with no screen)', () => {
    expect(sizesOn(0, 0)).toEqual({ opens: [400, 400], least: [400, 400] });
  });

  it('keeps its page as shut in as every other window’s', () => {
    createOperatorWindow('#000000');
    expect(fakes.windows.at(-1)?.['webPreferences']).toMatchObject({ sandbox: true, nodeIntegration: false });
  });
});

describe('its first show', () => {
  /** The window just made, and the moment it is ready to show. */
  const made = () => {
    const win = fakes.made.at(-1);
    if (!win) throw new Error('No window was made.');
    const ready = win.once.mock.calls.find(([event]) => event === 'ready-to-show')?.[1];
    return { win, ready: () => ready?.() };
  };

  const OPENS_ON = { field: '#f6ead3', photo: 'drashti-media://opening-default/photo' };

  it('comes in the very moment the opening’s photo is on it, never with its field alone', () => {
    createOperatorWindow('#000000', OPENS_ON);
    const { win, ready } = made();
    ready();
    expect(win.show).not.toHaveBeenCalled();
    operatorDrawn(win.webContents as never);
    expect(win.show).toHaveBeenCalledTimes(1);
  });

  it('with no opening, comes as its page has drawn its first picture, and never empty before it', () => {
    vi.useFakeTimers();
    try {
      createOperatorWindow('#000000');
      const { win, ready } = made();
      // Chromium calls a page with nothing on it yet ready too.
      ready();
      vi.advanceTimersByTime(SHOWN_BY_MS - 1);
      expect(win.show).not.toHaveBeenCalled();
      operatorDrawn(win.webContents as never);
      expect(win.show).toHaveBeenCalledTimes(1);
      // Once: the limit and a second word do nothing more.
      vi.advanceTimersByTime(60_000);
      operatorDrawn(win.webContents as never);
      expect(win.show).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a page that never says so is shown all the same, soon after it is ready', () => {
    vi.useFakeTimers();
    try {
      createOperatorWindow('#000000');
      const { win, ready } = made();
      ready();
      vi.advanceTimersByTime(SHOWN_BY_MS);
      expect(win.show).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes the lock window’s place in the very moment it is ready', () => {
    createOperatorWindow('#000000', null, undefined, false, true);
    const { win, ready } = made();
    ready();
    expect(win.show).toHaveBeenCalledTimes(1);
  });

  it('is left to firstShow where one is given, and a window closed meanwhile is not shown', () => {
    for (const gone of [false, true]) {
      let show: () => void = () => undefined;
      createOperatorWindow('#000000', OPENS_ON, (run) => {
        show = run;
      });
      const { win, ready } = made();
      ready();
      operatorDrawn(win.webContents as never);
      expect(win.show).not.toHaveBeenCalled();
      win.gone = gone;
      show();
      expect(win.show).toHaveBeenCalledTimes(gone ? 0 : 1);
    }
  });

  // alpha.33: closed as it filled the display, it came back small.
  it('fills its display again, its page laid out for that from the start, with a size of its own to go back to', () => {
    fakes.area = { x: 0, y: 25, width: 2048, height: 1127 };
    createOperatorWindow('#000000', null, undefined, true);
    expect(fakes.windows.at(-1)).toMatchObject(fakes.area);
    const { win, ready } = made();
    expect(win.maximize).not.toHaveBeenCalled();
    ready();
    operatorDrawn(win.webContents as never);
    expect(win.setBounds).toHaveBeenCalledWith({ x: 304, y: 139, width: 1440, height: 900 });
    const [put, filled, shown] = [win.setBounds, win.maximize, win.show].map(
      (call) => call.mock.invocationCallOrder[0] ?? 0,
    );
    expect(put).toBeLessThan(filled ?? 0);
    expect(filled).toBeLessThan(shown ?? 0);
  });

  // The hall's picture opens while its page still loads: the controls were moved off its display, then put back under it.
  it('fills the display it was moved to meanwhile, never the one it was moved from', () => {
    fakes.area = { x: 0, y: 0, width: 1920, height: 1040 };
    fakes.free = { x: 1920, y: 25, width: 1470, height: 864 };
    createOperatorWindow('#000000', null, undefined, true);
    const { win, ready } = made();
    win.getBounds.mockReturnValue(fakes.free);
    ready();
    operatorDrawn(win.webContents as never);
    expect(win.setBounds).toHaveBeenCalledExactlyOnceWith({ x: 1935, y: 25, width: 1440, height: 864 });
    expect(win.maximize).toHaveBeenCalledOnce();
  });
});
