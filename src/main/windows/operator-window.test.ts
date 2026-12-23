import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The operator window is never larger than the desktop it opens on, and neither is its least size (alpha.31, windowscheck
 * finding 2): on a 1366 × 768 laptop at 125 % its foot, with Black-out and Clear all, lay under Windows' taskbar and the
 * window could not be made shorter.
 */

const fakes = vi.hoisted(() => {
  const windows: Record<string, unknown>[] = [];
  class FakeWindow {
    webContents = { on: vi.fn() };
    once = vi.fn();
    on = vi.fn();
    constructor(options: Record<string, unknown>) {
      windows.push(options);
    }
  }
  return { windows, FakeWindow, area: { x: 0, y: 0, width: 1920, height: 1040 } };
});
vi.mock('electron', () => ({
  BrowserWindow: fakes.FakeWindow,
  screen: { getPrimaryDisplay: () => ({ workArea: fakes.area }) },
}));
vi.mock('./renderer', () => ({ loadPage: vi.fn() }));
vi.mock('./app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('./diagnostics-mark', () => ({ diagnosticsMarked: () => false, keepTitleMarked: vi.fn() }));
vi.mock('./web-preferences', () => ({
  secureWebPreferences: () => ({ sandbox: true, nodeIntegration: false }),
}));
import { createOperatorWindow } from './operator-window';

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
