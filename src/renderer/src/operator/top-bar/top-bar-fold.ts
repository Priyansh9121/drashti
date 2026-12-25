import { useLayoutEffect, type RefObject } from 'react';
import { create } from 'zustand';

/*
 * How the arranged top bar gives way as it narrows (the lead's rulings of 16 Dec 2026), one measured rule in place of
 * fixed widths (SC-RUN1 RC8):
 *   1. the group's words and Picture in Picture's words and ↗ become icons;
 *   2. a long live line (anything but "Nothing live": a deck's name · slide, a picture's name; the sound's name too)
 *      shortens, its full words in its title, down to the room "Nothing live" takes;
 *   3. the network's badge (Phones on) gives up its words for its icon and count, its words in its tooltip and for
 *      screen readers, as below 1280 px;
 *   4. the sound's part beside the line (♪ and the sound's name, which the line's "Audio" leaves out) gives way
 *      wholly, its name then in the line's own tooltip and still read with the line by screen readers.
 * "Nothing live", LIVE's or Off's badge and the on-air states (the stream's, OSC's, the access line, the network's
 * badge when not listening, Black-out's) are always drawn whole. દૃષ્ટિ keeps its own 1440 px (header-arrangement.css).
 */

/**
 * Room past the words that the bar must have to spare before they come back, so a line a few pixels longer or shorter
 * never has them go and come again and again.
 */
export const UNFOLD_MARGIN = 16;

/** On the arranged header while its group's words fit (header-arrangement.css shows them only then, from 1440 px). */
export const WORDS_FIT = 'data-header-words-fit';

/** On the arranged header while the network's badge has no room for its words (header-arrangement.css hides them). */
export const NETWORK_ICON = 'data-header-network-icon';

/** On the arranged header while the sound's part beside the line has given way (header-arrangement.css hides it). */
export const SOUND_HIDDEN = 'data-header-sound-hidden';

/** Whether the sound's part has given way now: the live line's tooltip then has the sound's name (StatusLine). */
export const useTopBarSoundHidden = create<{ hidden: boolean }>(() => ({ hidden: false }));

/** What the top bar measures, in px, with the group as icons (the words' room counted apart). */
export interface TopBarMeasure {
  /** Whether the group's words show now. */
  words: boolean;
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
}

/**
 * Whether the sound's part beside the line gives way: where it does not fit beside the floor with the network's badge
 * as its icon. It comes back only with UNFOLD_MARGIN to spare.
 */
export function topBarSoundHidden(m: TopBarMeasure): boolean {
  if (Math.max(0, m.soundGives ?? 0) === 0) return false;
  const floor = m.floor - Math.max(0, m.badgeGives);
  return m.has < floor + (m.soundHidden === true ? UNFOLD_MARGIN : 0);
}

/**
 * The give-way order for one measure: the badge's words where they fit beside the floor with the sound's part, and the
 * group's words only where the whole line fits beside them. Each comes back only with UNFOLD_MARGIN to spare.
 */
export function topBarRoom(m: TopBarMeasure): { words: boolean; badgeIcon: boolean } {
  const soundHidden = topBarSoundHidden(m);
  const badgeIcon = m.badgeGives > 0 && (soundHidden || m.has < m.floor + (m.badgeIcon ? UNFOLD_MARGIN : 0));
  if (soundHidden || m.wordsRoom <= 0) return { words: false, badgeIcon };
  // The states' width with the words shown.
  const room = m.has - m.wordsRoom;
  return { words: room >= m.full + (m.words ? 0 : UNFOLD_MARGIN), badgeIcon };
}

/** On the group while it has its places for the sun switch open (ui/switches/DaySwitch.tsx). */
export const DAY_WIDE = 'data-day-wide';

/** Asks for the measure again at once: the bar opens for the sun switch, or closes, and its places are read. */
const rounds = new Set<() => void>();
export function foldAgain(): void {
  for (const round of rounds) round();
}

/**
 * Whether the group's words stay beside the open sun switch, their `room` the states' width with both: for as long as what
 * is live fits whole, or cut to its `line`: all of the states with "…" for a live name and which slide it is, whole (0 where
 * no slide is live).
 */
export function wordsBesideDay(
  room: number,
  { full, floor, line }: Record<'full' | 'floor' | 'line', number>,
) {
  return room >= Math.min(full, Math.max(floor, line));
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
 * The top bar's states' (`[data-header-states]`, the 1fr between the Calendar and the group) widest (max-content) and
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
 * The width of the parts that have words: the group and Picture in Picture. One that stands in the group is in the
 * group's own width, never counted again. It was, so the words took some 120 px more to come back than they had left:
 * gone as Simple Mode was left with "Cleared: …" on the line, they stayed away with room to spare (alpha.31, the
 * owner's walk).
 */
export function wordedWidth(header: Pick<HTMLElement, 'querySelectorAll'>): number {
  let width = 0;
  for (const part of header.querySelectorAll('[data-top-group], [data-top-pip]'))
    if (!part.parentElement?.closest('[data-top-group]')) width += part.getBoundingClientRect().width;
  return width;
}

/**
 * Shows the group's words (WORDS_FIT on the header) where they fit, the network's badge's words (NETWORK_ICON) and the
 * sound's part (SOUND_HIDDEN) as they fit. Measured again as the window or the states change size, as what is in
 * the states changes (the live line, a badge, the access line), and as the fonts come. While the sun switch is open all of
 * it is reckoned as with it closed; for that time only a live line gives way, and then the words.
 */
export function useTopBarRoom(on: boolean, bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const header = bar.current;
    const states = header?.querySelector<HTMLElement>('[data-header-states]');
    if (!on || !header || !states) return;
    const group = header.querySelector<HTMLElement>('[data-top-group]');
    let live = true;
    // The worded parts' width with their words and without, as the bar is and as it is with the sun switch open.
    let shut = { words: 0, icons: 0 };
    let wide = shut;
    // Whether the words fit with it closed.
    let fits = header.hasAttribute(WORDS_FIT);
    // What is said in the states changes at every slide, and each width read after a change has the bar laid out anew
    // (on an older computer a frame of it, alpha.31): the widths that stand are read first and together, the words'
    // room only as the bar may have changed (`all`), the sound's part only while there is one.
    const measure = (all: boolean) => {
      if (!live) return;
      const words = header.hasAttribute(WORDS_FIT);
      const opened = group?.hasAttribute(DAY_WIDE) ?? false;
      const width = states.getBoundingClientRect().width;
      if (all) {
        // The header is put back as it was.
        const both = () => {
          header.toggleAttribute(WORDS_FIT, true);
          const own = wordedWidth(header);
          header.toggleAttribute(WORDS_FIT, false);
          return { words: own, icons: wordedWidth(header) };
        };
        if (opened) {
          wide = both();
          group?.removeAttribute(DAY_WIDE);
        }
        shut = both();
        if (opened) group?.setAttribute(DAY_WIDE, '');
        header.toggleAttribute(WORDS_FIT, words);
      }
      const now = (opened ? wide : shut)[words ? 'words' : 'icons'];
      const wordsRoom = Math.max(0, shut.words - shut.icons);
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
      const measured: TopBarMeasure = {
        words: fits,
        has: width + now - shut.icons,
        full,
        floor,
        badgeGives,
        badgeIcon,
        wordsRoom,
        soundGives: Math.max(0, floor - without),
        soundHidden,
      };
      const next = topBarRoom(measured);
      fits = next.words;
      const text = opened
        ? states.querySelector<HTMLElement>("[data-on-air] [data-testid='live-text']")
        : null;
      const slide = text?.querySelector('span + span')?.textContent;
      const line =
        text && slide
          ? floor + wordsWidth(text, `…${slide}`) - wordsWidth(text, text.dataset['topShortens'] ?? '')
          : 0;
      const beside = !opened || wordsBesideDay(width + now - wide.words, { full, floor, line });
      header.toggleAttribute(WORDS_FIT, fits && beside);
      header.toggleAttribute(NETWORK_ICON, next.badgeIcon);
      const hidden = topBarSoundHidden(measured);
      header.toggleAttribute(SOUND_HIDDEN, hidden);
      if (useTopBarSoundHidden.getState().hidden !== hidden) useTopBarSoundHidden.setState({ hidden });
    };
    const whole = () => {
      measure(true);
    };
    whole();
    // As the sun switch opens or closes nothing is measured but by itself: what was asked for then is done after it.
    const moving = () => Boolean(group?.querySelector('[data-day-moving]'));
    let late = false;
    const asked = (all: boolean) => () => {
      if (moving()) late = true;
      else measure(all);
    };
    const rests = new MutationObserver(() => {
      if (!late || moving()) return;
      late = false;
      whole();
    });
    if (group) rests.observe(group, { attributeFilter: ['data-day-moving'], subtree: true });
    // All of it only as the switch opens: closing, the widths it had then are still so.
    const again = () => {
      measure(group?.hasAttribute(DAY_WIDE) ?? false);
    };
    rounds.add(again);
    const sizes = new ResizeObserver(asked(true));
    sizes.observe(header);
    sizes.observe(states);
    const said = new MutationObserver(asked(false));
    said.observe(states, { childList: true, characterData: true, subtree: true });
    void document.fonts.ready.then(whole);
    return () => {
      live = false;
      rounds.delete(again);
      sizes.disconnect();
      said.disconnect();
      rests.disconnect();
      header.removeAttribute(WORDS_FIT);
      header.removeAttribute(NETWORK_ICON);
      header.removeAttribute(SOUND_HIDDEN);
      useTopBarSoundHidden.setState({ hidden: false });
    };
  }, [on, bar]);
}
