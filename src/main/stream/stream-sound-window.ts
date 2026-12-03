import { BrowserWindow } from 'electron';
import { constants, setPriority } from 'node:os';
import { STREAM_PARTITION } from './stream-session';
import { packaged } from '../switches';
import { loadPage } from '../windows/renderer';
import { secureWebPreferences } from '../windows/web-preferences';

/** A separate BrowserWindow owns the renderer; the existing session preserves saved microphone ids. */
export const STREAM_SOUND_PARTITION = STREAM_PARTITION;

/**
 * Only its own microphone: a request or a check that names no device (`[]`, `null`) is refused (P02). A packaged
 * Drashti's page is its file: page only: the dev server's http: page is refused here too, whatever `own` says (train
 * security pass, NIT1). `isPackaged` is for the tests; Drashti itself asks `packaged()`.
 */
export function streamSoundPermissionAllowed(
  permission: string,
  own: boolean,
  url: string,
  media: readonly string[] | null,
  isPackaged: boolean = packaged(),
): boolean {
  try {
    const page = new URL(url);
    return (
      permission === 'media' &&
      own &&
      (page.protocol === 'file:' || (page.protocol === 'http:' && !isPackaged)) &&
      page.pathname.endsWith('/stream-sound.html') &&
      media !== null &&
      media.length > 0 &&
      media.every((kind) => kind === 'audio')
    );
  } catch {
    return false;
  }
}

/**
 * On Windows the stream's sound page runs above normal (streamprio, O25 = A, the owner's "All recommended", 3 Dec 2026
 * 17:10). On CI's two-core Windows it did not run for 751 ms while videos decoded and the stream encoded, and the stream
 * lost that sound (the S5 hunt, run 47039700056). The page is light, so running it first costs the show little, and
 * Windows needs no administrator for above normal. A page with no process yet (0) is left alone: setPriority(0) would
 * raise Drashti's own process. A Mac lets only its administrator raise a process, so the Mac stays as today. The answer
 * is for the log.
 */
export function raiseStreamSound(pid: number, platform: NodeJS.Platform = process.platform): string | null {
  if (platform !== 'win32' || pid <= 0) return null;
  try {
    setPriority(pid, constants.priority.PRIORITY_ABOVE_NORMAL);
    return 'its process runs above normal';
  } catch {
    return 'its process could not run above normal: it runs as Windows started it';
  }
}

/** No pictures, output device or offscreen drawing: only the stream's input, mix, captions and PCM. */
export function createStreamSoundWindow(log?: (line: string) => void): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: 320,
    height: 200,
    title: 'Drashti stream sound',
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      ...secureWebPreferences(),
      partition: STREAM_SOUND_PARTITION,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.webContents.on('console-message', (details) => {
    if (details.message.startsWith('[program] ')) log?.(details.message.slice(10, 310));
  });
  // Every load: a reloaded page can run in a new process.
  win.webContents.on('dom-ready', () => {
    const said = raiseStreamSound(win.webContents.getOSProcessId());
    if (said) log?.(said);
  });
  void loadPage(win, 'stream-sound');
  return win;
}
