import { app, BrowserWindow, type Display, screen } from 'electron';
import { pixelsOf } from '../../../shared/screens/display-pixels';
import type { DisplayInfo, ScreenConfig } from '../../../shared/screens/screens';
import { log } from '../../logs/log';
import { windowIcon } from '../../windows/app-icon';
import { placeWindow, standAt } from '../../windows/place-window';
import { loadPage } from '../../windows/renderer';
import { secureWebPreferences } from '../../windows/web-preferences';
import type { OutputWindow } from '../output-manager';
import { revealPreview, stagePreviewOptions } from './stage-preview';

/** Describe an Electron display. Resolution and refresh come from the OS; Drashti never changes them. */
export function toDisplayInfo(d: Display, primaryId: number, platform = process.platform): DisplayInfo {
  const pixels = (points: number) => pixelsOf(points, d.scaleFactor, platform === 'win32');
  const pixelWidth = pixels(d.size.width);
  const pixelHeight = pixels(d.size.height);
  const label = d.label || '';
  return {
    id: d.id,
    label,
    bounds: { ...d.bounds },
    workArea: { ...d.workArea },
    scaleFactor: d.scaleFactor,
    pixelWidth,
    pixelHeight,
    refreshHz: d.displayFrequency,
    rotation: d.rotation,
    internal: d.internal,
    primary: d.id === primaryId,
    key: { id: d.id, label, pixelWidth, pixelHeight, x: d.bounds.x, y: d.bounds.y, internal: d.internal },
  };
}

let extraDisplays = 0;

/** Each display's own identity (Session 55, display-ids.ts), as last read: none until it has been. */
let identityOf: (d: DisplayInfo) => string | null = () => null;

/** Where listDisplays finds each display's own identity (display-ids.ts's DisplayIds). */
export function setDisplayIdentities(lookup: (d: DisplayInfo) => string | null): void {
  identityOf = lookup;
}

/**
 * Development and tests only, with windowed outputs: pretend there are `n`
 * more displays, copies of the primary one, so several outputs can be tried
 * on a computer with one screen.
 */
export function setExtraDisplays(n: number): void {
  extraDisplays = Math.max(0, Math.min(4, Math.floor(n)));
}

/** The first id given to an extra (pretend) display. */
export const EXTRA_DISPLAY_ID = 900_000_000;

/** Told when the pretend displays change, as the system tells of real ones (watchDisplays). */
let pretendChanged: ((why: string) => void) | null = null;

/**
 * Tests only (DRASHTI_TEST_DISPLAY_CHANGES, never a packaged Drashti): pretend displays come and go while
 * Drashti runs, as a projector that drops for a moment does (Sessions 31–36, ROB-4).
 */
export function changeExtraDisplays(n: number): void {
  setExtraDisplays(n);
  pretendChanged?.('pretend displays');
}

/** Tests only: the pretend displays changed some other way (their own identities: Session 55), as the system says. */
export function pretendDisplaysChanged(): void {
  pretendChanged?.('pretend displays');
}

/** The displays as Electron has them, each with its own identity as last read (Session 55). */
export function listDisplays(): DisplayInfo[] {
  return electronDisplays().map((d) => ({ ...d, key: { ...d.key, hardwareId: identityOf(d) } }));
}

/** The displays as Electron has them (and the tests' pretend ones), without their own identities. */
export function electronDisplays(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id;
  const real = screen.getAllDisplays().map((d) => toDisplayInfo(d, primaryId));
  const primary = real.find((d) => d.primary);
  if (!primary || extraDisplays === 0) return real;
  const extra = Array.from({ length: extraDisplays }, (_, i): DisplayInfo => {
    const id = EXTRA_DISPLAY_ID + i;
    const label = `Extra display ${i + 1}`;
    // Shifted a little, so windowed outputs on "different" displays do not sit exactly on top of each other.
    const bounds = {
      ...primary.bounds,
      x: primary.bounds.x + 60 * (i + 1),
      y: primary.bounds.y + 60 * (i + 1),
    };
    return {
      ...primary,
      id,
      label,
      bounds,
      primary: false,
      internal: false,
      key: { ...primary.key, id, label, x: bounds.x, y: bounds.y, internal: false },
    };
  });
  return [...real, ...extra];
}

/**
 * Call `onChange` (debounced) when displays are added, removed or change mode. `sameDisplays`: only the room beside the
 * taskbar or the Dock changed, as it does while people work, so no display need be read again (a program started each
 * time, PowerShell on Windows).
 */
export function watchDisplays(onChange: (sameDisplays: boolean) => void, delayMs = 300): void {
  let timer: NodeJS.Timeout | null = null;
  let same = true;
  const schedule = (why: string, onlyRoom = false) => {
    log.info(`Displays changed (${why})`);
    same &&= onlyRoom;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const wereSame = same;
      timer = null;
      same = true;
      onChange(wereSame);
    }, delayMs);
  };
  pretendChanged = schedule;
  screen.on('display-added', () => {
    schedule('added');
  });
  screen.on('display-removed', () => {
    schedule('removed');
  });
  screen.on('display-metrics-changed', (_event, _display, changed) => {
    schedule('metrics', changed.length === 1 && changed[0] === 'workArea');
  });
}

export interface OutputWindowOptions {
  /**
   * Development only: a normal window instead of covering the display, so an
   * output can be tried on a machine with one screen.
   */
  windowed: boolean;
}

/**
 * A frameless window covering the whole display, above the menu bar and
 * dock, that never takes keyboard focus from the operator. Each one is its
 * own renderer process.
 */
export function createOutputWindow(
  config: ScreenConfig,
  display: DisplayInfo,
  options: OutputWindowOptions,
): { window: BrowserWindow; handle: OutputWindow } {
  const b = display.bounds;
  const win = options.windowed
    ? new BrowserWindow({
        x: b.x + 40,
        y: b.y + 40,
        width: Math.min(960, b.width - 80),
        height: Math.min(540, b.height - 80),
        show: false,
        title: `Drashti output - ${config.name}`,
        backgroundColor: '#000000',
        ...windowIcon(),
        webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
      })
    : new BrowserWindow({
        ...b,
        show: false,
        frame: false,
        title: `Drashti output - ${config.name}`,
        backgroundColor: '#000000',
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        closable: true,
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        enableLargerThanScreen: true,
        roundedCorners: false,
        thickFrame: false,
        ...windowIcon(),
        webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
      });
  if (!options.windowed) {
    win.setAlwaysOnTop(true, 'screen-saver');
    if (process.platform === 'darwin') {
      // Stay visible when someone switches Spaces on the output's display. The window joins every
      // Space of its own display only, so it never moves to another display. skipTransformProcessType
      // matters: without it Electron hides the app's Dock icon (and with it the menu bar) and briefly
      // hides the operator window every time an output opens.
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    }
    win.setBounds(b);
  }
  // The Mac's Hide Drashti (⌘H), or Hide Others in another app, hides every window of Drashti's, the hall's too, and
  // the audience saw the desktop (alpha.31): shown again at once. One hidden as its display went away stays so.
  let away = false;
  if (process.platform === 'darwin')
    win.on('hide', () => {
      if (app.isHidden() && !away) win.showInactive();
    });
  const show = showWhenReady(win);
  void loadPage(win, 'output', { screen: config.id });
  const contentsId = win.webContents.id;
  let place = b;
  const handle: OutputWindow = {
    webContentsId: contentsId,
    setBounds: (bounds) => {
      place = bounds;
      if (!options.windowed && !win.isDestroyed()) placeWindow(win, bounds);
    },
    close: () => {
      show.cancel();
      if (!win.isDestroyed()) win.destroy();
    },
    isDestroyed: () => win.isDestroyed(),
    // Through a display drop (Sessions 31–36, ROB-4): out of sight, then back, never taking the focus.
    hide: () => {
      away = true;
      show.cancel();
      if (!win.isDestroyed()) win.hide();
    },
    show: () => {
      away = false;
      if (win.isDestroyed()) return;
      win.showInactive();
      // Put back out of sight: Windows may size it for its display only as it is seen.
      if (!options.windowed) standAt(win, place);
    },
    // However it closed (its own close, destroy(), Electron's quit): the manager is told (review S1).
    onClosed: (listener) => {
      win.once('closed', listener);
    },
  };
  return { window: win, handle };
}

/** The Stage preview's page asks for its context by this (output.html?stagePreview=1). */
export const STAGE_PREVIEW_QUERY = 'stagePreview';

/**
 * The Stage preview (alpha.22): a stage screen's page in a normal window on this computer (stage-preview.ts), so a
 * stage layout can be made and seen with only one projector. It is no screen: nothing counts it, opens it by itself or
 * covers anything with it. It has none of this computer's live pictures (alpha.23, QA23-STAGE8-1: stage-preview.ts
 * PREVIEW_LIVE): a layout's live video input box, and a video input behind the audience picture, are named there, as on
 * a tablet; it opens no camera and never says how an input stands. Shown without the focus: the show's keys stay with
 * the operator.
 */
export function createStagePreviewWindow(near: DisplayInfo['bounds'] | null): BrowserWindow {
  const win = new BrowserWindow({
    ...stagePreviewOptions(near),
    ...windowIcon(),
    webPreferences: { ...secureWebPreferences(), backgroundThrottling: false },
  });
  // The page's own title would take the window's: it keeps this one.
  win.on('page-title-updated', (event) => {
    event.preventDefault();
  });
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) revealPreview(win);
  });
  void loadPage(win, 'output', { [STAGE_PREVIEW_QUERY]: '1' });
  return win;
}

/**
 * Show a window, without taking the focus, once its page has drawn its first
 * frame; `cancel` before closing it. An output turned off while its page is
 * still loading (Uncover, the wizard, a display change in its first moments)
 * can have that first frame arrive while the window is being destroyed:
 * showing it then made Electron read a widget already gone, and crashed
 * Drashti on Windows (Session 10, from three crash dumps).
 */
function showWhenReady(win: BrowserWindow): { cancel: () => void } {
  const show = () => {
    if (!win.isDestroyed()) win.showInactive();
  };
  win.once('ready-to-show', show);
  return {
    cancel: () => {
      win.removeListener('ready-to-show', show);
    },
  };
}

/**
 * For a few seconds, a display's number and name across it: the setup
 * wizard's Identify, before any output is assigned. Never on the display
 * the operator window is on (the caller leaves it out). It does not take
 * keyboard focus, and closes by itself.
 */
export function showDisplayNumber(
  display: DisplayInfo,
  number: number,
  options: OutputWindowOptions & { forMs: number },
): BrowserWindow {
  const b = display.bounds;
  const win = new BrowserWindow({
    ...(options.windowed
      ? {
          x: b.x + 80,
          y: b.y + 80,
          width: Math.min(640, b.width - 160),
          height: Math.min(360, b.height - 160),
        }
      : {
          ...b,
          frame: false,
          resizable: false,
          movable: false,
          focusable: false,
          skipTaskbar: true,
          hasShadow: false,
        }),
    show: false,
    title: `Drashti display ${number}`,
    backgroundColor: '#000000',
    ...windowIcon(),
    webPreferences: secureWebPreferences(),
  });
  if (!options.windowed) win.setAlwaysOnTop(true, 'screen-saver');
  const show = showWhenReady(win);
  void loadPage(win, 'output', { identify: String(number), label: display.label || `Display ${number}` });
  setTimeout(() => {
    show.cancel();
    if (!win.isDestroyed()) win.destroy();
  }, options.forMs);
  return win;
}
