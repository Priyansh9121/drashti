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
 * wider) came into its place (before: Simple Mode 1280 and 1472, Ready? 1184 and 1376, Phones and Stream as then), and
 * again in alpha.27 (ui-top11, the lead's call A) when the ? beside Stream and Phones went to their panels' headers,
 * 44 px narrower, so each comes back sooner (before: Simple Mode 1360 and 1552, Picture in Picture 1248 and 1440,
 * Phones 1120 and 1312, Stream 1056); and again in alpha.28 (P6, Design A: every word at 1280 with Phones off) when
 * the group's buttons took Audience and Stage's spacing (GROUP_BUTTON), 10 px narrower each, and Picture in Picture
 * took its ↗ (it opens a window of its own), 18 px wider with GROUP_BUTTON's 4 px gap (before: Simple Mode 1312 and
 * 1504, Picture in Picture 1200 and 1408, Phones 1072 and 1120, Stream 1024 and 1056); and again on 11 Dec 2026 when the
 * diya before "Drashti" left the bar (the owner: "Both of those"), 34 px narrower, so each comes back sooner (before:
 * Simple Mode 1280 and 1472, Picture in Picture 1184 and 1376, Phones 1040 and 1088, Stream 1024 and 1040). With Phones
 * off, Phones now keeps its words to the least window, 1024 px, as Stream does. And again in the alpha.28 UI pass (P1:
 * audit topbar T1) when Audience and Stage took the group's 14 px words (12 px before; 116.0 and 91.7 px measured in
 * Electron with the bundled fonts, 103 and 82 budgeted before) and the name took room for the widest of the three
 * Layouts' title faces (Rekha's Montserrat, 63.5 px): before, Simple Mode 1248 and 1440, Picture in Picture 1152 and
 * 1344, Phones 1024 and 1056, Stream 1024 and 1024. Ek's Mukta and Rekha's Hind draw every word narrower than Noto
 * Sans (measured the same way), so these widths hold in every Layout.
 */
export const WORDS_FROM: Readonly<
  Record<IconAloneButton, { readonly quiet: number; readonly crowded: number }>
> = {
  simple: { quiet: 1264, crowded: 1472 },
  pip: { quiet: 1184, crowded: 1376 },
  phones: { quiet: 1040, crowded: 1088 },
  stream: { quiet: 1024, crowded: 1040 },
};

/**
 * Each button's class names below its width: its words for screen readers only, and itself square (32 px), its sides
 * 0 over GROUP_BUTTON's (important, as that is).
 */
const BELOW: Readonly<
  Record<IconAloneButton, Readonly<Record<'quiet' | 'crowded', { words: string; icon: string }>>>
> = {
  simple: {
    quiet: { words: 'max-[1264px]:sr-only', icon: 'max-[1264px]:w-8 max-[1264px]:px-0!' },
    crowded: { words: 'max-[1472px]:sr-only', icon: 'max-[1472px]:w-8 max-[1472px]:px-0!' },
  },
  pip: {
    quiet: { words: 'max-[1184px]:sr-only', icon: 'max-[1184px]:w-8 max-[1184px]:px-0!' },
    crowded: { words: 'max-[1376px]:sr-only', icon: 'max-[1376px]:w-8 max-[1376px]:px-0!' },
  },
  phones: {
    quiet: { words: 'max-[1040px]:sr-only', icon: 'max-[1040px]:w-8 max-[1040px]:px-0!' },
    crowded: { words: 'max-[1088px]:sr-only', icon: 'max-[1088px]:w-8 max-[1088px]:px-0!' },
  },
  stream: {
    quiet: { words: 'max-[1024px]:sr-only', icon: 'max-[1024px]:w-8 max-[1024px]:px-0!' },
    crowded: { words: 'max-[1040px]:sr-only', icon: 'max-[1040px]:w-8 max-[1040px]:px-0!' },
  },
};

/** A button's words: for screen readers only below its width. */
export const wordsClass = (button: IconAloneButton, crowded: boolean): string =>
  BELOW[button][crowded ? 'crowded' : 'quiet'].words;

/**
 * The group's buttons with words (Stream, Phones, Picture in Picture, Screens and Simple Mode; alpha.28, Design A, P6):
 * 8 px at their sides and 4 px between icon and words, as Audience and Stage beside them have (Button's sm), in place of
 * Button's md 12 and 6, so every word fits at 1280 px with Phones off. Important, as the md size sets the same
 * properties; their words keep md's 14 px and their icons 16.
 */
export const GROUP_BUTTON = 'px-2! gap-1!';

/** That button in the group: its spacing (GROUP_BUTTON), and below its width square, the height of the bar's buttons. */
export const iconClass = (button: IconAloneButton, crowded: boolean): string =>
  `${GROUP_BUTTON} ${BELOW[button][crowded ? 'crowded' : 'quiet'].icon}`;

/**
 * The Gujarati name beside "Drashti" (alpha.28, Signature 3: ui/Mark.tsx's WordMark): decoration, so it gives way
 * before any button gives up its words. It is shown from the first 16 px step from which the bar fits with it and
 * with every button's words at every wider width, Phones off and on (top-bar.test.ts works it out; it takes 42 px, a
 * 10 px gap and 31.7 px with its rule, measured with the bundled fonts). With P6 Design A's spacing and Picture in
 * Picture's ↗ joined (alpha.28, HANDOVER-topbar §4): 1312 and 1520 (on its own branch, 1344 and 1552); with the diya
 * before "Drashti" gone (11 Dec 2026, the owner: "Both of those"), 1280 and 1488; with Audience and Stage at 14 px and the
 * name's room for every Layout's title face (alpha.28 UI pass, P1: audit topbar T1), 1312 and 1504.
 */
export const WORDMARK_FROM = { quiet: 1312, crowded: 1504 } as const;

/** The Gujarati name: hidden below its width. */
export const wordmarkClass = (crowded: boolean): string =>
  crowded ? 'max-[1504px]:hidden' : 'max-[1312px]:hidden';

/**
 * Narrower still, below 1280 px with Phones on (Session 51, S2-3's review, kept): the network's badge says its count
 * alone beside its icon. (The ? beside Stream and Phones went too until alpha.27, when they left the top bar for their
 * panels' headers at every width.)
 */
export const WORDS_IF_NARROWER = 'max-[1280px]:sr-only';

/**
 * Phones on below 1280 px: the header's two outer gaps are 12 px instead of 16, giving the live states 8 px more.
 * The button group's sizes, spacing and right anchor stay as they were; Help and LIVE/Off still move no control.
 */
export const COMPACT_HEADER_GAP = 'max-[1280px]:gap-3';
