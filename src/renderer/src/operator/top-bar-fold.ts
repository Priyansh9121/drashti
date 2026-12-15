import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/*
 * How the arranged top bar with the tools in it gives way as it narrows (the lead's rulings of 16 Dec 2026), one
 * measured rule in place of fixed widths (the 1280 px fold; the group's words from 2064 or 2256 px, SC-RUN1 RC8):
 *   1. the group's words and Picture in Picture's words and ↗ become icons;
 *   2. a long live line (anything but "Nothing live": a deck's name · slide, a picture's name; the sound's name too)
 *      shortens, its full words in its title, down to the room "Nothing live" takes;
 *   3. only then do tools fold into More, from the last (OSC, MIDI, QR code, Video in, …), so the chips and More's menu
 *      together keep the tools' order.
 * "Nothing live", LIVE's or Off's badge and the on-air states (the stream's, the network's, OSC's, the access line) are
 * always drawn whole. As the tools fold only for that floor, going live or off never moves a chip. દૃષ્ટિ keeps its
 * own 1440 px (header-arrangement.css).
 */

/** A chip's width in the top bar (tool-rail-placement.css: each chip, and More, 60 px), until one is measured. */
export const TOP_BAR_CHIP = 60;

/**
 * Room past a folded tool's chip (or past the words) that the bar must have to spare before the tool (or the words)
 * comes back, so a line a few pixels longer or shorter never folds and unfolds a chip, or the words, again and again.
 */
export const UNFOLD_MARGIN = 16;

/** On the arranged header while its group's words fit (header-arrangement.css shows them only then, from 1440 px). */
export const WORDS_FIT = 'data-header-words-fit';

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

/** What the top bar measures, in px, with the group as icons (the words' room counted apart). */
export interface TopBarMeasure {
  /** Tools in the toolbar and More together. */
  count: number;
  /** Folded into More now. */
  folded: number;
  /** Whether the group's words show now. */
  words: boolean;
  /** A chip's width. */
  chip: number;
  /** The states' width now, were the group icons. */
  has: number;
  /** The states' width with every part whole (a long live line too). */
  full: number;
  /** The states' width with a long live line shortened to the room "Nothing live" takes, every other part whole. */
  floor: number;
  /** How much wider the group and Picture in Picture are with their words than as icons (0 where they have none). */
  wordsRoom: number;
}

/**
 * The give-way order for one measure: the fewest tools folded for the floor, and the words only where no tool is folded
 * and the whole line fits beside them (each back only with UNFOLD_MARGIN to spare).
 */
export function topBarRoom(m: TopBarMeasure): { folds: number; words: boolean } {
  const folds = topBarFolds(m.count, m.folded, m.floor - m.has, m.chip);
  if (folds > 0 || m.wordsRoom <= 0) return { folds, words: false };
  // The states' width with every tool back in the toolbar and the words shown.
  const toolbar = (n: number) => m.chip * (n === 0 ? m.count : m.count - n + 1);
  const room = m.has + toolbar(m.folded) - toolbar(0) - m.wordsRoom;
  return { folds, words: room >= m.full + (m.words ? 0 : UNFOLD_MARGIN) };
}

let pen: CanvasRenderingContext2D | null = null;
/** How wide `words` are in `part`'s own font (a canvas's, so the page is not touched). */
function wordsWidth(part: HTMLElement, words: string): number {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  const style = getComputedStyle(part);
  pen.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  // The words' own width and the part's padding and border (a Truncate has none; a pixel over for sub-pixels).
  return Math.ceil(pen.measureText(words).width) + 1;
}

/**
 * The top bar's states' (`[data-header-states]`, the 1fr between the Calendar and the tools) widest (max-content) and
 * floor, each with a pixel so no sub-pixel is cut: the floor less what each `[data-top-shortens]` part (a long live
 * line) may give, down to the width of the words it names. Read with the width set for the moment and put back, so
 * nothing is drawn or observed changed.
 */
export function topBarStatesNeed(states: HTMLElement): { full: number; floor: number } {
  const own = states.style.width;
  states.style.width = 'max-content';
  const full = states.getBoundingClientRect().width;
  let gives = 0;
  for (const part of states.querySelectorAll<HTMLElement>('[data-top-shortens]')) {
    const width = part.getBoundingClientRect().width;
    gives += Math.max(0, width - wordsWidth(part, part.getAttribute('data-top-shortens') ?? ''));
  }
  states.style.width = own;
  return { full: full + 1, floor: full - gives + 1 };
}

/** The group's and Picture in Picture's width together (the parts that have words). */
function wordedWidth(header: HTMLElement): number {
  let width = 0;
  for (const part of header.querySelectorAll('[data-top-group], [data-top-pip]'))
    width += part.getBoundingClientRect().width;
  return width;
}

/**
 * The top bar's measured fold for the toolbar in `rail` (a placed tool rail in the top bar), its `count` tools, until
 * measured `estimate` of them folded: null where `on` is false or before the first measure. It also shows the group's
 * words (WORDS_FIT on the header) where they fit. Measured again as the window or the states change size, as what is in
 * the states changes (the live line, a badge, the access line), and as the fonts come.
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
      // The words' room: the worded parts with their words and without, the header put back as it was.
      const words = header.hasAttribute(WORDS_FIT);
      const now = wordedWidth(header);
      header.toggleAttribute(WORDS_FIT, !words);
      const other = wordedWidth(header);
      header.toggleAttribute(WORDS_FIT, words);
      const wordsRoom = Math.max(0, words ? now - other : other - now);
      const chip = host
        .querySelector('[role="toolbar"] .placed-tool-trigger, [role="toolbar"] .placed-tool-more')
        ?.getBoundingClientRect().width;
      const { full, floor } = topBarStatesNeed(states);
      const next = topBarRoom({
        count,
        folded: folded.current,
        words,
        // A chip not drawn yet (no width) counts as the stylesheet's.
        chip: chip !== undefined && chip > 0 ? chip : TOP_BAR_CHIP,
        has: states.getBoundingClientRect().width + (words ? wordsRoom : 0),
        full,
        floor,
        wordsRoom,
      });
      header.toggleAttribute(WORDS_FIT, next.words);
      setFolds(next.folds);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(header);
    sizes.observe(states);
    const said = new MutationObserver(measure);
    said.observe(states, { childList: true, characterData: true, subtree: true });
    void document.fonts.ready.then(measure);
    return () => {
      live = false;
      sizes.disconnect();
      said.disconnect();
      header.removeAttribute(WORDS_FIT);
    };
  }, [on, rail, count]);
  return on ? folds : null;
}
