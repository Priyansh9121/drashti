/*
 * The top bar's words (alpha.24, uitop; the owner's "too congested", in place of Session 51's S2-3 rule): Stream,
 * Phones, Picture in Picture, Screens, Audience, Stage and Simple Mode are one quiet group (Header.tsx). Each of its
 * ghost buttons keeps its words wherever the bar still fits with them, and gives them up as the window narrows, one at
 * a time, the least used first (Simple Mode, Picture in Picture, Phones, Stream): it then shows its icon alone, square,
 * its words for screen
 * readers only, and its tooltip names it. Screens and the Audience and Stage switches always keep their words, as do
 * the states (LIVE, ON AIR, REC, the network). Before alpha.24, with Phones on, all of them showed their icon alone
 * below 1680 px wide, wherever they fitted. Announcements, with its button beside Phones, was taken out after alpha.25
 * (the owner's successor scope): with Phones on the bar has that much more room. Ready? left it in alpha.27 (the owner's
 * review of 8 Dec, item 10: its checks are in the Tools menu), and Picture in Picture came into its place (item 9).
 *
 * "Fits" is: the name, LIVE with the longest the stream says beside it ("On air · reconnecting" and REC), the network's
 * badge while Phones is on, at least 48 px of what is live, and the group, each as wide as drawn at 1280 × 720; each
 * width below is the first 16 px step where the bar fits with that button's words (top-bar.test.ts works it out).
 * Whole class names, so Tailwind finds them.
 */

/** The buttons that may show their icon alone, in the order they give up their words as the window narrows. */
export const MAY_SHOW_ICON_ALONE = ['simple', 'pip', 'phones', 'stream'] as const;
export type IconAloneButton = (typeof MAY_SHOW_ICON_ALONE)[number];

/**
 * From which window width (px) each shows its words: with Phones off (`quiet`), and with Phones on (`crowded`: the
 * network's badge in the bar too). The crowded budget includes the 6 px shortfall measured with the held LIVE/Off room
 * on Windows (top-bar.test.ts); its affected words wait one more 16 px step, keeping at least 48 px of the live line.
 * Crowded widths were worked out again by top-bar.test.ts's own budget when Announcements' button left the bar
 * (before: 1648, 1552, 1488 and 1312), and both again in alpha.27 when Ready? left it and Picture in Picture (its words
 * wider) came into its place (before: Simple Mode 1280 and 1472, Ready? 1184 and 1376, Phones and Stream as now).
 */
export const WORDS_FROM: Readonly<
  Record<IconAloneButton, { readonly quiet: number; readonly crowded: number }>
> = {
  simple: { quiet: 1360, crowded: 1552 },
  pip: { quiet: 1248, crowded: 1440 },
  phones: { quiet: 1120, crowded: 1312 },
  stream: { quiet: 1056, crowded: 1056 },
};

/** Each button's class names below its width: its words for screen readers only, and itself square (32 px). */
const BELOW: Readonly<
  Record<IconAloneButton, Readonly<Record<'quiet' | 'crowded', { words: string; icon: string }>>>
> = {
  simple: {
    quiet: { words: 'max-[1360px]:sr-only', icon: 'max-[1360px]:w-8 max-[1360px]:px-0' },
    crowded: { words: 'max-[1552px]:sr-only', icon: 'max-[1552px]:w-8 max-[1552px]:px-0' },
  },
  pip: {
    quiet: { words: 'max-[1248px]:sr-only', icon: 'max-[1248px]:w-8 max-[1248px]:px-0' },
    crowded: { words: 'max-[1440px]:sr-only', icon: 'max-[1440px]:w-8 max-[1440px]:px-0' },
  },
  phones: {
    quiet: { words: 'max-[1120px]:sr-only', icon: 'max-[1120px]:w-8 max-[1120px]:px-0' },
    crowded: { words: 'max-[1312px]:sr-only', icon: 'max-[1312px]:w-8 max-[1312px]:px-0' },
  },
  stream: {
    quiet: { words: 'max-[1056px]:sr-only', icon: 'max-[1056px]:w-8 max-[1056px]:px-0' },
    crowded: { words: 'max-[1056px]:sr-only', icon: 'max-[1056px]:w-8 max-[1056px]:px-0' },
  },
};

/** A button's words: for screen readers only below its width. */
export const wordsClass = (button: IconAloneButton, crowded: boolean): string =>
  BELOW[button][crowded ? 'crowded' : 'quiet'].words;

/** That button, square, the height of the top bar's buttons, below its width. */
export const iconClass = (button: IconAloneButton, crowded: boolean): string =>
  BELOW[button][crowded ? 'crowded' : 'quiet'].icon;

/**
 * Narrower still, below 1280 px with Phones on (Session 51, S2-3's review, kept): the network's badge says its count
 * alone beside its icon, and the ? beside Stream and Phones go (each panel has its own ?).
 */
export const WORDS_IF_NARROWER = 'max-[1280px]:sr-only';
/** A ? beside a top bar button, gone below 1280 px while Phones is on. */
export const HIDDEN_IF_NARROWER = 'max-[1280px]:hidden';

/**
 * Phones on below 1280 px: the header's two outer gaps are 12 px instead of 16, giving the live states 8 px more.
 * The button group's sizes, spacing and right anchor stay as they were; Help and LIVE/Off still move no control.
 */
export const COMPACT_HEADER_GAP = 'max-[1280px]:gap-3';

/**
 * The ? beside Stream and Phones (help/WhatIsThis.tsx): the header's compact room, held while Help is off
 * (alpha.24, topbar; the a25 list's item 6), so turning Help on or off moves nothing in the bar. The widths above count
 * that room whether Help is on or off; before, with Help off, Stream moved 40 px and Phones 20 px as Help came on.
 */
export const HELP_ROOM = { compact: true, keepRoom: true } as const;
