import { useLayoutEffect, type RefObject } from 'react';
import { squeezeLive } from './live-tool-split';

/**
 * The lead's ruling on LIVE and the tool slot (live-tool-split.ts), on the grid's own boxes: where LIVE and the tool slot
 * stand one over the other in the right column (every arrangement without a side column) and LIVE would leave the tool
 * less than its least, the live slot is given the split's height and LIVE's lower rows, each marked `data-live-lower`,
 * their shares of what is left (in alpha.28's order: the playing bar's room over Go and Cancel, the rows after them
 * under; the lead's B; while a cue is up, the bar's room's share is the column's alone, so Go never moves). Each
 * scrolls in its share and shows a scroll cue (arrangement-live.css). The value of `data-live-lower`, where it has one,
 * is the row's own height (the bar's kept room); else its content's. Heard as the column, LIVE's parts and what the
 * lower rows hold change size: never the notices, which are the tool slot's, so a notice never moves LIVE. Where all
 * fits, nothing is set and LIVE keeps its own height, as before.
 */
export function useLiveToolSplit(mark: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    // The mark stands in the right column itself (ArrangementGrid's LiveToolSplit), only where LIVE is over the tool.
    const right = mark.current?.parentElement;
    const live = right?.querySelector<HTMLElement>(':scope > [data-arrangement-slot="live"]');
    if (!right || !live) return;
    const height = (el: Element) => el.getBoundingClientRect().height;
    const natural = (el: HTMLElement) => {
      if (el.getClientRects().length === 0) return 0;
      const kept = el.dataset['liveLower'];
      return kept && Number.isFinite(Number(kept)) ? Number(kept) : el.scrollHeight;
    };
    const lowersOf = () => [...live.querySelectorAll<HTMLElement>('[data-live-lower]')];
    const release = () => {
      live.style.height = '';
      for (const el of lowersOf()) el.style.maxHeight = '';
      delete live.dataset['liveLowerScrolls'];
    };
    const apply = () => {
      // Only the rows shown: the bar's room is not, with no bar and no cue (a hidden row's box is no place in LIVE).
      const lowers = lowersOf().filter((el) => {
        if (el.getClientRects().length > 0) return true;
        el.style.maxHeight = '';
        return false;
      });
      const boxes = lowers.map((el) => el.getBoundingClientRect());
      const content = [...live.children].reduce((sum, child) => sum + height(child), 0);
      const fixed = content - boxes.reduce((sum, box) => sum + box.height, 0);
      const [first, second] = boxes;
      // Over the first scrolling row; between it and the next (the cue card's row with Go, while a cue is up).
      const above = first ? first.top - live.getBoundingClientRect().top : fixed;
      const between = first && second ? Math.max(0, second.top - first.bottom) : 0;
      // The Sound desk where the arrangement stands it in this column (not where it has a row of its own).
      const desk = right.querySelector('[data-arrangement-slot="desk"]');
      const split = squeezeLive({
        shared: right.clientHeight - (desk ? height(desk) : 0),
        above,
        between,
        under: Math.max(0, fixed - above - between),
        naturals: lowers.map(natural),
      });
      if (!split.scrolls) {
        if (live.dataset['liveLowerScrolls'] !== undefined) release();
        return;
      }
      lowers.forEach((el, i) => {
        const px = `${String(split.shares[i] ?? 0)}px`;
        if (el.style.maxHeight !== px) el.style.maxHeight = px;
      });
      const px = `${String(split.live)}px`;
      if (live.style.height !== px) live.style.height = px;
      live.dataset['liveLowerScrolls'] = 'true';
    };
    const seen = new ResizeObserver(apply);
    // What is heard: the column, each part of the live slot and of LIVE, each lower row and the box its content is in;
    // and, as a part comes or goes, the parts anew.
    const listen = (parts: MutationObserver) => {
      seen.disconnect();
      parts.disconnect();
      seen.observe(right);
      for (const part of live.querySelectorAll(
        ':scope > *, [data-testid="arrangement-live"] > *, [data-live-lower], [data-live-lower] > *',
      ))
        seen.observe(part);
      parts.observe(live, { childList: true });
      for (const el of live.querySelectorAll('[data-testid="arrangement-live"], [data-live-lower]'))
        parts.observe(el, { childList: true });
    };
    const parts = new MutationObserver((_records, self) => {
      listen(self);
      apply();
    });
    listen(parts);
    apply();
    return () => {
      seen.disconnect();
      parts.disconnect();
      release();
    };
  }, [mark]);
}
