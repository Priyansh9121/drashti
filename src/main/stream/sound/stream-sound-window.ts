import { BrowserWindow } from 'electron';
import { constants, getPriority, setPriority } from 'node:os';
import { STREAM_PARTITION } from '../stream-session';
import { type MainPriority, priorityName } from '../../app/priority';
import { packaged } from '../../app/switches';
import { loadPage } from '../../windows/renderer';
import { secureWebPreferences } from '../../windows/web-preferences';

/** A separate BrowserWindow owns the renderer; the existing session preserves saved microphone ids. */
export const STREAM_SOUND_PARTITION = STREAM_PARTITION;

/**
 * The one line the sound page says for Drashti's log (stream-sound/main.ts). Nothing else it says to its console
 * goes to the log: a page line could hold a stream's address and key (sec27c SHOULD-5a).
 */
const PAGE_LINE = '[program] the stream’s sound capture stopped';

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
 * How often (ms) the sound page's priority is held: Chromium sets its renderers' priority itself as their pages come
 * and go, and an admin's choice (File > Run Ahead of Other Programs) is followed within this.
 */
export const STREAM_SOUND_PRIORITY_HOLD_MS = 2000;

/** The sound page's process runs at Drashti's own priority (P1); the rest is for the tests. */
export interface StreamSoundPriority {
  /** Drashti's own priority now (File > Run Ahead of Other Programs): read each time it is held. */
  priority: () => MainPriority;
  platform?: NodeJS.Platform;
  set?: (pid: number, value: number) => void;
  get?: (pid: number) => number;
}

/*
 * P1 (alpha.27 rc3, full native run 48108904638): on CI's two-processor Windows, with six 1080p videos decoded on the
 * processor and the stream encoded there too, the sound page's process sat at Normal with them all, and Windows ran it
 * after them: its page and its capture's worker went unrun for 0.3-1.8 s at a time (its audio thread, at the audio's
 * own priority, never did). Its capture then dropped sound, its players' jumps took up to 843 ms to land, so a sound
 * came into a crossfade 271 ms behind, and its crossfade levels went unwritten for 1.8 s. The page does little (sound
 * only, no pictures), so like the main process (Session 15) it runs ahead of the decoding: above normal, or normal where
 * an admin set Drashti back to normal. Windows only: on a Mac only the administrator may raise a process.
 */
function holdPriority(win: BrowserWindow, ahead: StreamSoundPriority, log?: (line: string) => void): void {
  if ((ahead.platform ?? process.platform) !== 'win32') return;
  const set =
    ahead.set ??
    ((pid: number, value: number) => {
      setPriority(pid, value);
    });
  const get = ahead.get ?? ((pid: number) => getPriority(pid));
  const said = new Set<string>();
  const say = (line: string) => {
    if (said.has(line)) return;
    said.add(line);
    log?.(line);
  };
  const hold = () => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    const pid = win.webContents.getOSProcessId();
    if (!pid) return;
    const raise = ahead.priority() !== 'normal';
    const want = raise ? constants.priority.PRIORITY_ABOVE_NORMAL : constants.priority.PRIORITY_NORMAL;
    let now: number;
    try {
      now = get(pid);
    } catch {
      return; // Its process has gone: the next page's is held at its own start.
    }
    if (now === want) return;
    try {
      set(pid, want);
      say(`its page’s priority ${priorityName(now)} -> ${priorityName(want)}`);
    } catch {
      say(`its page’s priority could not be ${raise ? 'raised' : 'set'} (it stays ${priorityName(now)})`);
    }
  };
  // Its page in a process (also a new one after a crash), then held there.
  win.webContents.on('dom-ready', hold);
  const timer = setInterval(hold, STREAM_SOUND_PRIORITY_HOLD_MS);
  win.on('closed', () => {
    clearInterval(timer);
  });
}

/**
 * No pictures, output device or offscreen drawing: only the stream's input, mix, captions and PCM. With `ahead`, its
 * page's process runs at Drashti's own priority on Windows (P1).
 */
export function createStreamSoundWindow(
  log?: (line: string) => void,
  ahead?: StreamSoundPriority,
): BrowserWindow {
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
    if (details.message === PAGE_LINE) log?.(PAGE_LINE.slice('[program] '.length));
  });
  if (ahead) holdPriority(win, ahead, log);
  void loadPage(win, 'stream-sound');
  return win;
}
