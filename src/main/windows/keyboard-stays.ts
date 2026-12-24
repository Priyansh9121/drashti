import { BrowserWindow } from 'electron';

/**
 * Just before the watchdog loads a page again (alpha.31). On Windows, one whose process died is given the keyboard with
 * it, and its window comes in front (Chromium: WebContentsImpl's NotifyPrimaryMainFrameProcessIsAlive, then
 * FocusManager): a Timers window dying behind the operator's in a sabha, and Space was no longer Next. The window that
 * had the keyboard has it back, until that page is there.
 */
export function keyboardStays(page: object, platform = process.platform): void {
  const had = BrowserWindow.getFocusedWindow();
  if (platform !== 'win32' || had === null || had.webContents === page) return;
  const win = BrowserWindow.getAllWindows().find((w) => w.webContents === page);
  const back = () => {
    // Once Windows has finished with this one's coming in front.
    setImmediate(() => {
      if (!had.isDestroyed()) had.focus();
    });
  };
  win?.once('focus', back);
  win?.webContents.once('did-finish-load', () => win.off('focus', back));
}
