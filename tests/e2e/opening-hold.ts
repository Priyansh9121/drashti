import type { ElectronApplication } from '@playwright/test';
import type { BrowserWindow } from 'electron';

/*
 * The opening followed, or held, from its own page's first moments: a look from the test can come after it has gone (a
 * page.evaluate asked as the page loads was held until the opening ended: CI's Mac, 12 Dec 2026; this Mac busy, 23 Dec:
 * over 2580 ms after it was asked for, before the test's first look).
 */

/**
 * Have Main put this in the operator page at its dom-ready, before its opening starts (as opening-no-black.spec.ts
 * follows its fade): asked as soon as Drashti has started again. It must do nothing the second time.
 */
export async function fromThePagesStart<With extends (string | number | boolean)[]>(
  app: ElectronApplication,
  put: (...given: With) => void,
  ...given: With
): Promise<void> {
  await app.evaluate(
    ({ app: electronApp, BrowserWindow }, script) => {
      const operator = (w: BrowserWindow) => w.webContents.getURL().includes('/index.html');
      const run = (w: BrowserWindow) => {
        // Run as soon as the page can run it: at its dom-ready, or now if that has come.
        void w.webContents.executeJavaScript(script).catch(() => undefined);
      };
      const follow = (w: BrowserWindow) => {
        w.webContents.once('dom-ready', () => {
          if (operator(w)) run(w);
        });
      };
      for (const w of BrowserWindow.getAllWindows()) {
        if (operator(w)) run(w);
        else follow(w);
      }
      electronApp.on('browser-window-created', (_event, w) => {
        follow(w);
      });
    },
    `(${put.toString()})(...${JSON.stringify(given)})`,
  );
}

/** In the operator page: every part of the opening that starts it paused in its first frame, until it has come and gone. */
function holdAsItStarts(): void {
  const g = globalThis as { openingHeldFromItsStart?: boolean };
  if (g.openingHeldFromItsStart) return;
  g.openingHeldFromItsStart = true;
  const held = new WeakSet<Animation>();
  const until = Date.now() + 120_000;
  let came = false;
  const look = () => {
    const player = document.querySelector('[data-testid="opening-start"] [data-testid="opening"]');
    if (player) came = true;
    for (const part of player?.getAnimations({ subtree: true }) ?? []) {
      if (held.has(part)) continue;
      held.add(part);
      part.pause();
      // Nor played on by the opening itself as it lets go (OpeningPlayer.tsx), as holdOpening says.
      part.play = () => undefined;
    }
    if ((player || !came) && Date.now() < until) requestAnimationFrame(look);
  };
  look();
}

/** Hold the opening of a Drashti just started again from its first frame, however late the test's own first look comes. */
export const holdOpeningFromItsStart = (app: ElectronApplication) => fromThePagesStart(app, holdAsItStarts);
