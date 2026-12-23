import type { BrowserWindow } from 'electron';

/** Down again this soon after the last time, a window closes: opened anew, it starts afresh. */
const AGAIN_MS = 60_000;

/** What the operator is told: `lost`, whether it had changes not saved. */
export const stoppedWords = (name: string, lost: boolean, closes: boolean): string =>
  [
    closes
      ? `${name} stopped again, so it was closed: open it again to go on.`
      : `${name} stopped by itself and was started again.`,
    ...(lost ? ['What was not saved in it is gone.'] : []),
  ].join(' ');

/**
 * One of the operator's own windows whose page goes down (alpha.31): it stood there blank, and with changes not saved its
 * X waited for ever for that page's answer, so it could be neither used nor closed until Drashti was quit. Its page is
 * loaded again; down again within a minute, the window closes. `gone` is called first.
 */
export function loadsAgain(win: BrowserWindow, gone: (closes: boolean) => void): void {
  let last = -Infinity;
  win.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return;
    const now = performance.now();
    const closes = now - last < AGAIN_MS;
    last = now;
    gone(closes);
    // On the next turn: Electron is still in the middle of telling it.
    setImmediate(() => {
      if (win.isDestroyed()) return;
      if (closes) win.destroy();
      else win.webContents.reload();
    });
  });
}
