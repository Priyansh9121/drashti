import { BrowserWindow, type Rectangle, screen, type WebContents } from 'electron';
import { windowIcon } from './app-icon';
import { diagnosticsMarked, keepTitleMarked } from './diagnostics-mark';
import { loadPage } from './renderer';
import { secureWebPreferences } from './web-preferences';
import { followFullScreen, leastSize, within } from './place-window';
import { quietTests } from './quiet';
import { sw } from '../app/switches';
import { operatorShownByTest } from '../opening/opening-start';
import { openingPhotoArg, openingStartArg } from '../../shared/wallpapers/opening-light';

/** Whatever its page says, a window ready this long is shown. */
export const SHOWN_BY_MS = 3000;
const waiting = new WeakMap<WebContents, () => void>();
/** The page's word that its first whole picture has been drawn. */
export function operatorDrawn(page: WebContents): void {
  waiting.get(page)?.();
}

/**
 * The operator window, opening on its appearance's window colour (Sessions 39–40), so it never flashes another; or,
 * when the opening plays at this start (`opensOn`), on its warm field, which its page draws first too (alpha.28:
 * shared/wallpapers/opening-light.ts, preload/opening-start.ts), so its first frame is never black; with the photo it
 * plays, which its page paints from the first frame it can, and it shows at once. With no opening it shows as its page has
 * drawn its first whole picture (operatorDrawn): Chromium calls a page that has nothing on it yet ready
 * too, and an older iMac showed an empty black window for 0.6 s (its recording, 29 Dec 2026). With the lock window before it
 * (`overLock`) it takes that one's place as it is ready, which `firstShow` may hold a moment (access/lock-goes.ts). `fills`: it
 * filled its display when it was last closed, and does again; its page is laid out at that size from the start.
 */
export function createOperatorWindow(
  background: string,
  opensOn: { field: string; photo: string } | null = null,
  firstShow: (show: () => void) => void = (show) => {
    show();
  },
  fills = false,
  overLock = false,
): BrowserWindow {
  // Never larger than the desktop, nor its least size (alpha.31): a 1366 × 768 laptop at 125 % has about 1093 × 570 of
  // it, and the covers and clears at the window's foot lay under Windows' taskbar, with no way to make it shorter.
  const area = screen.getPrimaryDisplay().workArea;
  const least = leastSize(area);
  const own = (room: Rectangle) => ({ width: within(1440, room.width), height: within(900, room.height) });
  const win = new BrowserWindow({
    ...(fills ? area : own(area)),
    minWidth: least.width,
    minHeight: least.height,
    show: false,
    title: 'Drashti',
    backgroundColor: opensOn?.field ?? background,
    // Windows: keep the menu bar out of a volunteer's way (Alt shows it).
    autoHideMenuBar: true,
    ...windowIcon(),
    // Quiet test mode (tests only, never a packaged Drashti): kept drawing as on a real screen from the moment it is
    // made, as the screens' windows are (Session 54, C review). See-through, it can count as hidden, and set only once
    // made, LIVE's videos did not show their frames in a quiet run while the screens' did.
    webPreferences: {
      ...secureWebPreferences(),
      ...(quietTests ? { backgroundThrottling: false } : {}),
      ...(opensOn && {
        // The opening's photo too, painted under its field from the first frame (the owner, 11 Dec ~23:54).
        // Beside how its page draws (secureWebPreferences' own argument).
        additionalArguments: [
          ...(secureWebPreferences().additionalArguments ?? []),
          openingStartArg(opensOn.field),
          openingPhotoArg(opensOn.photo),
        ],
      }),
    },
  });
  followFullScreen(win, () => screen.getDisplayMatching(win.getBounds()).workArea);
  // A packaged Drashti with diagnostics on says so in its title (ELEC-1 C, alpha.27).
  keepTitleMarked(win, diagnosticsMarked(), 'operator window');
  // A test that orders the start itself shows this window (DRASHTI_TEST_SHOW_OPERATOR=test: the opening's covered
  // start, alpha.28 a-openshown). Off unless a test asks; never a packaged Drashti.
  const shownByTest = operatorShownByTest(sw('DRASHTI_TEST_SHOW_OPERATOR'));
  const page = win.webContents;
  const show = () => {
    waiting.delete(page);
    if (shownByTest || win.isDestroyed()) return;
    firstShow(() => {
      if (win.isDestroyed()) return;
      if (fills) {
        // Its own size first, unseen: the system goes back to that one from filling the display. On the display it is on
        // by now: it may have been moved out from under the hall's picture while its page loaded.
        const room = screen.getDisplayMatching(win.getBounds()).workArea;
        const { width, height } = own(room);
        win.setBounds({
          x: room.x + Math.round((room.width - width) / 2),
          y: room.y + Math.round((room.height - height) / 2),
          width,
          height,
        });
        win.maximize();
      }
      win.show();
    });
  };
  if (opensOn || overLock) win.once('ready-to-show', show);
  else {
    waiting.set(page, show);
    win.once('ready-to-show', () => {
      setTimeout(() => {
        operatorDrawn(page);
      }, SHOWN_BY_MS);
    });
  }
  void loadPage(win, 'index');
  return win;
}
