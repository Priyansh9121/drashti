import { BrowserWindow, screen } from 'electron';
import { windowIcon } from './app-icon';
import { diagnosticsMarked, keepTitleMarked } from './diagnostics-mark';
import { loadPage } from './renderer';
import { secureWebPreferences } from './web-preferences';
import { quietTests } from './quiet';
import { sw } from '../app/switches';
import { operatorShownByTest } from '../opening/opening-start';
import { openingPhotoArg, openingStartArg } from '../../shared/wallpapers/opening-light';

/** What is wanted, or all the room there is; never under 400, whatever a remote session with no screen says it has. */
const within = (wanted: number, room: number): number => Math.max(400, Math.min(wanted, room));

/**
 * The operator window, opening on its appearance's window colour (Sessions 39–40), so it never flashes another; or,
 * when the opening plays at this start (`openingField`), on the lamp-light reveal's warm field, which its page draws
 * first too (alpha.28: shared/wallpapers/opening-light.ts, preload/opening-start.ts), so its first frame is never black; with
 * the photo it plays (`openingPhoto`), which its page paints from the first frame it can. Ready, it shows; `firstShow`
 * may hold that a moment (access/lock-goes.ts).
 */
export function createOperatorWindow(
  background: string,
  openingField?: string,
  openingPhoto?: string | null,
  firstShow: (show: () => void) => void = (show) => {
    show();
  },
): BrowserWindow {
  // Never larger than the desktop, nor its least size (alpha.31): a 1366 × 768 laptop at 125 % has about 1093 × 570 of
  // it, and the covers and clears at the window's foot lay under Windows' taskbar, with no way to make it shorter.
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: within(1440, area.width),
    height: within(900, area.height),
    minWidth: within(1024, area.width),
    minHeight: within(640, area.height),
    show: false,
    title: 'Drashti',
    backgroundColor: openingField ?? background,
    // Windows: keep the menu bar out of a volunteer's way (Alt shows it).
    autoHideMenuBar: true,
    ...windowIcon(),
    // Quiet test mode (tests only, never a packaged Drashti): kept drawing as on a real screen from the moment it is
    // made, as the screens' windows are (Session 54, C review). See-through, it can count as hidden, and set only once
    // made, LIVE's videos did not show their frames in a quiet run while the screens' did.
    webPreferences: {
      ...secureWebPreferences(),
      ...(quietTests ? { backgroundThrottling: false } : {}),
      ...(openingField === undefined
        ? {}
        : {
            // The opening's photo too, painted under its field from the first frame (the owner, 11 Dec ~23:54).
            // Beside how its page draws (secureWebPreferences' own argument).
            additionalArguments: [
              ...(secureWebPreferences().additionalArguments ?? []),
              openingStartArg(openingField),
              ...(openingPhoto ? [openingPhotoArg(openingPhoto)] : []),
            ],
          }),
    },
  });
  // A packaged Drashti with diagnostics on says so in its title (ELEC-1 C, alpha.27).
  keepTitleMarked(win, diagnosticsMarked(), 'operator window');
  // A test that orders the start itself shows this window (DRASHTI_TEST_SHOW_OPERATOR=test: the opening's covered
  // start, alpha.28 a-openshown). Off unless a test asks; never a packaged Drashti.
  const shownByTest = operatorShownByTest(sw('DRASHTI_TEST_SHOW_OPERATOR'));
  win.once('ready-to-show', () => {
    if (shownByTest) return;
    firstShow(() => {
      if (!win.isDestroyed()) win.show();
    });
  });
  void loadPage(win, 'index');
  return win;
}
