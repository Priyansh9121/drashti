import type { BrowserWindow, SystemPreferences } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renameThroughLock } from '../files/state-file';

/** This computer's, beside the library: whether the controls filled their display when Drashti was last closed. */
const FILE = 'controls-window.json';

export function readFilled(userData: string): boolean {
  try {
    return (JSON.parse(readFileSync(join(userData, FILE), 'utf8')) as { filled?: unknown }).filled === true;
  } catch {
    return false;
  }
}

/**
 * Keeps it as the window closes, or as Windows ends the session, which closes none (alpha.33: it came back small). One in
 * the Dock says nothing: as it was kept before.
 */
export function keepFilled(
  win: Pick<BrowserWindow, 'on' | 'isMaximized' | 'isFullScreen' | 'isMinimized'>,
  userData: string,
  failed: () => void,
): void {
  const keep = () => {
    if (win.isMinimized()) return;
    const filled = win.isMaximized() || win.isFullScreen();
    if (filled === readFilled(userData)) return;
    const file = join(userData, FILE);
    try {
      writeFileSync(`${file}.writing`, JSON.stringify({ filled }), { flush: true });
      renameThroughLock(`${file}.writing`, file);
    } catch {
      failed();
    }
  };
  win.on('close', keep);
  win.on('session-end', keep);
}

/**
 * An Intel Mac's windows take their new size at once (alpha.33): macOS draws a dozen sizes on the way there, each waits
 * for the whole page, and its chip has no time for them: the page stood small in a corner of the window, then jumped.
 */
export function sizeAtOnce(system: Pick<SystemPreferences, 'registerDefaults'>): void {
  // In seconds, 0.2 as macOS has it. For this run of Drashti alone: nothing is written for the next.
  system.registerDefaults({ NSWindowResizeTime: 0.001 });
}
