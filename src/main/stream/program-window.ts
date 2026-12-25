import { BrowserWindow, type Session, type WebContents, type WebFrameMain } from 'electron';
import { packaged } from '../app/switches';
import { streamSoundPermissionAllowed } from './sound/stream-sound-window';
import { STREAM_PARTITION } from './stream-session';
export { STREAM_PARTITION } from './stream-session';
import { devServerUrl, loadPage, rendererDir } from '../windows/renderer';
import { isAppUrl } from '../windows/navigation';
import { permissionFrameAllowed } from '../windows/security';
import { secureWebPreferences } from '../windows/web-preferences';

/*
 * The Program: what the stream shows, drawn off screen by the stream's page
 * with the same renderer as the outputs. It is an offscreen-rendered window
 * (never on a display), drawn at the stream's size and frame rate whatever
 * the displays are doing. Its page captures itself (getDisplayMedia, allowed
 * for its own frame only) and hands the frames on to be encoded.
 *
 * Its persistent session is shared only with the separate stream sound window, preserving saved device ids.
 * Permissions are granted by the window's role and page address. A camera it may
 * use as the stream's own; since Session 50 Drashti's own screen pages and the
 * operator window may open a video input too, video only (windows/security.ts).
 */

export const PROGRAM_FPS = 30;

/**
 * True for the address of the stream's page: from disk, or the development server when not packaged. A packaged
 * Drashti's page is its file: page only, whatever `own` says (train security pass, NIT1's record-only item; as
 * stream-sound-window.ts). `isPackaged` is for the tests; Drashti itself asks `packaged()`.
 */
export function isStreamPage(url: string, isPackaged: boolean = packaged()): boolean {
  try {
    const { protocol, pathname } = new URL(url);
    return (
      (protocol === 'file:' || (protocol === 'http:' && !isPackaged)) && pathname.endsWith('/stream.html')
    );
  } catch {
    return false;
  }
}

/**
 * The picture page may ask for its camera; the separate sound page owns microphone access. `null` is a check that
 * names no device, and is refused (P02). `[]` is a request that names none: the page's own picture (getDisplayMedia),
 * which setDisplayMediaRequestHandler then gives only to the Program window's main frame.
 */
export function streamPermissionAllowed(
  permission: string,
  isProgram: boolean,
  url: string,
  mediaTypes: readonly string[] | null,
): boolean {
  return (
    permission === 'media' &&
    isProgram &&
    isStreamPage(url) &&
    mediaTypes?.every((t) => t === 'video') === true
  );
}

/**
 * Whether the Program page is alone in its window: it has no frame of its own (S28 2b, lead 21:57). Drashti's stream
 * page never makes one. A frame of the page's own would hand the page's scripts a getUserMedia the page's guard never
 * touched (preload/capture-guard.ts), so the page's media is refused while it has one.
 */
export function aloneInItsPage(contents: WebContents): boolean {
  return contents.mainFrame.framesInSubtree.length === 1;
}

/**
 * How long a grant to the Program page that names no device waits for the page's own capture of its picture (S28 B).
 * getDisplayMedia reaches the display handler at once after its grant (the worst of 276 on Windows: 0.4 ms). The
 * lead's bound (21:57 (e)): min(2 s, max(10 × the worst measured, 500 ms)).
 */
const OWN_PICTURE_WITHIN_MS = 500;

/** Logged when a grant comes to nothing: it went to a screen, a window or a tab asked as a device (S28 B). */
const ASKED_AS_A_DEVICE = 'Stream capture asked as a device: the stream page started again (S28)';

/** The same, when the page had closed by then: nothing is started again (reviewer27 INFO 4). */
const ASKED_AS_A_DEVICE_CLOSED =
  'Stream capture asked as a device: the stream page had already closed, so nothing was started again (S28)';

export interface StreamSessionRules {
  /** True for the Program window's page. */
  isProgram(contents: WebContents | null): boolean;
  /** The separate sound renderer, in this same device-id namespace. */
  isSound?(contents: WebContents | null): boolean;
  /** Tests may supply their app-page fixture; production uses the built renderer or the dev server. */
  isOwnPage?: (url: string) => boolean;
  /** Every permission asked for and checked (DRASHTI_LOG_PERMISSIONS). */
  log?(line: string): void;
  /** Each capture of the page's own picture, granted or refused: rare, so always kept (Session 18). */
  logCapture?(line: string): void;
}

/**
 * The stream session's rules: the picture page may use its camera and capture its own picture;
 * the separate sound page may use its microphone. Every other request is refused.
 */
export function applyStreamSessionSecurity(session: Session, rules: StreamSessionRules): void {
  const own =
    rules.isOwnPage ??
    ((url: string) => isAppUrl(url, { devServerUrl: devServerUrl(), rendererDir: rendererDir() }));
  // S28 B: each grant to the Program page that names no device is owed the page's own capture of its picture, which
  // follows it at once; each capture pays the oldest. A grant still owed after OWN_PICTURE_WITHIN_MS went to a screen,
  // a window or a tab asked as a device (preload/capture-guard.ts refuses those first): the page starts again, so
  // every track it holds ends. Meanwhile the stream repeats its last frame, as for any start again of the page.
  const owed = new Map<WebFrameMain, { contents: WebContents; timers: ReturnType<typeof setTimeout>[] }>();
  const owe = (contents: WebContents): void => {
    const page = contents.mainFrame;
    const debt = owed.get(page) ?? { contents, timers: [] };
    owed.set(page, debt);
    debt.timers.push(
      setTimeout(() => {
        for (const timer of debt.timers) clearTimeout(timer);
        owed.delete(page);
        const closed = contents.isDestroyed();
        const line = closed ? ASKED_AS_A_DEVICE_CLOSED : ASKED_AS_A_DEVICE;
        rules.log?.(line);
        rules.logCapture?.(line);
        if (!closed) contents.reload();
      }, OWN_PICTURE_WITHIN_MS),
    );
  };
  const paid = (frame: WebFrameMain): void => {
    const debt = owed.get(frame);
    if (!debt) return;
    clearTimeout(debt.timers.shift());
    if (debt.timers.length === 0) owed.delete(frame);
  };
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const url = details.requestingUrl;
    const media = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
    const allowed =
      permissionFrameAllowed(contents, url, details.isMainFrame, own) &&
      (rules.isSound?.(contents)
        ? streamSoundPermissionAllowed(permission, true, url, media)
        : streamPermissionAllowed(permission, rules.isProgram(contents), url, media) &&
          aloneInItsPage(contents));
    rules.log?.(`Stream permission ${allowed ? 'granted' : 'refused'}: ${permission} for ${url}`);
    if (allowed && permission === 'media' && media.length === 0 && rules.isProgram(contents)) owe(contents);
    callback(allowed);
  });
  session.setPermissionCheckHandler((contents, permission, _origin, details) => {
    const url = details.requestingUrl ?? contents?.getURL() ?? '';
    // A check that names no device is no check of one (P02), as on the default session.
    const media = details.mediaType === undefined ? null : [details.mediaType];
    const allowed =
      permissionFrameAllowed(contents, url, details.isMainFrame, own) &&
      (rules.isSound?.(contents)
        ? streamSoundPermissionAllowed(permission, true, url, media)
        : streamPermissionAllowed(permission, rules.isProgram(contents), url, media));
    rules.log?.(`Stream permission check ${allowed ? 'passed' : 'failed'}: ${permission} for ${url}`);
    return allowed;
  });
  session.setDisplayMediaRequestHandler((request, callback) => {
    const frame: WebFrameMain | null = request.frame;
    const program =
      frame !== null &&
      frame.parent === null &&
      isStreamPage(frame.url) &&
      own(frame.url) &&
      BrowserWindow.getAllWindows().some(
        (w) =>
          rules.isProgram(w.webContents) &&
          w.webContents.mainFrame === frame &&
          permissionFrameAllowed(w.webContents, frame.url, true, own) &&
          aloneInItsPage(w.webContents),
      );
    const line = `Stream capture ${program ? 'granted' : 'refused'} for ${frame?.url ?? 'no frame'}`;
    rules.log?.(line);
    rules.logCapture?.(line);
    if (program) {
      paid(frame);
      callback({ video: frame });
    } else callback({});
  });
}

/**
 * The Program window: offscreen, at the stream's size, never shown. What its page says about its
 * capture (lines starting "[program]") goes to `log` (Session 18).
 */
export function createProgramWindow(
  size: { width: number; height: number },
  log?: (line: string) => void,
): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: size.width,
    height: size.height,
    useContentSize: true,
    // Never limited by the screen (Session 27/28: a 1024-wide screen made a 1280 x 720 stream 1024 wide
    // until a later resize, and the encoder, its connection with it, started again just after going on air).
    // Electron calls this macOS-only; on Windows it was measured to let the size below hold.
    enableLargerThanScreen: true,
    title: 'Drashti stream',
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      ...secureWebPreferences(),
      partition: STREAM_PARTITION,
      // Drawn off screen. Its frames reach the preview and the encoder through the page's own capture: none is
      // handed to the main process (painting stops below).
      offscreen: { useSharedTexture: true },
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  // Made, the window may still have been fitted to the screen: its size is given again, which then holds.
  const [w, h] = win.getContentSize();
  if (w !== size.width || h !== size.height) win.setContentSize(size.width, size.height);
  win.webContents.setFrameRate(PROGRAM_FPS);
  // None of its frames reach the main process (Session 58, C26): nothing here uses them. Painting into it cost, where
  // Chromium draws without a graphics chip, a whole picture (1920 x 1080: 8 MB) copied on the main thread for each
  // frame, thirty a second while anything moves, and the page's next frame waited for that copy; with a chip, a
  // texture made for each frame and let go at once. Set before the page loads, it holds for every view the window
  // makes (a reload, the page started again after a crash). The page's own capture is not painting: it goes on.
  win.webContents.stopPainting();
  // A texture handed over all the same is let go at once.
  win.webContents.on('paint', (event) => {
    event.texture?.release();
  });
  win.webContents.on('console-message', (details) => {
    if (details.message.startsWith('[program] ')) log?.(details.message.slice(10, 310));
  });
  void loadPage(win, 'stream');
  return win;
}
