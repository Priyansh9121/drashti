import type { Rectangle } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DisplayInfo, ScreenConfig } from '../../../shared/screens/screens';

/*
 * The hall's window going to a display (alpha.31). On Windows, one that comes from a display of another scaling may be
 * sized by the system once more, after it was put there or as it is seen again: it is put there once more, and only
 * then. A stand-in for Electron's window, sized so where a row says.
 */
const stand = vi.hoisted(() => ({
  /** What the system makes of the window's place, once each: as it is put somewhere, or as it is seen. */
  asPut: null as object | null,
  asSeen: null as object | null,
  bounds: {},
  put: [] as object[],
}));
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class Window extends EventEmitter {
    webContents = { id: 1 };
    setAlwaysOnTop = () => undefined;
    setVisibleOnAllWorkspaces = () => undefined;
    isDestroyed = () => false;
    hide = () => undefined;
    getBounds = () => stand.bounds;
    setBounds = (bounds: object) => {
      stand.put.push(bounds);
      stand.bounds = stand.asPut ?? bounds;
      stand.asPut = null;
    };
    showInactive = () => {
      stand.bounds = stand.asSeen ?? stand.bounds;
      stand.asSeen = null;
    };
  }
  return { BrowserWindow: Window, app: { isHidden: () => false }, screen: new EventEmitter() };
});
vi.mock('../../logs/log', () => ({ log: { info: () => undefined } }));
vi.mock('../../windows/app-icon', () => ({ windowIcon: () => ({}) }));
vi.mock('../../windows/renderer', () => ({ loadPage: () => Promise.resolve() }));
vi.mock('../../windows/web-preferences', () => ({ secureWebPreferences: () => ({}) }));
vi.mock('./stage-preview', () => ({}));
import { type Display, screen } from 'electron';
import { createOutputWindow, toDisplayInfo, watchDisplays } from './electron-outputs';

const platform = Object.getOwnPropertyDescriptor(process, 'platform');
const PROJECTOR: Rectangle = { x: 1280, y: 0, width: 1920, height: 1080 };
const SIZED_AGAIN: Rectangle = { ...PROJECTOR, width: 1280, height: 720 };
const hall = (on: NodeJS.Platform) => {
  Object.defineProperty(process, 'platform', { ...platform, value: on });
  const { handle } = createOutputWindow(
    { id: 'hall', name: 'Placeholder hall' } as ScreenConfig,
    { bounds: { x: 0, y: 0, width: 800, height: 600 } } as DisplayInfo,
    { windowed: false },
  );
  stand.put = [];
  return handle;
};
beforeEach(() => {
  Object.assign(stand, { asPut: null, asSeen: null, bounds: {}, put: [] });
});
afterEach(() => {
  if (platform) Object.defineProperty(process, 'platform', platform);
});

describe('the hall’s window going to a display', () => {
  it('sized again by Windows as it is put there: put there once more, and it stands right', () => {
    const window = hall('win32');
    stand.asPut = SIZED_AGAIN;
    window.setBounds(PROJECTOR);
    expect(stand.bounds).toEqual(PROJECTOR);
    expect(stand.put).toEqual([PROJECTOR, PROJECTOR]);
  });

  it('back from a drop, sized again only as it is seen: put there once more', () => {
    const window = hall('win32');
    window.hide();
    window.setBounds(PROJECTOR);
    stand.asSeen = SIZED_AGAIN;
    window.show();
    expect(stand.bounds).toEqual(PROJECTOR);
    expect(stand.put).toEqual([PROJECTOR, PROJECTOR]);
  });

  it.each(['win32', 'darwin'] as const)('%s, standing right: put there once, so nothing flickers', (on) => {
    const window = hall(on);
    window.setBounds(PROJECTOR);
    window.show();
    expect(stand.put).toEqual([PROJECTOR]);
  });
});

describe('the displays watched', () => {
  it('only the taskbar’s or the Dock’s room changed: said so, as no display need be read again; anything else beside it is not', async () => {
    const told: boolean[] = [];
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
    watchDisplays((same) => told.push(same), 5);
    const metrics = (...changed: string[]) => screen.emit('display-metrics-changed', {}, {}, changed);
    metrics('workArea');
    metrics('workArea');
    await settle();
    metrics('bounds', 'workArea');
    metrics('workArea');
    await settle();
    // A new name comes with nothing said to have changed.
    metrics();
    await settle();
    screen.emit('display-added', {}, {});
    metrics('workArea');
    await settle();
    metrics('workArea');
    await settle();
    expect(told).toEqual([true, false, false, false, true]);
  });
});

it('a 1920 × 1080 laptop at 175 %, which Chromium has as 1098 × 618 points, is named and known by its own size', () => {
  const bounds = { x: 0, y: 0, width: 1098, height: 618 };
  const display = { id: 1, label: '', bounds, workArea: bounds, size: bounds, scaleFactor: 1.75 };
  const d = toDisplayInfo(display as unknown as Display, 1, 'win32');
  expect([d.pixelWidth, d.pixelHeight, d.key.pixelWidth, d.key.pixelHeight]).toEqual([
    1920, 1080, 1920, 1080,
  ]);
});
