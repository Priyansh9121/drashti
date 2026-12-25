import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';

/*
 * How the arranged top bar with the tools in it gives way as it narrows (the lead's rulings of 16 Dec 2026), one
 * measured rule in place of fixed widths (the 1280 px fold; the group's words from 2064 or 2256 px, SC-RUN1 RC8):
 *   1. the group's words and Picture in Picture's words and ↗ become icons; with the tools at the side (alpha.31) the
 *      time of day's pill is a round key first, then a long live line gives LINE_GIVES (topBarDayRound);
 *   2. a long live line (anything but "Nothing live": a deck's name · slide, a picture's name; the sound's name too)
 *      shortens, its full words in its title, down to the room "Nothing live" takes;
 *   3. the network's badge (Phones on) gives up its words for its icon and count, its words in its tooltip and for
 *      screen readers, as below 1280 px (the lead's ruling of 16 Dec 2026, after operator-fit:276 found its words over
 *      the Audio chip at 1280);
 *   4. the sound's part beside the line (♪ and the sound's name, which the line's "Audio" leaves out) gives way
 *      wholly, its name then in the line's own tooltip and still read with the line by screen readers (the lead's
 *      ruling of 16 Dec 2026, after top-bar-still:60 found the audio going live folding two tools at 1024 px);
 *   5. only then do tools fold into More, from the last (OSC, MIDI, QR code, Video in, …), so the chips and More's menu
 *      together keep the tools' order.
 * "Nothing live", LIVE's or Off's badge and the on-air states (the stream's, OSC's, the access line, the network's
 * badge when not listening, Black-out's) are always drawn whole. As the tools fold only for that floor, going live or
 * off never moves a chip; a state drawn whole coming or going may (Black-out's, as the access line's). દૃષ્ટિ keeps its
 * own 1440 px (header-arrangement.css).
 */

/** A chip's width in the top bar (tool-rail-placement.css: each chip, and More, 60 px), until one is measured. */
export const TOP_BAR_CHIP = 60;

/**
 * Room past a folded tool's chip (or past the words) that the bar must have to spare before the tool (or the words)
 * comes back, so a line a few pixels longer or shorter never folds and unfolds a chip, or the words, again and again.
 */
export const UNFOLD_MARGIN = 16;

/** With the tools at the side, what a long live line gives at its end before the group's words go, in px. */
export const LINE_GIVES = 30;

/** How much narrower the time of day is as its round key than as its pill (day-switch.css: 32 px and 4.1 times that). */
export const DAY_GIVES = 99.2;

/** Whether the time of day's pill has given way to its round key (Header.tsx). */
export const useTopBarDay = create<{ round: boolean }>(() => ({ round: false }));

/**
 * Whether the time of day gives way: while something is live, where the group's words, the pill and the whole line do
 * not fit together. `gave` it before, it stays so until nothing is live or the window is another size, so it never comes
 * and goes with the slides. With nothing live it is always the pill.
 */
export function topBarDayRound(
  { has, wordsRoom, full }: Pick<TopBarMeasure, 'has' | 'wordsRoom' | 'full'>,
  live: boolean,
  gave: boolean,
): boolean {
  return live && (gave || has - wordsRoom < full);
}

/** A live line's words with its counts at their widest ("slide 9 of 12" as "slide 00 of 12"): no slide changes what fits. */
export const widestCounts = (words: string): string =>
  words.replace(/\d+ of (\d+)/gu, (_, of: string) => `${'0'.repeat(of.length)} of ${of}`);

/** On the arranged header while its group's words fit (header-arrangement.css shows them only then, from 1440 px). */
export const WORDS_FIT = 'data-header-words-fit';

/** On the arranged header while the network's badge has no room for its words (header-arrangement.css hides them). */
export const NETWORK_ICON = 'data-header-network-icon';

/** On the arranged header while the sound's part beside the line has given way (header-arrangement.css hides it). */
export const SOUND_HIDDEN = 'data-header-sound-hidden';

/** Whether the sound's part has given way now: the live line's tooltip then has the sound's name (StatusLine). */
export const useTopBarSoundHidden = create<{ hidden: boolean }>(() => ({ hidden: false }));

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
  /** How much narrower the network's badge is as its icon and count (0 with none, or none to give). */
  badgeGives: number;
  /** Whether the network's badge is its icon and count now. */
  badgeIcon: boolean;
  /** How much narrower the floor is with the sound's part given way (0 with no sound up). */
  soundGives?: number;
  /** Whether the sound's part has given way now. */
  soundHidden?: boolean;
  /** How much wider the group and Picture in Picture are with their words than as icons (0 where they have none). */
  wordsRoom: number;
  /** Nothing is live, and the line says what was: with the tools at the side it gives all it can before the words. */
  past?: boolean;
}

/** The states' width in `m` with `folds` tools folded in place of those folded now. */
function statesWith(m: TopBarMeasure, folds: number): number {
  const toolbar = (n: number) => m.chip * (n === 0 ? m.count : m.count - n + 1);
  return m.has + toolbar(m.folded) - toolbar(folds);
}

/**
 * Whether the sound's part beside the line gives way, `folds` tools folded: wherever a tool is folded (it gives way
 * before any does), and where it does not fit beside the floor with the network's badge as its icon. It comes back
 * only with UNFOLD_MARGIN to spare.
 */
export function topBarSoundHidden(m: TopBarMeasure, folds: number): boolean {
  if (Math.max(0, m.soundGives ?? 0) === 0) return false;
  if (folds > 0) return true;
  const floor = m.floor - Math.max(0, m.badgeGives);
  return statesWith(m, folds) < floor + (m.soundHidden === true ? UNFOLD_MARGIN : 0);
}

/**
 * The give-way order for one measure: the fewest tools folded for the floor with the network's badge as its icon and
 * the sound's part given way; the sound's part where it fits beside that floor and no tool is folded; the badge's words
 * where they fit beside the floor with the sound's part, the tools as folded; and the group's words only where no tool
 * is folded and the whole line fits beside them (all but LINE_GIVES of it, with the tools at the side). Each comes back only with UNFOLD_MARGIN to spare.
 */
export function topBarRoom(m: TopBarMeasure): { folds: number; words: boolean; badgeIcon: boolean } {
  const gives = Math.max(0, m.badgeGives);
  const sound = Math.max(0, m.soundGives ?? 0);
  const folds = topBarFolds(m.count, m.folded, m.floor - gives - sound - m.has, m.chip);
  // The states' width with the tools folded as now decided.
  const states = statesWith(m, folds);
  const soundHidden = topBarSoundHidden(m, folds);
  const badgeIcon =
    gives > 0 && (folds > 0 || soundHidden || states < m.floor + (m.badgeIcon ? UNFOLD_MARGIN : 0));
  if (folds > 0 || soundHidden || m.wordsRoom <= 0) return { folds, words: false, badgeIcon };
  // The states' width with every tool back in the toolbar and the words shown.
  const room = states - m.wordsRoom;
  const line = m.count > 0 ? m.full : Math.max(m.floor, m.past ? 0 : m.full - LINE_GIVES);
  return { folds, words: room >= line + (m.words ? 0 : UNFOLD_MARGIN), badgeIcon };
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
 * line, the sound's name) may give, down to the width of the words it names; and what the network's badge gives as its
 * icon and count (its `[data-network-words]` in the flow; none where they are already its words for screen readers
 * alone). Read with the width set for the moment and put back, so nothing is drawn or observed changed.
 */
export function topBarStatesNeed(states: HTMLElement): { full: number; floor: number; badgeGives: number } {
  const own = states.style.width;
  states.style.width = 'max-content';
  const full = states.getBoundingClientRect().width;
  let gives = 0;
  for (const part of states.querySelectorAll<HTMLElement>('[data-top-shortens]')) {
    const width = part.getBoundingClientRect().width;
    gives += Math.max(0, width - wordsWidth(part, part.getAttribute('data-top-shortens') ?? ''));
  }
  let badgeGives = 0;
  for (const part of states.querySelectorAll<HTMLElement>('[data-network-words]'))
    if (getComputedStyle(part).position !== 'absolute') badgeGives += part.getBoundingClientRect().width;
  states.style.width = own;
  return { full: full + 1, floor: full - gives + 1, badgeGives };
}

/**
 * The group's and Picture in Picture's width together (the parts that have words). Picture in Picture stands beside the
 * group with the tools in the top bar, and in it otherwise: there its width is the group's own, never counted again. It
 * was, so the words took some 120 px more to come back than they had left: gone as Simple Mode was left with "Cleared: …"
 * on the line, they stayed away with room to spare (alpha.31, the owner's walk).
 */
export function wordedWidth(header: Pick<HTMLElement, 'querySelectorAll'>): number {
  let width = 0;
  for (const part of header.querySelectorAll('[data-top-group], [data-top-pip]'))
    if (!part.parentElement?.closest('[data-top-group]')) width += part.getBoundingClientRect().width;
  return width;
}

/**
 * The top bar's measured fold for the toolbar in `rail` (a placed tool rail in the top bar), its `count` tools, until
 * measured `estimate` of them folded: null where `on` is false or before the first measure. It also shows the group's
 * words (WORDS_FIT on the header) where they fit, the network's badge's words (NETWORK_ICON) and the sound's part
 * (SOUND_HIDDEN) as they fit. Measured again as the window or the states change size, as what is in
 * the states changes (the live line, a badge, the access line), and as the fonts come. From `dayFrom` px on the time of
 * day is a pill where it fits (useTopBarDay).
 */
export function useTopBarFolds(
  on: boolean,
  rail: RefObject<HTMLElement | null>,
  count: number,
  estimate: number,
  dayFrom = Infinity,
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
    let wordsRoom = 0;
    // The time of day gave way in a window this wide, for what is live.
    let gave = 0;
    // What is said in the states changes at every slide, and each width read after a change has the bar laid out anew
    // (on an older computer a frame of it, alpha.31): the widths that stand are read first and together, the words'
    // room only as the bar may have changed (`all`), the sound's part only while there is one.
    const measure = (all: boolean) => {
      if (!live) return;
      const words = header.hasAttribute(WORDS_FIT);
      const width = states.getBoundingClientRect().width;
      const chip = host
        .querySelector('[role="toolbar"] .placed-tool-trigger, [role="toolbar"] .placed-tool-more')
        ?.getBoundingClientRect().width;
      if (all) {
        // The words' room: the worded parts with their words and without, the header put back as it was.
        const now = wordedWidth(header);
        header.toggleAttribute(WORDS_FIT, !words);
        const other = wordedWidth(header);
        header.toggleAttribute(WORDS_FIT, words);
        wordsRoom = Math.max(0, words ? now - other : other - now);
      }
      // The states' need with the badge's words and the sound's part in it, and the floor with the sound's part given
      // way, the header put back as it was.
      const badgeIcon = header.hasAttribute(NETWORK_ICON);
      const soundHidden = header.hasAttribute(SOUND_HIDDEN);
      header.toggleAttribute(NETWORK_ICON, false);
      header.toggleAttribute(SOUND_HIDDEN, false);
      const { full, floor, badgeGives } = topBarStatesNeed(states);
      let without = floor;
      if (states.querySelector('[data-top-sound]')) {
        header.toggleAttribute(SOUND_HIDDEN, true);
        without = topBarStatesNeed(states).floor;
      }
      header.toggleAttribute(NETWORK_ICON, badgeIcon);
      header.toggleAttribute(SOUND_HIDDEN, soundHidden);
      // With the tools at the side the line's counts are taken at their widest, and the time of day as its pill.
      const line = count > 0 ? null : states.querySelector<HTMLElement>('[data-top-shortens]');
      const said = line?.textContent ?? '';
      const counts = line ? wordsWidth(line, widestCounts(said)) - wordsWidth(line, said) : 0;
      const onAir = states.querySelector('[data-on-air]') !== null;
      const day = innerWidth >= dayFrom;
      const round = day && header.querySelector('[data-day-small]') !== null;
      const measured: TopBarMeasure = {
        count,
        folded: folded.current,
        words,
        // A chip not drawn yet (no width) counts as the stylesheet's.
        chip: chip !== undefined && chip > 0 ? chip : TOP_BAR_CHIP,
        has: width + (words ? wordsRoom : 0) - (round ? DAY_GIVES : 0),
        full: full + Math.max(0, counts),
        floor,
        past: !onAir,
        badgeGives,
        badgeIcon,
        wordsRoom,
        soundGives: Math.max(0, floor - without),
        soundHidden,
      };
      const givesWay = day && topBarDayRound(measured, onAir, gave === innerWidth);
      gave = givesWay ? innerWidth : 0;
      if (givesWay) measured.has += DAY_GIVES;
      if (useTopBarDay.getState().round !== givesWay) useTopBarDay.setState({ round: givesWay });
      const next = topBarRoom(measured);
      header.toggleAttribute(WORDS_FIT, next.words);
      header.toggleAttribute(NETWORK_ICON, next.badgeIcon);
      const hidden = topBarSoundHidden(measured, next.folds);
      header.toggleAttribute(SOUND_HIDDEN, hidden);
      if (useTopBarSoundHidden.getState().hidden !== hidden) useTopBarSoundHidden.setState({ hidden });
      setFolds(next.folds);
    };
    const whole = () => {
      measure(true);
    };
    whole();
    const sizes = new ResizeObserver(whole);
    sizes.observe(header);
    sizes.observe(states);
    const said = new MutationObserver(() => {
      measure(false);
    });
    said.observe(states, { childList: true, characterData: true, subtree: true });
    void document.fonts.ready.then(whole);
    return () => {
      live = false;
      sizes.disconnect();
      said.disconnect();
      header.removeAttribute(WORDS_FIT);
      header.removeAttribute(NETWORK_ICON);
      header.removeAttribute(SOUND_HIDDEN);
      useTopBarSoundHidden.setState({ hidden: false });
      useTopBarDay.setState({ round: false });
    };
  }, [on, rail, count, dayFrom]);
  return on ? folds : null;
}
