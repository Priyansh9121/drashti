import { useRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { Button } from '../ui/Button';
import type { Icon } from '../ui/icons';
import { cx } from '../ui/cx';
import { Tooltip } from '../ui/Tooltip';

/*
 * Play or Pause in Audio's row "Play the music" (Session 51), with its words where the row has the room for them.
 *
 * Beside the tool rail, Audio's body is 44 px narrower than the live column, so at CI's 1024 × 645 the whole row
 * (previous, Play or Pause, next, Back 15 s and Forward 15 s, loop and shuffle) no longer had the room for Pause's
 * words, and loop and shuffle went to a line of their own (skips.spec.ts:286). Where the row is narrower than it is
 * with the words, the words are kept for screen readers only and the button is its icon in a 32 px square, named by
 * its label and its tooltip, as previous, next and the skips beside it are (IconButton). Where the row has the room,
 * the button is as it was, words and all. The row is the query's container (MUSIC_ROW, MusicPanel.tsx), as NextBack's
 * keys are kept only where its row has room (NextBack.tsx).
 *
 * The widths are the row's own with each word (src/main/music-play-row.test.ts measures them with the window's font,
 * Noto Sans Medium at 14 px): 288.2 px with "Pause", 275.7 px with "Play"; a step over each covers the font's
 * rounding. Tailwind reads the classes from this file, so each is written out whole.
 */

/** The row "Play the music": the container the words' room is measured in. */
export const MUSIC_ROW = '@container/music-row';

/** Each word: below its row's width, the words for screen readers only and the button a 32 px icon square. */
export const PLAY_PAUSE_NARROW = {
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

export type PlayPauseWord = keyof typeof PLAY_PAUSE_NARROW;

export function PlayPauseButton({
  word,
  icon,
  className,
  ...props
}: {
  word: PlayPauseWord;
  icon: Icon;
  'data-testid'?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'>) {
  const words = useRef<HTMLSpanElement>(null);
  const narrow = PLAY_PAUSE_NARROW[word];
  return (
    // The tooltip only while the words are hidden (a screen reader's 1 px box): with them it would repeat them.
    <Tooltip content={word} describes={false} onlyWhen={() => (words.current?.offsetWidth ?? 0) <= 1}>
      <Button
        variant="secondary"
        icon={icon}
        // A show control (alpha.24): what the hall hears changes at once, and it never moves.
        instant
        aria-label={word}
        className={cx(narrow.square, className)}
        {...props}
      >
        <span ref={words} className={narrow.words}>
          {word}
        </span>
      </Button>
    </Tooltip>
  );
}
