/*
 * Play's and Pause's words in Audio's row "Play the music" (Session 51), kept where the row has the room for them.
 *
 * Beside the tool rail, Audio's body is 44 px narrower than the live column, so at CI's 1024 × 645 the whole row
 * (previous, Play or Pause, next, Back 15 s and Forward 15 s, loop and shuffle) no longer had the room for Pause's
 * words, and loop and shuffle went to a line of their own (skips.spec.ts:286). Where the row is narrower than it is
 * with the words, the words are kept for screen readers only and the button is its icon in a 32 px square, named by
 * its label and its tooltip, as previous, next and the skips beside it are. Where the row has the room, the button is
 * as it was, words and all. The row is the query's container (MUSIC_ROW), as NextBack's keys are kept only where its
 * row has room (operator/NextBack.tsx).
 *
 * Each word's room is the row's own width with that word, from the window's font, Noto Sans Medium at 14 px
 * (src/main/music-play-row.test.ts measures it): 288.2 px with "Pause", 275.7 px with "Play"; a step over each covers
 * the font's rounding. Tailwind reads the classes from this file, so each is written out whole.
 */

/** The row "Play the music": the container the words' room is measured in. */
export const MUSIC_ROW = '@container/music-row';

/** Each word: below its row's room, the words for screen readers only and the button a 32 px icon square. */
export const PLAY_WORDS = {
  Pause: {
    room: '18.125rem',
    words: '@max-[18.125rem]/music-row:sr-only',
    square: '@max-[18.125rem]/music-row:w-8 @max-[18.125rem]/music-row:px-0',
  },
  Play: {
    room: '17.375rem',
    words: '@max-[17.375rem]/music-row:sr-only',
    square: '@max-[17.375rem]/music-row:w-8 @max-[17.375rem]/music-row:px-0',
  },
} as const;

/**
 * Whether the words are hidden now (a screen reader's 1 px box, sr-only), so the button shows its icon alone and its
 * tooltip names it. With none drawn yet, they are not.
 */
export function wordsHidden(words: Pick<HTMLElement, 'offsetWidth'> | null): boolean {
  return words !== null && words.offsetWidth <= 1;
}
