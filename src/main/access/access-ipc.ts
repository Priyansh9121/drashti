import type { SignInGround } from '../../shared/access/sign-in-ground';
import { BrowserWindow, type BrowserWindowConstructorOptions, screen } from 'electron';
import type { OpeningWork } from '../../shared/access/access';
import { IPC } from '../../shared/bridge/ipc';
import { cutText } from '../../shared/words/text';
import { handle } from '../ipc/handle';
import { loadPage } from '../windows/renderer';
import { sendToPage } from '../windows/send';
import { windowIcon } from '../windows/app-icon';
import { secureWebPreferences } from '../windows/web-preferences';
import type { AccessService } from './service';

/*
 * The lock screen and the stop as the windows reach them (Session 54, access by Gmail): their requests, the
 * only ones that run while this computer is not let in (with Quit, and the two any page may make: what Drashti
 * is, and a page's render errors for the log); and the lock window itself, which shows before Drashti opens
 * when it is not let in at once. Every request is checked again in the access service.
 */

/** Plain text from a page, at most `max` characters, cut between letters (anything else: nothing). */
const text = (raw: unknown, max: number): string => (typeof raw === 'string' ? cutText(raw, max) : '');

/** The lock screen's requests, and every change of the view sent to the windows that show it. */
export function registerAccessIpc(o: {
  service: AccessService;
  /** Quit Drashti (the lock screen's and the stop's Quit). */
  quit: () => void;
  /** The windows that show the lock, the stop or the countdown. */
  windows: () => (BrowserWindow | null)[];
}): void {
  handle(IPC.access.view, () => o.service.view());
  handle(IPC.access.request, (_e, gmail, name) => o.service.requestAccess(text(gmail, 254), text(name, 200)));
  handle(IPC.access.status, () => o.service.checkRequest());
  handle(IPC.access.redeem, (_e, gmail, token) => o.service.redeemToken(text(gmail, 254), text(token, 200)));
  handle(IPC.access.retry, () => o.service.retry());
  handle(IPC.access.notNow, () => o.service.notNow());
  handle(IPC.access.quit, () => {
    // After the answer: the window that asked is closing as it hears it.
    setTimeout(o.quit, 0);
    return null;
  });
  o.service.onView((view) => {
    for (const win of o.windows()) sendToPage(win, IPC.access.changed, view);
  });
}

/**
 * The lock window: the lock screen, before Drashti opens (Request Access, I Have a Token, Try Again, Quit). In the
 * middle of the screen, with room beside its card, and never larger than the desktop; it fits CI's 1024 × 645 work area
 * with its title bar. Shown once its page has drawn, on the window colour of the access page's own (main/index.ts).
 */
export function createLockWindow(background: string, ground: SignInGround): BrowserWindow {
  const area = screen.getPrimaryDisplay().workArea;
  return beforeDrashti(
    background,
    {
      width: Math.min(960, area.width),
      height: Math.min(640, area.height),
      minWidth: 480,
      minHeight: 420,
    },
    ground === 'earth' ? {} : { ground },
  );
}

/** The same page, small, with one line: what is done to the library before Drashti opens (library/backup/in-order.ts). */
export function createOpeningWindow(background: string, doing: OpeningWork): BrowserWindow {
  return beforeDrashti(background, { width: 480, height: 200, resizable: false }, { doing });
}

function beforeDrashti(
  background: string,
  size: BrowserWindowConstructorOptions,
  given: Record<string, string> = {},
): BrowserWindow {
  const win = new BrowserWindow({
    ...size,
    show: false,
    center: true,
    title: 'Drashti',
    backgroundColor: background,
    autoHideMenuBar: true,
    ...windowIcon(),
    webPreferences: secureWebPreferences(),
  });
  win.once('ready-to-show', () => {
    win.show();
  });
  void loadPage(win, 'lock', given);
  return win;
}
