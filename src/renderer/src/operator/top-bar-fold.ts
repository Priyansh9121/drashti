import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/*
 * How many tools the top bar folds into More (the lead's ruling of 16 Dec 2026): the live status beside them, what is
 * live ("Nothing live" or the live line), its badge and the on-air states, is always drawn whole, so the tools give it
 * the room it needs, measured, and no more. They fold from the last one (OSC, MIDI, QR code, then on back), so the
 * toolbar's chips and More's menu together keep the tools' order. Before 16 Dec they folded at a fixed width (below
 * 1280 px), which cut "Nothing live" short at 1280 and lost the whole status as the access line came at 1024.
 */

/** A chip's width in the top bar (tool-rail-placement.css: each chip, and More, 60 px), until one is measured. */
export const TOP_BAR_CHIP = 60;

/**
 * Room past a folded tool's chip that the status must have to spare before that tool comes back, so a live line a few
 * pixels longer or shorter (slide 9, then slide 10) never folds and unfolds a chip at each slide.
 */
export const UNFOLD_MARGIN = 16;

/**
 * How many of `count` tools to fold, `folded` folded now, where the top bar's states lack `short` px to be drawn whole
 * (none or less: they fit) and a chip is `chip` px wide. More takes a chip's place, so one tool alone is never folded:
 * that would free nothing. A tool comes back only with UNFOLD_MARGIN to spare.
 */
export function topBarFolds(count: number, folded: number, short: number, chip = TOP_BAR_CHIP): number {
  const toolbar = (folds: number) => chip * (folds === 0 ? count : count - folds + 1);
  const fewest = (room: number) => {
    for (let folds = 0; folds < count; folds++) if (toolbar(folds) <= room) return folds;
    return count;
  };
  const room = toolbar(folded) - short;
  const needed = fewest(room);
  return needed >= folded ? needed : Math.min(folded, fewest(room - UNFOLD_MARGIN));
}

/**
 * How many px the top bar's states (`[data-header-states]`, the 1fr between the Calendar and the tools) lack to draw
 * every part of them whole: their widest (max-content) less the width they have, and a pixel so no sub-pixel of the
 * live line is cut. Read with the width set for the moment and put back, so nothing is drawn or observed changed.
 */
export function topBarStatesShort(states: HTMLElement): number {
  const has = states.getBoundingClientRect().width;
  const own = states.style.width;
  states.style.width = 'max-content';
  const needs = states.getBoundingClientRect().width;
  states.style.width = own;
  return needs + 1 - has;
}

/**
 * The top bar's measured fold for the toolbar in `rail` (a placed tool rail in the top bar), its `count` tools, until
 * measured `estimate` of them folded: null where `on` is false or before the first measure. Measured again as the
 * window or the states change size, as what is in the states changes (the live line, a badge, the access line), and as
 * the fonts come.
 */
export function useTopBarFolds(
  on: boolean,
  rail: RefObject<HTMLElement | null>,
  count: number,
  estimate: number,
): number | null {
  const [folds, setFolds] = useState<number | null>(null);
  const folded = useRef(estimate);
  useLayoutEffect(() => {
    folded.current = folds ?? estimate;
  });
  useLayoutEffect(() => {
    const host = rail.current;
    const header = host?.closest<HTMLElement>('[data-header]');
    const states = header?.querySelector<HTMLElement>('[data-header-states]');
    if (!on || !host || !header || !states) return;
    let live = true;
    const measure = () => {
      if (!live) return;
      const chip = host
        .querySelector('[role="toolbar"] .placed-tool-trigger, [role="toolbar"] .placed-tool-more')
        ?.getBoundingClientRect().width;
      // A chip not drawn yet (no width) counts as the stylesheet's.
      setFolds(
        topBarFolds(
          count,
          folded.current,
          topBarStatesShort(states),
          chip !== undefined && chip > 0 ? chip : TOP_BAR_CHIP,
        ),
      );
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(header);
    sizes.observe(states);
    const words = new MutationObserver(measure);
    words.observe(states, { childList: true, characterData: true, subtree: true });
    void document.fonts.ready.then(measure);
    return () => {
      live = false;
      sizes.disconnect();
      words.disconnect();
    };
  }, [on, rail, count]);
  return on ? folds : null;
}
