import type { ElectronApplication, Page } from '@playwright/test';
import { OPENING_START_HOLD_MS } from '../../../src/shared/wallpapers/opening';

/*
 * The opening followed, or held, from its own page's first moments: a look from the test can come after it has gone (a
 * page.evaluate asked as the page loads was held until the opening ended: CI's Mac, 12 Dec 2026; this Mac busy, 23 Dec:
 * over 2580 ms after it was asked for, before the test's first look).
 */

/**
 * Have this run in the operator page as its document begins, before any of its own code: asked as soon as Drashti has
 * started again. Put in through Main too, for a window made before this was asked (Main runs it only once the page has
 * loaded, which a photo that comes late holds up): it must do nothing the second time.
 */
export async function fromThePagesStart<With extends (string | number | boolean)[]>(
  app: ElectronApplication,
  put: (...given: With) => void,
  ...given: With
): Promise<void> {
  const script = `(() => {
    if (!location.pathname.endsWith('/index.html')) return;
    const run = () => (${put.toString()})(...${JSON.stringify(given)});
    if (document.documentElement) return run();
    new MutationObserver((_, watch) => {
      if (!document.documentElement) return;
      watch.disconnect();
      run();
    }).observe(document, { childList: true });
  })()`;
  await app.context().addInitScript(script);
  await app.evaluate(({ BrowserWindow }, now) => {
    for (const { webContents } of BrowserWindow.getAllWindows()) {
      const run = () => void webContents.executeJavaScript(now).catch(() => undefined);
      if (webContents.getURL().includes('/index.html')) run();
      else webContents.once('dom-ready', run);
    }
  }, script);
}

/**
 * In the operator page: the window under the opening never says it has opened, nor does the opening's limit for it come,
 * until the test lets it go, so the photo stands (OpeningAtStart.tsx looks at <html>'s data-opened for that alone).
 */
function holdAsItStarts(limit: number): void {
  const g = globalThis as { openingLetGo?: () => void };
  if (g.openingLetGo) return;
  const root = document.documentElement;
  const later = window.setTimeout.bind(window);
  let held = true;
  root.hasAttribute = (name) =>
    !(held && name === 'data-opened') && Element.prototype.hasAttribute.call(root, name);
  window.setTimeout = ((run: () => void, ms?: number) =>
    later(run, held && ms === limit ? 600_000 : ms)) as typeof window.setTimeout;
  g.openingLetGo = () => {
    held = false;
    // Said again, for whoever was looking meanwhile.
    if (root.hasAttribute('data-opened')) root.setAttribute('data-opened', '');
  };
}

/** Hold the opening of a Drashti just started again from its start, however late the test's own first look comes. */
export const holdOpeningFromItsStart = (app: ElectronApplication) =>
  fromThePagesStart(app, holdAsItStarts, OPENING_START_HOLD_MS);

/** The window under a held opening may say it has opened: the photo goes once its second is over. */
export const letOpeningGo = (win: Page) =>
  win.evaluate(() => {
    (globalThis as { openingLetGo?: () => void }).openingLetGo?.();
  });
