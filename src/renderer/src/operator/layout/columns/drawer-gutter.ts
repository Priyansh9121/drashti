import { useState, useSyncExternalStore } from 'react';
import { SHORT_WINDOW } from '../../live/live-stand';
import { useLiveStanding } from '../../live/live-standing';
import { gutterWhileScrolling, thinBarWidth } from '../../pip/pip-panel';

/**
 * The room a panel under LIVE keeps at its right for the tools' box's scrollbar while that box does not scroll (in a
 * short window, the whole column scrolling instead): 0 where scrollbars float over the page (a Mac's), about 11 px on
 * Windows. With it the panel is one width whether LIVE stands or not, so the part LIVE measures (data-live-whole) is
 * too (pip-panel.ts gutterWhileScrolling, which Picture in Picture's panel kept until it left Pro Mode's tools; Chat's
 * since, the tallest panel under LIVE: the owner, 11 Dec 2026, and pip-panel.spec.ts's one-width test).
 */
export function useDrawerGutter(): number {
  const standing = useLiveStanding();
  const short = useSyncExternalStore(hearShortWindow, isShortWindow, () => false);
  const [bar] = useState(() => (typeof document === 'undefined' ? 0 : thinBarWidth(document)));
  return gutterWhileScrolling(standing, short, bar);
}

function hearShortWindow(changed: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const list = matchMedia(SHORT_WINDOW);
  list.addEventListener('change', changed);
  return () => {
    list.removeEventListener('change', changed);
  };
}

function isShortWindow(): boolean {
  return typeof matchMedia === 'function' && matchMedia(SHORT_WINDOW).matches;
}
