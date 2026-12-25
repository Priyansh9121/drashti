import { useLayoutEffect, type RefObject } from 'react';
import {
  liveSplitCount,
  movesLive,
  oncePerMicrotask,
  RULED_DESK_PX,
  squeezeLive,
  TOOL_LEAST_PX,
} from './live-tool-split';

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
    const split = () => {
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
      // Less any of its room it lends to what stands over it (look31.css: a margin under zero), but not while a cue is up:
      // it is lent and taken back as a sound ends or a tool opens, and Go would move with it.
      const lent = desk && between === 0 ? parseFloat(getComputedStyle(desk).marginBlockStart) || 0 : 0;
      const tall = desk ? height(desk) : 0;
      const rows = squeezeLive({
        shared: right.clientHeight - tall - lent,
        toolLeast: TOOL_LEAST_PX - Math.max(0, tall - RULED_DESK_PX),
        above,
        between,
        under: Math.max(0, fixed - above - between),
        naturals: lowers.map(natural),
      });
      if (!rows.scrolls) {
        if (live.dataset['liveLowerScrolls'] !== undefined) release();
        return;
      }
      lowers.forEach((el, i) => {
        const px = `${String(rows.shares[i] ?? 0)}px`;
        if (el.style.maxHeight !== px) el.style.maxHeight = px;
      });
      const px = `${String(rows.live)}px`;
      if (live.style.height !== px) live.style.height = px;
      live.dataset['liveLowerScrolls'] = 'true';
    };
    // Counted only while a test asks (live-tool-split-quiet.spec.ts); otherwise one look for an unset global.
    const apply = () => {
      const count = liveSplitCount();
      const start = count ? performance.now() : 0;
      split();
      if (count) {
        count.splits += 1;
        count.ms += performance.now() - start;
      }
    };
    // However many changes are heard together, one split for them, in the microtask after them (before any frame).
    const later = oncePerMicrotask(apply);
    const heard = () => {
      const count = liveSplitCount();
      if (count) count.callbacks += 1;
    };
    // Sizes are heard by a ResizeObserver: the column, and every box from each lower row up to the live slot, with
    // each of their children (whatever grows in LIVE grows one of them). It runs only as a frame is drawn, and the
    // operator window draws none while it is covered (no backgroundThrottling: false): so LIVE's parts coming, going or
    // showing (a cue's card, Background's skips, Help's lines), and the grid's columns, are also heard at once, by a
    // MutationObserver, as their change is made. Without it, a card that came while the window was covered stood under
    // the split made before it, past LIVE's foot (a25-ui3-followups :853's keyboard pass on a busy machine). Neither
    // hears a text's own change (a time ticking, a timer counting down), nor any attribute but class and hidden.
    const seen = new ResizeObserver(() => {
      heard();
      later();
    });
    // What the ResizeObserver hears, changed only where the boxes changed (a box newly heard is measured once).
    let boxes = new Set<Element>();
    const listen = () => {
      // The tool slot too: it is given the Sound desk's empty row, and gives it back as a sound starts or a tool opens.
      const tool = right.querySelector('[data-arrangement-slot="tool"]');
      const now = new Set<Element>(tool ? [right, live, tool] : [right, live]);
      for (const lower of live.querySelectorAll('[data-live-lower]'))
        for (let el: Element | null = lower; el && el !== right; el = el.parentElement) {
          now.add(el);
          for (const child of el.children) now.add(child);
        }
      for (const box of boxes) if (!now.has(box)) seen.unobserve(box);
      for (const box of now) if (!boxes.has(box)) seen.observe(box);
      boxes = now;
    };
    const changes = new MutationObserver((records) => {
      heard();
      if (!movesLive(records)) return;
      listen();
      later();
    });
    changes.observe(live, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'hidden'],
    });
    if (right.parentElement)
      changes.observe(right.parentElement, { attributes: true, attributeFilter: ['style'] });
    listen();
    apply();
    return () => {
      seen.disconnect();
      changes.disconnect();
      release();
    };
  }, [mark]);
}
