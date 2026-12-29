/** The LIVE picture's mark (data-warm-up) while its warm-up waits: for a hall screen's, and for the opening's end. */
export const LIVE_WAITS = 'waits';

/**
 * Once no opening is over the window (its cover, on the page's body: OpeningAtStart.tsx); at once where none is. Says
 * whether there was one.
 */
export function openingGone(): Promise<boolean> {
  const gone = () => document.querySelector('[data-testid="opening-start"]') === null;
  if (gone()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const watch = new MutationObserver(() => {
      if (!gone()) return;
      watch.disconnect();
      resolve(true);
    });
    watch.observe(document.body, { childList: true });
  });
}
