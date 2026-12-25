/*
 * A phone page that could not load one of its own scripts or styles never ran: before alpha.28 it stayed blank for
 * good (GA28: CI's Windows refused one script of the pairing page at once, net::ERR_NO_BUFFER_SPACE; a phone on poor
 * Wi-Fi loses one the same way). This small script, loaded before the page's own (a classic script of its own, built
 * by electron.vite.config.ts as assets/recover-*.js: the pages' policy allows no inline script), opens the page once
 * more by itself, a moment later. A second time, on the same page in the same tab, it says so, with Try again. A page
 * that runs is left alone: what it imports later and does not get, it asks for again while it stands
 * (render/later-piece.ts). Opened again with the Wi-Fi still gone, a stage display would be the browser's own error page.
 */

/** What a page that didn't load says the second time (English: the phone pages have no translations). */
export const DID_NOT_LOAD =
  'This page didn’t load. Check this device is on the same Wi-Fi as the computer running Drashti, then try again.';

/**
 * How long a page waits before it opens itself again (ms): Drashti answers a device at most 200 requests at once, then
 * 50 a second (src/main/network/server/server.ts perAddress), and a page is 25 to 70 files, so opening it again at once could
 * be refused for coming too fast ("wait a moment") and fail again. 1.5 s gives back 75.
 */
export const OPEN_AGAIN_AFTER_MS = 1500;

/** The tab's note that this page was opened once more by itself (one for each page: the next page has its own). */
export const openedAgainKey = (path: string): string => `drashti.opened-again:${path}`;

/** The parts of a window this needs (a test's stand-in has only these). */
export interface Place {
  addEventListener(type: string, listener: (event: Event) => void, capture?: boolean): void;
  location: { pathname: string; reload(): void };
  sessionStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  setTimeout(handler: () => void, ms: number): unknown;
}

/** A failed load that leaves the page without its code or styles: its own script, module preload or style sheet. */
export function isPagePart(target: unknown): boolean {
  const el = target as { tagName?: unknown; getAttribute?: (name: string) => string | null } | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (el.tagName === 'SCRIPT') return true;
  if (el.tagName !== 'LINK' || typeof el.getAttribute !== 'function') return false;
  return /(?:^|\s)(?:modulepreload|stylesheet)(?:\s|$)/iu.test(el.getAttribute('rel') ?? '');
}

/**
 * Watches the page's own parts load. `say` puts the words of a page that didn't load in its place (the second time);
 * a page that cannot keep the tab's note (no storage) is never opened again by itself, so it can never go round.
 */
export function recoverOnce(w: Place, say: () => void): void {
  const key = openedAgainKey(w.location.pathname);
  let lost = false;
  // Its own code has run, or could not: what fails to load from here on, it asked for itself.
  let ran = false;
  w.addEventListener('DOMContentLoaded', () => {
    ran = true;
  });
  const openedAgain = (): boolean => {
    try {
      return w.sessionStorage.getItem(key) !== null;
    } catch {
      return true;
    }
  };
  const openAgain = (): void => {
    try {
      w.sessionStorage.setItem(key, 'yes');
    } catch {
      say();
      return;
    }
    w.setTimeout(() => w.location.reload(), OPEN_AGAIN_AFTER_MS);
  };
  w.addEventListener(
    'error',
    (event) => {
      if (lost || ran || !isPagePart(event.target)) return;
      lost = true;
      if (openedAgain()) say();
      else openAgain();
    },
    true,
  );
  w.addEventListener('vite:preloadError', (event) => {
    if (lost || ran || openedAgain()) return;
    lost = true;
    event.preventDefault();
    openAgain();
  });
}

/** The words of a page that didn't load, with Try again, above anything the page drew. */
export function sayDidNotLoad(doc: Document): void {
  const place = doc.createElement('main');
  place.className = 'mx-auto max-w-md space-y-4 px-5 py-8';
  place.dataset['testid'] = 'page-not-loaded';
  const words = doc.createElement('p');
  words.setAttribute('role', 'alert');
  words.className = 'text-base text-fg';
  words.textContent = DID_NOT_LOAD;
  const again = doc.createElement('button');
  again.type = 'button';
  again.className = 'min-h-12 rounded-md border border-line-strong px-5 text-base font-semibold text-fg';
  again.textContent = 'Try again';
  again.addEventListener('click', () => doc.defaultView?.location.reload());
  place.append(words, again);
  const put = () => doc.body.prepend(place);
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', put, { once: true });
  else put();
}

// Loaded as a page's classic script it starts at once; imported (by its tests) it waits to be asked.
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.currentScript !== null)
  recoverOnce(window, () => sayDidNotLoad(document));
