import { pageOf } from '../../../src/shared/bridge/bridge-page';

/*
 * P_EVIDENCE_V1 windows line (macp9, alpha.27, 9 Dec 2026): whether each of Drashti's windows counts as seen, for the
 * held Mac groups P8, P9 and P10. They pass in isolation and fail only late in a long Mac part of a full run (rc3's
 * full native 48108904638: Mac part 1 tests 445-449, part 2 test 501). pfix8's reading, unproven: there the operator
 * window counts as hidden (covered, or the display asleep), and it is the one window that keeps Chromium's background
 * throttling on CI (operator-window.ts: off only in quiet tests), so a new media element in it is not loaded (P10 read
 * networkState IDLE, readyState 0, nothing buffered, for 9 s). P8's own line points at the outputs too: not one
 * screenshot of the output came back in 15 s while its page showed the hold playing.
 *
 * Main reads each window (p-evidence.ts pWindowsLine, one bounded call made after the test's own check has decided);
 * this file turns that read into values only: a fixed word for each window's page, never its address. Nothing here
 * needs Playwright, so its unit test (tests/rules/e2e-tools/e2e-p-windows.test.ts) runs without one.
 */

/** One window as Main reads it. Its address only names its page here; it is never printed. */
export interface WindowRead {
  url: string;
  /** BrowserWindow.isVisible(). */
  visible: boolean;
  focused: boolean;
  minimized: boolean;
  onTop: boolean;
  /** webContents.getBackgroundThrottling(), or null where it could not be read. */
  throttled: boolean | null;
  bounds: readonly number[];
  /** The page's own [document.visibilityState, document.hidden, document.hasFocus()], 'late' past its cap, or 'failed'. */
  page: readonly unknown[] | 'late' | 'failed';
}

/** What Main reads: the computer's idle time and lock, its displays, and each window. */
export interface WindowsRead {
  /** powerMonitor.getSystemIdleTime(): seconds since the last keyboard or mouse input. */
  idleS: number | null;
  /** powerMonitor.getSystemIdleState(60). */
  idle: string | null;
  /** Whether one of Drashti's windows has the focus (BrowserWindow.getFocusedWindow()). */
  appFocused: boolean | null;
  displays: number | null;
  /** The primary display's bounds, then its work area: [x, y, width, height, x, y, width, height]. */
  primary: readonly number[] | null;
  windows: readonly (WindowRead | null)[];
}

/** The most windows in a line (each about 70 bytes): the operator's and the outputs' first. */
export const MAX_WINDOWS = 8;

/** A window's page as a fixed word: the operator ('index'), an output, the audio player, the stream's pages… */
export function windowRole(url: string): string {
  const page = pageOf(url);
  if (page === null) return 'other';
  if (page === 'index') return 'operator';
  if (page === 'output') {
    try {
      // The Stage preview shows the output page in a window of its own (electron-outputs.ts, STAGE_PREVIEW_QUERY).
      return new URL(url).searchParams.has('stagePreview') ? 'stage-preview' : 'output';
    } catch {
      return 'output';
    }
  }
  return page;
}

const RANK: Readonly<Record<string, number>> = { operator: 0, output: 1, audio: 2 };
const bit = (value: boolean | null | undefined): number | null =>
  value === null || value === undefined ? null : value ? 1 : 0;
const whole = (n: unknown): number | null =>
  typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null;
const visibilityWord = (state: unknown): string =>
  state === 'visible' ? 'v' : state === 'hidden' ? 'h' : state === 'prerender' ? 'p' : 'other';
const IDLE_WORDS: readonly string[] = ['active', 'idle', 'locked', 'unknown'];

/**
 * The line's values: idle seconds and state, whether Drashti has the focus, how many displays, the primary display's
 * bounds and work area, and per window [page, isVisible, isFocused, isMinimized, isAlwaysOnTop, background throttling,
 * [x, y, width, height], the page's visibilityState (v visible, h hidden), document.hidden, document.hasFocus()]; a
 * page that did not answer in time reads 'late' (or 'failed') with nulls. Operator first, then outputs, then the rest.
 */
export function windowsValues(read: WindowsRead): Record<string, unknown> {
  const rows = read.windows
    .filter((w): w is WindowRead => w !== null)
    .map((w) => {
      const role = windowRole(w.url);
      const page = Array.isArray(w.page)
        ? [visibilityWord(w.page[0]), bit(w.page[1] === true), bit(w.page[2] === true)]
        : [w.page === 'late' ? 'late' : 'failed', null, null];
      return {
        rank: RANK[role] ?? 3,
        row: [
          role,
          bit(w.visible),
          bit(w.focused),
          bit(w.minimized),
          bit(w.onTop),
          bit(w.throttled),
          w.bounds.slice(0, 4).map(whole),
          ...page,
        ],
      };
    })
    .sort((a, b) => a.rank - b.rank);
  return {
    idleS: whole(read.idleS),
    idle: read.idle === null ? null : IDLE_WORDS.includes(read.idle) ? read.idle : 'other',
    appFocused: bit(read.appFocused),
    displays: whole(read.displays),
    primary: read.primary === null ? null : read.primary.slice(0, 8).map(whole),
    windows: rows.slice(0, MAX_WINDOWS).map((r) => r.row),
    more: Math.max(0, rows.length - MAX_WINDOWS),
  };
}

/**
 * The Mac's sleep settings from `pmset -g`: the minutes before the display sleeps and before the computer does (0:
 * never), and whether something holds the display awake now ("display sleep prevented by …": only that it does,
 * never which programs). Nulls for what the text does not say.
 */
export function powerSettings(text: string): {
  displaySleepMin: number | null;
  displaySleepHeld: boolean | null;
  sleepMin: number | null;
} {
  const display = /^[ \t]*displaysleep[ \t]+(\d+)([^\n]*)$/mu.exec(text);
  const sleep = /^[ \t]*sleep[ \t]+(\d+)/mu.exec(text);
  return {
    displaySleepMin: display ? Number(display[1]) : null,
    displaySleepHeld: display ? (display[2] ?? '').includes('display sleep prevented') : null,
    sleepMin: sleep ? Number(sleep[1]) : null,
  };
}
